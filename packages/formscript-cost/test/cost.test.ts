import { describe, expect, it } from 'vitest';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import type { Document, Expression, Statement } from '@formscript/ast';
import { CORE_2026_1_BUDGET, UNBOUNDED, costOf, costNumber } from '../src/index.js';

function parseOk(source: string): Document {
  const lexed = tokenize(source);
  expect(lexed.diagnostics.map((entry) => entry.code)).toEqual([]);
  const result = parse(lexed.tokens);
  expect(result.diagnostics.map((entry) => entry.code)).toEqual([]);
  if (result.document === null) throw new Error('expected a document');
  return result.document;
}

function expressionOf(source: string): Expression {
  const document = parseOk(source);
  const statement = document.form.body.statements[0];
  if (!statement) throw new Error('expected a statement');
  if (statement.kind === 'attribute') return statement.value;
  if (statement.kind === 'block') {
    const inner = statement.body.statements.find(
      (entry): entry is Extract<Statement, { kind: 'attribute' }> =>
        entry.kind === 'attribute' && entry.name === 'value',
    );
    if (inner) return inner.value;
  }
  throw new Error('expected a value attribute');
}

describe('the static cost (Spec-6.45)', () => {
  it('charges nothing for a literal', () => {
    expect(costOf(expressionOf('form a version = "2.0" { field x { type = number, value = 1 } }'), UNBOUNDED)).toEqual({
      kind: 'finite',
      cost: 0,
    });
  });

  it('charges one for a reference', () => {
    expect(
      costOf(expressionOf('form a version = "2.0" { field x { type = number, value = y } }'), UNBOUNDED),
    ).toEqual({ kind: 'finite', cost: 1 });
  });

  it('charges one plus the operands for a binary operator', () => {
    expect(
      costOf(
        expressionOf('form a version = "2.0" { field x { type = number, value = y + z } }'),
        UNBOUNDED,
      ),
    ).toEqual({ kind: 'finite', cost: 3 });
  });

  it('charges the argument count for a call', () => {
    expect(
      costOf(
        expressionOf('form a version = "2.0" { field x { type = number, value = count(list) } }'),
        UNBOUNDED,
      ),
    ).toEqual({ kind: 'finite', cost: 2 });
  });

  it('multiplies a comprehension by the collection size', () => {
    const expression = expressionOf(
      'form a version = "2.0" { field x { type = array, value = map(i in list, i + 1) } }',
    );
    const breakdown = costOf(expression, { maxIterations: () => 10 });
    expect(breakdown).toEqual({ kind: 'finite', cost: 20 });
  });

  it('reports an unbounded collection', () => {
    const expression = expressionOf(
      'form a version = "2.0" { field x { type = array, value = map(i in list, i + 1) } }',
    );
    const breakdown = costOf(expression, UNBOUNDED);
    expect(breakdown.kind).toBe('unbounded');
    expect(costNumber(breakdown)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('the budget of core-2026.1 (Spec-6.48, Spec-6.49)', () => {
  it('caps an expression at 100000', () => {
    expect(CORE_2026_1_BUDGET.maxExprCost).toBe(100_000);
  });

  it('caps a document at 1000000', () => {
    expect(CORE_2026_1_BUDGET.maxDocCost).toBe(1_000_000);
  });
});
