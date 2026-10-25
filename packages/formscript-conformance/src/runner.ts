import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { analyze } from '@formscript/analyzer';
import type { Diagnostic } from '@formscript/errors';
import type {
  ConformanceSuite,
  EvaluationCase,
  MultiDocumentCase,
  MustParseCase,
  MustRejectCase,
} from './spec.js';
import { runEvaluationCase, isPrimaryDiagnostic } from './evaluation.js';
import { FLAGSHIP_ABSENT_KEYS, FLAGSHIP_OUTPUT, flattenOutput, runFlagship } from './flagship.js';
import { runMultiDocumentCase } from './multi.js';

export interface ConformanceFailure {
  readonly section: string;
  readonly case: string;
  readonly expected: string;
  readonly actual: readonly string[];
}

export interface ConformanceReport {
  readonly passed: number;
  readonly failed: number;
  readonly failures: readonly ConformanceFailure[];
  readonly totals: Readonly<Record<string, { readonly passed: number; readonly failed: number }>>;
}

/** The lexical and syntactic diagnostics only — what §18.1 constrains. */
export function parseDiagnostics(source: string, file?: string): readonly Diagnostic[] {
  const lexed = tokenize(source, file ? { file } : {});
  if (lexed.diagnostics.length > 0) return lexed.diagnostics;

  const parsed = parse(lexed.tokens, file ? { file } : {});
  return parsed.diagnostics;
}

/** Every diagnostic a document produces, across all four stages. */
export function diagnose(source: string, file?: string): readonly Diagnostic[] {
  const lexed = tokenize(source, file ? { file } : {});
  if (lexed.diagnostics.length > 0) return lexed.diagnostics;

  const parsed = parse(lexed.tokens, file ? { file } : {});
  if (parsed.diagnostics.length > 0) return parsed.diagnostics;
  if (parsed.document === null) return [];

  return analyze(parsed.document, file ? { file } : {}).diagnostics;
}

/**
 * The stage-filtered set: the errors of the earliest non-empty stage, plus
 * every warning (Spec-2.5).
 */
export function reportedDiagnostics(source: string, file?: string): readonly Diagnostic[] {
  const lexed = tokenize(source, file ? { file } : {});
  if (lexed.diagnostics.length > 0) return lexed.diagnostics;

  const parsed = parse(lexed.tokens, file ? { file } : {});
  if (parsed.diagnostics.length > 0) return parsed.diagnostics;
  if (parsed.document === null) return [];

  return analyze(parsed.document, file ? { file } : {}).reported;
}

/**
 * The §18.2 rows are single-statement fragments (Spec-18.2). A row that is
 * already a document is used as written; an expression is wrapped in one.
 */
export function asDocument(fragment: string): string {
  const trimmed = fragment.trim();
  if (/^(form|namespace|include|import)\b/.test(trimmed)) return trimmed;
  return `form a version = "1.0" { field x { type = any, value = ${trimmed} } }`;
}

function runMustParse(
  section: string,
  cases: readonly MustParseCase[],
  failures: ConformanceFailure[],
): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;

  for (const testCase of cases) {
    const diagnostics = parseDiagnostics(testCase.source);
    if (diagnostics.length === 0) {
      passed += 1;
      continue;
    }
    failed += 1;
    failures.push({
      section,
      case: testCase.source,
      expected: 'no lexical or syntactic error',
      actual: diagnostics.map((entry) => entry.code),
    });
  }

  return { passed, failed };
}

/**
 * Spec-18.2/Spec-18.3: the stated code must be the first error reported for the row, not merely one of them.
 * "First" means the first diagnostic of the stage-filtered list, whose earliest-stage errors precede the warnings.
 */
export { isPrimaryDiagnostic };

/** Runs the §18.2 rows; the stated code must be the first error reported (Spec-18.2), in the document order of Spec-2.5. */
export function runMustReject(
  cases: readonly MustRejectCase[],
  failures: ConformanceFailure[],
): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;

  for (const testCase of cases) {
    const document = asDocument(testCase.input);
    const diagnostics = reportedDiagnostics(document);
    const codes = diagnostics.map((entry) => entry.code);
    if (isPrimaryDiagnostic(diagnostics, testCase.code)) {
      passed += 1;
      continue;
    }
    failed += 1;
    failures.push({
      section: '18.2',
      case: testCase.input,
      expected: testCase.code,
      actual: codes,
    });
  }

  return { passed, failed };
}

/** Runs the §18.3 evaluation-semantics rows. */
function runEvaluation(
  cases: readonly EvaluationCase[],
  failures: ConformanceFailure[],
): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;

  for (const testCase of cases) {
    const outcome = runEvaluationCase(testCase);
    if (outcome.passed) {
      passed += 1;
      continue;
    }
    failed += 1;
    failures.push({
      section: '18.3',
      case: testCase.expression,
      expected: outcome.expected,
      actual: [outcome.actual],
    });
  }

  return { passed, failed };
}

/** Runs the §18.5 flagship document. */
function runFlagshipCase(source: string | null, failures: ConformanceFailure[]): { passed: number; failed: number } {
  if (source === null) {
    failures.push({
      section: '18.5',
      case: '§17.2',
      expected: 'the flagship document',
      actual: ['not found in the specification'],
    });
    return { passed: 0, failed: 1 };
  }

  const outcome = runFlagship(source);
  if (!outcome.parsed) {
    failures.push({
      section: '18.5',
      case: '§17.2',
      expected: 'a parsed document',
      actual: outcome.analysisErrors.map((entry) => entry.code),
    });
    return { passed: 0, failed: 1 };
  }
  if (outcome.analysisErrors.length > 0) {
    failures.push({
      section: '18.5',
      case: '§17.2',
      expected: 'no semantic error',
      actual: outcome.analysisErrors.map((entry) => entry.code),
    });
    return { passed: 0, failed: 1 };
  }
  if (outcome.output === null) {
    failures.push({
      section: '18.5',
      case: '§17.2',
      expected: 'an output document',
      actual: ['none'],
    });
    return { passed: 0, failed: 1 };
  }

  const flat = flattenOutput(outcome.output);
  const problems: string[] = [];

  for (const [key, expected] of Object.entries(FLAGSHIP_OUTPUT)) {
    if (!Object.prototype.hasOwnProperty.call(flat, key)) {
      problems.push(`${key} is missing`);
      continue;
    }
    if (!sameOutputValue(flat[key], expected)) {
      problems.push(`${key} is ${JSON.stringify(flat[key])}, expected ${JSON.stringify(expected)}`);
    }
  }

  for (const key of FLAGSHIP_ABSENT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(flat, key)) {
      problems.push(`${key} must be absent`);
    }
  }

  const extra = Object.keys(flat).filter((key) => !(key in FLAGSHIP_OUTPUT) && !FLAGSHIP_ABSENT_KEYS.includes(key));
  if (extra.length > 0) problems.push(`unexpected keys: ${extra.join(', ')}`);

  if (problems.length > 0) {
    failures.push({
      section: '18.5',
      case: '§17.2',
      expected: 'the output document of §18.1',
      actual: problems,
    });
    return { passed: 0, failed: 1 };
  }

  return { passed: 1, failed: 0 };
}

/** Compares an output value with its expected form, allowing a number for a decimal text. */
function sameOutputValue(actual: unknown, expected: unknown): boolean {
  if (actual === expected) return true;
  if (typeof actual === 'number' && typeof expected === 'string') return String(actual) === expected;
  if (typeof actual === 'string' && typeof expected === 'number') return actual === String(expected);
  if (Array.isArray(actual) && Array.isArray(expected)) {
    return actual.length === expected.length && actual.every((item, index) => sameOutputValue(item, expected[index]));
  }
  return false;
}

/**
 * A row the extractor could not read is a failure, not a row that quietly
 * does not exist.
 *
 * A silently dropped row would let the suite report the same count while
 * testing less than the specification states.
 */
function runUnreadable(
  rows: readonly { readonly section: string; readonly row: string }[],
  failures: ConformanceFailure[],
): { passed: number; failed: number } {
  let failed = 0;
  for (const row of rows) {
    failed += 1;
    failures.push({
      section: row.section,
      case: row.row,
      expected: 'a row the runner can execute',
      actual: ['the row could not be read'],
    });
  }
  return { passed: 0, failed };
}

/** Runs the §18.7 rows: each of them names a directory of documents. */
function runMultiDocument(
  cases: readonly MultiDocumentCase[],
  fixturesRoot: string | null,
  failures: ConformanceFailure[],
): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;

  for (const testCase of cases) {
    const outcome = runMultiDocumentCase(testCase, fixturesRoot);
    if (outcome.passed) {
      passed += 1;
      continue;
    }
    failed += 1;
    failures.push({
      section: '18.7',
      case: testCase.name,
      expected: outcome.expected,
      actual: outcome.actual,
    });
  }

  return { passed, failed };
}

/** Runs the suite of §18.1, §18.2, §18.3, §18.4, §18.5 and §18.7. */
export function runSuite(
  suite: ConformanceSuite,
  options: { readonly fixtures?: string | null } = {},
): ConformanceReport {
  const failures: ConformanceFailure[] = [];
  const totals: Record<string, { passed: number; failed: number }> = {};

  const unreadable = runUnreadable(suite.unreadable, failures);
  for (const row of suite.unreadable) {
    totals[row.section] = {
      passed: (totals[row.section]?.passed ?? 0) + 0,
      failed: (totals[row.section]?.failed ?? 0) + 1,
    };
  }

  const parse = runMustParse('18.1', suite.mustParse, failures);
  totals['18.1'] = parse;

  const reject = runMustReject(suite.mustReject, failures);
  totals['18.2'] = {
    passed: reject.passed,
    failed: reject.failed + (totals['18.2']?.failed ?? 0),
  };

  const evaluation = runEvaluation(suite.evaluation, failures);
  totals['18.3'] = {
    passed: evaluation.passed,
    failed: evaluation.failed + (totals['18.3']?.failed ?? 0),
  };

  const compile = runMustParse('18.4', suite.mustCompile, failures);
  totals['18.4'] = compile;

  const flagship = runFlagshipCase(suite.flagship, failures);
  totals['18.5'] = flagship;

  const multiDocument = runMultiDocument(suite.multiDocument, options.fixtures ?? null, failures);
  totals['18.7'] = multiDocument;

  const unreadableFailed = unreadable.failed;

  return {
    passed:
      parse.passed +
      reject.passed +
      evaluation.passed +
      compile.passed +
      flagship.passed +
      multiDocument.passed,
    failed:
      parse.failed +
      reject.failed +
      evaluation.failed +
      compile.failed +
      flagship.failed +
      multiDocument.failed +
      unreadableFailed,
    failures,
    totals,
  };
}
