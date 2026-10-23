/** CLDR plural-category selection, transcribed from CLDR 46 (Spec-5.36). */

/** CLDR plural categories, in CLDR evaluation order. */
export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

/** The CLDR plural operands derived from a number. */
export interface PluralOperands {
  /** Absolute value of the number. */
  readonly n: number;
  /** Integer digits of `n`. */
  readonly i: number;
  /** Count of visible fraction digits, trailing zeros included. */
  readonly v: number;
  /** Count of visible fraction digits, trailing zeros removed. */
  readonly w: number;
  /** Visible fraction digits as an integer, trailing zeros included. */
  readonly f: number;
  /** Visible fraction digits as an integer, trailing zeros removed. */
  readonly t: number;
  /** Compact decimal exponent value; always 0 for plain numbers. */
  readonly e: number;
}

/** A BCP-47 language tag. */
export type Locale = string;

type PluralRule = (operands: PluralOperands) => boolean;
type CategoryRules = ReadonlyArray<readonly [PluralCategory, PluralRule]>;

const inRange = (value: number, from: number, to: number): boolean =>
  value >= from && value <= to;

const notInRange = (value: number, from: number, to: number): boolean =>
  value < from || value > to;

const inSet = (value: number, values: readonly number[]): boolean => values.includes(value);

/** The `e = 0 and i != 0 and i % 1000000 = 0 and v = 0` branch shared by fr/es/it/pt. */
const compactMany: PluralRule = (o) => o.e === 0 && o.i !== 0 && o.i % 1000000 === 0 && o.v === 0;

/** Cardinal rules, keyed by language; `pt-PT` overrides `pt`. */
const CARDINAL_RULES: Readonly<Record<string, CategoryRules>> = {
  ar: [
    ['zero', (o) => o.n === 0],
    ['one', (o) => o.n === 1],
    ['two', (o) => o.n === 2],
    ['few', (o) => inRange(o.n % 100, 3, 10)],
    ['many', (o) => inRange(o.n % 100, 11, 99)],
  ],
  cs: [
    ['one', (o) => o.i === 1 && o.v === 0],
    ['few', (o) => inRange(o.i, 2, 4) && o.v === 0],
    ['many', (o) => o.v !== 0],
  ],
  cy: [
    ['zero', (o) => o.n === 0],
    ['one', (o) => o.n === 1],
    ['two', (o) => o.n === 2],
    ['few', (o) => o.n === 3],
    ['many', (o) => o.n === 6],
  ],
  de: [['one', (o) => o.i === 1 && o.v === 0]],
  en: [['one', (o) => o.i === 1 && o.v === 0]],
  es: [
    ['one', (o) => o.n === 1],
    ['many', compactMany],
  ],
  fil: [
    [
      'one',
      (o) =>
        (o.v === 0 && inSet(o.i, [1, 2, 3])) ||
        (o.v === 0 && !inSet(o.i % 10, [4, 6, 9])) ||
        (o.v !== 0 && !inSet(o.f % 10, [4, 6, 9])),
    ],
  ],
  fr: [
    ['one', (o) => o.i === 0 || o.i === 1],
    ['many', compactMany],
  ],
  ga: [
    ['one', (o) => o.n === 1],
    ['two', (o) => o.n === 2],
    ['few', (o) => inRange(o.n, 3, 6)],
    ['many', (o) => inRange(o.n, 7, 10)],
  ],
  he: [
    ['one', (o) => (o.i === 1 && o.v === 0) || (o.i === 0 && o.v !== 0)],
    ['two', (o) => o.i === 2 && o.v === 0],
  ],
  hi: [['one', (o) => o.i === 0 || o.n === 1]],
  id: [],
  it: [
    ['one', (o) => o.i === 1 && o.v === 0],
    ['many', compactMany],
  ],
  ja: [],
  ko: [],
  lt: [
    ['one', (o) => o.n % 10 === 1 && !inRange(o.n % 100, 11, 19)],
    ['few', (o) => inRange(o.n % 10, 2, 9) && !inRange(o.n % 100, 11, 19)],
    ['many', (o) => o.f !== 0],
  ],
  lv: [
    [
      'zero',
      (o) =>
        o.n % 10 === 0 ||
        inRange(o.n % 100, 11, 19) ||
        (o.v === 2 && inRange(o.f % 100, 11, 19)),
    ],
    [
      'one',
      (o) =>
        (o.n % 10 === 1 && o.n % 100 !== 11) ||
        (o.v === 2 && o.f % 10 === 1 && o.f % 100 !== 11) ||
        (o.v !== 2 && o.f % 10 === 1),
    ],
  ],
  pl: [
    ['one', (o) => o.i === 1 && o.v === 0],
    ['few', (o) => o.v === 0 && inRange(o.i % 10, 2, 4) && !inRange(o.i % 100, 12, 14)],
    [
      'many',
      (o) =>
        (o.v === 0 && o.i !== 1 && inRange(o.i % 10, 0, 1)) ||
        (o.v === 0 && inRange(o.i % 10, 5, 9)) ||
        (o.v === 0 && inRange(o.i % 100, 12, 14)),
    ],
  ],
  pt: [
    ['one', (o) => o.i === 0 || o.i === 1],
    ['many', compactMany],
  ],
  'pt-PT': [
    ['one', (o) => o.i === 1 && o.v === 0],
    ['many', compactMany],
  ],
  ro: [
    ['one', (o) => o.i === 1 && o.v === 0],
    ['few', (o) => o.v !== 0 || o.n === 0 || (o.n !== 1 && inRange(o.n % 100, 1, 19))],
  ],
  ru: [
    ['one', (o) => o.v === 0 && o.i % 10 === 1 && o.i % 100 !== 11],
    ['few', (o) => o.v === 0 && inRange(o.i % 10, 2, 4) && !inRange(o.i % 100, 12, 14)],
    [
      'many',
      (o) =>
        (o.v === 0 && o.i % 10 === 0) ||
        (o.v === 0 && inRange(o.i % 10, 5, 9)) ||
        (o.v === 0 && inRange(o.i % 100, 11, 14)),
    ],
  ],
  sl: [
    ['one', (o) => o.v === 0 && o.i % 100 === 1],
    ['two', (o) => o.v === 0 && o.i % 100 === 2],
    ['few', (o) => (o.v === 0 && inRange(o.i % 100, 3, 4)) || o.v !== 0],
  ],
  th: [],
  tr: [['one', (o) => o.n === 1]],
  uk: [
    ['one', (o) => o.v === 0 && o.i % 10 === 1 && o.i % 100 !== 11],
    ['few', (o) => o.v === 0 && inRange(o.i % 10, 2, 4) && !inRange(o.i % 100, 12, 14)],
    [
      'many',
      (o) =>
        (o.v === 0 && o.i % 10 === 0) ||
        (o.v === 0 && inRange(o.i % 10, 5, 9)) ||
        (o.v === 0 && inRange(o.i % 100, 11, 14)),
    ],
  ],
  vi: [],
  zh: [],
};

/** Ordinal rules; CLDR gives every other locale the root rule, which is `other`. */
const ORDINAL_RULES: Readonly<Record<string, CategoryRules>> = {
  as: [
    ['one', (o) => inSet(o.n, [1, 5, 7, 8, 9, 10])],
    ['two', (o) => inSet(o.n, [2, 3])],
    ['few', (o) => o.n === 4],
    ['many', (o) => o.n === 6],
  ],
  ast: [
    [
      'one',
      (o) =>
        inSet(o.i % 10, [1, 2, 5, 7, 8]) || inSet(o.i % 100, [20, 50, 70, 80]),
    ],
    [
      'few',
      (o) =>
        inSet(o.i % 10, [3, 4]) ||
        (o.i % 1000 !== 0 && o.i % 1000 % 100 === 0 && o.i % 1000 <= 900),
    ],
    ['many', (o) => o.i === 0 || o.i % 10 === 6 || inSet(o.i % 100, [40, 60, 90])],
  ],
  az: [
    [
      'one',
      (o) =>
        inSet(o.i % 10, [1, 2, 5, 7, 8]) || inSet(o.i % 100, [20, 50, 70, 80]),
    ],
    [
      'few',
      (o) =>
        inSet(o.i % 10, [3, 4]) ||
        (o.i % 1000 !== 0 && o.i % 1000 % 100 === 0 && o.i % 1000 <= 900),
    ],
    ['many', (o) => o.i === 0 || o.i % 10 === 6 || inSet(o.i % 100, [40, 60, 90])],
  ],
  be: [['few', (o) => inSet(o.n % 10, [2, 3]) && !inSet(o.n % 100, [12, 13])]],
  blo: [
    ['zero', (o) => o.i === 0],
    ['one', (o) => o.i === 1],
    ['few', (o) => inRange(o.i, 2, 6)],
  ],
  bn: [
    ['one', (o) => inSet(o.n, [1, 5, 7, 8, 9, 10])],
    ['two', (o) => inSet(o.n, [2, 3])],
    ['few', (o) => o.n === 4],
    ['many', (o) => o.n === 6],
  ],
  ca: [
    ['one', (o) => o.n === 1 || o.n === 3],
    ['two', (o) => o.n === 2],
    ['few', (o) => o.n === 4],
  ],
  cy: [
    ['zero', (o) => inSet(o.n, [0, 7, 8, 9])],
    ['one', (o) => o.n === 1],
    ['two', (o) => o.n === 2],
    ['few', (o) => o.n === 3 || o.n === 4],
    ['many', (o) => o.n === 5 || o.n === 6],
  ],
  en: [
    ['one', (o) => o.n % 10 === 1 && o.n % 100 !== 11],
    ['two', (o) => o.n % 10 === 2 && o.n % 100 !== 12],
    ['few', (o) => o.n % 10 === 3 && o.n % 100 !== 13],
  ],
  fil: [['one', (o) => o.n === 1]],
  fr: [['one', (o) => o.n === 1]],
  ga: [['one', (o) => o.n === 1]],
  gd: [
    ['one', (o) => o.n === 1 || o.n === 11],
    ['two', (o) => o.n === 2 || o.n === 12],
    ['few', (o) => o.n === 3 || o.n === 13],
  ],
  gu: [
    ['one', (o) => inSet(o.n, [1, 5, 7, 8, 9, 10])],
    ['two', (o) => inSet(o.n, [2, 3])],
    ['few', (o) => o.n === 4],
    ['many', (o) => o.n === 6],
  ],
  hi: [
    ['one', (o) => o.n === 1],
    ['two', (o) => o.n === 2 || o.n === 3],
    ['few', (o) => o.n === 4],
    ['many', (o) => o.n === 6],
  ],
  hu: [['one', (o) => o.n === 1 || o.n === 5]],
  hy: [['one', (o) => o.n === 1]],
  it: [['many', (o) => inSet(o.n, [8, 11, 80, 800])]],
  ka: [
    ['one', (o) => o.i === 1],
    ['many', (o) => o.i === 0 || inRange(o.i % 100, 2, 20) || inSet(o.i % 100, [40, 60, 80])],
  ],
  kk: [
    [
      'many',
      (o) => o.n % 10 === 6 || o.n % 10 === 9 || (o.n % 10 === 0 && o.n !== 0),
    ],
  ],
  kw: [
    [
      'one',
      (o) =>
        inRange(o.n, 1, 4) ||
        inRange(o.n % 100, 1, 4) ||
        inRange(o.n % 100, 21, 24) ||
        inRange(o.n % 100, 41, 44) ||
        inRange(o.n % 100, 61, 64) ||
        inRange(o.n % 100, 81, 84),
    ],
    ['many', (o) => o.n === 5 || o.n % 100 === 5],
  ],
  lij: [
    [
      'many',
      (o) =>
        o.n === 8 ||
        o.n === 11 ||
        inRange(o.n, 80, 89) ||
        inRange(o.n, 800, 899),
    ],
  ],
  lld: [['many', (o) => inSet(o.n, [8, 11, 80, 800])]],
  lo: [['one', (o) => o.n === 1]],
  mk: [
    ['one', (o) => o.i % 10 === 1 && o.i % 100 !== 11],
    ['two', (o) => o.i % 10 === 2 && o.i % 100 !== 12],
    ['many', (o) => inSet(o.i % 10, [7, 8]) && !inSet(o.i % 100, [17, 18])],
  ],
  mo: [['one', (o) => o.n === 1]],
  mr: [
    ['one', (o) => o.n === 1],
    ['two', (o) => o.n === 2 || o.n === 3],
    ['few', (o) => o.n === 4],
  ],
  ms: [['one', (o) => o.n === 1]],
  ne: [['one', (o) => inRange(o.n, 1, 4)]],
  or: [
    ['one', (o) => o.n === 1 || o.n === 5 || inRange(o.n, 7, 9)],
    ['two', (o) => o.n === 2 || o.n === 3],
    ['few', (o) => o.n === 4],
    ['many', (o) => o.n === 6],
  ],
  ro: [['one', (o) => o.n === 1]],
  sc: [['many', (o) => inSet(o.n, [8, 11, 80, 800])]],
  scn: [['many', (o) => inSet(o.n, [8, 11, 80, 800])]],
  sq: [
    ['one', (o) => o.n === 1],
    ['many', (o) => o.n % 10 === 4 && o.n % 100 !== 14],
  ],
  sv: [
    ['one', (o) => inSet(o.n % 10, [1, 2]) && !inSet(o.n % 100, [11, 12])],
  ],
  tk: [['few', (o) => inSet(o.n % 10, [6, 9]) || o.n === 10]],
  uk: [['few', (o) => o.n % 10 === 3 && o.n % 100 !== 13]],
  vec: [['many', (o) => inSet(o.n, [8, 11, 80, 800])]],
  vi: [['one', (o) => o.n === 1]],
};

/** Languages whose cardinal rules are implemented exactly (CLDR 46). */
export const SUPPORTED_PLURAL_LOCALES: readonly Locale[] = [
  'ar',
  'cs',
  'cy',
  'de',
  'en',
  'es',
  'fil',
  'fr',
  'ga',
  'he',
  'hi',
  'id',
  'it',
  'ja',
  'ko',
  'lt',
  'lv',
  'pl',
  'pt',
  'ro',
  'ru',
  'sl',
  'th',
  'tr',
  'uk',
  'vi',
  'zh',
];

/** Languages whose ordinal rules differ from the CLDR root rule (CLDR 46). */
export const SUPPORTED_ORDINAL_LOCALES: readonly Locale[] = [
  'as',
  'ast',
  'az',
  'be',
  'blo',
  'bn',
  'ca',
  'cy',
  'en',
  'fil',
  'fr',
  'ga',
  'gd',
  'gu',
  'hi',
  'hu',
  'hy',
  'it',
  'ka',
  'kk',
  'kw',
  'lij',
  'lld',
  'lo',
  'mk',
  'mo',
  'mr',
  'ms',
  'ne',
  'or',
  'ro',
  'sc',
  'scn',
  'sq',
  'sv',
  'tk',
  'uk',
  'vec',
  'vi',
];

/** The locale used when no exact rule matches. */
export const PLURAL_FALLBACK_LOCALE: Locale = 'en';

const languageOf = (locale: Locale): string => {
  const primary = locale.trim().replace(/_/g, '-').split('-')[0];
  return primary === undefined ? '' : primary.toLowerCase();
};

const canonicalTag = (locale: Locale): string => {
  const parts = locale.trim().replace(/_/g, '-').split('-').filter((part) => part.length > 0);
  if (parts.length === 0) return '';
  const language = (parts[0] ?? '').toLowerCase();
  const rest = parts.slice(1).map((part) => {
    if (part.length === 4) return `${(part[0] ?? '').toUpperCase()}${part.slice(1).toLowerCase()}`;
    if (part.length === 2 || part.length === 3) return part.toUpperCase();
    return part.toLowerCase();
  });
  return [language, ...rest].join('-');
};

/** Splits a number into plain integer and fraction digits, expanding exponents. */
const decimalParts = (value: number): readonly [string, string] => {
  if (!Number.isFinite(value)) return ['0', ''];
  const text = String(value);
  const exponentIndex = text.indexOf('e');
  if (exponentIndex < 0) {
    const dot = text.indexOf('.');
    return dot < 0 ? [text, ''] : [text.slice(0, dot), text.slice(dot + 1)];
  }
  const mantissa = text.slice(0, exponentIndex);
  const exponent = Number(text.slice(exponentIndex + 1));
  const dot = mantissa.indexOf('.');
  const integerPart = dot < 0 ? mantissa : mantissa.slice(0, dot);
  const fractionPart = dot < 0 ? '' : mantissa.slice(dot + 1);
  const digits = integerPart + fractionPart;
  const pointPosition = integerPart.length + exponent;
  if (pointPosition <= 0) return ['0', `${'0'.repeat(-pointPosition)}${digits}`];
  if (pointPosition >= digits.length) {
    return [`${digits}${'0'.repeat(pointPosition - digits.length)}`, ''];
  }
  return [digits.slice(0, pointPosition), digits.slice(pointPosition)];
};

/** Derives the CLDR plural operands of a number. */
export function pluralOperands(value: number): PluralOperands {
  const absolute = Math.abs(value);
  const [integerDigits, fractionDigits] = decimalParts(absolute);
  const withoutZeros = fractionDigits.replace(/0+$/, '');
  return {
    n: absolute,
    i: Number(integerDigits),
    v: fractionDigits.length,
    w: withoutZeros.length,
    f: fractionDigits.length === 0 ? 0 : Number(fractionDigits),
    t: withoutZeros.length === 0 ? 0 : Number(withoutZeros),
    e: 0,
  };
}

const selectCategory = (rules: CategoryRules, operands: PluralOperands): PluralCategory => {
  for (const [category, rule] of rules) {
    if (rule(operands)) return category;
  }
  return 'other';
};

const cardinalRulesFor = (locale: Locale): CategoryRules => {
  const tag = canonicalTag(locale);
  const exact = CARDINAL_RULES[tag];
  if (exact !== undefined) return exact;
  const language = CARDINAL_RULES[languageOf(locale)];
  if (language !== undefined) return language;
  return CARDINAL_RULES[PLURAL_FALLBACK_LOCALE] ?? [];
};

/** Selects the CLDR cardinal category; an unsupported locale falls back to the English rules. */
export function pluralCategory(locale: Locale, value: number): PluralCategory {
  return selectCategory(cardinalRulesFor(locale), pluralOperands(value));
}

/** Selects the CLDR ordinal category; locales without ordinal data are `other`. */
export function ordinalCategory(locale: Locale, value: number): PluralCategory {
  const tag = canonicalTag(locale);
  const exact = ORDINAL_RULES[tag];
  if (exact !== undefined) return selectCategory(exact, pluralOperands(value));
  const language = ORDINAL_RULES[languageOf(locale)];
  if (language !== undefined) return selectCategory(language, pluralOperands(value));
  return 'other';
}

/** Whether a locale resolves to exactly implemented cardinal rules. */
export function isSupportedPluralLocale(locale: Locale): boolean {
  const tag = canonicalTag(locale);
  return CARDINAL_RULES[tag] !== undefined || CARDINAL_RULES[languageOf(locale)] !== undefined;
}
