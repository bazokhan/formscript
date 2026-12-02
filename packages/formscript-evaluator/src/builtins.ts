import { Decimal } from '@formscript/decimal';
import { INAPPLICABLE, isEmpty, UNKNOWN } from '@formscript/types';
import {
  ERROR,
  compareValues,
  decimalOperation,
  normalizeValue,
  strictEquals,
  toDisplayString,
  typeNameOf,
} from './value.js';

export interface BuiltinContext {
  now(): Date;
  locale(): string;
  text?(key: string, args: readonly unknown[]): string | null;
  filledFields?(): readonly string[];
  isActive?(path: readonly string[]): boolean;
  shadow?(path: readonly string[]): unknown;
  isOverridden?(path: readonly string[]): boolean;
  /** The 1-based position of the current element within its repeat (Spec-6.54). */
  position?(): number | null;
}

export type Builtin = (args: readonly unknown[]) => unknown;

/**
 * The builtins that handle absence themselves (Spec-6.28). Every other builtin
 * is strict (Spec-6.8), so the evaluator propagates an absent argument as
 * absence instead of dispatching to it.
 */
export const ABSENCE_AWARE_BUILTINS: ReadonlySet<string> = new Set([
  'isEmpty',
  'isUnknown',
  'isInapplicable',
  'isAbsent',
  'isKnown',
  'typeOf',
  'coalesce',
  'ifNull',
  'iif',
  'orDefault',
  'filledFields',
  'isActive',
  'shadow',
  'isOverridden',
  'count',
  't',
  'formatDate',
  'formatMoney',
]);

const DAY = 86_400_000;

function strictString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** Whether a value is one of the two absences (Spec-5.23). */
function isAbsentValue(value: unknown): boolean {
  return value === UNKNOWN || value === INAPPLICABLE;
}

/** A numeric argument of the data plane, as a decimal (Spec-5.28). */
function decimalValue(value: unknown): Decimal | null {
  if (value instanceof Decimal) return value;
  if (typeof value === 'number') {
    try {
      return Decimal.fromNumber(value);
    } catch {
      return null;
    }
  }
  return null;
}

/** A count argument as a JavaScript index; the data plane keeps counts in `Decimal`. */
function indexValue(value: unknown): number | null {
  const decimal = decimalValue(value);
  if (decimal === null || !decimal.isInteger() || !decimal.fitsInt64()) return null;
  return Number(decimal.toBigInt());
}

function strictArray(value: unknown): unknown[] | null {
  return Array.isArray(value) ? value : null;
}

function strictDate(value: unknown): Date | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

function graphemeCount(text: string): number {
  const Segmenter = (Intl as unknown as { Segmenter?: new (
    locales: string,
    options: { granularity: string },
  ) => { segment(input: string): Iterable<{ segment: string }> } }).Segmenter;
  if (!Segmenter) return [...text].length;
  let count = 0;
  for (const _ of new Segmenter('en', { granularity: 'grapheme' }).segment(text)) count += 1;
  return count;
}

function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

type RoundMode = 'half_up' | 'half_even';

function dateAdd(date: Date, amount: number, unit: string): Date | null {
  const result = new Date(date.getTime());
  switch (unit) {
    case 'y': {
      // The day is clamped to the last valid day of the month the years land in.
      const year = result.getUTCFullYear() + amount;
      const month = result.getUTCMonth();
      const day = Math.min(result.getUTCDate(), daysInMonth(year, month));
      result.setUTCFullYear(year, month, day);
      break;
    }
    case 'mo': {
      const months = result.getUTCFullYear() * 12 + result.getUTCMonth() + amount;
      const year = Math.floor(months / 12);
      const month = ((months % 12) + 12) % 12;
      const day = Math.min(result.getUTCDate(), daysInMonth(year, month));
      result.setUTCFullYear(year, month, day);
      break;
    }
    case 'w':
      result.setTime(result.getTime() + amount * 7 * DAY);
      break;
    case 'd':
      result.setTime(result.getTime() + amount * DAY);
      break;
    case 'h':
      result.setTime(result.getTime() + amount * 3_600_000);
      break;
    case 'm':
      result.setTime(result.getTime() + amount * 60_000);
      break;
    case 's':
      result.setTime(result.getTime() + amount * 1_000);
      break;
    default:
      return null;
  }
  return result;
}

/**
 * The whole months or years from one instant to another, truncated toward zero.
 *
 * Spec-5.38 counts whole units: `n` units fit when adding `n` of them to `from`,
 * with the day clamped to the last valid day, does not pass `to`. Subtracting
 * the calendar fields would count 31 January to 1 March as two months, when
 * 31 January plus two months is 31 March.
 */
function wholeCalendarUnits(from: Date, to: Date, unit: 'y' | 'mo'): number {
  const direction = to.getTime() >= from.getTime() ? 1 : -1;
  const months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth());
  let count = Math.trunc(months / (unit === 'y' ? 12 : 1));
  const fits = (n: number): boolean => {
    const moved = dateAdd(from, n, unit);
    return moved !== null && direction * (moved.getTime() - to.getTime()) <= 0;
  };
  while (count !== 0 && !fits(count)) count -= direction;
  while (fits(count + direction)) count += direction;
  return count;
}

function dateDiff(from: Date, to: Date, unit: string): number | null {
  switch (unit) {
    case 'y':
    case 'mo':
      return wholeCalendarUnits(from, to, unit);
    case 'w':
      return Math.trunc((to.getTime() - from.getTime()) / (7 * DAY));
    case 'd':
      return Math.trunc((to.getTime() - from.getTime()) / DAY);
    case 'h':
      return Math.trunc((to.getTime() - from.getTime()) / 3_600_000);
    case 'm':
      return Math.trunc((to.getTime() - from.getTime()) / 60_000);
    case 's':
      return Math.trunc((to.getTime() - from.getTime()) / 1_000);
    default:
      return null;
  }
}

/**
 * The age in whole calendar years (Spec-5.46).
 *
 * The anniversary is the birth month and day in the current year, except that a 29
 * February birth date reaches its anniversary on 1 March in a non-leap year
 * (Spec-5.38).
 */
function ageInYears(birth: Date, today: Date): number {
  const years = today.getUTCFullYear() - birth.getUTCFullYear();
  if (years < 0) return years;
  const birthMonth = birth.getUTCMonth();
  const birthDay = birth.getUTCDate();
  const year = today.getUTCFullYear();
  // A 29 February birth date reaches its anniversary on 1 March in a non-leap year.
  const leap = !(birthMonth === 1 && birthDay === 29 && !isLeapYear(year));
  const anniversary = Date.UTC(year, leap ? birthMonth : 2, leap ? birthDay : 1);
  return anniversary > today.getTime() ? years - 1 : years;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  const lengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (month === 1 && isLeapYear(year)) return 29;
  return lengths[month] ?? 30;
}

function formatMoney(amount: Decimal, currency: string): string {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount.toNumber());
  } catch {
    return `${currency} ${amount.toNumber().toFixed(2)}`;
  }
}

function formatDate(date: Date, pattern: string): string {
  const pad = (value: number, width = 2): string => String(value).padStart(width, '0');
  const monthName = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return pattern
    .replace(/yyyy/g, pad(date.getUTCFullYear(), 4))
    .replace(/MM/g, pad(date.getUTCMonth() + 1))
    .replace(/dd/g, pad(date.getUTCDate()))
    .replace(/HH/g, pad(date.getUTCHours()))
    .replace(/mm/g, pad(date.getUTCMinutes()))
    .replace(/ss/g, pad(date.getUTCSeconds()))
    .replace(/MMMM/g, monthName[date.getUTCMonth()] ?? '')
    .replace(/MMM/g, (monthName[date.getUTCMonth()] ?? '').slice(0, 3));
}

/** The level payment for a fully amortising loan (Spec-6.32). */
function payment(rate: Decimal, periods: Decimal, principal: Decimal): Decimal | typeof ERROR {
  if (!periods.isInteger() || periods.compare(Decimal.ZERO) <= 0) return ERROR;
  const count = periods.toBigInt();
  if (rate.isZero()) return principal.div(Decimal.fromInt(count));
  const discount = Decimal.ONE.add(rate).pow(Decimal.fromInt(-count));
  const denominator = Decimal.ONE.sub(discount);
  if (denominator.isZero()) return ERROR;
  return principal.mul(rate).div(denominator);
}

/** The sum of a collection of decimals. */
function sumDecimals(values: readonly Decimal[]): Decimal {
  let total = Decimal.ZERO;
  for (const value of values) total = total.add(value);
  return total;
}

/** The decimals of a numeric collection, or `null` when one item is not a number. */
function decimalsOf(array: readonly unknown[]): Decimal[] | null {
  const values: Decimal[] = [];
  for (const item of array) {
    const value = decimalValue(item);
    if (value === null) return null;
    values.push(value);
  }
  return values;
}

export function builtinsFor(context: BuiltinContext): Record<string, Builtin> {
  const builtins: Record<string, Builtin> = {
    /* TYPE */
    toNumber: (args) => {
      const value = args[0];
      if (value instanceof Decimal) return value;
      if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value)) {
        try {
          return Decimal.fromString(value);
        } catch {
          return ERROR;
        }
      }
      return ERROR;
    },
    toBoolean: (args) => args[0] === true,
    toDate: (args) => {
      const date = strictDate(args[0]);
      return date ?? ERROR;
    },
    typeOf: (args) => {
      const value = args[0];
      if (value === ERROR) return ERROR;
      return typeNameOf(value);
    },
    isEmpty: (args) => {
      const value = args[0];
      if (value === ERROR) return ERROR;
      return isEmpty(value);
    },

    /* ABSENCE */
    isUnknown: (args) => {
      const value = args[0];
      if (value === ERROR) return ERROR;
      return value === UNKNOWN;
    },
    isInapplicable: (args) => {
      const value = args[0];
      if (value === ERROR) return ERROR;
      return value === INAPPLICABLE;
    },
    isAbsent: (args) => {
      const value = args[0];
      if (value === ERROR) return ERROR;
      return value === UNKNOWN || value === INAPPLICABLE;
    },
    isKnown: (args) => {
      const value = args[0];
      if (value === ERROR) return ERROR;
      return value !== UNKNOWN && value !== INAPPLICABLE;
    },

    /* STRING */
    len: (args) => {
      const text = strictString(args[0]);
      return text === null ? ERROR : Decimal.fromInt(BigInt(Array.from(text.normalize('NFC')).length));
    },
    graphemeLen: (args) => {
      const text = strictString(args[0]);
      return text === null ? ERROR : Decimal.fromInt(BigInt(graphemeCount(text)));
    },
    lower: (args) => {
      const text = strictString(args[0]);
      return text === null ? ERROR : text.toLowerCase();
    },
    upper: (args) => {
      const text = strictString(args[0]);
      return text === null ? ERROR : text.toUpperCase();
    },
    trim: (args) => {
      const text = strictString(args[0]);
      return text === null ? ERROR : text.trim();
    },
    contains: (args) => {
      const text = strictString(args[0]);
      const sub = strictString(args[1]);
      if (text === null || sub === null) return ERROR;
      return text.includes(sub);
    },
    startsWith: (args) => {
      const text = strictString(args[0]);
      const sub = strictString(args[1]);
      if (text === null || sub === null) return ERROR;
      return text.startsWith(sub);
    },
    endsWith: (args) => {
      const text = strictString(args[0]);
      const sub = strictString(args[1]);
      if (text === null || sub === null) return ERROR;
      return text.endsWith(sub);
    },
    replace: (args) => {
      const text = strictString(args[0]);
      const from = strictString(args[1]);
      const to = strictString(args[2]);
      if (text === null || from === null || to === null) return ERROR;
      if (from === '') return text;
      return text.split(from).join(to);
    },
    substring: (args) => {
      const text = strictString(args[0]);
      const start = indexValue(args[1]);
      if (text === null || start === null) return ERROR;
      // Spec-5.35: positions and lengths count scalar values of the NFC form.
      const scalars = Array.from(text.normalize('NFC'));
      if (start < 0 || start > scalars.length) return ERROR;
      if (args.length < 3) return scalars.slice(start).join('');
      const length = indexValue(args[2]);
      if (length === null || length < 0) return ERROR;
      return scalars.slice(start, start + length).join('');
    },
    indexOf: (args) => {
      const text = strictString(args[0]);
      const sub = strictString(args[1]);
      if (text === null || sub === null) return ERROR;
      const normal = text.normalize('NFC');
      const at = normal.indexOf(sub.normalize('NFC'));
      // Spec-5.35: the index counts scalar values, not UTF-16 units.
      return Decimal.fromInt(BigInt(at < 0 ? -1 : Array.from(normal.slice(0, at)).length));
    },
    split: (args) => {
      const text = strictString(args[0]);
      const separator = strictString(args[1]);
      if (text === null || separator === null) return ERROR;
      return text.split(separator);
    },
    join: (args) => {
      const array = strictArray(args[0]);
      const separator = strictString(args[1]);
      if (array === null || separator === null) return ERROR;
      return array.map((item) => toDisplayString(item)).join(separator);
    },
    matches: (args) => {
      const text = strictString(args[0]);
      const pattern = strictString(args[1]);
      if (text === null || pattern === null) return ERROR;
      try {
        return new RegExp(pattern, 'u').test(text.normalize('NFC'));
      } catch {
        return ERROR;
      }
    },
    slugify: (args) => {
      const text = strictString(args[0]);
      return text === null ? ERROR : slugify(text);
    },

    /* NUMERIC */
    abs: (args) => {
      const value = decimalValue(args[0]);
      return value === null ? ERROR : value.abs();
    },
    ceil: (args) => {
      const value = decimalValue(args[0]);
      return value === null ? ERROR : value.ceil();
    },
    floor: (args) => {
      const value = decimalValue(args[0]);
      return value === null ? ERROR : value.floor();
    },
    round: (args) => {
      const value = decimalValue(args[0]);
      if (value === null) return ERROR;
      const places = args.length > 1 ? decimalValue(args[1]) : Decimal.ZERO;
      if (places === null || !places.isInteger() || !places.fitsInt64()) return ERROR;
      const mode: unknown = args.length > 2 ? args[2] : 'half_up';
      if (mode !== 'half_up' && mode !== 'half_even') return ERROR;
      const rounding: RoundMode = mode;
      return decimalOperation(() => value.round(Number(places.toBigInt()), rounding));
    },
    min: (args) => {
      const left = decimalValue(args[0]);
      const right = decimalValue(args[1]);
      if (left === null || right === null) return ERROR;
      return left.compare(right) <= 0 ? left : right;
    },
    max: (args) => {
      const left = decimalValue(args[0]);
      const right = decimalValue(args[1]);
      if (left === null || right === null) return ERROR;
      return left.compare(right) >= 0 ? left : right;
    },
    avg: (args) => {
      const array = strictArray(args[0]);
      if (array === null) return ERROR;
      if (array.length === 0) return ERROR;
      const values = decimalsOf(array);
      if (values === null) return ERROR;
      return decimalOperation(() => sumDecimals(values).div(Decimal.fromInt(BigInt(array.length))));
    },
    clamp: (args) => {
      const value = decimalValue(args[0]);
      const low = decimalValue(args[1]);
      const high = decimalValue(args[2]);
      if (value === null || low === null || high === null) return ERROR;
      if (value.compare(low) < 0) return low;
      if (value.compare(high) > 0) return high;
      return value;
    },
    pmt: (args) => {
      const rate = decimalValue(args[0]);
      const periods = decimalValue(args[1]);
      const principal = decimalValue(args[2]);
      if (rate === null || periods === null || principal === null) return ERROR;
      return decimalOperation(() => payment(rate, periods, principal));
    },

    /* DATE */
    now: () => context.now(),
    today: () => {
      const now = context.now();
      return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    },
    dateAdd: (args) => {
      const date = strictDate(args[0]);
      const amount = indexValue(args[1]);
      const unit = strictString(args[2]);
      if (date === null || amount === null || unit === null) return ERROR;
      const result = dateAdd(date, amount, unit);
      return result === null ? ERROR : result;
    },
    dateDiff: (args) => {
      const from = strictDate(args[0]);
      const to = strictDate(args[1]);
      const unit = strictString(args[2]);
      if (from === null || to === null || unit === null) return ERROR;
      const count = dateDiff(from, to, unit);
      return count === null ? ERROR : Decimal.fromInt(BigInt(count));
    },
    year: (args) => {
      const date = strictDate(args[0]);
      return date === null ? ERROR : Decimal.fromInt(BigInt(date.getUTCFullYear()));
    },
    month: (args) => {
      const date = strictDate(args[0]);
      return date === null ? ERROR : Decimal.fromInt(BigInt(date.getUTCMonth() + 1));
    },
    day: (args) => {
      const date = strictDate(args[0]);
      return date === null ? ERROR : Decimal.fromInt(BigInt(date.getUTCDate()));
    },
    weekday: (args) => {
      const date = strictDate(args[0]);
      return date === null ? ERROR : Decimal.fromInt(BigInt(date.getUTCDay()));
    },
    isBefore: (args) => {
      const left = strictDate(args[0]);
      const right = strictDate(args[1]);
      if (left === null || right === null) return ERROR;
      return left.getTime() < right.getTime();
    },
    isAfter: (args) => {
      const left = strictDate(args[0]);
      const right = strictDate(args[1]);
      if (left === null || right === null) return ERROR;
      return left.getTime() > right.getTime();
    },
    age: (args) => {
      const birth = strictDate(args[0]);
      if (birth === null) return ERROR;
      const now = context.now();
      const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      return Decimal.fromInt(BigInt(ageInYears(birth, today)));
    },

    /* COLLECTION */
    first: (args) => {
      const array = strictArray(args[0]);
      if (array === null) return ERROR;
      return array.length === 0 ? UNKNOWN : (array[0] ?? UNKNOWN);
    },
    last: (args) => {
      const array = strictArray(args[0]);
      if (array === null) return ERROR;
      return array.length === 0 ? UNKNOWN : (array[array.length - 1] ?? UNKNOWN);
    },
    sort: (args) => {
      const array = strictArray(args[0]);
      if (array === null) return ERROR;
      return [...array].sort((left, right) => compareValues(left, right) ?? 0);
    },
    unique: (args) => {
      const array = strictArray(args[0]);
      if (array === null) return ERROR;
      const seen: unknown[] = [];
      for (const item of array) {
        if (!seen.some((existing) => strictEquals(existing, item))) seen.push(item);
      }
      return seen;
    },
    flatten: (args) => {
      const array = strictArray(args[0]);
      if (array === null) return ERROR;
      return array.flatMap((item) => (Array.isArray(item) ? item : [item]));
    },
    take: (args) => {
      const array = strictArray(args[0]);
      const count = indexValue(args[1]);
      if (array === null || count === null) return ERROR;
      return array.slice(0, Math.max(0, count));
    },
    skip: (args) => {
      const array = strictArray(args[0]);
      const count = indexValue(args[1]);
      if (array === null || count === null) return ERROR;
      return array.slice(Math.max(0, count));
    },
    minOf: (args) => {
      const array = strictArray(args[0]);
      if (array === null) return ERROR;
      if (array.length === 0) return UNKNOWN;
      let best: unknown = array[0] ?? UNKNOWN;
      for (const item of array) {
        const comparison = compareValues(item, best);
        if (comparison !== null && comparison < 0) best = item;
      }
      return best;
    },
    maxOf: (args) => {
      const array = strictArray(args[0]);
      if (array === null) return ERROR;
      if (array.length === 0) return UNKNOWN;
      let best: unknown = array[0] ?? UNKNOWN;
      for (const item of array) {
        const comparison = compareValues(item, best);
        if (comparison !== null && comparison > 0) best = item;
      }
      return best;
    },
    count: (args) => {
      const array = strictArray(args[0]);
      if (array === null) {
        // Absence-aware (Spec-6.28): an absent collection has no elements.
        if (args[0] === UNKNOWN || args[0] === INAPPLICABLE) return Decimal.ZERO;
        return ERROR;
      }
      return Decimal.fromInt(BigInt(array.length));
    },
    sum: (args) => {
      const array = strictArray(args[0]);
      if (array === null) return ERROR;
      const values = decimalsOf(array);
      if (values === null) return ERROR;
      return decimalOperation(() => sumDecimals(values));
    },

    /* FORM */
    filledFields: () => context.filledFields?.() ?? [],
    isActive: (args) => context.isActive?.(args[0] as string[]) ?? true,
    shadow: (args) => normalizeValue(context.shadow?.(args[0] as string[]) ?? UNKNOWN),
    isOverridden: (args) => context.isOverridden?.(args[0] as string[]) ?? false,

    /* CONTEXT */
    position: () => {
      const position = context.position?.() ?? null;
      if (position === null) return ERROR;
      return Decimal.fromInt(BigInt(position));
    },

    /* PRESENTATION */
    t: (args) => {
      if (isAbsentValue(args[0])) return '';
      const key = strictString(args[0]);
      if (key === null) return ERROR;
      const substitutions = args.slice(1).map((arg) => (isAbsentValue(arg) ? '' : arg));
      const text = context.text?.(key, substitutions);
      return text ?? '';
    },
    formatDate: (args) => {
      if (isAbsentValue(args[0]) || isAbsentValue(args[1])) return '';
      const date = strictDate(args[0]);
      const pattern = strictString(args[1]);
      if (date === null || pattern === null) return ERROR;
      return formatDate(date, pattern);
    },
    formatMoney: (args) => {
      if (isAbsentValue(args[0]) || isAbsentValue(args[1])) return '';
      const amount = decimalValue(args[0]);
      const currency = strictString(args[1]);
      if (amount === null || currency === null) return ERROR;
      return formatMoney(amount, currency);
    },

    /* LOGIC */
    coalesce: (args) => {
      for (const arg of args) {
        if (arg === ERROR) continue;
        if (arg === UNKNOWN || arg === INAPPLICABLE) continue;
        if (isEmpty(arg)) continue;
        return arg;
      }
      return UNKNOWN;
    },
    ifNull: (args) => {
      const value = args[0];
      const fallback = args[1];
      if (value === ERROR) return fallback;
      if (value === UNKNOWN || value === INAPPLICABLE || isEmpty(value)) return fallback;
      return value;
    },
    iif: (args) => {
      const condition = args[0];
      if (condition === true) return args[1];
      if (condition === false) return args[2];
      if (condition === ERROR) return ERROR;
      return condition;
    },
    orDefault: (args) => {
      const value = args[0];
      const fallback = args[1];
      if (value === ERROR || value === UNKNOWN || value === INAPPLICABLE) return fallback;
      return value;
    },
  };

  // Assigned separately: in an object literal, a property named `toString`
  // resolves against `Object.prototype.toString` and loses its contextual type.
  Object.assign(builtins, {
    toString: (args: readonly unknown[]) => toDisplayString(args[0]),
  });

  return builtins;
}

export const BUILTIN_NAMES = Object.keys(builtinsFor({ now: () => new Date(0), locale: () => 'en' }));
