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
  readonly expected: EvaluationExpectation;
}

export interface ConformanceSuite {
  readonly mustParse: readonly MustParseCase[];
  readonly mustReject: readonly MustRejectCase[];
  readonly mustCompile: readonly MustParseCase[];
  readonly evaluation: readonly EvaluationCase[];
  /** The §17.2 flagship document. */
  readonly flagship: string | null;
}

const FORMS_BLOCK = /```forms\r?\n([\s\S]*?)```/;

function sectionBody(markdown: string, heading: string): string | null {
  const index = markdown.indexOf(heading);
  if (index === -1) return null;
  const start = index + heading.length;
  const next = markdown.indexOf('\n## ', start);
  return next === -1 ? markdown.slice(start) : markdown.slice(start, next);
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
export function parseRejectTable(body: string): MustRejectCase[] {
  const cases: MustRejectCase[] = [];

  for (const line of body.split(/\r?\n/)) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|');
    if (cells.length < 4) continue;

    const rawInput = cells[1]?.trim() ?? '';
    const rawCode = (cells[cells.length - 2] ?? '').trim();
    if (!rawInput.startsWith('`')) continue;

    const closing = rawInput.indexOf('`', 1);
    if (closing === -1) continue;

    const input = rawInput.slice(1, closing);
    const note = rawInput.slice(closing + 1).trim();
    const code = rawCode.replace(/`/g, '');
    if (!/^E-[A-Z]+-\d+$/.test(code)) continue;

    cases.push(note.length > 0 ? { input, code, note } : { input, code });
  }

  return cases;
}

const ERROR_CODE = /`([EW]-[A-Z]+-\d+)`/;
const BACKTICKED = /`([^`]*)`/;
const ARITHMETIC_TYPE = /\((integer|number) arithmetic\)/;

/** Reads the §18.3 table rows. */
export function parseEvaluationTable(body: string): EvaluationCase[] {
  const cases: EvaluationCase[] = [];

  for (const line of body.split(/\r?\n/)) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|');
    if (cells.length < 4) continue;

    const expressionCell = cells[1]?.trim() ?? '';
    const expectedCell = cells[2]?.trim() ?? '';
    if (!expressionCell.startsWith('`')) continue;

    const expressionEnd = expressionCell.indexOf('`', 1);
    if (expressionEnd === -1) continue;

    const expression = expressionCell.slice(1, expressionEnd);
    const qualifier = expressionCell.slice(expressionEnd + 1).trim();

    let bindings: EvaluationBinding[] = [];
    let emptyCollection = false;

    if (qualifier.startsWith('with `')) {
      const closing = qualifier.indexOf('`', 6);
      const inner = closing === -1 ? '' : qualifier.slice(6, closing);
      const [name, value] = inner.split('=').map((part) => part.trim());
      if (name !== undefined && value !== undefined && name.length > 0) {
        bindings = [{ name, value }];
      }
    } else if (qualifier === 'on empty') {
      emptyCollection = true;
    }

    cases.push({ expression, bindings, emptyCollection, expected: expectationOf(expectedCell) });
  }

  return cases;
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

export function extractSuite(markdown: string): ConformanceSuite {
  const parseBody = sectionBody(markdown, '### 18.1 Must parse') ?? '';
  const rejectBody = sectionBody(markdown, '### 18.2 Must reject') ?? '';
  const compileBody = sectionBody(markdown, '### 18.4 Must compile') ?? '';
  const evaluationBody = sectionBody(markdown, '### 18.3 Evaluation semantics') ?? '';
  const flagshipBody = sectionBody(markdown, '### 17.2 A loan application') ?? '';

  const parseBlock = FORMS_BLOCK.exec(parseBody)?.[1] ?? '';
  const compileBlock = FORMS_BLOCK.exec(compileBody)?.[1] ?? '';
  const flagshipBlock = FORMS_BLOCK.exec(flagshipBody)?.[1] ?? null;

  return {
    mustParse: splitDocuments(parseBlock).map((source) => ({ source })),
    mustReject: parseRejectTable(rejectBody),
    mustCompile: splitDocuments(compileBlock).map((source) => ({ source })),
    evaluation: parseEvaluationTable(evaluationBody),
    flagship: flagshipBlock,
  };
}

export function readSuite(path: string): ConformanceSuite {
  return extractSuite(readFileSync(path, 'utf8'));
}
