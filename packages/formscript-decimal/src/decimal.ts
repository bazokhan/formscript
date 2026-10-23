/**
 * Exact decimal128 arithmetic for the `number` type: value = coefficient x 10^exponent.
 * Every operation is bigint-exact; round-half-even to 34 significant digits (specification §5.6).
 */

export class DecimalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DecimalError';
  }
}

const MAX_PRECISION = 34;
const MIN_ADJUSTED_EXPONENT = -6143;
const MAX_ADJUSTED_EXPONENT = 6144;

/** Plain positional notation is used for adjusted exponents in this window. */
const PLAIN_LOWEST_ADJUSTED = -6;
const PLAIN_HIGHEST_ADJUSTED = 20;

const DECIMAL_PATTERN = /^([+-]?)(\d(?:_?\d)*)(?:\.(\d(?:_?\d)*))?(?:[eE]([+-]?\d(?:_?\d)*))?$/;

const INT64_MIN = -(2n ** 63n);
const INT64_MAX = 2n ** 63n - 1n;

interface Parts {
  readonly coefficient: bigint;
  readonly exponent: number;
}

function absolute(value: bigint): bigint {
  return value < 0n ? -value : value;
}

function digitCount(value: bigint): number {
  return value.toString().length;
}

function powerOfTen(exponent: number): bigint {
  return 10n ** BigInt(exponent);
}

function stripTrailingZeros(parts: Parts): Parts {
  if (parts.coefficient === 0n) return { coefficient: 0n, exponent: 0 };
  let coefficient = parts.coefficient;
  let exponent = parts.exponent;
  while (coefficient % 10n === 0n) {
    coefficient /= 10n;
    exponent += 1;
  }
  return { coefficient, exponent };
}

/** Drops the surplus digits, breaking an exact half towards the even last retained digit. */
function roundHalfEven(parts: Parts): Parts {
  const negative = parts.coefficient < 0n;
  const magnitude = absolute(parts.coefficient);
  const digits = digitCount(magnitude);
  if (digits <= MAX_PRECISION) return parts;
  const dropped = digits - MAX_PRECISION;
  const divisor = powerOfTen(dropped);
  const quotient = magnitude / divisor;
  const remainder = magnitude % divisor;
  const half = divisor / 2n;
  const up = remainder > half || (remainder === half && quotient % 2n !== 0n);
  const rounded = up ? quotient + 1n : quotient;
  return { coefficient: negative ? -rounded : rounded, exponent: parts.exponent + dropped };
}

function adjustedExponent(parts: Parts): number {
  if (parts.coefficient === 0n) return 0;
  return parts.exponent + digitCount(absolute(parts.coefficient)) - 1;
}

function assertInRange(parts: Parts): void {
  const adjusted = adjustedExponent(parts);
  if (adjusted > MAX_ADJUSTED_EXPONENT) {
    throw new DecimalError(
      `decimal overflow: adjusted exponent ${adjusted} exceeds ${MAX_ADJUSTED_EXPONENT}`,
    );
  }
  if (adjusted < MIN_ADJUSTED_EXPONENT) {
    throw new DecimalError(
      `decimal underflow: adjusted exponent ${adjusted} is below ${MIN_ADJUSTED_EXPONENT}`,
    );
  }
}

function compareMagnitudes(a: bigint, aExponent: number, b: bigint, bExponent: number): -1 | 0 | 1 {
  if (a === 0n && b === 0n) return 0;
  if (a === 0n) return -1;
  if (b === 0n) return 1;
  const exponent = aExponent < bExponent ? aExponent : bExponent;
  const left = a * powerOfTen(aExponent - exponent);
  const right = b * powerOfTen(bExponent - exponent);
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

interface Quotient {
  /** Significant digits without leading zeros. */
  readonly digits: string;
  /** Exponent of the leading digit. */
  readonly adjusted: number;
  /** True when non-zero digits follow those returned. */
  readonly sticky: boolean;
}

/** Long division of `a` by `b`, returning at most `maxDigits` significant digits. */
function quotientDigits(a: bigint, b: bigint, maxDigits: number): Quotient {
  const integerPart = a / b;
  let remainder = a % b;

  if (integerPart > 0n) {
    const text = integerPart.toString();
    const adjusted = text.length - 1;
    if (text.length > maxDigits) {
      const dropped = text.slice(maxDigits);
      return {
        digits: text.slice(0, maxDigits),
        adjusted,
        sticky: /[1-9]/.test(dropped) || remainder !== 0n,
      };
    }
    let digits = text;
    while (digits.length < maxDigits && remainder !== 0n) {
      remainder *= 10n;
      const digit = remainder / b;
      remainder %= b;
      digits += digit.toString();
    }
    return { digits, adjusted, sticky: remainder !== 0n };
  }

  let leadingZeros = 0;
  let digits = '';
  while (digits.length < maxDigits && remainder !== 0n) {
    remainder *= 10n;
    const digit = remainder / b;
    remainder %= b;
    if (digits === '' && digit === 0n) {
      leadingZeros += 1;
      continue;
    }
    digits += digit.toString();
  }
  return { digits, adjusted: -(leadingZeros + 1), sticky: remainder !== 0n };
}

/** Exact decimal expansion of a double, before any rounding to 34 digits. */
function doubleParts(value: number): Parts {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  const bits = view.getBigUint64(0);
  const negative = (bits >> 63n) & 1n;
  const biased = Number((bits >> 52n) & 0x7ffn);
  const fraction = bits & 0xfffffffffffffn;

  let mantissa: bigint;
  let exponent: number;
  if (biased === 0) {
    mantissa = fraction;
    exponent = -1074;
  } else {
    mantissa = fraction | (1n << 52n);
    exponent = biased - 1075;
  }

  let coefficient: bigint;
  if (exponent >= 0) {
    coefficient = mantissa << BigInt(exponent);
    exponent = 0;
  } else {
    coefficient = mantissa * 5n ** BigInt(-exponent);
  }
  return { coefficient: negative === 1n ? -coefficient : coefficient, exponent };
}

function integerOf(value: number): bigint {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new DecimalError(`not an integer: ${value}`);
  }
  return BigInt(value);
}

export class Decimal {
  static readonly ZERO: Decimal = new Decimal(0n, 0);
  static readonly ONE: Decimal = new Decimal(1n, 0);

  readonly coefficient: bigint;
  readonly exponent: number;

  private constructor(coefficient: bigint, exponent: number) {
    this.coefficient = coefficient;
    this.exponent = exponent;
  }

  static fromInt(value: bigint | number): Decimal {
    const coefficient = typeof value === 'bigint' ? value : integerOf(value);
    return Decimal.makeExact(coefficient, 0);
  }

  /** The exact decimal expansion of the double, correctly rounded to 34 digits. */
  static fromNumber(value: number): Decimal {
    if (!Number.isFinite(value)) {
      throw new DecimalError(`not a finite number: ${value}`);
    }
    if (Number.isInteger(value)) return Decimal.make(integerOf(value), 0);
    const parts = doubleParts(value);
    return Decimal.make(parts.coefficient, parts.exponent);
  }

  /** Builds a value from its parts, normalised exactly like the other factories. */
  static fromParts(coefficient: bigint, exponent: number): Decimal {
    return Decimal.make(coefficient, exponent);
  }

  static fromString(text: string): Decimal {
    const match = DECIMAL_PATTERN.exec(text);
    if (!match) {
      throw new DecimalError(`invalid decimal literal: ${JSON.stringify(text)}`);
    }
    const integerDigits = (match[2] ?? '').replace(/_/g, '');
    const fractionDigits = (match[3] ?? '').replace(/_/g, '');
    const exponentText = (match[4] ?? '').replace(/_/g, '');

    const digits = `${integerDigits}${fractionDigits}`.replace(/^0+/, '');
    if (digits === '') return Decimal.ZERO;

    const significant = digits.replace(/0+$/, '');
    const trailingZeros = digits.length - significant.length;
    if (significant.length > MAX_PRECISION) {
      throw new DecimalError(
        `literal has ${significant.length} significant digits, more than the ${MAX_PRECISION} a decimal128 holds`,
      );
    }

    const writtenExponent = exponentText === '' ? 0 : Number(exponentText);
    const exponent = writtenExponent - fractionDigits.length + trailingZeros;
    const adjusted = exponent + significant.length - 1;
    if (adjusted > MAX_ADJUSTED_EXPONENT || adjusted < MIN_ADJUSTED_EXPONENT) {
      throw new DecimalError(
        `literal is outside the decimal128 range: adjusted exponent ${adjusted}`,
      );
    }

    const sign = match[1] === '-' ? -1n : 1n;
    return Decimal.makeExact(sign * BigInt(significant), exponent);
  }

  add(other: Decimal): Decimal {
    const exponent = this.exponent < other.exponent ? this.exponent : other.exponent;
    const left = this.coefficient * powerOfTen(this.exponent - exponent);
    const right = other.coefficient * powerOfTen(other.exponent - exponent);
    return Decimal.make(left + right, exponent);
  }

  sub(other: Decimal): Decimal {
    const exponent = this.exponent < other.exponent ? this.exponent : other.exponent;
    const left = this.coefficient * powerOfTen(this.exponent - exponent);
    const right = other.coefficient * powerOfTen(other.exponent - exponent);
    return Decimal.make(left - right, exponent);
  }

  mul(other: Decimal): Decimal {
    return Decimal.make(this.coefficient * other.coefficient, this.exponent + other.exponent);
  }

  div(other: Decimal): Decimal {
    if (other.coefficient === 0n) {
      throw new DecimalError('division by zero');
    }
    if (this.coefficient === 0n) return Decimal.ZERO;

    const negative = (this.coefficient < 0n) !== (other.coefficient < 0n);
    const shift = this.exponent - other.exponent;
    let numerator = absolute(this.coefficient);
    let denominator = absolute(other.coefficient);
    if (shift >= 0) numerator *= powerOfTen(shift);
    else denominator *= powerOfTen(-shift);

    const quotient = quotientDigits(numerator, denominator, MAX_PRECISION + 1);
    if (quotient.digits.length <= MAX_PRECISION) {
      const coefficient = BigInt(quotient.digits);
      const exponent = quotient.adjusted - (quotient.digits.length - 1);
      return Decimal.make(negative ? -coefficient : coefficient, exponent);
    }

    const kept = quotient.digits.slice(0, MAX_PRECISION);
    const guard = quotient.digits.charAt(MAX_PRECISION);
    let coefficient = BigInt(kept);
    if (guard > '5') coefficient += 1n;
    else if (guard === '5' && (quotient.sticky || coefficient % 2n !== 0n)) coefficient += 1n;
    const exponent = quotient.adjusted - (MAX_PRECISION - 1);
    return Decimal.make(negative ? -coefficient : coefficient, exponent);
  }

  /** The largest integer not greater than this value. */
  floor(): Decimal {
    if (this.isInteger()) return this;
    const truncated = this.truncate();
    return this.isNegative() ? truncated.sub(Decimal.ONE) : truncated;
  }

  /** The smallest integer not less than this value. */
  ceil(): Decimal {
    if (this.isInteger()) return this;
    const truncated = this.truncate();
    return this.isNegative() ? truncated : truncated.add(Decimal.ONE);
  }

  /** The integer part of this value, toward zero. */
  truncate(): Decimal {
    if (this.isInteger()) return this;
    return Decimal.make(this.coefficient / powerOfTen(-this.exponent), 0);
  }

  /**
   * Rounds to `places` decimal places. `half_up` breaks a tie away from zero,
   * `half_even` breaks it toward the even last retained digit.
   */
  round(places: number, mode: 'half_up' | 'half_even'): Decimal {
    if (!Number.isInteger(places)) {
      throw new DecimalError(`not an integer number of places: ${places}`);
    }
    if (places >= -this.exponent) return this;
    if (places < -(MAX_ADJUSTED_EXPONENT + 2)) return Decimal.ZERO;
    const shift = this.exponent + places;
    if (shift >= 0) return Decimal.make(this.coefficient * powerOfTen(shift), -places);
    const divisor = powerOfTen(-shift);
    const quotient = this.coefficient / divisor;
    const remainder = absolute(this.coefficient % divisor);
    const half = divisor / 2n;
    const tie = remainder === half;
    const away = tie && (mode === 'half_up' || quotient % 2n !== 0n);
    const rounded = remainder > half || away
      ? this.coefficient < 0n
        ? quotient - 1n
        : quotient + 1n
      : quotient;
    return Decimal.make(rounded, -places);
  }

  /** The truncated remainder `a - b * trunc(a / b)`, computed exactly (Spec-5.30). */
  modTrunc(other: Decimal): Decimal {
    if (other.coefficient === 0n) throw new DecimalError('division by zero');
    if (this.coefficient === 0n) return Decimal.ZERO;
    const shift = this.exponent - other.exponent;
    let numerator = this.coefficient;
    let denominator = other.coefficient;
    if (shift >= 0) numerator *= powerOfTen(shift);
    else denominator *= powerOfTen(-shift);
    const quotient = numerator / denominator;
    const exponent = this.exponent < other.exponent ? this.exponent : other.exponent;
    const left = this.coefficient * powerOfTen(this.exponent - exponent);
    const right = other.coefficient * quotient * powerOfTen(other.exponent - exponent);
    return Decimal.make(left - right, exponent);
  }

  /** An integer power; a negative exponent means `1 / this^n` (Spec-6.33). */
  pow(other: Decimal): Decimal {
    if (!other.isInteger()) throw new DecimalError('exponent is not an integer');
    const exponent = other.toBigInt();
    if (exponent === 0n) return Decimal.ONE;
    const negative = exponent < 0n;
    const result = Decimal.integerPower(this, negative ? -exponent : exponent);
    return negative ? Decimal.ONE.div(result) : result;
  }

  neg(): Decimal {
    if (this.coefficient === 0n) return Decimal.ZERO;
    return new Decimal(-this.coefficient, this.exponent);
  }

  abs(): Decimal {
    if (this.coefficient < 0n) return new Decimal(-this.coefficient, this.exponent);
    return this;
  }

  compare(other: Decimal): -1 | 0 | 1 {
    const left = this.coefficient;
    const right = other.coefficient;
    if (left === 0n && right === 0n) return 0;
    const leftNegative = left < 0n;
    const rightNegative = right < 0n;
    if (leftNegative !== rightNegative) return leftNegative ? -1 : 1;
    const magnitude = compareMagnitudes(
      absolute(left),
      this.exponent,
      absolute(right),
      other.exponent,
    );
    if (magnitude === 0) return 0;
    return leftNegative ? (magnitude === 1 ? -1 : 1) : magnitude;
  }

  equals(other: Decimal): boolean {
    return this.compare(other) === 0;
  }

  isZero(): boolean {
    return this.coefficient === 0n;
  }

  isNegative(): boolean {
    return this.coefficient < 0n;
  }

  isInteger(): boolean {
    if (this.coefficient === 0n) return true;
    if (this.exponent >= 0) return true;
    const scale = -this.exponent;
    if (scale > digitCount(absolute(this.coefficient))) return false;
    return this.coefficient % powerOfTen(scale) === 0n;
  }

  /** Always true: this representation has no infinities and no NaN. */
  isFinite(): boolean {
    return true;
  }

  /** True when the value is an integer inside the signed 64-bit range. */
  fitsInt64(): boolean {
    if (!this.isInteger()) return false;
    const value = this.toBigInt();
    return value >= INT64_MIN && value <= INT64_MAX;
  }

  /** Canonical decimal form: plain positional notation, or scientific outside its window. */
  toString(): string {
    if (this.coefficient === 0n) return '0';
    const digits = absolute(this.coefficient).toString();
    const adjusted = this.exponent + digits.length - 1;
    if (adjusted < PLAIN_LOWEST_ADJUSTED || adjusted > PLAIN_HIGHEST_ADJUSTED) {
      return this.toExponentString();
    }
    const point = digits.length + this.exponent;
    let text: string;
    if (point <= 0) text = `0.${'0'.repeat(-point)}${digits}`;
    else if (point >= digits.length) text = digits + '0'.repeat(point - digits.length);
    else text = `${digits.slice(0, point)}.${digits.slice(point)}`;
    return this.coefficient < 0n ? `-${text}` : text;
  }

  /** Scientific form with an explicit exponent sign, e.g. `1.5E+3`. */
  toExponentString(): string {
    if (this.coefficient === 0n) return '0E+0';
    const digits = absolute(this.coefficient).toString();
    const adjusted = this.exponent + digits.length - 1;
    const mantissa = digits.length > 1 ? `${digits.slice(0, 1)}.${digits.slice(1)}` : digits;
    const sign = adjusted < 0 ? '-' : '+';
    const magnitude = adjusted < 0 ? -adjusted : adjusted;
    return `${this.coefficient < 0n ? '-' : ''}${mantissa}E${sign}${magnitude}`;
  }

  /** Lossy: the nearest IEEE 754 double. */
  toNumber(): number {
    return Number(this.toString());
  }

  toBigInt(): bigint {
    if (!this.isInteger()) {
      throw new DecimalError('value is not an integer');
    }
    if (this.exponent >= 0) return this.coefficient * powerOfTen(this.exponent);
    return this.coefficient / powerOfTen(-this.exponent);
  }

  /** Multiplies, refusing a product whose exponent would leave the range. */
  private static multiplyWithinRange(left: Decimal, right: Decimal): Decimal {
    const adjusted =
      left.exponent +
      right.exponent +
      digitCount(absolute(left.coefficient)) +
      digitCount(absolute(right.coefficient)) -
      1;
    if (adjusted > MAX_ADJUSTED_EXPONENT) {
      throw new DecimalError(
        `decimal overflow: adjusted exponent ${adjusted} exceeds ${MAX_ADJUSTED_EXPONENT}`,
      );
    }
    return left.mul(right);
  }

  private static integerPower(base: Decimal, exponent: bigint): Decimal {
    let remaining = exponent;
    let result = Decimal.ONE;
    let factor = base;
    while (remaining > 0n) {
      if (remaining & 1n) result = Decimal.multiplyWithinRange(result, factor);
      remaining >>= 1n;
      if (remaining > 0n) factor = Decimal.multiplyWithinRange(factor, factor);
    }
    return result;
  }

  private static make(coefficient: bigint, exponent: number): Decimal {
    const rounded = roundHalfEven(stripTrailingZeros({ coefficient, exponent }));
    const normalized = stripTrailingZeros(rounded);
    assertInRange(normalized);
    return new Decimal(normalized.coefficient, normalized.exponent);
  }

  private static makeExact(coefficient: bigint, exponent: number): Decimal {
    const normalized = stripTrailingZeros({ coefficient, exponent });
    const digits =
      normalized.coefficient === 0n ? 0 : digitCount(absolute(normalized.coefficient));
    if (digits > MAX_PRECISION) {
      throw new DecimalError(
        `value has ${digits} significant digits, more than the ${MAX_PRECISION} a decimal128 holds`,
      );
    }
    assertInRange(normalized);
    return new Decimal(normalized.coefficient, normalized.exponent);
  }
}
