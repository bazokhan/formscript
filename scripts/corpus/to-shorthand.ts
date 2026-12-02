/**
 * Codemod: rewrite eligible long-form declarations to the §4.17 shorthand.
 *
 * The check that makes it safe is per file (FORM-50): the converted source is
 * re-parsed and its abstract syntax is compared to the original's, spans aside,
 * with text entries compared as one catalogue (Spec-4.65 merges the synthesised
 * entries into a single block at the top of the form body, so entry grouping and
 * position may change; keys and values may not). A file that does not compare
 * equal is left on disk exactly as it was and reported.
 *
 *   npx tsx scripts/corpus/to-shorthand.ts [--write] [paths...]
 *
 * Without --write the codemod reports what it would change and touches nothing.
 */

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import type {
  Block,
  BlockStatement,
  Document,
  TypeRef,
} from '@formscript/ast';

const FLAGS = new Set(['required', 'hidden', 'readonly', 'overridable', 'inline']);
const DATA_BEARING = new Set(['field', 'choice', 'group', 'repeat']);

interface Edit {
  /** 1-based lines, inclusive; an empty replacement deletes them. */
  readonly from: number;
  readonly to: number;
  readonly replacement: readonly string[];
}

interface Span {
  readonly start: { readonly line: number; readonly column: number };
  readonly end: { readonly line: number; readonly column: number };
}

function parseSource(source: string, file: string): Document {
  const lexed = tokenize(source, { file });
  if (lexed.diagnostics.length > 0) throw new Error(`lexer diagnostics in ${file}`);
  const parsed = parse(lexed.tokens, { file });
  if (!parsed.document || parsed.diagnostics.length > 0) {
    throw new Error(`parser diagnostics in ${file}: ${parsed.diagnostics.map((d) => d.code).join(', ')}`);
  }
  return parsed.document;
}

/** Deep equality after dropping spans, with every text entry lifted into one catalogue. */
function canonical(document: Document): unknown {
  const texts: Record<string, unknown> = {};
  const clean = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(clean).filter((entry) => entry !== undefined);
    if (value !== null && typeof value === 'object') {
      const record = value as Record<string, unknown>;
      if (record.kind === 'text') {
        for (const entry of record.entries as { key: string; value: unknown }[]) {
          texts[entry.key] = clean(entry.value);
        }
        return undefined;
      }
      const out: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(value)) {
        if (key === 'span') continue;
        const cleaned = clean(entry);
        if (cleaned !== undefined) out[key] = cleaned;
      }
      return out;
    }
    return value;
  };
  const statements = clean(document.form.body.statements);
  return { statements, texts: Object.keys(texts).sort().map((key) => [key, texts[key]]) };
}

/**
 * A statement is absorbable only when it is alone on its line. Spans run
 * half-open into the next statement, so the line itself is checked against the
 * shape the statement must have; the AST-stability check is the final guard.
 */
const TYPE_LINE = /^\s*type\s*=\s*(.+?)[,;]?\s*$/;
const FLAG_LINE = /^\s*(required|hidden|readonly|overridable|inline)\s*=\s*true[,;]?\s*$/;
const LABEL_LINE = /^\s*label\s*=\s*t\("(?:[^"\\]|\\.)*"\)[,;]?\s*$/;

function lineOf(lines: readonly string[], span: Span): string {
  return lines[span.start.line - 1]!;
}

/** The line of a block's closing brace: spans run into the next statement. */
function closeLine(lines: readonly string[], lastItemLine: number, fromLine: number): number {
  let line = Math.max(fromLine, lastItemLine);
  while (line < lines.length && !/^\s*\}[,;]?\s*$/.test(lines[line - 1]!)) line++;
  return line;
}

/** A text entry sits alone on its line as `"key": "value"` with an optional separator. */
function entryLine(lines: readonly string[], lineNumber: number): boolean {
  return /^\s*"(?:[^"\\]|\\.)*":\s*"(?:[^"\\]|\\.)*"[,;]?\s*$/.test(lines[lineNumber - 1]!);
}

/** `enum("a" = "a", "b" = "b")` compacts to `enum(a, b)` when every label is its key (Spec-4.66). */
function compactEnum(type: TypeRef, fallback: string): string {
  if (type.kind !== 'enum' || type.options.length === 0) return fallback;
  if (!type.options.every((option) => option.label === option.key && /^[A-Za-z_][A-Za-z0-9_]*$/.test(option.key))) {
    return fallback;
  }
  return `enum(${type.options.map((option) => option.key).join(', ')})`;
}

interface Absorbed {
  readonly typeText?: string;
  readonly flags: readonly string[];
  readonly label?: string;
  readonly labelKey?: string;
  readonly lines: readonly number[];
}

/**
 * The header items a block's body yields, in the expansion's order: the type,
 * then the flags, then the label. A body that reads in any other order, or
 * carries an ineligible value, keeps the block in long form.
 */
function absorb(
  block: BlockStatement,
  lines: readonly string[],
  dataPath: readonly string[],
  textCatalogue: ReadonlyMap<string, string>,
): Absorbed | null {
  if (!DATA_BEARING.has(block.blockKind)) return null;
  let typeText: string | undefined;
  const flags: string[] = [];
  let label: string | undefined;
  let labelKey: string | undefined;
  const absorbedLines: number[] = [];
  // The expansion writes the absorbed statements ahead of the rest of the body,
  // so only a prefix of the body may be absorbed: the first statement that does
  // not fit the header, in the header's order, ends the absorption.
  let stage: 'type' | 'flags' | 'label' = 'type';
  for (const statement of block.body.statements) {
    if (statement.kind === 'type-attribute' && stage === 'type') {
      const match = lineOf(lines, statement.span).match(TYPE_LINE);
      // A type that continues on the next line leaves its brackets unbalanced.
      const balanced = (text: string): boolean => {
        const count = (char: string): number => text.split(char).length - 1;
        return count('(') === count(')') && count('{') === count('}');
      };
      if (!match || !balanced(match[1]!)) break;
      typeText = compactEnum(statement.type, match[1]!);
      absorbedLines.push(statement.span.start.line);
      stage = 'flags';
      continue;
    }
    if (statement.kind === 'attribute' && FLAGS.has(statement.name) && stage !== 'label') {
      const value = statement.value;
      if (value.kind !== 'literal' || value.literalKind !== 'boolean' || value.raw !== 'true') break;
      if (!FLAG_LINE.test(lineOf(lines, statement.span))) break;
      flags.push(statement.name);
      absorbedLines.push(statement.span.start.line);
      stage = 'flags';
      continue;
    }
    if (statement.kind === 'attribute' && statement.name === 'label' && stage !== 'label') {
      const value = statement.value;
      if (value.kind !== 'call' || value.callee.kind !== 'identifier' || value.callee.name !== 't') break;
      if (value.args.length !== 1 || value.args[0]!.kind !== 'literal') break;
      const key = (value.args[0] as { value?: unknown }).value;
      if (typeof key !== 'string' || key !== [...dataPath, block.name].join('.')) break;
      const text = textCatalogue.get(key);
      if (text === undefined || !LABEL_LINE.test(lineOf(lines, statement.span))) break;
      label = text;
      labelKey = key;
      absorbedLines.push(statement.span.start.line);
      stage = 'label';
      continue;
    }
    break;
  }
  if (absorbedLines.length === 0) return null;
  return { typeText, flags, label, labelKey, lines: absorbedLines };
}

function convert(source: string, file: string): { text: string; changed: boolean } {
  const document = parseSource(source, file);
  const lines = source.split('\n');
  const edits: Edit[] = [];
  const absorbedKeys = new Set<string>();

  // The text catalogue: default-only entries, each alone on its line.
  const textCatalogue = new Map<string, string>();
  for (const statement of document.form.body.statements) {
    if (statement.kind !== 'text') continue;
    for (const entry of statement.entries) {
      if (typeof entry.value === 'string' && entryLine(lines, entry.span.start.line)) {
        textCatalogue.set(entry.key, entry.value);
      }
    }
  }

  const walk = (block: Block, dataPath: readonly string[]): void => {
    for (const statement of block.statements) {
      if (statement.kind !== 'block') continue;
      const path = DATA_BEARING.has(statement.blockKind) ? [...dataPath, statement.name] : dataPath;
      const headerLine = lines[statement.span.start.line - 1]!;
      const header = headerLine.match(
        /^(\s*)(field|choice|group|repeat|section|page|state)\s+("(?:[^"\\]|\\.)*"|[A-Za-z_][A-Za-z0-9_]*)\s*\{\s*$/,
      );
      if (header) {
        const absorbed = absorb(statement, lines, dataPath, textCatalogue);
        if (absorbed) {
          const parts = [`${header[1]}${statement.blockKind} ${header[3]}`];
          if (absorbed.typeText) parts.push(`: ${absorbed.typeText}`);
          for (const flag of absorbed.flags) parts.push(` ${flag}`);
          if (absorbed.label !== undefined) parts.push(` ${JSON.stringify(absorbed.label)}`);
          const absorbedSet = new Set(absorbed.lines);
          const remaining = statement.body.statements.filter((inner) => !absorbedSet.has(inner.span.start.line));
          if (remaining.length === 0) {
            const lastInner = statement.body.statements[statement.body.statements.length - 1];
            edits.push({ from: statement.span.start.line, to: closeLine(lines, lastInner ? lastInner.span.start.line : statement.span.start.line, statement.span.start.line), replacement: [parts.join('')] });
          } else {
            edits.push({ from: statement.span.start.line, to: statement.span.start.line, replacement: [`${parts.join('')} {`] });
            for (const line of absorbed.lines) edits.push({ from: line, to: line, replacement: [] });
          }
          if (absorbed.labelKey) absorbedKeys.add(absorbed.labelKey);
        }
      }
      walk(statement.body, path);
    }
  };
  walk(document.form.body, []);

  // The text entries the labels absorbed leave the written catalogue; a text
  // block that loses every entry goes away whole.
  for (const statement of document.form.body.statements) {
    if (statement.kind !== 'text') continue;
    const removed = statement.entries.filter((entry) => absorbedKeys.has(entry.key));
    if (removed.length === 0) continue;
    if (removed.length === statement.entries.length) {
      const lastEntry = statement.entries[statement.entries.length - 1];
      edits.push({ from: statement.span.start.line, to: closeLine(lines, lastEntry ? lastEntry.span.start.line : statement.span.start.line, statement.span.start.line), replacement: [] });
    } else {
      for (const entry of removed) edits.push({ from: entry.span.start.line, to: entry.span.start.line, replacement: [] });
    }
  }

  if (edits.length === 0) return { text: source, changed: false };

  const ordered = [...edits].sort((a, b) => a.from - b.from);
  for (let i = 1; i < ordered.length; i++) {
    if (ordered[i]!.from <= ordered[i - 1]!.to) throw new Error(`overlapping edits in ${file}`);
  }
  const out: string[] = [];
  let line = 1;
  for (const edit of ordered) {
    while (line < edit.from) out.push(lines[line++ - 1]!);
    out.push(...edit.replacement);
    line = edit.to + 1;
  }
  while (line <= lines.length) out.push(lines[line++ - 1]!);
  return { text: out.join('\n'), changed: true };
}

/** True when the converted source is the original's syntax, text catalogue aside. */
function stable(original: string, converted: string, file: string): boolean {
  try {
    return JSON.stringify(canonical(parseSource(original, file))) === JSON.stringify(canonical(parseSource(converted, file)));
  } catch {
    return false;
  }
}

const write = process.argv.includes('--write');
const roots = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const files =
  roots.length > 0
    ? roots
    : (() => {
        const base = join(process.cwd(), 'corpus', 'forms');
        const out: string[] = [];
        for (const dir of readdirSync(base)) {
          for (const name of readdirSync(join(base, dir))) {
            if (name.endsWith('.forms')) out.push(join(base, dir, name));
          }
        }
        return out;
      })();

let convertedFiles = 0;
let skippedFiles = 0;
let linesBefore = 0;
let linesAfter = 0;
let charsBefore = 0;
let charsAfter = 0;
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  let result: { text: string; changed: boolean };
  try {
    result = convert(source, file);
  } catch (error) {
    skippedFiles++;
    console.log(`SKIP (${(error as Error).message}): ${file}`);
    continue;
  }
  if (!result.changed) continue;
  if (!stable(source, result.text, file)) {
    skippedFiles++;
    console.log(`SKIP (AST differs): ${file}`);
    continue;
  }
  convertedFiles++;
  linesBefore += source.split('\n').length;
  linesAfter += result.text.split('\n').length;
  charsBefore += source.length;
  charsAfter += result.text.length;
  if (write) writeFileSync(file, result.text, 'utf8');
}

console.log(
  `${write ? 'converted' : 'would convert'} ${convertedFiles} files, skipped ${skippedFiles}, ` +
    `lines ${linesBefore} -> ${linesAfter}, chars ${charsBefore} -> ${charsAfter}`,
);
