import fc from 'fast-check';
import { EMPTY_SPAN, type Expression, type LiteralKind } from '@formscript/ast';
import { INAPPLICABLE, UNKNOWN } from '@formscript/types';
import { ERROR } from '@formscript/evaluator';

/**
 * The generators.
 *
 * They build *well-typed* inputs, because a property that fails because the
 * generator produced nonsense teaches nothing. Every generator here produces
 * something the specification accepts, so a failure is always a defect of the
 * language or of the implementation, never of the test.
 */

/** The five truth values of Spec-6.12. */
export type TruthValue = 'T' | 'F' | 'N' | 'I' | 'E';

/** The runtime value a truth value stands for. */
export function truthToValue(truth: TruthValue): unknown {
  switch (truth) {
    case 'T':
      return true;
    case 'F':
      return false;
    case 'N':
      return UNKNOWN;
    case 'I':
      return INAPPLICABLE;
    case 'E':
      return ERROR;
  }
}

/** The five truth values, in any order. */
export const truthArbitrary: fc.Arbitrary<TruthValue> = fc.constantFrom('T', 'F', 'N', 'I', 'E');

/** A truth value that is *known* — one the excluded middle applies to. */
export const knownTruthArbitrary: fc.Arbitrary<TruthValue> = fc.constantFrom('T', 'F');

/**
 * A decimal written as text.
 *
 * The digits come from integers, never from a floating-point number, so the
 * literal is exact by construction: `0.1` is one tenth and not
 * `0.1000000000000000055511151231257827`.
 */
export const decimalArbitrary: fc.Arbitrary<string> = fc
  .tuple(
    fc.boolean(),
    fc.integer({ min: 0, max: 999_999 }),
    fc.integer({ min: 0, max: 99 }),
    fc.boolean(),
  )
  .map(([negative, whole, fraction, hasFraction]) => {
    const sign = negative ? '-' : '';
    if (!hasFraction) return `${sign}${whole}`;
    return `${sign}${whole}.${String(fraction).padStart(2, '0')}`;
  });

/** A literal expression of a given kind. */
export function literalArbitrary(kind: LiteralKind, raw: string): Expression {
  return { kind: 'literal', literalKind: kind, raw, value: null, span: EMPTY_SPAN };
}

/** The names a generated expression may refer to. */
export const IDENTIFIERS: readonly string[] = ['alpha', 'beta', 'gamma', 'delta'];

/** An identifier expression. */
export function identifierArbitrary(): fc.Arbitrary<Expression> {
  return fc.constantFrom(...IDENTIFIERS).map((name) => ({
    kind: 'identifier',
    name,
    span: EMPTY_SPAN,
  }));
}

/** The binary operators a generated expression may use. */
export const BINARY_OPERATORS = [
  '+',
  '-',
  '*',
  '==',
  '!=',
  '<',
  '<=',
  '>',
  '>=',
  'and',
  'or',
] as const;

/**
 * An arithmetic expression over decimals.
 *
 * Only `+`, `-` and `*` are generated: the law of exactness is stated for
 * them, and `/` is not exact by definition.
 */
export const arithmeticArbitrary: fc.Arbitrary<Expression> = fc.letrec((tie) => {
  const self = tie as (key: 'expr') => fc.Arbitrary<Expression>;
  return {
    expr: fc.oneof(
      { weight: 3, arbitrary: decimalArbitrary.map((raw) => literalArbitrary('number', raw)) },
      { weight: 1, arbitrary: identifierArbitrary() },
      {
        weight: 4,
        arbitrary: fc
          .tuple(self('expr'), fc.constantFrom('+', '-', '*' as const), self('expr'))
          .map(
            ([left, operator, right]): Expression => ({
              kind: 'binary',
              operator,
              left,
              right,
              span: EMPTY_SPAN,
            }),
          ),
      },
    ),
  };
}).expr;

/** A boolean expression. */
export const booleanArbitrary: fc.Arbitrary<Expression> = fc.letrec((tie) => {
  const self = tie as (key: 'expr') => fc.Arbitrary<Expression>;
  return {
    expr: fc.oneof(
      { weight: 2, arbitrary: fc.constant(true).map((value) => literalArbitrary('boolean', String(value))) },
      { weight: 2, arbitrary: fc.constant(false).map((value) => literalArbitrary('boolean', String(value))) },
      { weight: 2, arbitrary: identifierArbitrary() },
      {
        weight: 4,
        arbitrary: fc
          .tuple(self('expr'), fc.constantFrom('and', 'or' as const), self('expr'))
          .map(
            ([left, operator, right]): Expression => ({
              kind: 'binary',
              operator,
              left,
              right,
              span: EMPTY_SPAN,
            }),
          ),
      },
      {
        weight: 2,
        arbitrary: self('expr').map(
          (operand): Expression => ({ kind: 'unary', operator: '!' as const, operand, span: EMPTY_SPAN }),
        ),
      },
    ),
  };
}).expr;

/** The field types a generated document may declare. */
export const FIELD_TYPES = ['string', 'number', 'integer', 'boolean'] as const;

/** A field type and the matching output type. */
export type FieldType = (typeof FIELD_TYPES)[number];

/** A generated document: independent fields only. */
export interface IndependentDocument {
  /** The document's source. */
  readonly source: string;
  /** The field names it declares, in declaration order. */
  readonly fields: readonly string[];
  /** The type of each field. */
  readonly types: Readonly<Record<string, FieldType>>;
}

/** A document of independent fields, whose declarations may be permuted. */
export const independentDocumentArbitrary: fc.Arbitrary<IndependentDocument> = fc
  .tuple(
    fc.uniqueArray(fc.constantFrom(...FIELD_TYPES), { minLength: 1, maxLength: 6 }),
    fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 0, maxLength: 6 }),
  )
  .map(([types, seeds]) => {
    const fields = types.map((type, index) => ({ name: `f${index}`, type }));
    const declarations = fields.map(
      (field) => `  field ${field.name} { type = ${field.type} }`,
    );
    const output = fields.map((field) => `    ${field.name}: ${field.type}`).join(',\n');
    const source = [
      'form generated version = "1.0" {',
      ...declarations,
      '  output {',
      output,
      '  }',
      '}',
    ].join('\n');
    return {
      source,
      fields: fields.map((field) => field.name),
      types: Object.fromEntries(fields.map((field) => [field.name, field.type])),
      seeds,
    };
  });

/** A document whose fields depend on one another. */
export interface DependentDocument {
  readonly source: string;
  readonly fields: readonly string[];
}

export const dependentDocumentArbitrary: fc.Arbitrary<DependentDocument> = fc
  .tuple(fc.uniqueArray(fc.constantFrom(...FIELD_TYPES), { minLength: 2, maxLength: 5 }))
  .map(([types]) => {
    const fields = types.map((type, index) => ({ name: `f${index}`, type }));
    const declarations: string[] = [];
    fields.forEach((field, index) => {
      const previous = fields[index - 1];
      if (previous === undefined) {
        declarations.push(`  field ${field.name} { type = ${field.type} }`);
        return;
      }
      declarations.push(
        `  field ${field.name} { type = ${field.type}, value = ${previous.name} == ${previous.name} }`,
      );
    });
    const output = fields.map((field) => `    ${field.name}: ${field.type}`).join(',\n');
    const source = [
      'form generated version = "1.0" {',
      ...declarations,
      '  output {',
      output,
      '  }',
      '}',
    ].join('\n');
    return { source, fields: fields.map((field) => field.name) };
  });
