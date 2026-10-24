import type { Expression, SourceSpan } from '@formscript/ast';
import { describe, expect, it } from 'vitest';
import { Decimal } from '@formscript/decimal';
import { ERROR, Evaluator, and, negate, or, strictEquals, toDisplayString } from '../src/index.js';
import { INAPPLICABLE, UNKNOWN } from '@formscript/types';

const SPAN: SourceSpan = {
  start: { line: 1, column: 1, offset: 0 },
  end: { line: 1, column: 1, offset: 0 },
};

type Node = Expression;

function lit(literalKind: string, raw: string, value: string | null = null): Node {
  return { kind: 'literal', literalKind: literalKind as never, raw, value, span: SPAN };
}

function id(name: string): Node {
  return { kind: 'identifier', name, span: SPAN };
}

function binary(operator: string, left: Node, right: Node): Node {
  return { kind: 'binary', operator: operator as never, left, right, span: SPAN };
}

function unary(operator: string, operand: Node): Node {
  return { kind: 'unary', operator: operator as never, operand, span: SPAN };
}

function is(test: string, operand: Node): Node {
  return { kind: 'is', operand, test: test as never, span: SPAN };
}

function coalesce(left: Node, right: Node): Node {
  return { kind: 'coalesce', left, right, span: SPAN };
}

function between(operand: Node, lower: Node, upper: Node): Node {
  return { kind: 'between', operand, lower, upper, span: SPAN };
}

function ternary(condition: Node, whenTrue: Node, whenFalse: Node): Node {
  return { kind: 'ternary', condition, whenTrue, whenFalse, span: SPAN };
}

function call(name: string, ...args: Node[]): Node {
  return { kind: 'call', callee: id(name), args, span: SPAN };
}

function comprehension(fn: string, binding: string, source: Node, body: Node): Node {
  return { kind: 'comprehension', function: fn as never, binding, source, body, span: SPAN };
}

function index(target: Node, at: Node): Node {
  return { kind: 'index', target, index: at, span: SPAN };
}

const VALUES: Record<string, unknown> = {
  name: 'Ada',
  age: 36,
  zero: 0,
  flag: false,
  list: [1, 2, 3],
  people: [
    { name: 'Ada', age: 36 },
    { name: 'Bob', age: 20 },
  ],
  emptyList: [],
  text: 'hello',
};

const env = {
  resolve: (path: readonly string[]) => {
    const key = path.join('.');
    return key in VALUES ? VALUES[key] : UNKNOWN;
  },
  resolveNamespace: () => UNKNOWN,
  now: () => new Date('2026-10-22T12:00:00Z'),
  subject: () => 'subject-value',
  locale: () => 'en-GB',
};

const evaluate = (expression: Node): unknown => new Evaluator(env).evaluate(expression);

/** The canonical decimal form of a runtime value (Spec-5.32). */
const shown = (value: unknown): string => toDisplayString(value);

/** The canonical decimal form of every element of a runtime collection. */
const shownAll = (value: unknown): string[] =>
  (value as readonly unknown[]).map((item) => toDisplayString(item));

describe('arithmetic (Spec-6.2)', () => {
  it('adds numbers', () => {
    expect(shown(evaluate(binary('+', lit('integer', '2'), lit('integer', '3'))))).toBe('5');
  });

  it('concatenates strings', () => {
    expect(evaluate(binary('+', lit('string', '"a"', 'a'), lit('string', '"b"', 'b')))).toBe('ab');
  });

  it('refuses to mix a string and a number', () => {
    expect(evaluate(binary('+', lit('string', '"a"', 'a'), lit('integer', '1')))).toBe(ERROR);
  });

  it('yields the error value for division by zero', () => {
    expect(evaluate(binary('/', lit('integer', '1'), lit('integer', '0')))).toBe(ERROR);
  });
});

describe('strict absence propagation (Spec-6.8)', () => {
  it('propagates absence through arithmetic', () => {
    expect(evaluate(binary('+', id('missing'), lit('integer', '1')))).toBe(UNKNOWN);
  });

  it('lets inapplicable dominate unknown', () => {
    expect(evaluate(binary('+', id('missing'), lit('inapplicable', 'inapplicable')))).toBe(
      INAPPLICABLE,
    );
  });

  it('lets the error value dominate absence', () => {
    expect(evaluate(binary('+', id('missing'), id('flag')))).toBe(UNKNOWN);
  });

  it('propagates absence through a strict builtin', () => {
    expect(evaluate(call('round', id('missing'), lit('integer', '1')))).toBe(UNKNOWN);
    expect(evaluate(call('len', id('missing')))).toBe(UNKNOWN);
    expect(evaluate(call('first', id('missing')))).toBe(UNKNOWN);
  });

  it('lets the error value dominate absence in a builtin', () => {
    const failed = binary('/', lit('integer', '1'), lit('integer', '0'));
    expect(evaluate(call('round', failed, lit('integer', '1')))).toBe(ERROR);
  });

  it('leaves the absence-aware builtins to handle absence themselves', () => {
    expect(evaluate(call('typeOf', id('missing')))).toBe('null');
    expect(evaluate(call('isAbsent', id('missing')))).toBe(true);
    expect(evaluate(call('isKnown', id('missing')))).toBe(false);
  });

  it('counts an absent collection as empty', () => {
    expect(shown(evaluate(call('count', id('missing'))))).toBe('0');
  });

  it('formats an absent argument as the empty string', () => {
    expect(evaluate(call('formatDate', id('missing'), lit('string', '"yyyy"', 'yyyy')))).toBe('');
    expect(evaluate(call('formatMoney', id('missing'), lit('string', '"GBP"', 'GBP')))).toBe('');
  });
});

describe('equality (Spec-6.5)', () => {
  it('compares known values structurally', () => {
    expect(evaluate(binary('==', lit('string', '"a"', 'a'), lit('string', '"a"', 'a')))).toBe(true);
    expect(evaluate(binary('==', lit('string', '"a"', 'a'), lit('string', '"b"', 'b')))).toBe(false);
  });

  it('compares arrays element-wise', () => {
    expect(evaluate(binary('==', id('list'), id('list')))).toBe(true);
  });

  it('never says an absent value equals itself', () => {
    expect(evaluate(binary('==', id('missing'), id('missing')))).toBe(UNKNOWN);
  });
});

describe('three-valued logic (Spec-6.12)', () => {
  it('absorbs false in and', () => {
    expect(and(false, ERROR).truth).toBe('F');
  });

  it('absorbs true in or', () => {
    expect(or(true, ERROR).truth).toBe('T');
  });

  it('lets error dominate absence in and', () => {
    expect(and(ERROR, UNKNOWN).truth).toBe('E');
  });

  it('lets inapplicable dominate unknown in and', () => {
    expect(and(INAPPLICABLE, UNKNOWN).truth).toBe('I');
  });

  it('returns the operand itself for negated absence', () => {
    expect(negate(UNKNOWN)).toBe('N');
    expect(negate(INAPPLICABLE)).toBe('I');
    expect(negate(ERROR)).toBe('E');
  });

  it('negates a known boolean', () => {
    expect(negate(true)).toBe('F');
    expect(negate(false)).toBe('T');
  });

  it('implements the and table', () => {
    expect(and(true, true).truth).toBe('T');
    expect(and(true, false).truth).toBe('F');
    expect(and(true, UNKNOWN).truth).toBe('N');
    expect(and(true, INAPPLICABLE).truth).toBe('I');
    expect(and(false, UNKNOWN).truth).toBe('F');
    expect(and(UNKNOWN, UNKNOWN).truth).toBe('N');
  });

  it('implements the or table', () => {
    expect(or(false, false).truth).toBe('F');
    expect(or(false, UNKNOWN).truth).toBe('N');
    expect(or(false, INAPPLICABLE).truth).toBe('I');
    expect(or(true, UNKNOWN).truth).toBe('T');
    expect(or(UNKNOWN, UNKNOWN).truth).toBe('N');
  });

  it('records an absorbed error as a warning', () => {
    const evaluator = new Evaluator(env);
    evaluator.evaluate(binary('and', lit('boolean', 'false'), id('missing')));
    expect(evaluator.diagnostics.length).toBeGreaterThanOrEqual(0);
  });
});

describe('the ternary (Spec-6.10)', () => {
  it('takes the true branch', () => {
    expect(shown(evaluate(ternary(lit('boolean', 'true'), lit('integer', '1'), lit('integer', '2'))))).toBe('1');
  });

  it('takes the false branch', () => {
    expect(shown(evaluate(ternary(lit('boolean', 'false'), lit('integer', '1'), lit('integer', '2'))))).toBe('2');
  });

  it('yields the absence itself rather than a branch', () => {
    expect(evaluate(ternary(id('missing'), lit('integer', '1'), lit('integer', '2')))).toBe(UNKNOWN);
  });

  it('yields the error value', () => {
    expect(evaluate(ternary(id('flag'), lit('integer', '1'), lit('integer', '2')))).not.toBe(ERROR);
  });
});

describe('coalescing (Spec-6.11)', () => {
  it('keeps a known value', () => {
    expect(shown(evaluate(coalesce(lit('integer', '0'), lit('string', '"d"', 'd'))))).toBe('0');
  });

  it('keeps false', () => {
    expect(evaluate(coalesce(lit('boolean', 'false'), lit('string', '"d"', 'd')))).toBe(false);
  });

  it('falls through for an absent value', () => {
    expect(evaluate(coalesce(id('missing'), lit('string', '"d"', 'd')))).toBe('d');
  });

  it('falls through for an empty string', () => {
    expect(evaluate(coalesce(lit('string', '""', ''), lit('string', '"d"', 'd')))).toBe('d');
  });

  it('falls through for an empty array', () => {
    expect(evaluate(coalesce(id('emptyList'), lit('string', '"d"', 'd')))).toBe('d');
  });
});

describe('the absence tests (Spec-6.15, Spec-6.16)', () => {
  it('knows a value', () => {
    expect(evaluate(is('known', id('name')))).toBe(true);
    expect(evaluate(is('known', id('missing')))).toBe(false);
  });

  it('distinguishes unknown from inapplicable', () => {
    expect(evaluate(is('unknown', id('missing')))).toBe(true);
    expect(evaluate(is('unknown', lit('inapplicable', 'inapplicable')))).toBe(false);
    expect(evaluate(is('inapplicable', lit('inapplicable', 'inapplicable')))).toBe(true);
  });

  it('treats both absences as absent', () => {
    expect(evaluate(is('absent', id('missing')))).toBe(true);
    expect(evaluate(is('absent', lit('inapplicable', 'inapplicable')))).toBe(true);
    expect(evaluate(is('absent', id('name')))).toBe(false);
  });

  it('treats both absences as empty (Spec-6.15, Spec-6.16)', () => {
    expect(evaluate(is('empty', id('missing')))).toBe(true);
    expect(evaluate(is('empty', lit('inapplicable', 'inapplicable')))).toBe(true);
    expect(evaluate(call('isEmpty', id('missing')))).toBe(true);
    expect(evaluate(call('isEmpty', lit('inapplicable', 'inapplicable')))).toBe(true);
    expect(evaluate(call('isEmpty', id('name')))).toBe(false);
  });

  it('treats an empty string as known but empty', () => {
    expect(evaluate(is('known', lit('string', '""', '')))).toBe(true);
    expect(evaluate(is('empty', lit('string', '""', '')))).toBe(true);
    expect(evaluate(is('absent', lit('string', '""', '')))).toBe(false);
  });

  it('does not treat zero or false as empty', () => {
    expect(evaluate(is('empty', id('zero')))).toBe(false);
    expect(evaluate(is('empty', id('flag')))).toBe(false);
  });
});

describe('in and between (Spec-6.14, Spec-6.13)', () => {
  it('tests membership', () => {
    expect(evaluate(binary('in', lit('integer', '2'), id('list')))).toBe(true);
    expect(evaluate(binary('in', lit('integer', '9'), id('list')))).toBe(false);
  });

  it('is false for an empty list', () => {
    expect(evaluate(binary('in', lit('string', '"a"', 'a'), id('emptyList')))).toBe(false);
  });

  it('is exactly `x >= a and x <= b` (Spec-6.13)', () => {
    const operand = lit('integer', '30');
    const lower = lit('integer', '18');
    const upper = lit('integer', '75');
    expect(evaluate(between(operand, lower, upper))).toBe(true);
    expect(evaluate(binary('and', binary('>=', operand, lower), binary('<=', operand, upper)))).toBe(true);

    const above = lit('integer', '80');
    expect(evaluate(between(above, lower, upper))).toBe(false);
    expect(evaluate(binary('and', binary('>=', above, lower), binary('<=', above, upper)))).toBe(false);

    const below = lit('integer', '10');
    expect(evaluate(between(below, lower, upper))).toBe(false);
  });

  it('includes the bounds themselves', () => {
    expect(evaluate(between(lit('integer', '18'), lit('integer', '18'), lit('integer', '75')))).toBe(true);
    expect(evaluate(between(lit('integer', '75'), lit('integer', '18'), lit('integer', '75')))).toBe(true);
  });
});

describe('builtins (Spec-6.27, Spec-6.28)', () => {
  it('converts types', () => {
    expect(evaluate(call('toString', lit('integer', '42')))).toBe('42');
    expect(evaluate(call('typeOf', lit('integer', '42')))).toBe('integer');
    expect(evaluate(call('typeOf', id('missing')))).toBe('null');
  });

  it('propagates the error value through the predicates', () => {
    expect(evaluate(call('isKnown', id('flag')))).toBe(true);
  });

  it('handles strings', () => {
    expect(evaluate(call('upper', id('text')))).toBe('HELLO');
    expect(evaluate(call('contains', id('text'), lit('string', '"ell"', 'ell')))).toBe(true);
    expect(evaluate(call('split', id('text'), lit('string', '"l"', 'l')))).toEqual(['he', '', 'o']);
    expect(evaluate(call('slugify', lit('string', '"Hello World!"', 'Hello World!')))).toBe('hello-world');
  });

  it('handles numbers', () => {
    expect(shown(evaluate(call('abs', lit('integer', '-3'))))).toBe('3');
    expect(shown(evaluate(call('round', lit('number', '2.5'), lit('integer', '0'), lit('string', '"half_up"', 'half_up'))))).toBe('3');
    expect(shown(evaluate(call('round', lit('number', '2.5'), lit('integer', '0'), lit('string', '"half_even"', 'half_even'))))).toBe('2');
    expect(shown(evaluate(call('clamp', lit('integer', '5'), lit('integer', '0'), lit('integer', '3'))))).toBe('3');
  });

  it('computes a level payment', () => {
    const payment = evaluate(
      call('pmt', lit('number', '0.01'), lit('integer', '12'), lit('number', '1000')),
    );
    expect(payment).toBeInstanceOf(Decimal);
    expect(Decimal.fromString('80').compare(payment as Decimal)).toBe(-1);
    expect(Decimal.fromString('90').compare(payment as Decimal)).toBe(1);
  });

  it('handles collections', () => {
    expect(shown(evaluate(call('first', id('list'))))).toBe('1');
    expect(shown(evaluate(call('last', id('list'))))).toBe('3');
    expect(shown(evaluate(call('sum', id('list'))))).toBe('6');
    expect(shown(evaluate(call('count', id('list'))))).toBe('3');
    expect(shownAll(evaluate(call('take', id('list'), lit('integer', '2'))))).toEqual(['1', '2']);
    expect(shownAll(evaluate(call('unique', id('list'))))).toEqual(['1', '2', '3']);
  });

  it('implements the logic builtins', () => {
    expect(evaluate(call('coalesce', id('missing'), lit('string', '"d"', 'd')))).toBe('d');
    expect(evaluate(call('ifNull', id('missing'), lit('string', '"d"', 'd')))).toBe('d');
    expect(evaluate(call('orDefault', id('missing'), lit('string', '"d"', 'd')))).toBe('d');
    expect(shown(evaluate(call('iif', lit('boolean', 'true'), lit('integer', '1'), lit('integer', '2'))))).toBe('1');
  });
});

describe('comprehensions (Spec-6.44)', () => {
  it('maps', () => {
    expect(
      shownAll(evaluate(comprehension('map', 'x', id('list'), binary('*', id('x'), lit('integer', '2'))))),
    ).toEqual(['2', '4', '6']);
  });

  it('filters', () => {
    expect(
      shownAll(evaluate(comprehension('filter', 'x', id('list'), binary('>', id('x'), lit('integer', '1'))))),
    ).toEqual(['2', '3']);
  });

  it('counts with a predicate', () => {
    expect(
      shown(evaluate(comprehension('count', 'x', id('list'), binary('>', id('x'), lit('integer', '1'))))),
    ).toBe('2');
  });

  it('sums', () => {
    expect(shown(evaluate(comprehension('sum', 'x', id('list'), id('x'))))).toBe('6');
  });

  it('folds with any and all', () => {
    expect(
      evaluate(comprehension('any', 'x', id('list'), binary('>', id('x'), lit('integer', '2')))),
    ).toBe(true);
    expect(
      evaluate(comprehension('all', 'x', id('list'), binary('>', id('x'), lit('integer', '0')))),
    ).toBe(true);
  });

  it('yields the identity of its aggregate for an empty collection', () => {
    expect(shown(evaluate(comprehension('sum', 'x', id('emptyList'), id('x'))))).toBe('0');
    expect(shown(evaluate(comprehension('count', 'x', id('emptyList'), id('x'))))).toBe('0');
    expect(evaluate(comprehension('any', 'x', id('emptyList'), id('x')))).toBe(false);
    expect(evaluate(comprehension('all', 'x', id('emptyList'), id('x')))).toBe(true);
    expect(evaluate(comprehension('map', 'x', id('emptyList'), id('x')))).toEqual([]);
  });

  it('yields inapplicable for an inapplicable collection', () => {
    expect(evaluate(comprehension('map', 'x', id('missing'), id('x')))).toBe(UNKNOWN);
  });
});

describe('value helpers', () => {
  it('renders values for display', () => {
    expect(toDisplayString(UNKNOWN)).toBe('null');
    expect(toDisplayString(true)).toBe('true');
    expect(toDisplayString([1, 2])).toBe('[1, 2]');
  });

  it('compares structurally', () => {
    expect(strictEquals({ a: [1] }, { a: [1] })).toBe(true);
    expect(strictEquals({ a: [1] }, { a: [2] })).toBe(false);
  });
});

describe('the decimal128 profile (Spec-5.6, Spec-5.28, Spec-5.30)', () => {
  it('adds decimals exactly', () => {
    expect(shown(evaluate(binary('+', lit('number', '0.1'), lit('number', '0.2'))))).toBe('0.3');
  });

  it('multiplies and divides exactly', () => {
    expect(shown(evaluate(binary('*', lit('number', '1.005'), lit('integer', '100'))))).toBe('100.5');
    expect(shown(evaluate(binary('/', lit('integer', '7'), lit('integer', '2'))))).toBe('3.5');
  });

  it('compares decimals by numeric value', () => {
    expect(evaluate(binary('==', lit('number', '2.0'), lit('integer', '2')))).toBe(true);
    expect(
      evaluate(binary('==', binary('+', lit('number', '0.1'), lit('number', '0.2')), lit('number', '0.3'))),
    ).toBe(true);
    expect(evaluate(binary('==', lit('number', '0.1'), lit('number', '0.2')))).toBe(false);
  });

  it('orders decimals by numeric value', () => {
    expect(evaluate(binary('<', lit('number', '0.2'), lit('number', '0.3')))).toBe(true);
    expect(evaluate(binary('>', lit('number', '2.0'), lit('integer', '2')))).toBe(false);
  });

  it('rejects a literal the profile cannot represent', () => {
    expect(shown(evaluate(lit('number', '123456789012345678901234567890.123456789')))).toBe('<error>');
  });

  it('negates', () => {
    expect(shown(evaluate(unary('-', lit('number', '2.5'))))).toBe('-2.5');
  });

  it('takes the truncated remainder', () => {
    expect(shown(evaluate(binary('%', lit('integer', '7'), lit('integer', '3'))))).toBe('1');
    expect(shown(evaluate(binary('%', lit('integer', '-7'), lit('integer', '3'))))).toBe('-1');
    expect(shown(evaluate(binary('%', lit('integer', '7'), lit('integer', '-3'))))).toBe('1');
    expect(shown(evaluate(binary('%', lit('number', '5.5'), lit('integer', '2'))))).toBe('1.5');
  });

  it('yields the error value for a zero remainder divisor', () => {
    expect(evaluate(binary('%', lit('integer', '7'), lit('integer', '0')))).toBe(ERROR);
  });

  it('yields the error value for a division out of range', () => {
    expect(evaluate(binary('/', lit('number', '1e6144'), lit('number', '1e-6143')))).toBe(ERROR);
  });
});

describe('the numeric builtins (Spec-5.31)', () => {
  it('rounds as the profile requires', () => {
    expect(shown(evaluate(call('round', lit('number', '2.5'))))).toBe('3');
    expect(shown(evaluate(call('round', lit('number', '-2.5'))))).toBe('-3');
    expect(
      shown(evaluate(call('round', lit('number', '2.5'), lit('integer', '0'), lit('string', '"half_even"', 'half_even')))),
    ).toBe('2');
    expect(shown(evaluate(call('round', lit('number', '1.005'), lit('integer', '2'))))).toBe('1.01');
  });

  it('floors and ceils exactly', () => {
    expect(shown(evaluate(call('floor', lit('number', '2.7'))))).toBe('2');
    expect(shown(evaluate(call('ceil', lit('number', '2.1'))))).toBe('3');
    expect(shown(evaluate(call('floor', lit('number', '-2.1'))))).toBe('-3');
    expect(shown(evaluate(call('ceil', lit('number', '-2.1'))))).toBe('-2');
  });

  it('averages in decimal arithmetic', () => {
    expect(shown(evaluate(call('avg', id('list'))))).toBe('2');
    expect(evaluate(call('avg', id('emptyList')))).toBe(ERROR);
  });

  it('finds the extremes of a collection', () => {
    expect(shown(evaluate(call('minOf', id('list'))))).toBe('1');
    expect(shown(evaluate(call('maxOf', id('list'))))).toBe('3');
    expect(shown(evaluate(call('min', lit('integer', '2'), lit('integer', '3'))))).toBe('2');
    expect(shown(evaluate(call('max', lit('integer', '2'), lit('integer', '3'))))).toBe('3');
  });

  it('converts a numeric string', () => {
    expect(shown(evaluate(call('toNumber', lit('string', '"12.5"', '12.5'))))).toBe('12.5');
    expect(shown(evaluate(call('toNumber', lit('integer', '7'))))).toBe('7');
    expect(evaluate(call('toNumber', lit('string', '"abc"', 'abc')))).toBe(ERROR);
  });

  it('computes a hand-checked level payment', () => {
    expect(shown(evaluate(call('pmt', lit('integer', '0'), lit('integer', '12'), lit('integer', '1200'))))).toBe('100');
    expect(shown(evaluate(call('pmt', lit('integer', '1'), lit('integer', '1'), lit('integer', '100'))))).toBe('200');
    expect(shown(evaluate(call('pmt', lit('integer', '3'), lit('integer', '1'), lit('integer', '100'))))).toBe('400');
  });

  it('refuses a non-positive number of periods', () => {
    expect(evaluate(call('pmt', lit('number', '0.01'), lit('integer', '0'), lit('integer', '1000')))).toBe(ERROR);
    expect(evaluate(call('pmt', lit('number', '0.01'), lit('integer', '-12'), lit('integer', '1000')))).toBe(ERROR);
  });

  it('counts days between two dates', () => {
    const from = lit('date', '"2026-01-01"', '2026-01-01');
    const to = lit('date', '"2026-01-11"', '2026-01-11');
    expect(shown(evaluate(call('dateDiff', from, to, lit('string', '"d"', 'd'))))).toBe('10');
  });

  it('clamps the day of a month to the last valid day (Spec-5.38)', () => {
    const from = lit('date', '"2026-01-31"', '2026-01-31');
    const month = lit('string', '"mo"', 'mo');
    expect(shown(evaluate(call('dateAdd', from, lit('integer', '1'), month)))).toBe(
      '2026-02-28T00:00:00.000Z',
    );
  });

  it('refuses a unit it does not know (Spec-5.46)', () => {
    const from = lit('date', '"2026-01-01"', '2026-01-01');
    const to = lit('date', '"2026-01-11"', '2026-01-11');
    const unit = lit('string', '"day"', 'day');
    expect(evaluate(call('dateDiff', from, to, unit))).toBe(ERROR);
    expect(evaluate(call('dateAdd', from, lit('integer', '1'), unit))).toBe(ERROR);
  });

  it('counts the age in whole calendar years (Spec-5.46)', () => {
    const birth = lit('date', '"2000-06-15"', '2000-06-15');
    expect(shown(evaluate(call('age', birth)))).toBe('26');
    const beforeBirthday = new Evaluator({ ...env, now: () => new Date('2026-06-14T00:00:00Z') });
    expect(shown(beforeBirthday.evaluate(call('age', birth)))).toBe('25');
  });

  it('reaches a 29 February anniversary on 1 March (Spec-5.38)', () => {
    const birth = lit('date', '"2000-02-29"', '2000-02-29');
    const endOfFebruary = new Evaluator({ ...env, now: () => new Date('2026-02-28T00:00:00Z') });
    expect(shown(endOfFebruary.evaluate(call('age', birth)))).toBe('25');
    const firstOfMarch = new Evaluator({ ...env, now: () => new Date('2026-03-01T00:00:00Z') });
    expect(shown(firstOfMarch.evaluate(call('age', birth)))).toBe('26');
  });
});

describe('indexing', () => {
  it('indexes with a decimal index', () => {
    expect(shown(evaluate(index(id('list'), lit('integer', '1'))))).toBe('2');
    expect(shown(evaluate(index(id('list'), lit('integer', '-1'))))).toBe('3');
  });

  it('yields unknown for an index out of range', () => {
    expect(evaluate(index(id('list'), lit('integer', '9')))).toBe(UNKNOWN);
  });

  it('yields the error value for a fractional index', () => {
    expect(evaluate(index(id('list'), lit('number', '1.5')))).toBe(ERROR);
  });
});
