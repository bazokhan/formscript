/**
 * Extraction of the conformance suite from the specification.
 *
 * The fixtures of §18 live in the specification itself, so they are read from
 * there rather than copied. A copy would drift.
 */
import { readFileSync } from 'node:fs';

export interface MustParseCase {
  readonly source: string;
}

export interface MustRejectCase {
  readonly input: string;
  readonly code: string;
  readonly note?: string;
}

/** A name bound to an absence, as the §18.3 rows declare them. */
export interface EvaluationBinding {
  readonly name: string;
  /** `null` or `inapplicable`. */
  readonly value: string;
}

export type EvaluationExpectation =
  /** The document must be rejected with this code. */
  | { readonly kind: 'compile-error'; readonly code: string }
  /** The expression must evaluate to this literal. */
  | { readonly kind: 'value'; readonly literal: string; readonly resultType: string | null }
  /** The expression must evaluate to the error value. */
  | { readonly kind: 'error-value' }
  /** The row states a property other than a value; the runner checks the shape. */
  | { readonly kind: 'note'; readonly text: string };

export interface EvaluationCase {
  readonly expression: string;
  readonly bindings: readonly EvaluationBinding[];
  /** The row says "on empty": the indexed collection is empty. */
  readonly emptyCollection: boolean;
  /** The row says "at position N": the expression is evaluated for that element. */
  readonly position: number | null;
  readonly expected: EvaluationExpectation;
}

export interface ConformanceSuite {
  readonly mustParse: readonly MustParseCase[];
  readonly mustReject: readonly MustRejectCase[];
  readonly mustCompile: readonly MustParseCase[];
  readonly evaluation: readonly EvaluationCase[];
  /** The §17.2 flagship document. */
  readonly flagship: string | null;
  /** The §18.7 rows, each of which needs more than one document. */
  readonly multiDocument: readonly MultiDocumentCase[];
  /**
   * Rows the tables contain that the extractors could not read.
   *
   * A row that is silently dropped is worse than a failing row: the suite
   * would report the same count while testing less. The runner turns each
   * of these into a failure.
   */
  readonly unreadable: readonly UnreadableRow[];
}

/** What a §18.7 row expects of the documents it names. */
export type MultiDocumentExpectation =
  /** The output document has this key. */
  | { readonly kind: 'output-key'; readonly path: string }
  /** The output document is exactly this JSON. */
  | { readonly kind: 'output-document'; readonly json: string }
  /** The document is rejected with this code. */
  | { readonly kind: 'rejected'; readonly code: string };

export interface MultiDocumentCase {
  /** The directory of the case, under the fixture root. */
  readonly name: string;
  readonly expectation: MultiDocumentExpectation;
}

export interface UnreadableRow {
  readonly section: string;
  readonly row: string;
}

const FORMS_BLOCK = /```forms\r?\n([\s\S]*?)```/;

/**
 * Splits a markdown table row into its cells.
 *
 * A pipe inside a code span is part of the cell, not a delimiter — the row
 * `value = 1 || 2` has four pipes in it and is still two cells.
 */
export function splitCells(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inCode = false;
  for (const character of line) {
    if (character === '`') inCode = !inCode;
    if (character === '|' && !inCode) {
      cells.push(current);
      current = '';
      continue;
    }
    current += character;
  }
  cells.push(current);
  return cells;
}

/**
 * The body of a section, up to the next heading of any level.
 *
 * Stopping only at `## ` would swallow every `### ` subsection that follows,
 * and a table from the next subsection would be read as this one's rows.
 */
export function sectionBody(markdown: string, heading: string): string | null {
  const index = markdown.indexOf(heading);
  if (index === -1) return null;
  const start = index + heading.length;
  const rest = markdown.slice(start);
  const next = /^#{1,6}\s/m.exec(rest);
  return next === null ? rest : rest.slice(0, next.index);
}

/** Splits a `forms` block into its documents. */
export function splitDocuments(block: string): string[] {
  const documents: string[] = [];
  let current: string[] = [];

  for (const line of block.split(/\r?\n/)) {
    if (/^form\s/.test(line) && current.length > 0) {
      documents.push(current.join('\n').trim());
      current = [line];
      continue;
    }
    current.push(line);
  }

  const last = current.join('\n').trim();
  if (last.length > 0) documents.push(last);
  return documents.filter((document) => document.length > 0);
}

/** Reads the §18.2 table rows. */
export function parseRejectTable(
  body: string,
): { readonly cases: readonly MustRejectCase[]; readonly unreadable: readonly string[] } {
  const cases: MustRejectCase[] = [];
  const unreadable: string[] = [];

  for (const line of body.split(/\r?\n/)) {
    if (!line.startsWith('|')) continue;
    const cells = splitCells(line);
    if (cells.length < 4) continue;

    const rawInput = cells[1]?.trim() ?? '';
    const rawCode = (cells[cells.length - 2] ?? '').trim();
    if (!rawInput.startsWith('`')) continue;

    const closing = rawInput.indexOf('`', 1);
    if (closing === -1) {
      unreadable.push(line);
      continue;
    }

    const input = rawInput.slice(1, closing);
    const note = rawInput.slice(closing + 1).trim();
    const code = rawCode.replace(/`/g, '');
    if (!/^E-[A-Z]+-\d+$/.test(code)) {
      unreadable.push(line);
      continue;
    }

    cases.push(note.length > 0 ? { input, code, note } : { input, code });
  }

  return { cases, unreadable };
}

const ERROR_CODE = /`([EW]-[A-Z]+-\d+)`/;
const BACKTICKED = /`([^`]*)`/;
const ARITHMETIC_TYPE = /\((integer|number) arithmetic\)/;

/** Reads the §18.3 table rows. */
export function parseEvaluationTable(
  body: string,
): { readonly cases: readonly EvaluationCase[]; readonly unreadable: readonly string[] } {
  const cases: EvaluationCase[] = [];
  const unreadable: string[] = [];

  for (const line of body.split(/\r?\n/)) {
    if (!line.startsWith('|')) continue;
    const cells = splitCells(line);
    if (cells.length < 4) continue;

    const expressionCell = cells[1]?.trim() ?? '';
    const expectedCell = cells[2]?.trim() ?? '';
    if (!expressionCell.startsWith('`')) continue;

    const expressionEnd = expressionCell.indexOf('`', 1);
    if (expressionEnd === -1) {
      unreadable.push(line);
      continue;
    }

    const expression = expressionCell.slice(1, expressionEnd);
    const qualifier = expressionCell.slice(expressionEnd + 1).trim();

    let bindings: EvaluationBinding[] = [];
    let emptyCollection = false;
    let position: number | null = null;

    if (qualifier.startsWith('with `')) {
      const closing = qualifier.indexOf('`', 6);
      const inner = closing === -1 ? '' : qualifier.slice(6, closing);
      const [name, value] = inner.split('=').map((part) => part.trim());
      if (name !== undefined && value !== undefined && name.length > 0) {
        bindings = [{ name, value }];
      }
    } else if (qualifier === 'on empty') {
      emptyCollection = true;
    } else if (qualifier.startsWith('at position `')) {
      const closing = qualifier.indexOf('`', 13);
      const inner = closing === -1 ? '' : qualifier.slice(13, closing);
      const parsed = Number.parseInt(inner, 10);
      if (closing === -1 || !Number.isInteger(parsed) || parsed < 1) {
        unreadable.push(line);
        continue;
      }
      position = parsed;
    } else if (qualifier === 'outside a repeat') {
      position = null;
    } else if (qualifier.length > 0) {
      // A qualifier the reader does not understand would silently change what
      // the row tests, so the row fails instead.
      unreadable.push(line);
      continue;
    }

    cases.push({ expression, bindings, emptyCollection, position, expected: expectationOf(expectedCell) });
  }

  return { cases, unreadable };
}

/** Classifies the expected cell of a §18.3 row. */
function expectationOf(cell: string): EvaluationExpectation {
  if (cell.startsWith('error value')) return { kind: 'error-value' };

  const code = ERROR_CODE.exec(cell);
  if (code?.[1] !== undefined) return { kind: 'compile-error', code: code[1] };

  const literal = BACKTICKED.exec(cell);
  if (literal?.[1] !== undefined) {
    const type = ARITHMETIC_TYPE.exec(cell);
    return { kind: 'value', literal: literal[1], resultType: type?.[1] ?? null };
  }

  return { kind: 'note', text: cell };
}

/** Reads the §18.7 table rows. */
export function parseMultiDocumentTable(
  body: string,
): { readonly cases: readonly MultiDocumentCase[]; readonly unreadable: readonly string[] } {
  const cases: MultiDocumentCase[] = [];
  const unreadable: string[] = [];

  for (const line of body.split(/\r?\n/)) {
    if (!line.startsWith('|')) continue;
    const cells = splitCells(line);
    if (cells.length < 3) continue;

    const nameCell = cells[1]?.trim() ?? '';
    const expectedCell = cells[2]?.trim() ?? '';
    if (!nameCell.startsWith('`')) continue;

    const closing = nameCell.indexOf('`', 1);
    if (closing === -1) {
      unreadable.push(line);
      continue;
    }

    const expectation = multiDocumentExpectation(expectedCell);
    if (expectation === null) {
      unreadable.push(line);
      continue;
    }

    cases.push({ name: nameCell.slice(1, closing), expectation });
  }

  return { cases, unreadable };
}

/** Classifies the expected cell of a §18.7 row. */
function multiDocumentExpectation(cell: string): MultiDocumentExpectation | null {
  const rejected = /^rejected with `([EW]-[A-Z]+-\d+)`/.exec(cell);
  if (rejected?.[1] !== undefined) return { kind: 'rejected', code: rejected[1] };

  const key = /^output key `([^`]+)`/.exec(cell);
  if (key?.[1] !== undefined) return { kind: 'output-key', path: key[1] };

  const document = /^output document is `(.+)`$/.exec(cell);
  if (document?.[1] !== undefined) return { kind: 'output-document', json: document[1] };

  return null;
}

export function extractSuite(markdown: string): ConformanceSuite {
  const parseBody = sectionBody(markdown, '### 18.1 Must parse') ?? '';
  const rejectBody = sectionBody(markdown, '### 18.2 Must reject') ?? '';
  const compileBody = sectionBody(markdown, '### 18.4 Must compile') ?? '';
  const evaluationBody = sectionBody(markdown, '### 18.3 Evaluation semantics') ?? '';
  const multiBody = sectionBody(markdown, '### 18.7 Multi-document cases') ?? '';
  const flagshipBody = sectionBody(markdown, '### 17.2 A loan application') ?? '';

  const parseBlock = FORMS_BLOCK.exec(parseBody)?.[1] ?? '';
  const compileBlock = FORMS_BLOCK.exec(compileBody)?.[1] ?? '';
  const flagshipBlock = FORMS_BLOCK.exec(flagshipBody)?.[1] ?? null;

  const reject = parseRejectTable(rejectBody);
  const evaluation = parseEvaluationTable(evaluationBody);
  const multiDocument = parseMultiDocumentTable(multiBody);

  const unreadable: UnreadableRow[] = [
    ...reject.unreadable.map((row) => ({ section: '18.2', row })),
    ...evaluation.unreadable.map((row) => ({ section: '18.3', row })),
    ...multiDocument.unreadable.map((row) => ({ section: '18.7', row })),
  ];

  return {
    mustParse: splitDocuments(parseBlock).map((source) => ({ source })),
    mustReject: reject.cases,
    mustCompile: splitDocuments(compileBlock).map((source) => ({ source })),
    evaluation: evaluation.cases,
    flagship: flagshipBlock,
    multiDocument: multiDocument.cases,
    unreadable,
  };
}

export function readSuite(path: string): ConformanceSuite {
  return extractSuite(readFileSync(path, 'utf8'));
}
