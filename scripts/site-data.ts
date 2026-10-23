import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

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
  readonly text: string;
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

    const paragraph: string[] = [];
    let cursor = index;
    let rest = line.slice(line.indexOf('**', line.indexOf('**') + 2) + 2).trim();
    if (rest.startsWith('.')) rest = rest.slice(1).trim();
    if (rest.length > 0) paragraph.push(rest);
    while (cursor + 1 < lines.length) {
      const next = lines[cursor + 1] ?? '';
      if (next.trim().length === 0) {
        if (paragraph.length > 0) break;
        cursor += 1;
        continue;
      }
      if (next.startsWith('**') || next.startsWith('#') || next.startsWith('>')) break;
      paragraph.push(next.trim());
      cursor += 1;
    }

    const section = findSection(sectionTitles, chapter);
    entries.push({
      id,
      chapter,
      section: section.number,
      sectionTitle: section.title,
      title,
      text: paragraph.join(' ').replace(/\s+/g, ' ').trim(),
    });

    index = cursor;
  }

  return { entries };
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

/** The number of test cases the workspace holds. */
export function countTests(root: string): number {
  let total = 0;
  for (const file of collectFiles(join(root, 'packages'), '.test.ts')) {
    const source = readFileSync(file, 'utf8');
    total += (source.match(/^\s*(?:it|test)\s*\(/gm) ?? []).length;
  }
  return total;
}

/** The number of test files the workspace holds. */
export function countTestFiles(root: string): number {
  return collectFiles(join(root, 'packages'), '.test.ts').length;
}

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
