/**
 * The §18.3 evaluation-semantics rows.
 *
 * Each row is an expression and what it must produce. A row is checked
 * against the same implementation the rest of the suite uses, so a row cannot
 * pass by agreeing with a copy of itself.
 */
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { analyze, inferType } from '@formscript/analyzer';
import { Evaluator, isError, strictEquals, toDisplayString } from '@formscript/evaluator';
import { Decimal } from '@formscript/decimal';
import { INAPPLICABLE, UNKNOWN } from '@formscript/types';
import type { Diagnostic } from '@formscript/errors';
import type { Expression, Statement } from '@formscript/ast';
import type { EvaluationCase } from './spec.js';

export interface EvaluationOutcome {
  readonly passed: boolean;
  readonly expected: string;
  readonly actual: string;
}

/** Wraps an expression so that it can be parsed as a document. */
function asDocument(expression: string): string {
  return `form a version = "1.0" { field probe { type = any, value = ${expression} } }`;
}

/** The expression of the probe field of a wrapped document. */
function probeExpression(source: string): { expression: Expression | null; error: string | null } {
  const lexed = tokenize(source);
  if (lexed.diagnostics.length > 0) {
    return { expression: null, error: lexed.diagnostics.map((entry) => entry.code).join(', ') };
  }
  const parsed = parse(lexed.tokens);
  if (parsed.diagnostics.length > 0) {
    return { expression: null, error: parsed.diagnostics.map((entry) => entry.code).join(', ') };
  }
  const document = parsed.document;
  if (document === null) return { expression: null, error: 'no document' };

  for (const statement of document.form.body.statements) {
    if (statement.kind !== 'block') continue;
    for (const inner of statement.body.statements as readonly Statement[]) {
      if (inner.kind === 'attribute' && inner.name === 'value') return { expression: inner.value, error: null };
    }
  }
  return { expression: null, error: 'no value attribute' };
}

/** The name of the collection an `index` expression reads. */
function indexedCollection(expression: Expression): string | null {
  if (expression.kind !== 'index') return null;
  const target = expression.target;
  return target.kind === 'identifier' ? target.name : null;
}

/** The value a §18.3 literal denotes. */
export function literalValue(literal: string): unknown {
  if (literal === 'true') return true;
  if (literal === 'false') return false;
  if (literal === 'null') return UNKNOWN;
  if (literal === 'inapplicable') return INAPPLICABLE;
  if (literal === '[]') return [];
  if (literal.startsWith('"') && literal.endsWith('"')) return literal.slice(1, -1);
  if (/^-?\d+(\.\d+)?$/.test(literal)) return Decimal.fromString(literal);
  return literal;
}

function bindingValue(value: string): unknown {
  if (value === 'null') return UNKNOWN;
  if (value === 'inapplicable') return INAPPLICABLE;
  return literalValue(value);
}

/**
 * Spec-18.2/Spec-18.3: the stated code must be the first error reported for
 * the row, not merely one of them.
 *
 * "First" means the first diagnostic of the stage-filtered list, whose
 * earliest-stage errors precede the warnings.
 */
export function isPrimaryDiagnostic(reported: readonly Diagnostic[], code: string): boolean {
  const first = reported.find((entry) => entry.severity === 'error');
  return first?.code === code;
}

/** Runs one §18.3 row. */
export function runEvaluationCase(testCase: EvaluationCase): EvaluationOutcome {
  const source = asDocument(testCase.expression);

  if (testCase.expected.kind === 'compile-error') {
    const lexed = tokenize(source);
    if (lexed.diagnostics.length > 0) {
      const codes: string[] = lexed.diagnostics.map((entry) => entry.code);
      return {
        passed: isPrimaryDiagnostic(lexed.diagnostics, testCase.expected.code),
        expected: testCase.expected.code,
        actual: codes.join(', ') || '(no diagnostics)',
      };
    }
    const parsed = parse(lexed.tokens);
    if (parsed.diagnostics.length > 0) {
      const codes: string[] = parsed.diagnostics.map((entry) => entry.code);
      return {
        passed: isPrimaryDiagnostic(parsed.diagnostics, testCase.expected.code),
        expected: testCase.expected.code,
        actual: codes.join(', ') || '(no diagnostics)',
      };
    }
    if (parsed.document === null) {
      return { passed: false, expected: testCase.expected.code, actual: '(no document)' };
    }
    const reported = analyze(parsed.document).reported;
    const codes: string[] = reported.map((entry) => entry.code);
    return {
      passed: isPrimaryDiagnostic(reported, testCase.expected.code),
      expected: testCase.expected.code,
      actual: codes.join(', ') || '(no diagnostics)',
    };
  }

  const probe = probeExpression(source);
  if (probe.expression === null) {
    return {
      passed: false,
      expected: describeExpectation(testCase),
      actual: probe.error ?? '(no expression)',
    };
  }

  const bindings = new Map(testCase.bindings.map((entry) => [entry.name, bindingValue(entry.value)]));
  let empty: string | null = null;
  if (testCase.emptyCollection) {
    empty = indexedCollection(probe.expression);
    if (empty !== null) bindings.set(empty, []);
  }

  const evaluator = new Evaluator({
    resolve: (path) => {
      const name = path[0];
      if (name === undefined) return null;
      return bindings.get(name) ?? null;
    },
    resolveNamespace: () => null,
    now: () => new Date(0),
    subject: () => null,
    locale: () => 'en',
    position: () => testCase.position,
  });

  const actual = evaluator.evaluate(probe.expression);

  if (testCase.expected.kind === 'error-value') {
    return {
      passed: isError(actual),
      expected: 'the error value',
      actual: isError(actual) ? 'the error value' : toDisplayString(actual),
    };
  }

  if (testCase.expected.kind === 'note') {
    // The row states a property of the parse, not a value.
    const ok =
      probe.expression.kind === 'binary' &&
      probe.expression.operator === '-' &&
      probe.expression.left.kind === 'identifier';
    return {
      passed: ok,
      expected: testCase.expected.text,
      actual: ok ? 'a subtraction' : `not a subtraction (${probe.expression.kind})`,
    };
  }

  const expectedValue = literalValue(testCase.expected.literal);
  const valueOk = strictEquals(actual, expectedValue);
  const actualText = toDisplayString(actual);
  if (!valueOk) {
    return {
      passed: false,
      expected: `${testCase.expected.literal} (${describeExpectation(testCase)})`,
      actual: actualText,
    };
  }

  if (testCase.expected.resultType !== null) {
    const resultType = inferType(probe.expression, { bindings: new Map(), resolve: () => null }).name;
    if (resultType !== testCase.expected.resultType) {
      return {
        passed: false,
        expected: `${testCase.expected.resultType} arithmetic`,
        actual: `${resultType} arithmetic`,
      };
    }
  }

  return { passed: true, expected: describeExpectation(testCase), actual: actualText };
}

function describeExpectation(testCase: EvaluationCase): string {
  if (testCase.expected.kind === 'value') return testCase.expected.literal;
  if (testCase.expected.kind === 'error-value') return 'the error value';
  if (testCase.expected.kind === 'compile-error') return testCase.expected.code;
  return testCase.expected.text;
}
