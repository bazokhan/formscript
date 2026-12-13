import { Decimal } from '@formscript/decimal';
import { strictEquals } from '@formscript/evaluator';
import { isEmpty, type TypeDescriptor } from '@formscript/types';
import { analyzePattern, type PatternInfo } from './regex-length.js';

export interface NumericRange {
  readonly min: Decimal | null;
  readonly max: Decimal | null;
}

export interface LengthRange {
  readonly min: number;
  readonly max: number | null;
}

export interface PatternSource {
  readonly source: string;
  readonly info: PatternInfo;
}

export interface Domain {
  readonly numeric: NumericRange | null;
  readonly length: LengthRange | null;
  readonly finite: readonly unknown[] | null;
  readonly excluded: readonly unknown[];
  readonly patterns: readonly PatternSource[];
  readonly multipleOf: readonly Decimal[];
  /** Whether the empty content is excluded by a `required` constraint. */
  readonly nonEmpty: boolean;
  /** Whether the domain is restricted to integers. */
  readonly integral: boolean;
}

export const UNRESTRICTED: Domain = {
  numeric: null,
  length: null,
  finite: null,
  excluded: [],
  patterns: [],
  multipleOf: [],
  nonEmpty: false,
  integral: false,
};

function intersectNumeric(left: NumericRange | null, right: NumericRange | null): NumericRange | null {
  if (left === null) return right;
  if (right === null) return left;
  const min = left.min !== null && right.min !== null ? (left.min.compare(right.min) >= 0 ? left.min : right.min) : left.min ?? right.min;
  const max = left.max !== null && right.max !== null ? (left.max.compare(right.max) <= 0 ? left.max : right.max) : left.max ?? right.max;
  return { min, max };
}

function intersectLength(left: LengthRange | null, right: LengthRange | null): LengthRange | null {
  if (left === null) return right;
  if (right === null) return left;
  return {
    min: Math.max(left.min, right.min),
    max: left.max === null ? right.max : right.max === null ? left.max : Math.min(left.max, right.max),
  };
}

function intersectFinite(left: readonly unknown[] | null, right: readonly unknown[] | null): readonly unknown[] | null {
  if (left === null) return right;
  if (right === null) return left;
  return left.filter((value) => right.some((other) => strictEquals(value, other)));
}

/** The intersection of two domains (Spec-10.21). */
export function intersectDomains(left: Domain, right: Domain): Domain {
  return {
    numeric: intersectNumeric(left.numeric, right.numeric),
    length: intersectLength(left.length, right.length),
    finite: intersectFinite(left.finite, right.finite),
    excluded: [...left.excluded, ...right.excluded],
    patterns: [...left.patterns, ...right.patterns],
    multipleOf: [...left.multipleOf, ...right.multipleOf],
    nonEmpty: left.nonEmpty || right.nonEmpty,
    integral: left.integral || right.integral,
  };
}

function toDecimal(value: number): Decimal | null {
  try {
    return Decimal.fromNumber(value);
  } catch {
    return null;
  }
}

/** The domain a declared type admits (Spec-10.21). */
export function typeDomain(type: TypeDescriptor): Domain {
  const bound = type.bound;
  switch (type.name) {
    case 'string':
      return {
        ...UNRESTRICTED,
        length: { min: bound?.min ?? 0, max: bound?.max ?? null },
      };
    case 'number':
    case 'integer': {
      const min = bound?.min === undefined ? null : toDecimal(bound.min);
      const max = bound?.max === undefined ? null : toDecimal(bound.max);
      return {
        ...UNRESTRICTED,
        numeric: { min, max },
        integral: type.name === 'integer',
      };
    }
    case 'enum':
      return { ...UNRESTRICTED, finite: [...(type.options ?? [])] };
    case 'boolean':
      return { ...UNRESTRICTED, finite: [true, false] };
    case 'array':
      return {
        ...UNRESTRICTED,
        length: { min: bound?.min ?? 0, max: bound?.max ?? null },
      };
    default:
      return UNRESTRICTED;
  }
}

function asDecimal(value: unknown): Decimal | null {
  if (value instanceof Decimal) return value;
  if (typeof value === 'number') return toDecimal(value);
  return null;
}

function inNumericRange(value: unknown, range: NumericRange): boolean {
  const decimal = asDecimal(value);
  if (decimal === null) return true;
  if (range.min !== null && decimal.compare(range.min) < 0) return false;
  if (range.max !== null && decimal.compare(range.max) > 0) return false;
  return true;
}

function inLengthRange(value: unknown, range: LengthRange): boolean {
  if (typeof value !== 'string') return true;
  const length = [...value.normalize('NFC')].length;
  if (length < range.min) return false;
  if (range.max !== null && length > range.max) return false;
  return true;
}

function matchesSource(value: unknown, pattern: PatternSource): boolean {
  if (typeof value !== 'string') return true;
  try {
    return new RegExp(pattern.source, 'u').test(value.normalize('NFC'));
  } catch {
    return true;
  }
}

/** The lengths a string domain accepts, after the patterns are applied. */
export function acceptableLengths(domain: Domain): { lo: number; hi: number | null } {
  let lo = domain.length?.min ?? 0;
  let hi = domain.length?.max ?? null;

  for (const pattern of domain.patterns) {
    const info = pattern.info;
    if (info.empty) return { lo: 1, hi: 0 };
    if (info.minLength !== null) lo = Math.max(lo, info.minLength);
    if (info.anchored && info.maxLength !== null) {
      hi = hi === null ? info.maxLength : Math.min(hi, info.maxLength);
    }
  }

  return { lo, hi };
}

function gcd(left: bigint, right: bigint): bigint {
  let a = left < 0n ? -left : left;
  let b = right < 0n ? -right : right;
  while (b !== 0n) {
    const remainder = a % b;
    a = b;
    b = remainder;
  }
  return a;
}

/**
 * The smallest value that is both whole and a multiple of the step.
 *
 * A whole value that is a multiple of the step is a multiple of this one, so it
 * is the lattice the search steps along. `0.5` gives `1`, `0.7` gives `7` and
 * `0.25` gives `1`: a multiple of `0.5` is whole only when the count is even, a
 * multiple of `0.7` is whole only at a multiple of ten counts, and every multiple
 * of `0.25` at a multiple of four.
 */
function wholeMultiple(step: Decimal): Decimal {
  const magnitude = step.abs();
  if (magnitude.isInteger()) return magnitude;

  let scaled = magnitude;
  let scale = 1n;
  while (!scaled.isInteger()) {
    scaled = scaled.mul(Decimal.fromInt(10));
    scale *= 10n;
  }
  // The step is `scaled / scale` in lowest terms up to a common factor, so the
  // whole multiples of the step are the multiples of `scaled / gcd`.
  const divisor = gcd(scaled.toBigInt(), scale);
  return Decimal.fromInt(scaled.toBigInt() / divisor);
}

/**
 * Whether the interval holds a multiple of the step (Spec-10.23).
 *
 * The search starts at the smallest acceptable value at or above the lower
 * bound: the smallest multiple of the lattice, which is the step itself unless
 * the field is integral, in which case it is the smallest whole multiple of the
 * step. A value that is not whole is not a candidate that has to be rejected -
 * the next multiple may be whole - so the interval is empty only when the first
 * acceptable value lies above the upper bound.
 */
function intervalHasMultiple(range: NumericRange, step: Decimal, integral: boolean): boolean {
  if (range.min === null || range.max === null) return true;
  if (step.isZero()) return true;
  try {
    const lattice = integral ? wholeMultiple(step) : step.abs();
    if (lattice.isZero()) return true;
    const candidate = range.min.div(lattice).ceil().mul(lattice);
    return candidate.compare(range.max) <= 0;
  } catch {
    return true;
  }
}

/** Whether the domain is provably empty (Spec-10.23, Spec-10.24). */
export function isEmptyDomain(domain: Domain): boolean {
  if (domain.finite !== null) {
    let candidates = domain.finite.filter(
      (value) => !domain.excluded.some((excluded) => strictEquals(excluded, value)),
    );
    if (domain.nonEmpty) candidates = candidates.filter((value) => !isEmpty(value));
    if (domain.length !== null) candidates = candidates.filter((value) => inLengthRange(value, domain.length as LengthRange));
    if (domain.numeric !== null) candidates = candidates.filter((value) => inNumericRange(value, domain.numeric as NumericRange));
    for (const pattern of domain.patterns) {
      candidates = candidates.filter((value) => matchesSource(value, pattern));
    }
    return candidates.length === 0;
  }

  if (domain.numeric !== null) {
    const range = domain.numeric;
    if (range.min !== null && range.max !== null && range.min.compare(range.max) > 0) return true;
    for (const step of domain.multipleOf) {
      if (!intervalHasMultiple(range, step, domain.integral)) return true;
    }
    return false;
  }

  if (domain.length !== null) {
    const { lo, hi } = acceptableLengths(domain);
    if (hi !== null && lo > hi) return true;
    if (domain.nonEmpty && lo === 0 && hi === 0) return true;
    return false;
  }

  for (const pattern of domain.patterns) {
    if (pattern.info.empty) return true;
  }
  return false;
}

/** A pattern's analysis, or `null` when the pattern cannot be used. */
export function patternSource(source: string): PatternSource | null {
  const info = analyzePattern(source);
  if (!info.valid) return null;
  return { source, info };
}
