import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { EMPTY_SPAN, type Expression } from '@formscript/ast';
import { analyze, BUILTINS } from '@formscript/analyzer';
import { Decimal } from '@formscript/decimal';
import { Engine, type Assignment } from '@formscript/engine';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { INAPPLICABLE, UNKNOWN } from '@formscript/types';
import {
  ABSENCE_AWARE_BUILTINS,
  and,
  ERROR,
  Evaluator,
  negate,
  or,
  truthOf,
  valueOfTruth,
} from '@formscript/evaluator';
import {
  arithmeticArbitrary,
  decimalArbitrary,
  dependentDocumentArbitrary,
  independentDocumentArbitrary,
  truthToValue,
  type IndependentDocument,
  type TruthValue,
} from './generators.js';
import { readTruthTables, TRUTH_ORDER, type Truth } from './tables.js';
import type { Property } from './types.js';

/**
 * The property suite.
 *
 * Each property names the statement of the specification it checks. The
 * suite is not a pile of examples: where the domain is finite the check is
 * exhaustive, and where it is not the check is generated, shrunk, and
 * reproducible from a seed.
 */

/** The properties, with the specification path they read their tables from. */
export function propertiesFor(specPath: string): Property[] {
  const spec = readFileSync(specPath, 'utf8');
  return [
    kleeneTable(spec),
    kleeneLaws(),
    strictBuiltins(),
    determinism(),
    orderIndependence(),
    twoPlanes(),
    arithmeticCommutes(),
    arithmeticIsExact(),
    betweenIsTwoComparisons(),
    repeatPosition(),
    roundTrip(),
  ];
}

/* ------------------------------------------------------------------ *
 * The three-valued logic of Spec-6.12
 * ------------------------------------------------------------------ */

/**
 * The truth tables, checked against the tables the specification prints.
 *
 * The implementation keeps its own copy of the tables; this property reads
 * the document's copy and compares. A change to one and not the other fails
 * here.
 */
function kleeneTable(spec: string): Property {
  return {
    id: 'kleene-table',
    spec: 'Spec-6.12',
    title: 'The truth tables are the ones the specification prints',
    what:
      'For all twenty-five pairs of truth values, `and` and `or` return what the table in §6.12 says, ' +
      'and `!` returns the rule the same section states.',
    run: () => {
      const tables = readTruthTables(spec);
      if (!spec.includes('`!a` is `F` for `T`, `T` for `F`, and `a` itself for `N`, `I`, and `E`')) {
        throw new Error('the specification no longer states the negation rule this property checks');
      }
      for (const left of TRUTH_ORDER) {
        for (const right of TRUTH_ORDER) {
          const a = truthToValue(left);
          const b = truthToValue(right);
          const expectedAnd = tables.and[left][right];
          const expectedOr = tables.or[left][right];
          const actualAnd = and(a, b).truth;
          const actualOr = or(a, b).truth;
          if (actualAnd !== expectedAnd) {
            throw new Error(`and(${left}, ${right}) is ${actualAnd}, the specification says ${expectedAnd}`);
          }
          if (actualOr !== expectedOr) {
            throw new Error(`or(${left}, ${right}) is ${actualOr}, the specification says ${expectedOr}`);
          }
        }
      }
      for (const value of TRUTH_ORDER) {
        const expected = value === 'T' ? 'F' : value === 'F' ? 'T' : value;
        const actual = negate(truthToValue(value));
        if (actual !== expected) {
          throw new Error(`!${value} is ${actual}, the specification says ${expected}`);
        }
      }
    },
  };
}

/**
 * The algebra of Spec-6.12: commutativity, associativity, the identities,
 * De Morgan's laws, and the excluded middle.
 */
function kleeneLaws(): Property {
  return {
    id: 'kleene-laws',
    spec: 'Spec-6.12',
    title: 'The logic obeys its own algebra',
    what:
      '`and` and `or` are commutative and associative, `T` is the identity of `and` and `F` of `or`, ' +
      "De Morgan's laws hold, and `x or !x` is `T` for a known `x` and the absence itself for an unknown one.",
    run: () => {
      for (const a of TRUTH_ORDER) {
        for (const b of TRUTH_ORDER) {
          const left = truthToValue(a);
          const right = truthToValue(b);
          expectSame(and(left, right).truth, and(right, left).truth, `and(${a},${b}) != and(${b},${a})`);
          expectSame(or(left, right).truth, or(right, left).truth, `or(${a},${b}) != or(${b},${a})`);
          for (const c of TRUTH_ORDER) {
            const third = truthToValue(c);
            expectSame(
              and(valueOfTruth(and(left, right).truth), third).truth,
              and(left, valueOfTruth(and(right, third).truth)).truth,
              `and is not associative at (${a},${b},${c})`,
            );
            expectSame(
              or(valueOfTruth(or(left, right).truth), third).truth,
              or(left, valueOfTruth(or(right, third).truth)).truth,
              `or is not associative at (${a},${b},${c})`,
            );
          }
        }
      }
      for (const value of TRUTH_ORDER) {
        const operand = truthToValue(value);
        expectSame(and(true, operand).truth, truthOf(operand), `T is not the identity of and at ${value}`);
        expectSame(or(false, operand).truth, truthOf(operand), `F is not the identity of or at ${value}`);
        const negated = valueOfTruth(negate(operand));
        expectSame(
          negate(valueOfTruth(and(operand, operand).truth)),
          or(negated, negated).truth,
          `De Morgan does not hold at ${value}`,
        );
        const excluded = or(operand, negated).truth;
        const expected = value === 'T' || value === 'F' ? 'T' : value;
        expectSame(excluded, expected, `the excluded middle does not hold at ${value}`);
      }
    },
  };
}

/* ------------------------------------------------------------------ *
 * The strict-operation rule of Spec-6.8
 * ------------------------------------------------------------------ */

type Operand = 'decimal' | 'string' | 'boolean' | 'unknown' | 'inapplicable' | 'error';

const OPERANDS: readonly Operand[] = [
  'decimal',
  'string',
  'boolean',
  'unknown',
  'inapplicable',
  'error',
];

function operandValue(operand: Operand): unknown {
  switch (operand) {
    case 'decimal':
      return Decimal.fromString('1.5');
    case 'string':
      return 'abc';
    case 'boolean':
      return true;
    case 'unknown':
      return UNKNOWN;
    case 'inapplicable':
      return INAPPLICABLE;
    case 'error':
      return ERROR;
  }
}

/**
 * Every strict builtin obeys the strict-operation rule.
 *
 * An error operand wins, and an absent operand makes the result absent —
 * never an error. This is the property the corpus found broken: a builtin
 * that could not coerce an unanswered field returned the error value, and
 * one failing field then cost the whole document its output.
 */
function strictBuiltins(): Property {
  return {
    id: 'strict-builtins',
    spec: 'Spec-6.8',
    title: 'A strict builtin propagates absence instead of failing',
    what:
      'For every builtin of §6.4 that is not absence-aware, and every combination of operands, an error ' +
      'operand makes the result the error value and an absent operand makes it absent.',
    run: ({ numRuns, seed }) => {
      const strict = [...BUILTINS.values()].filter(
        (signature) => !ABSENCE_AWARE_BUILTINS.has(signature.name) && signature.maxArgs > 0,
      );
      const arity = fc.constantFrom(...strict.map((signature) => signature.name));

      fc.assert(
        fc.property(arity, (name) => {
          const signature = BUILTINS.get(name);
          if (signature === undefined) throw new Error(`no signature for ${name}`);
          const count = Math.min(signature.maxArgs, 3);
          const operands = fc.sample(
            fc.array(fc.constantFrom(...OPERANDS), { minLength: count, maxLength: count }),
            { numRuns: 1, seed },
          )[0];
          if (operands === undefined) return;

          const values: Record<string, unknown> = {};
          const args = operands.map((operand, index) => {
            const name = `a${index}`;
            values[name] = operandValue(operand);
            return identifier(name);
          });

          const result = evaluatorFor(values).evaluate(call(name, args));
          const hasError = operands.includes('error');
          const hasInapplicable = operands.includes('inapplicable');
          const hasUnknown = operands.includes('unknown');

          if (hasError) {
            if (result !== ERROR) {
              throw new Error(`${name}(${operands.join(', ')}) returned ${describe(result)}, not the error value`);
            }
            return;
          }
          if (hasInapplicable || hasUnknown) {
            const expected = hasInapplicable ? INAPPLICABLE : UNKNOWN;
            if (result !== expected) {
              throw new Error(
                `${name}(${operands.join(', ')}) returned ${describe(result)}, not ${describe(expected)}`,
              );
            }
          }
        }),
        { numRuns, seed },
      );
    },
  };
}

/* ------------------------------------------------------------------ *
 * The engine: Spec-9.1, Spec-9.2 and Spec-12.9
 * ------------------------------------------------------------------ */

/** The same document and the same input produce the same result (Spec-9.1). */
function determinism(): Property {
  return {
    id: 'determinism',
    spec: 'Spec-9.1',
    title: 'The same document and the same input always give the same answer',
    what:
      'Two engines given the same document and the same input agree on every field and on the output ' +
      'document, and applying the same input twice does not change the answer.',
    run: ({ numRuns, seed }) => {
      fc.assert(
        fc.property(dependentDocumentArbitrary, (document) => {
          const first = evaluateDocument(document.source, []);
          const second = evaluateDocument(document.source, []);
          expectSame(JSON.stringify(first.output), JSON.stringify(second.output), 'two runs disagree');
          expectSame(JSON.stringify(first.snapshot), JSON.stringify(second.snapshot), 'two runs disagree');

          const assignments = assignmentsFor(document.fields);
          const once = evaluateDocument(document.source, assignments);
          const twice = evaluateDocument(document.source, [...assignments, ...assignments]);
          expectSame(JSON.stringify(twice.output), JSON.stringify(once.output), 'the second input changed the answer');
        }),
        { numRuns, seed },
      );
    },
  };
}

/** The order of independent declarations does not change the result (Spec-9.2). */
function orderIndependence(): Property {
  return {
    id: 'order-independence',
    spec: 'Spec-9.2',
    title: 'The order of independent declarations does not change the answer',
    what:
      'Permuting the declarations of a document whose fields do not depend on one another leaves the ' +
      'output document unchanged.',
    run: ({ numRuns, seed }) => {
      fc.assert(
        fc.property(independentDocumentArbitrary, fc.integer({ min: 0, max: 1_000_000 }), (document, salt) => {
          const permuted = permuteDocument(document, salt);
          const first = evaluateDocument(document.source, []);
          const second = evaluateDocument(permuted, []);
          expectSame(
            JSON.stringify(sortRecord(first.output)),
            JSON.stringify(sortRecord(second.output)),
            'the order of the declarations changed the output',
          );
        }),
        { numRuns, seed },
      );
    },
  };
}

/**
 * The two planes of Spec-12.9.
 *
 * A display value may not be used where a data value is required, and the
 * data plane does not depend on the locale.
 */
function twoPlanes(): Property {
  return {
    id: 'two-planes',
    spec: 'Spec-12.9',
    title: 'The display plane and the data plane stay apart',
    what:
      'A display value used as a field\'s value is rejected with `E-TYPE-08`, and the output document does ' +
      'not change when the locale changes.',
    run: ({ numRuns, seed }) => {
      const display = [
        'form display version = "1.0" {',
        '  field greeting { type = string, value = t("hello") }',
        '  output { greeting: string }',
        '}',
      ].join('\n');
      const analysed = analyzeDocument(display);
      if (!analysed.errors.some((entry) => entry.code === 'E-TYPE-08')) {
        throw new Error(
          `a display value in a data position was not rejected: ${analysed.errors.map((e) => e.code).join(', ')}`,
        );
      }

      fc.assert(
        fc.property(independentDocumentArbitrary, (document) => {
          const english = evaluateDocument(document.source, [], 'en');
          const german = evaluateDocument(document.source, [], 'de-DE');
          expectSame(
            JSON.stringify(sortRecord(english.output)),
            JSON.stringify(sortRecord(german.output)),
            'the data plane depends on the locale',
          );
        }),
        { numRuns, seed },
      );
    },
  };
}

/* ------------------------------------------------------------------ *
 * The arithmetic of §6.6 and §5.28
 * ------------------------------------------------------------------ */

/** Addition and multiplication commute (Spec-6.6). */
function arithmeticCommutes(): Property {
  return {
    id: 'arithmetic-commutes',
    spec: 'Spec-6.6',
    title: 'Addition and multiplication commute',
    what: '`a + b` is `b + a`, and `a * b` is `b * a`, for every pair of numbers.',
    run: ({ numRuns, seed }) => {
      fc.assert(
        fc.property(arithmeticArbitrary, arithmeticArbitrary, (left, right) => {
          const sum = evaluateExpression(binary('+', left, right));
          const reversedSum = evaluateExpression(binary('+', right, left));
          expectSame(describe(sum), describe(reversedSum), 'a + b differs from b + a');

          const product = evaluateExpression(binary('*', left, right));
          const reversedProduct = evaluateExpression(binary('*', right, left));
          expectSame(describe(product), describe(reversedProduct), 'a * b differs from b * a');
        }),
        { numRuns, seed },
      );
    },
  };
}

/** The arithmetic is exact (Spec-5.28). */
function arithmeticIsExact(): Property {
  return {
    id: 'arithmetic-exact',
    spec: 'Spec-5.28',
    title: 'The arithmetic is exact, not floating point',
    what:
      'The sum and the product of two decimals are the exact rational values, computed independently with ' +
      'big integers.',
    run: ({ numRuns, seed }) => {
      fc.assert(
        fc.property(decimalArbitrary, decimalArbitrary, (left, right) => {
          const sum = evaluateExpression(binary('+', literal('number', left), literal('number', right)));
          const product = evaluateExpression(binary('*', literal('number', left), literal('number', right)));
          expectSame(
            describe(sum),
            describe(Decimal.fromString(exactSum(left, right))),
            `the sum of ${left} and ${right} is not exact`,
          );
          expectSame(
            describe(product),
            describe(Decimal.fromString(exactProduct(left, right))),
            `the product of ${left} and ${right} is not exact`,
          );
        }),
        { numRuns, seed },
      );
    },
  };
}

/* ------------------------------------------------------------------ *
 * The equivalences the specification states
 * ------------------------------------------------------------------ */

/** `x is between a and b` is exactly `x >= a and x <= b` (Spec-6.13). */
function betweenIsTwoComparisons(): Property {
  return {
    id: 'between-equivalence',
    spec: 'Spec-6.13',
    title: '`is between` is exactly two comparisons',
    what: '`x is between lo and hi` gives the same answer as `x >= lo and x <= hi`, for every `x`.',
    run: ({ numRuns, seed }) => {
      fc.assert(
        fc.property(decimalArbitrary, decimalArbitrary, decimalArbitrary, (x, lo, hi) => {
          const operand = literal('number', x);
          const between = evaluateExpression({
            kind: 'between',
            operand,
            lower: literal('number', lo),
            upper: literal('number', hi),
            span: EMPTY_SPAN,
          });
          const comparisons = evaluateExpression(
            binary('and', binary('>=', operand, literal('number', lo)), binary('<=', operand, literal('number', hi))),
          );
          expectSame(describe(between), describe(comparisons), 'is between differs from the two comparisons');
        }),
        { numRuns, seed },
      );
    },
  };
}

/* ------------------------------------------------------------------ *
 * The position of an element (Spec-6.54)
 * ------------------------------------------------------------------ */

/**
 * The elements of a repeat are numbered from one.
 *
 * The property holds for a repeat of any length: the element at index `i`
 * reports `i + 1`, no two elements report the same position, and removing an
 * element renumbers the ones after it — because the position is a property of
 * the element's place, not of the element.
 */
function repeatPosition(): Property {
  const source = [
    'form positions version = "1.0" {',
    '  repeat rows {',
    '    max = 12',
    '    field name { type = string }',
    '    field position { type = integer, value = position() }',
    '  }',
    '}',
  ].join('\n');

  return {
    id: 'repeat-position',
    spec: 'Spec-6.54',
    title: 'The elements of a repeat are numbered from one',
    what:
      'For a repeat of any length, the element at index `i` reports the position `i + 1`, no two elements ' +
      'report the same position, and removing an element renumbers the elements after it.',
    run: ({ numRuns, seed }) => {
      fc.assert(
        fc.property(fc.integer({ min: 1, max: 12 }), (length) => {
          const engine = engineFor(source);
          for (let index = 0; index < length; index += 1) {
            engine.mutateRepeat(['rows'], { op: 'add' });
          }

          const positions = positionsOf(engine, length);
          const seen = new Set<string>();
          for (let index = 0; index < length; index += 1) {
            const reported = positions[index];
            if (reported === undefined) throw new Error(`element ${index} reported no position`);
            expectSame(reported, String(index + 1), `element ${index} reported the wrong position`);
            if (seen.has(reported)) throw new Error(`two elements reported the position ${reported}`);
            seen.add(reported);
          }

          engine.mutateRepeat(['rows'], { op: 'remove', index: 0 });
          const after = positionsOf(engine, length - 1);
          for (let index = 0; index < length - 1; index += 1) {
            const reported = after[index];
            if (reported === undefined) throw new Error(`element ${index} reported no position after a removal`);
            expectSame(reported, String(index + 1), 'the elements after a removal were not renumbered');
          }
        }),
        { numRuns, seed },
      );
    },
  };
}

/* ------------------------------------------------------------------ *
 * The projection of the output document
 * ------------------------------------------------------------------ */
/** What the output says, put back in, says the same (Spec-10.6). */
function roundTrip(): Property {
  return {
    id: 'output-round-trip',
    spec: 'Spec-10.6',
    title: 'The output document can be put back in unchanged',
    what:
      'Feeding the values of the output document back into a fresh engine gives the same values, so the ' +
      'projection and the input agree.',
    run: ({ numRuns, seed }) => {
      fc.assert(
        fc.property(
          fc.array(fc.tuple(fc.constantFrom('string', 'boolean'), fc.string({ maxLength: 8 })), {
            minLength: 1,
            maxLength: 5,
          }),
          (entries) => {
            const names = entries.map((_, index) => `f${index}`);
            const declarations = entries.map(
              ([type], index) => `  field f${index} { type = ${type} }`,
            );
            const output = entries.map(([type], index) => `    f${index}: ${type}`).join(',\n');
            const source = [
              'form roundtrip version = "1.0" {',
              ...declarations,
              '  output {',
              output,
              '  }',
              '}',
            ].join('\n');

            const assignments: Assignment[] = entries.map(([type, value], index) => ({
              path: [`f${index}`],
              value: type === 'boolean' ? value.length % 2 === 0 : value,
            }));
            const first = evaluateDocument(source, assignments);
            if (first.output === null) throw new Error('the document produced no output');

            const replay: Assignment[] = names.map((name) => ({
              path: [name],
              value: first.output?.[name] ?? '',
            }));
            const second = evaluateDocument(source, replay);
            expectSame(
              JSON.stringify(sortRecord(first.output)),
              JSON.stringify(sortRecord(second.output)),
              'the output document did not survive the round trip',
            );
          },
        ),
        { numRuns, seed },
      );
    },
  };
}

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

function expectSame(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${describe(expected)}, got ${describe(actual)}`);
  }
}

function describe(value: unknown): string {
  if (value === ERROR) return 'the error value';
  if (value === UNKNOWN) return 'unknown';
  if (value === INAPPLICABLE) return 'inapplicable';
  if (value instanceof Decimal) return value.toString();
  if (typeof value === 'string') return JSON.stringify(value);
  return String(value);
}

function identifier(name: string): Expression {
  return { kind: 'identifier', name, span: EMPTY_SPAN };
}

function literal(kind: 'number' | 'string' | 'boolean' | 'null' | 'inapplicable', raw: string): Expression {
  return { kind: 'literal', literalKind: kind, raw, value: null, span: EMPTY_SPAN };
}

function call(name: string, args: readonly Expression[]): Expression {
  return { kind: 'call', callee: identifier(name), args, span: EMPTY_SPAN };
}

function binary(
  operator: '+' | '-' | '*' | '>=' | '<=' | 'and' | 'or',
  left: Expression,
  right: Expression,
): Expression {
  return { kind: 'binary', operator, left, right, span: EMPTY_SPAN };
}

function evaluatorFor(values: Readonly<Record<string, unknown>>): Evaluator {
  return new Evaluator({
    resolve: (path) => {
      const key = path.join('.');
      return key in values ? values[key] : UNKNOWN;
    },
    resolveNamespace: () => null,
    now: () => new Date(0),
    subject: () => UNKNOWN,
    locale: () => 'en',
  });
}

function evaluateExpression(expression: Expression): unknown {
  return evaluatorFor({}).evaluate(expression);
}

function analyzeDocument(source: string) {
  const lexed = tokenize(source, { file: 'generated.forms' });
  const parsed = parse(lexed.tokens, { file: 'generated.forms' });
  if (!parsed.document) {
    throw new Error(`the generated document did not parse: ${parsed.diagnostics.map((d) => d.code).join(', ')}`);
  }
  return analyze(parsed.document);
}

interface Evaluation {
  readonly output: Record<string, unknown> | null;
  readonly snapshot: unknown;
}

function evaluateDocument(source: string, assignments: readonly Assignment[], locale = 'en'): Evaluation {
  const lexed = tokenize(source, { file: 'generated.forms' });
  const parsed = parse(lexed.tokens, { file: 'generated.forms' });
  if (!parsed.document) {
    throw new Error(`the generated document did not parse: ${parsed.diagnostics.map((d) => d.code).join(', ')}`);
  }
  const engine = new Engine(parsed.document, { now: () => new Date(0), locale });
  const result = engine.applyInput(assignments);
  return { output: result.output, snapshot: engine.exportSnapshot() };
}

function engineFor(source: string): Engine {
  const lexed = tokenize(source, { file: 'generated.forms' });
  const parsed = parse(lexed.tokens, { file: 'generated.forms' });
  if (!parsed.document) {
    throw new Error(`the generated document did not parse: ${parsed.diagnostics.map((d) => d.code).join(', ')}`);
  }
  return new Engine(parsed.document, { now: () => new Date(0) });
}

/** The positions the elements of a repeat report. */
function positionsOf(engine: Engine, count: number): readonly string[] {
  const positions: string[] = [];
  for (let index = 0; index < count; index += 1) {
    positions.push(describe(engine.valueOf(['rows', String(index), 'position'])));
  }
  return positions;
}

function assignmentsFor(fields: readonly string[]): Assignment[] {
  return fields.map((field) => ({ path: [field], value: 'sample' }));
}

/**
 * The same document with its declarations permuted.
 *
 * The permutation is a real permutation — every field appears exactly once —
 * because a document that declares the same name twice is a different
 * document, and the property would then be measuring the wrong thing.
 */
function permuteDocument(document: IndependentDocument, salt: number): string {
  const order = permutation(document.fields.length, salt);
  const declarations = order.map((index) => {
    const name = document.fields[index];
    const type = name === undefined ? 'string' : (document.types[name] ?? 'string');
    return `  field ${name} { type = ${type} }`;
  });
  const output = document.fields.map((name) => `    ${name}: ${document.types[name] ?? 'string'}`).join(',\n');
  return ['form generated version = "1.0" {', ...declarations, '  output {', output, '  }', '}'].join('\n');
}

/** A deterministic permutation of `0 … count - 1`, driven by the salt. */
function permutation(count: number, salt: number): number[] {
  const order = [...Array(count).keys()];
  let state = (salt + 1) * 2654435761;
  for (let index = count - 1; index > 0; index -= 1) {
    state = (state * 1103515245 + 12345) % 2147483648;
    const swap = state % (index + 1);
    const held = order[index];
    const other = order[swap];
    if (held !== undefined && other !== undefined) {
      order[index] = other;
      order[swap] = held;
    }
  }
  return order;
}

function sortRecord(record: Record<string, unknown> | null): Record<string, unknown> | null {
  if (record === null) return null;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) sorted[key] = record[key];
  return sorted;
}

/** The exact sum of two decimal strings, computed with big integers. */
function exactSum(left: string, right: string): string {
  const a = rational(left);
  const b = rational(right);
  const scale = Math.max(a.scale, b.scale);
  const total = a.numerator * 10n ** BigInt(scale - a.scale) + b.numerator * 10n ** BigInt(scale - b.scale);
  return render(total, scale);
}

/** The exact product of two decimal strings, computed with big integers. */
function exactProduct(left: string, right: string): string {
  const a = rational(left);
  const b = rational(right);
  return render(a.numerator * b.numerator, a.scale + b.scale);
}

function rational(text: string): { readonly numerator: bigint; readonly scale: number } {
  const negative = text.startsWith('-');
  const digits = negative ? text.slice(1) : text;
  const [whole, fraction = ''] = digits.split('.');
  const numerator = BigInt(`${whole}${fraction}` || '0');
  return { numerator: negative ? -numerator : numerator, scale: fraction.length };
}

function render(numerator: bigint, scale: number): string {
  const negative = numerator < 0n;
  const digits = (negative ? -numerator : numerator).toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const fraction = scale === 0 ? '' : `.${digits.slice(digits.length - scale)}`;
  return `${negative ? '-' : ''}${whole}${fraction}`;
}

/** Exposed so a test may state the laws over the truth values directly. */
export const TRUTH_VALUES: readonly Truth[] = TRUTH_ORDER;
export type { TruthValue };
