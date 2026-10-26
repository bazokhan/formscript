/**
 * Parses the FormScript specification markdown into a structural model.
 * Line-oriented; the spec's markdown is regular enough that a full AST is unnecessary.
 */

export interface SpecStatement {
  id: string;
  chapter: number;
  seq: number;
  line: number;
  text: string;
  sectionId: string | null;
}

export interface SpecSection {
  id: string;
  chapter: number;
  sub: number | null;
  title: string;
  line: number;
  level: 2 | 3;
}

export interface SpecErrorCode {
  code: string;
  message: string;
  line: number;
  severity: 'error' | 'warning';
}

export interface GrammarProduction {
  name: string;
  line: number;
  text: string;
}

export interface SpecModel {
  sourcePath: string;
  lineCount: number;
  version: string;
  /** The revision the document is at: the newest entry of its revision history. */
  revision: number;
  sections: SpecSection[];
  statements: SpecStatement[];
  errorCodes: SpecErrorCode[];
  productions: GrammarProduction[];
  keywordLists: { sectionId: string; hard: string[]; soft: string[] }[];
  resolutionTableKeywords: string[];
  raw: string;
}

const HEADING_RE = /^#{2,3}\s+(\d+(?:\.\d+)?)\.?\s+(.*?)\s*$/;
const STATEMENT_DEF_RE = /^\*\*Spec-(\d+)\.(\d+[a-z]?)(?:\s*\([^)]*\))?\.?\*\*/;
const ERROR_CODE_DEF_RE = /^\|\s*`([EW]-[A-Z]+-\d{2})`\s*\|\s*([^|]*?)\s*\|/;
const VERSION_RE = /\*\*Version\s+(\d+\.\d+\.\d+[^*]*)\*\*/;

/**
 * The revision the document is at: the newest entry of its revision history.
 *
 * The history is the authority. Every change to the normative text is recorded
 * there, so the first entry under the heading is the revision the text is at.
 */
export function parseRevision(source: string): number {
  const start = source.indexOf('## Revision history');
  if (start < 0) return 0;
  const match = /^###\s+r(\d+)\b/m.exec(source.slice(start));
  return match?.[1] === undefined ? 0 : Number.parseInt(match[1], 10);
}

function parseSeq(raw: string): number {
  const numeric = Number.parseInt(raw, 10);
  return Number.isNaN(numeric) ? 0 : numeric;
}

/** Collects fenced code blocks tagged with `lang`, with their starting line. */
function fencedBlocks(source: string): { lang: string; body: string; line: number }[] {
  const lines = source.split(/\r?\n/);
  const blocks: { lang: string; body: string; line: number }[] = [];
  let open: { lang: string; body: string[]; line: number } | null = null;

  lines.forEach((raw, index) => {
    const fence = /^```(\w*)\s*$/.exec(raw);
    if (fence) {
      if (open) {
        blocks.push({ lang: open.lang, body: open.body.join('\n'), line: open.line });
        open = null;
      } else {
        open = { lang: fence[1] ?? '', body: [], line: index + 1 };
      }
      return;
    }
    if (open) open.body.push(raw);
  });

  return blocks;
}

/**
 * Removes EBNF terminals (double-quoted literals) from a production body.
 * A scanner is required: a regex cannot distinguish `"\""` (an escaped quote inside
 * a terminal) from the end of that terminal, and a greedy match swallows the
 * non-terminals in between.
 */
export function stripTerminals(text: string): string {
  let out = '';
  let index = 0;

  while (index < text.length) {
    if (text[index] === '"') {
      index += 1;
      while (index < text.length) {
        if (text[index] === '\\') {
          index += 2;
          continue;
        }
        if (text[index] === '"') {
          index += 1;
          break;
        }
        index += 1;
      }
      out += ' ';
      continue;
    }
    out += text[index] ?? '';
    index += 1;
  }

  return out;
}

/** Removes EBNF inline comments and `? prose ?` annotations. */
export function stripProse(text: string): string {
  return text
    .replace(/\(\*[\s\S]*?\*\)/g, ' ')
    .replace(/\?[^?]*\?/g, ' ');
}

function parseProductions(blocks: { lang: string; body: string; line: number }[]): GrammarProduction[] {
  const productions = new Map<string, GrammarProduction>();

  for (const block of blocks) {
    if (block.lang !== 'ebnf' && !block.body.includes('::=')) continue;
    const body = block.body.replace(/\(\*[\s\S]*?\*\)/g, '');
    const lines = body.split(/\r?\n/);
    let current: { name: string; text: string[]; line: number } | null = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? '';
      const def = /^(?:[→-]>\s*)?([a-z][a-zA-Z0-9_]*)\s*::=/.exec(line);
      if (def) {
        if (current) {
          productions.set(current.name, {
            name: current.name,
            line: current.line,
            text: current.text.join('\n').trim(),
          });
        }
        current = { name: def[1] ?? '', text: [line], line: block.line + i };
        continue;
      }
      if (current && line.trim() !== '') current.text.push(line);
    }

    if (current) {
      productions.set(current.name, {
        name: current.name,
        line: current.line,
        text: current.text.join('\n').trim(),
      });
    }
  }

  return [...productions.values()].sort((a, b) => a.line - b.line);
}

function parseKeywordLists(
  source: string,
  blocks: { lang: string; body: string; line: number }[],
): { sectionId: string; hard: string[]; soft: string[] }[] {
  const lines = source.split(/\r?\n/);
  const list: { sectionId: string; hard: string[]; soft: string[] }[] = [];

  const sectionAt = (line: number): string | null => {
    for (let i = line - 1; i >= 0; i--) {
      const heading = HEADING_RE.exec(lines[i] ?? '');
      if (heading) return heading[1] ?? null;
    }
    return null;
  };

  const bySection = new Map<string, string[][]>();
  for (const block of blocks) {
    if (block.lang !== 'text') continue;
    const sectionId = sectionAt(block.line);
    if (sectionId !== '3.5' && sectionId !== '20') continue;

    const tokens = block.body
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => /^[a-z_]+$/.test(t));
    if (tokens.length === 0) continue;

    const group = bySection.get(sectionId) ?? [];
    group.push(tokens);
    bySection.set(sectionId, group);
  }

  for (const [sectionId, groups] of bySection) {
    // §3.5 and §20 each show the hard list first, then the soft list.
    list.push({ sectionId, hard: groups[0] ?? [], soft: groups[1] ?? [] });
  }

  return list;
}

function parseResolutionTable(source: string): string[] {
  const lines = source.split(/\r?\n/);
  const keywords = new Set<string>();

  let inTable = false;
  for (const line of lines) {
    if (/^\| Keyword \|/.test(line)) {
      inTable = true;
      continue;
    }
    if (!inTable) continue;
    if (!line.startsWith('|')) {
      if (line.trim() === '') continue;
      inTable = false;
      continue;
    }
    const cell = /^\|\s*`([a-z_]+)`\s*\|/.exec(line);
    if (cell?.[1]) keywords.add(cell[1]);
  }

  return [...keywords].sort();
}

export function parseSpec(source: string, sourcePath = '<memory>'): SpecModel {
  const lines = source.split(/\r?\n/);
  const sections: SpecSection[] = [];
  const statements: SpecStatement[] = [];
  const errorCodes: SpecErrorCode[] = [];

  let currentSection: SpecSection | null = null;

  lines.forEach((raw, index) => {
    const lineNo = index + 1;

    const heading = HEADING_RE.exec(raw);
    if (heading) {
      const id = heading[1] ?? '';
      const dot = id.indexOf('.');
      currentSection = {
        id,
        chapter: Number.parseInt(dot === -1 ? id : id.slice(0, dot), 10),
        sub: dot === -1 ? null : Number.parseInt(id.slice(dot + 1), 10),
        title: heading[2] ?? '',
        line: lineNo,
        level: raw.startsWith('###') ? 3 : 2,
      };
      sections.push(currentSection);
      return;
    }

    const def = STATEMENT_DEF_RE.exec(raw);
    if (def) {
      const chapter = Number.parseInt(def[1] ?? '0', 10);
      const seq = parseSeq(def[2] ?? '0');
      statements.push({
        id: `Spec-${chapter}.${def[2]}`,
        chapter,
        seq,
        line: lineNo,
        text: raw.trim(),
        sectionId: currentSection?.id ?? null,
      });
    }

    const codeDef = ERROR_CODE_DEF_RE.exec(raw);
    if (codeDef?.[1]) {
      errorCodes.push({
        code: codeDef[1],
        message: codeDef[2] ?? '',
        line: lineNo,
        severity: codeDef[1].startsWith('W-') ? 'warning' : 'error',
      });
    }
  });

  const blocks = fencedBlocks(source);

  return {
    sourcePath,
    lineCount: lines.length,
    version: VERSION_RE.exec(source)?.[1]?.trim() ?? 'unknown',
    revision: parseRevision(source),
    sections,
    statements,
    errorCodes,
    productions: parseProductions(blocks),
    keywordLists: parseKeywordLists(source, blocks),
    resolutionTableKeywords: parseResolutionTable(source),
    raw: source,
  };
}
