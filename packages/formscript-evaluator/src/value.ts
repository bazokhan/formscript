import { Decimal } from '@formscript/decimal';
import { INAPPLICABLE, isAbsent, isEmpty, UNKNOWN } from '@formscript/types';

/** The distinguished error value (Spec-6.1). */
export const ERROR: unique symbol = Symbol('formscript.error');

export type FormValue = unknown;

/** The significant digits a decimal128 holds (Spec-5.28). */
const MAX_SIGNIFICANT_DIGITS = 34;

export function isError(value: unknown): value is typeof ERROR {
  return value === ERROR;
}

export function isTruthy(value: unknown): boolean {
  return value === true;
}

/** The five logical states of the three-valued logic (Spec-6.12). */
export type Truth = 'T' | 'F' | 'N' | 'I' | 'E';

export function truthOf(value: unknown): Truth {
  if (value === true) return 'T';
  if (value === false) return 'F';
  if (value === UNKNOWN) return 'N';
  if (value === INAPPLICABLE) return 'I';
  if (value === ERROR) return 'E';
  return 'E';
}

export function valueOfTruth(truth: Truth): unknown {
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
    default:
      return ERROR;
  }
}

/** Structural equality of two known values (Spec-6.5). */
export function strictEquals(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left instanceof Decimal && right instanceof Decimal) return left.equals(right);
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) return false;
    return left.every((item, index) => strictEquals(item, right[index]));
  }
  if (isPlainObject(left) && isPlainObject(right)) {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    if (leftKeys.length !== rightKeys.length) return false;
    return leftKeys.every(
      (key) => Object.prototype.hasOwnProperty.call(right, key) && strictEquals(left[key], right[key]),
    );
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Strings order by the scalar values of their NFC forms (Spec-5.36).
 *
 * JavaScript compares UTF-16 code units, which puts a supplementary character
 * (a surrogate pair, D800 to DFFF) before U+E000 to U+FFFF; the scalar value
 * does not.
 */
function compareScalars(left: string, right: string): number {
  const a = Array.from(left.normalize('NFC'));
  const b = Array.from(right.normalize('NFC'));
  const length = Math.min(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (a[index] as string).codePointAt(0)! - (b[index] as string).codePointAt(0)!;
    if (difference !== 0) return difference < 0 ? -1 : 1;
  }
  return a.length < b.length ? -1 : a.length > b.length ? 1 : 0;
}

/** Ordered comparison; `null` when the values are not comparable. */
export function compareValues(left: unknown, right: unknown): number | null {
  if (left instanceof Decimal && right instanceof Decimal) return left.compare(right);
  if (typeof left === 'string' && typeof right === 'string') {
    return compareScalars(left, right);
  }
  if (left instanceof Date && right instanceof Date) {
    return left.getTime() < right.getTime() ? -1 : left.getTime() > right.getTime() ? 1 : 0;
  }
  return null;
}

/** A string rendering of a value, for concatenation and messages. */
export function toDisplayString(value: unknown): string {
  if (value === UNKNOWN) return 'null';
  if (value === INAPPLICABLE) return 'inapplicable';
  if (value === ERROR) return '<error>';
  if (value === null) return 'null';
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value instanceof Decimal) return value.toString();
  if (Array.isArray(value)) return `[${value.map(toDisplayString).join(', ')}]`;
  if (value instanceof Date) return value.toISOString();
  if (isPlainObject(value)) {
    return `{${Object.entries(value)
      .map(([key, item]) => `${key}: ${toDisplayString(item)}`)
      .join(', ')}}`;
  }
  return String(value);
}

/** The name of a value's type, for `typeOf` (Spec-6.28). */
export function typeNameOf(value: unknown): string {
  if (value === UNKNOWN) return 'null';
  if (value === INAPPLICABLE) return 'inapplicable';
  if (value === ERROR) return 'error';
  if (value === null) return 'null';
  if (typeof value === 'string') return 'string';
  if (typeof value === 'boolean') return 'boolean';
  if (value instanceof Decimal) return value.isInteger() ? 'integer' : 'number';
  if (Array.isArray(value)) return 'array';
  if (value instanceof Date) return 'date';
  if (isPlainObject(value)) return 'object';
  return 'any';
}

/** Whether a value counts as empty for `??` and `isEmpty` (Spec-5.4). */
export function isEmptyValue(value: unknown): boolean {
  return isEmpty(value);
}

/** Whether a value is one of the two absences. */
export function isAbsence(value: unknown): boolean {
  return isAbsent(value);
}

/** Runs a decimal operation; a value outside the profile's range yields the error value. */
export function decimalOperation<T>(operation: () => T): T | typeof ERROR {
  try {
    return operation();
  } catch {
    return ERROR;
  }
}

/** Converts a host-supplied number into the profile's decimal128 (Spec-5.28). */
export function normalizeValue(value: unknown): unknown {
  if (value instanceof Decimal) return value;
  if (typeof value === 'number') {
    try {
      return Decimal.fromNumber(value);
    } catch {
      return ERROR;
    }
  }
  if (Array.isArray(value)) return value.map(normalizeValue);
  if (value instanceof Date) return value;
  if (isPlainObject(value)) {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) result[key] = normalizeValue(item);
    return result;
  }
  return value;
}

function significantDigits(text: string): number {
  const mantissa = (text.split(/[eE]/)[0] ?? '').replace(/[^0-9]/g, '');
  return mantissa.replace(/^0+/, '').replace(/0+$/, '').length;
}

/**
 * The value of a numeric literal. The lexer rejects a literal the profile's
 * number domain cannot represent (Spec-5.30), so this only has to fail if it
 * is handed one anyway.
 */
export function numberLiteral(raw: string): unknown {
  const text = raw.replace(/_/g, '');
  if (significantDigits(text) > MAX_SIGNIFICANT_DIGITS) return ERROR;
  try {
    return Decimal.fromString(text);
  } catch {
    return ERROR;
  }
}
