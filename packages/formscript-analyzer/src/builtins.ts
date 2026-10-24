import {
  ANY,
  arrayOf,
  scalar,
  type TypeDescriptor,
  type TypeName,
} from '@formscript/types';

export interface ParamSpec {
  /** The types the parameter accepts; the argument must fit one of them. */
  readonly types: readonly TypeDescriptor[];
  readonly optional: boolean;
}

export interface BuiltinSignature {
  readonly name: string;
  readonly minArgs: number;
  readonly maxArgs: number;
  readonly returns: TypeDescriptor;
  readonly params: readonly ParamSpec[];
  /** Deprecated builtins are reported with `W-BUILTIN-01` (Spec-6.31). */
  readonly deprecated: boolean;
}

function t(name: TypeName): TypeDescriptor {
  return scalar(name);
}

function param(types: readonly TypeDescriptor[], optional = false): ParamSpec {
  return { types, optional };
}

const ANY_TYPES: readonly TypeDescriptor[] = [ANY];
const STRING_TYPES: readonly TypeDescriptor[] = [t('string'), t('display')];
const NUMBER_TYPES: readonly TypeDescriptor[] = [t('number'), t('integer')];
const DATE_TYPES: readonly TypeDescriptor[] = [t('date'), t('datetime')];
const STRING_ARRAY: TypeDescriptor = arrayOf(t('string'));
const NUMBER_ARRAY: TypeDescriptor = arrayOf(t('number'));

function signature(
  name: string,
  returns: TypeDescriptor,
  params: readonly ParamSpec[],
  options: { readonly minArgs?: number; readonly maxArgs?: number; readonly deprecated?: boolean } = {},
): BuiltinSignature {
  const required = params.filter((entry) => !entry.optional).length;
  return {
    name,
    minArgs: options.minArgs ?? required,
    maxArgs: options.maxArgs ?? params.length,
    returns,
    params,
    deprecated: options.deprecated ?? false,
  };
}

const SIGNATURES: readonly BuiltinSignature[] = [
  signature('toString', t('string'), [param(ANY_TYPES)]),
  signature('toNumber', t('number'), [param(ANY_TYPES)]),
  signature('toBoolean', t('boolean'), [param(ANY_TYPES)]),
  signature('toDate', t('date'), [param([t('string')])]),
  signature('typeOf', t('string'), [param(ANY_TYPES)]),
  signature('isEmpty', t('boolean'), [param(ANY_TYPES)]),

  signature('isUnknown', t('boolean'), [param(ANY_TYPES)]),
  signature('isInapplicable', t('boolean'), [param(ANY_TYPES)]),
  signature('isAbsent', t('boolean'), [param(ANY_TYPES)]),
  signature('isKnown', t('boolean'), [param(ANY_TYPES)]),

  signature('len', t('integer'), [param(STRING_TYPES)]),
  signature('graphemeLen', t('integer'), [param(STRING_TYPES)]),
  signature('lower', t('string'), [param(STRING_TYPES)]),
  signature('upper', t('string'), [param(STRING_TYPES)]),
  signature('trim', t('string'), [param(STRING_TYPES)]),
  signature('contains', t('boolean'), [param(STRING_TYPES), param(STRING_TYPES)]),
  signature('startsWith', t('boolean'), [param(STRING_TYPES), param(STRING_TYPES)]),
  signature('endsWith', t('boolean'), [param(STRING_TYPES), param(STRING_TYPES)]),
  signature('replace', t('string'), [param(STRING_TYPES), param(STRING_TYPES), param(STRING_TYPES)]),
  signature('substring', t('string'), [param(STRING_TYPES), param([t('integer')]), param([t('integer')], true)]),
  signature('indexOf', t('integer'), [param(STRING_TYPES), param(STRING_TYPES)]),
  signature('split', arrayOf(t('string')), [param(STRING_TYPES), param(STRING_TYPES)]),
  signature('join', t('string'), [param([arrayOf(ANY)]), param(STRING_TYPES)]),
  signature('matches', t('boolean'), [param(STRING_TYPES), param([t('string')])]),
  signature('slugify', t('string'), [param(STRING_TYPES)]),

  signature('abs', t('number'), [param(NUMBER_TYPES)]),
  signature('ceil', t('integer'), [param(NUMBER_TYPES)]),
  signature('floor', t('integer'), [param(NUMBER_TYPES)]),
  signature('round', t('number'), [
    param(NUMBER_TYPES),
    param([t('integer')], true),
    param([t('string')], true),
  ]),
  signature('min', t('number'), [param(NUMBER_TYPES), param(NUMBER_TYPES)]),
  signature('max', t('number'), [param(NUMBER_TYPES), param(NUMBER_TYPES)]),
  signature('avg', t('number'), [param([NUMBER_ARRAY])]),
  signature('clamp', t('number'), [param(NUMBER_TYPES), param(NUMBER_TYPES), param(NUMBER_TYPES)]),
  signature('pmt', t('number'), [param(NUMBER_TYPES), param([t('integer')]), param(NUMBER_TYPES)]),

  signature('now', t('datetime'), []),
  signature('today', t('date'), []),
  signature('dateAdd', t('date'), [param(DATE_TYPES), param([t('integer')]), param([t('string')])]),
  signature('dateDiff', t('integer'), [param(DATE_TYPES), param(DATE_TYPES), param([t('string')])]),
  signature('year', t('integer'), [param(DATE_TYPES)]),
  signature('month', t('integer'), [param(DATE_TYPES)]),
  signature('day', t('integer'), [param(DATE_TYPES)]),
  signature('weekday', t('integer'), [param(DATE_TYPES)]),
  signature('isBefore', t('boolean'), [param(DATE_TYPES), param(DATE_TYPES)]),
  signature('isAfter', t('boolean'), [param(DATE_TYPES), param(DATE_TYPES)]),
  signature('age', t('integer'), [param(DATE_TYPES)]),

  signature('first', ANY, [param([arrayOf(ANY)])]),
  signature('last', ANY, [param([arrayOf(ANY)])]),
  signature('sort', arrayOf(ANY), [param([arrayOf(ANY)])]),
  signature('unique', arrayOf(ANY), [param([arrayOf(ANY)])]),
  signature('flatten', arrayOf(ANY), [param([arrayOf(ANY)])]),
  signature('take', arrayOf(ANY), [param([arrayOf(ANY)]), param([t('integer')])]),
  signature('skip', arrayOf(ANY), [param([arrayOf(ANY)]), param([t('integer')])]),
  signature('minOf', ANY, [param([arrayOf(ANY)])]),
  signature('maxOf', ANY, [param([arrayOf(ANY)])]),
  signature('count', t('integer'), [param([arrayOf(ANY)])]),
  signature('sum', t('number'), [param([NUMBER_ARRAY])]),

  signature('filledFields', STRING_ARRAY, []),
  signature('isActive', t('boolean'), [param([STRING_ARRAY])]),
  signature('shadow', ANY, [param([STRING_ARRAY])]),
  signature('isOverridden', t('boolean'), [param([STRING_ARRAY])]),

  signature('position', t('integer'), []),

  signature('t', t('display'), [param([t('string')])], { minArgs: 1, maxArgs: Number.POSITIVE_INFINITY }),
  signature('formatDate', t('display'), [param(DATE_TYPES), param([t('string')])]),
  signature('formatMoney', t('display'), [param(NUMBER_TYPES), param([t('string')])]),

  signature('coalesce', ANY, [param(ANY_TYPES)], { minArgs: 1, maxArgs: Number.POSITIVE_INFINITY }),
  signature('ifNull', ANY, [param(ANY_TYPES), param(ANY_TYPES)], { deprecated: true }),
  signature('iif', ANY, [param([t('boolean')]), param(ANY_TYPES), param(ANY_TYPES)], { deprecated: true }),
  signature('orDefault', ANY, [param(ANY_TYPES), param(ANY_TYPES)]),
];

export const BUILTINS: ReadonlyMap<string, BuiltinSignature> = new Map(
  SIGNATURES.map((entry) => [entry.name, entry]),
);

export function builtinSignature(name: string): BuiltinSignature | undefined {
  return BUILTINS.get(name);
}
