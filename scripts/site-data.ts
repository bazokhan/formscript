import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

export interface PackageInfo {
  readonly name: string;
  readonly directory: string;
  readonly description: string;
  readonly sections: readonly string[];
  readonly dependencies: readonly string[];
}

export interface SpecEntry {
  readonly id: string;
  readonly chapter: string;
  readonly section: string;
  readonly sectionTitle: string;
  readonly title: string;
  /** Plain text, for the search index. */
  readonly text: string;
  /** Markdown source of the statement, for rendering. */
  readonly body: string;
}

export interface Example {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly source: string;
}

export interface FrontMatter {
  readonly title?: string;
  readonly description?: string;
  /** The one line that says what the page is for. */
  readonly summary?: string;
  /** The small line above the headline on a marketing page. */
  readonly kicker?: string;
  /** The standfirst under the headline. */
  readonly lede?: string;
  /** A hex colour that gives the page its own accent. */
  readonly accent?: string;
  readonly tags: readonly string[];
  readonly body: string;
}

interface Meta {
  readonly title?: string;
  readonly description?: string;
  readonly summary?: string;
  readonly kicker?: string;
  readonly lede?: string;
  readonly accent?: string;
  readonly tags: readonly string[];
}

const EMPTY_META: Meta = { tags: [] };

/** Reads `key: value` lines out of a front-matter block. */
function parseMeta(block: string): Meta {
  const value = (key: string): string | undefined => {
    const match = new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(block);
    return match?.[1]?.trim();
  };

  const tags = (value('tags') ?? '')
    .split(',')
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);

  return {
    title: value('title'),
    description: value('description'),
    summary: value('summary'),
    kicker: value('kicker'),
    lede: value('lede'),
    accent: value('accent'),
    tags,
  };
}

/**
 * The metadata at the top of a content file.
 *
 * Two forms are accepted: a `---` delimited block, and leading `//` comment
 * lines — the latter so that an example document stays a valid FormScript file
 * and can be linted by `formscript lint` directly.
 */
export function readFrontMatter(source: string): FrontMatter {
  const block = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if (block) {
    return { ...parseMeta(block[1] ?? ''), body: block[2] ?? '' };
  }

  const lines = source.split(/\r?\n/);
  const meta: string[] = [];
  let index = 0;
  for (; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const comment = /^\s*\/\/\s?(.*)$/.exec(line);
    if (!comment) break;
    meta.push(comment[1] ?? '');
  }
  if (meta.length === 0) return { ...EMPTY_META, body: source };

  return { ...parseMeta(meta.join('\n')), body: lines.slice(index).join('\n') };
}

/** Every package in the workspace, in dependency order (leaves first). */
export function readPackages(root: string): readonly PackageInfo[] {
  const directory = join(root, 'packages');
  const infos: PackageInfo[] = [];

  for (const entry of readdirSync(directory).sort()) {
    const path = join(directory, entry, 'package.json');
    let manifest: {
      name?: string;
      description?: string;
      dependencies?: Record<string, string>;
    };
    try {
      manifest = JSON.parse(readFileSync(path, 'utf8')) as typeof manifest;
    } catch {
      continue;
    }
    if (!manifest.name) continue;

    infos.push({
      name: manifest.name,
      directory: entry,
      description: manifest.description ?? '',
      sections: readPackageSections(join(root, 'packages', entry, 'README.md')),
      dependencies: Object.keys(manifest.dependencies ?? {})
        .filter((name) => name.startsWith('@formscript/'))
        .map((name) => name.replace('@formscript/', ''))
        .sort(),
    });
  }

  return infos;
}

/** The specification sections a package's README claims, in order. */
function readPackageSections(path: string): readonly string[] {
  let source: string;
  try {
    source = readFileSync(path, 'utf8');
  } catch {
    return [];
  }
  const sections = new Set<string>();
  for (const match of source.matchAll(/§(\d+(?:\.\d+)?)/g)) {
    const section = match[1];
    if (section) sections.add(section);
  }
  return [...sections].sort((a, b) => {
    const [ac, as] = a.split('.');
    const [bc, bs] = b.split('.');
    if (ac !== bc) return Number(ac) - Number(bc);
    return Number(as ?? 0) - Number(bs ?? 0);
  });
}

/** Every normative statement of the specification, with its text. */
export function readSpecMap(root: string): { readonly entries: readonly SpecEntry[] } {
  const source = readFileSync(
    join(root, 'FormScript-Language-Specification.md'),
    'utf8',
  );
  const lines = source.split(/\r?\n/);

  const sectionTitles = new Map<string, string>();
  for (const line of lines) {
    const match = /^#{2,3}\s+(\d+(?:\.\d+)?)\.?\s+(.*?)\s*$/.exec(line);
    if (match) sectionTitles.set(match[1] ?? '', (match[2] ?? '').trim());
  }

  const entries: SpecEntry[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const match = /^\*\*Spec-(\d+)\.(\d+[a-z]?)(?:\s*\(([^)]*)\))?\.?\*\*/.exec(line);
    if (!match) continue;

    const chapter = match[1] ?? '';
    const number = match[2] ?? '';
    const id = `Spec-${chapter}.${number}`;
    const title = (match[3] ?? '').trim();

    let rest = line.slice(line.indexOf('**', line.indexOf('**') + 2) + 2).trim();
    if (rest.startsWith('.')) rest = rest.slice(1).trim();

    const body: string[] = [];
    if (rest.length > 0) body.push(escapeAngleBrackets(rest));

    let cursor = index;
    while (cursor + 1 < lines.length) {
      const next = lines[cursor + 1] ?? '';
      if (endsStatement(next)) break;
      if (next.trim() === '---') break;
      if (next.startsWith('>')) break;
      if (next.startsWith('```')) {
        // A code block belongs to the statement only when the statement introduces it.
        if (!lastProseLine(body).endsWith(':')) break;
        const fence = consumeFence(lines, cursor + 1);
        body.push(...fence.lines);
        cursor = fence.end;
        continue;
      }
      body.push(escapeAngleBrackets(next));
      cursor += 1;
    }

    while (body.length > 0 && body[body.length - 1]?.trim() === '') body.pop();

    const section = findSection(sectionTitles, chapter);
    entries.push({
      id,
      chapter,
      section: section.number,
      sectionTitle: section.title,
      title,
      text: plainText(body.join('\n')),
      body: body.join('\n'),
    });

    index = cursor;
  }

  return { entries };
}

const STATEMENT_START = /^\*\*Spec-(\d+)\.(\d+[a-z]?)(?:\s*\([^)]*\))?\.?\*\*/;
const HEADING_START = /^#{1,6}\s/;
const BOLD_LABEL = /^\*\*[^*]+\*\*$/;

function endsStatement(line: string): boolean {
  if (STATEMENT_START.test(line)) return true;
  if (HEADING_START.test(line)) return true;
  // A line that is nothing but a bold phrase is a label for what follows, not a
  // continuation of the sentence before it.
  return BOLD_LABEL.test(line.trim());
}

/** The last line of the statement that is not blank. */
function lastProseLine(body: readonly string[]): string {
  for (let index = body.length - 1; index >= 0; index -= 1) {
    const line = body[index] ?? '';
    if (line.trim() !== '') return line.trim();
  }
  return '';
}

function consumeFence(lines: readonly string[], start: number): { lines: string[]; end: number } {
  const collected: string[] = [];
  let cursor = start;
  while (cursor < lines.length) {
    const current = lines[cursor] ?? '';
    collected.push(current);
    cursor += 1;
    if (current.startsWith('```')) break;
  }
  return { lines: collected, end: cursor - 1 };}

/** Strips markdown syntax so the text can be searched and previewed as prose. */
function plainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]*)\*\*/g, '$1')
    .replace(/\*([^*]*)\*/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, ' ')
    .replace(/^\s*\d+[.)]\s+/gm, ' ')
    .replace(/^\s*\|/gm, ' ')
    .replace(/\|/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The specification writes placeholders as `<expression>` and `<d>`. A markdown
 * renderer would read those as HTML tags and drop them, so they are escaped.
 * Code blocks are left alone: a highlighter wants the raw text.
 */
function escapeAngleBrackets(text: string): string {
  return text.replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function findSection(
  sectionTitles: ReadonlyMap<string, string>,
  chapter: string,
): { number: string; title: string } {
  const candidates = [...sectionTitles.keys()].filter((key) => key.split('.')[0] === chapter);
  if (candidates.length === 0) return { number: chapter, title: '' };
  const best = candidates.sort((a, b) => b.length - a.length)[0] ?? chapter;
  return { number: best, title: sectionTitles.get(best) ?? '' };}

export type ApiSymbol = { readonly kind: string; readonly doc: string };

/** The exported symbols of a package, with kind and a short doc comment when present. */
export function readApiSurface(directory: string): Map<string, ApiSymbol> {
  const found = new Map<string, ApiSymbol>();
  const files = collectFiles(directory, '.ts');

  for (const file of files) {
    const source = readFileSync(file, 'utf8');

    for (const match of source.matchAll(
      /^export\s+(?:declare\s+)?(?:abstract\s+)?(async\s+)?(function|class|const|let|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm,
    )) {
      const kind = (match[2] ?? '').replace(/\s/g, '');
      const name = match[3] ?? '';
      if (!name) continue;
      const doc = docCommentBefore(source, match.index ?? 0);
      if (!found.has(name)) found.set(name, { kind, doc });
    }

    for (const match of source.matchAll(/^export\s*\{([^}]*)\}/gm)) {
      for (const part of (match[1] ?? '').split(',')) {
        const name = part.trim().split(/\s+as\s+/).pop()?.trim();
        if (!name || name.length === 0) continue;
        if (!found.has(name)) found.set(name, { kind: 're-export', doc: '' });
      }
    }
  }

  return found;
}

/** A JSDoc block with only whitespace between it and the export at `index`. */
function docCommentBefore(source: string, index: number): string {
  const window = source.slice(Math.max(0, index - 1200), index);
  const match = /\/\*\*([^*]*\*+(?:[^/*][^*]*\*+)*)\/\s*$/.exec(window);
  return match ? cleanDocComment(match[1] ?? '') : '';
}

function cleanDocComment(raw: string): string {
  const text = raw
    .split('\n')
    .map((line) => line.replace(/^\s*\*\s?/, '').trim())
    .filter((line) => line.length > 0 && !line.startsWith('@'))
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*\*+\s*$/, '')
    .trim();
  if (text.length === 0) return '';
  return text.length > 160 ? `${text.slice(0, 157)}…` : text;
}

function collectFiles(directory: string, extension: string): readonly string[] {
  const files: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(directory);
  } catch {
    return files;
  }
  for (const entry of entries) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      files.push(...collectFiles(path, extension));
    } else if (entry.endsWith(extension)) {
      files.push(path);
    }
  }
  return files;
}

/**
 * The number of test cases the workspace holds.
 *
 * The count comes from vitest itself, not from a scan of the test sources: a
 * scan cannot see a parameterised case expand, so it would quietly claim a
 * smaller number than the suite runs.
 */
export function countTests(root: string): number {
  return listVitest(root, []).filter((line) => line.includes(' > ')).length;
}

/** The number of test files the workspace holds. */
export function countTestFiles(root: string): number {
  return listVitest(root, ['--filesOnly']).length;
}

/** The lines `vitest list` prints. */
function listVitest(root: string, args: readonly string[]): readonly string[] {
  const vitest = join(root, 'node_modules', 'vitest', 'vitest.mjs');
  const result = spawnSync(process.execPath, [vitest, 'list', ...args], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(
      `vitest list failed (${result.status ?? 'no status'}): ${result.stderr.trim() || 'no output'}`,
    );
  }
  return result.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/**
 * The number of sources a corpus holds.
 *
 * The count comes from the manifest the fetcher wrote, so the site cannot
 * claim a number the corpus does not have.
 */
export function countCorpusSources(root: string, corpus: 'fhir' | 'xforms'): number {
  const path = join(root, 'corpus', 'manifest', `${corpus}-sources.json`);
  if (!existsSync(path)) return 0;
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as { sources?: unknown[] };
  return manifest.sources?.length ?? 0;
}

/**
 * The documents of the cross-platform corpus.
 *
 * This is the corpus a second runtime is compared against. The count comes
 * from the conversion logs rather than from the fixture, because the fixture
 * is not part of the image the site is built in, and a number that is only
 * right in one of the two build contexts is a number that is wrong in the
 * other.
 */
export function countCorpusDocuments(root: string): number {
  return countConvertedForms(root, 'fhir') + countConvertedForms(root, 'xforms');
}

export interface FixturePin {
  /** The revision of the specification the fixtures were taken from. */
  readonly specRevision: number;
  /** The SHA-256 of the specification at that revision. */
  readonly specSha256: string;
  /** The SHA-256 of the fixture manifest — the value a second runtime pins. */
  readonly manifestSha256: string;
}

/**
 * The pin a second runtime holds: the revision, the specification's hash and
 * the manifest's hash.
 *
 * Every value is read out of the artefacts themselves, so the page cannot
 * quote a hash that has moved on.
 */
export function readFixturePin(root: string): FixturePin {
  const path = join(root, 'fixtures', 'manifest.json');
  const empty: FixturePin = { specRevision: 0, specSha256: '', manifestSha256: '' };
  if (!existsSync(path)) return empty;
  const content = readFileSync(path);
  const manifest = JSON.parse(content.toString('utf8')) as { specRevision?: number; specSha256?: string };
  return {
    specRevision: manifest.specRevision ?? 0,
    specSha256: manifest.specSha256 ?? '',
    manifestSha256: createHash('sha256').update(content).digest('hex'),
  };
}

/**
 * The forms a corpus converted with nothing lost.
 *
 * This is the adoptability measurement: a form that lost something is a form
 * a buyer cannot use without reading the gap log. The count comes from the
 * conversion log the converter wrote, so the site cannot claim a number the
 * corpus does not have.
 */
export function countZeroLossForms(root: string, corpus: 'fhir' | 'xforms'): number {
  const path = join(root, 'corpus', 'reports', `${corpus}-conversion.json`);
  if (!existsSync(path)) return 0;
  const conversion = JSON.parse(readFileSync(path, 'utf8')) as {
    documents?: readonly { readonly gaps?: readonly { readonly severity?: string }[] }[];
  };
  return (conversion.documents ?? []).filter(
    (document) => !(document.gaps ?? []).some((gap) => gap.severity === 'lossy'),
  ).length;
}

/**
 * The oracle's composition: how many documents it holds, and how many of them
 * were converted from the corpus rather than written for the oracle.
 *
 * A document is converted when it is read out of the corpus; it is written when
 * it was written for the oracle itself. The two are counted from the fixture, so
 * a page cannot say the oracle holds twelve documents when it holds thirteen.
 */
export function readOracleCounts(root: string): {
  readonly documents: number;
  readonly converted: number;
  readonly written: number;
  readonly runs: number;
} {
  const path = join(root, 'fixtures', 'spec-oracle.json');
  const empty = { documents: 0, converted: 0, written: 0, runs: 0 };
  if (!existsSync(path)) return empty;
  const fixture = JSON.parse(readFileSync(path, 'utf8')) as {
    documents?: readonly { readonly path?: string; readonly runs?: readonly unknown[] }[];
  };
  const documents = fixture.documents ?? [];
  return {
    documents: documents.length,
    converted: documents.filter((document) =>
      (document.path ?? '').startsWith('corpus/forms/'),
    ).length,
    written: documents.filter((document) => (document.path ?? '').startsWith('examples/')).length,
    runs: documents.reduce((total, document) => total + (document.runs?.length ?? 0), 0),
  };
}

/**
 * The forms a corpus converted, whether they lost something or not.
 *
 * This is the denominator the zero-loss count is measured against, so that the two
 * numbers are never confused with the number of sources.
 */
export function countConvertedForms(root: string, corpus: 'fhir' | 'xforms'): number {
  const path = join(root, 'corpus', 'reports', `${corpus}-conversion.json`);
  if (!existsSync(path)) return 0;
  const conversion = JSON.parse(readFileSync(path, 'utf8')) as { documents?: readonly unknown[] };
  return (conversion.documents ?? []).length;
}

/**
 * The campaign pages — one per problem a team already has.
 *
 * Each one is a marketing page with its own accent colour, so the set reads
 * as a series rather than eleven variations of the same template.
 */
export interface Campaign {
  readonly slug: string;
  readonly title: string;
  readonly kicker: string;
  readonly text: string;
  readonly accent: string;
  readonly href: string;
  /** The three claims the page earns, shown beside the headline. */
  readonly claims: readonly string[];
}

export const CAMPAIGNS: readonly Campaign[] = [
  {
    slug: 'one-rule',
    href: '/one-rule/',
    title: 'One rule on the web and the API',
    kicker: 'Duplication',
    text: 'The same eligibility rule means something different on web, mobile and the API. That disagreement is a compliance incident.',
    accent: '#4f46e5',
    claims: ['Same values on both sides', 'Same validity verdict', 'Same error codes', 'Same output document'],
  },
  {
    slug: 'payload',
    href: '/payload/',
    title: 'The payload is the contract',
    kicker: 'Contract',
    text: 'Omitted means not asked. null means asked and left blank. A missing field is never ambiguous.',
    accent: '#0284c7',
    claims: ['Omitted means not asked', 'null means asked and blank', 'Pages add no data level', 'The output block is the allowlist'],
  },
  {
    slug: 'money',
    href: '/money/',
    title: 'Money that matches',
    kicker: 'Arithmetic',
    text: 'A repayment is wrong by a fraction of a cent because 0.1 + 0.2 is not 0.3 in binary floating point.',
    accent: '#0d9488',
    claims: ['decimal128 in the data plane', 'Round-half-even', 'An integer is not a number', 'The canonical form on the wire'],
  },
  {
    slug: 'stack',
    href: '/stack/',
    title: 'Stop maintaining the form stack',
    kicker: 'Toolchain',
    text: 'One document instead of a client schema, a server schema, show/hide code, calculated hooks and a private label file.',
    accent: '#7c3aed',
    claims: ['One schema, not two', 'One visibility layer', 'One error dictionary', 'One label file'],
  },
  {
    slug: 'a11y',
    href: '/a11y/',
    title: 'Accessible by construction',
    kicker: 'Accessibility',
    text: 'Error summary, labels, focus and the placeholder ban are normative — not a library’s optional add-on.',
    accent: '#db2777',
    claims: ['A labelled control per field', 'Focus moves to the error summary', 'No placeholder-only labels', 'Summary entries link to fields'],
  },
  {
    slug: 'audit',
    href: '/audit/',
    title: 'Legal can read the rule',
    kicker: 'Audit',
    text: 'The eligibility rule is buried in three codebases, and support cannot tell which rule was live when an application was decided.',
    accent: '#b45309',
    claims: ['The document is the rule', 'Stable diagnostic codes', 'Versioned snapshots', 'Refuse what you cannot implement'],
  },
  {
    slug: 'i18n',
    href: '/i18n/',
    title: 'Every locale, same answers',
    kicker: 'Localisation',
    text: 'Labels follow locale. Submitted values must not. The two planes are enforced by the type checker.',
    accent: '#059669',
    claims: ['Text lives in text blocks', 'CLDR plural categories', 'Values never depend on locale', 'A hole in a translation is visible'],
  },
  {
    slug: 'offline',
    href: '/offline/',
    title: 'Offline without a double charge',
    kicker: 'Offline',
    text: 'An offline retry sends a payment twice, and a rate on screen was computed from a stale cache.',
    accent: '#2563eb',
    claims: ['Skip by default', 'Failed is not empty', 'No trap states', 'Sources declare a cache lifetime'],
  },
  {
    slug: 'sandbox',
    href: '/sandbox/',
    title: 'Forms other people may write',
    kicker: 'Safety',
    text: 'Total, pure, cost-bounded expressions. Unknown features fail the build. Extensions are namespaced.',
    accent: '#dc2626',
    claims: ['Total and pure expressions', 'No I/O, no loops', 'Static cost bounds', 'Unknown features fail the build'],
  },
  {
    slug: 'drafts',
    href: '/drafts/',
    title: 'Drafts that survive a device change',
    kicker: 'Resilience',
    text: 'They start on the phone and finish on a laptop, and the in-progress answers have changed meaning.',
    accent: '#9333ea',
    claims: ['Specified JSON snapshots', 'Restore recomputes validity', 'Your edit survives', 'Unimplemented versions are refused'],
  },
  {
    slug: 'compare',
    href: '/compare/',
    title: 'Compared honestly',
    kicker: 'Comparison',
    text: 'What React Hook Form, Zod, JSON Schema, SurveyJS and XForms still own — and which copy of the rule they do not remove.',
    accent: '#475569',
    claims: ['React Hook Form still owns state', 'Zod still owns schemas', 'FormScript removes the copy of the rule', 'Level 4 is claimed: two runtimes agree'],
  },
];

/** The example documents of the gallery. */
export function readExamples(root: string): readonly Example[] {
  const directory = join(root, 'site', 'examples');
  const examples: Example[] = [];

  let files: string[];
  try {
    files = readdirSync(directory).sort();
  } catch {
    return examples;
  }

  for (const file of files) {
    if (!file.endsWith('.forms')) continue;
    const front = readFrontMatter(readFileSync(join(directory, file), 'utf8'));
    const id = file.replace(/\.forms$/, '');
    examples.push({
      id,
      title: front.title ?? id,
      description: front.description ?? '',
      tags: front.tags,
      source: front.body.trim(),
    });
  }

  return examples;
}
