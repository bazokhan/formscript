/** The text catalogue and locale fallback resolution (Spec-12.1, Spec-12.2). */

import { formatIcuMessage } from './icu.js';
import type { IcuArgs, IcuFormatOptions } from './icu.js';

/** A BCP-47 language tag. */
export type Locale = string;

/** The reserved catalogue key holding the default-locale text (Spec-4.37). */
export const DEFAULT_LOCALE_KEY = 'default';

/** A catalogue entry: one string, or a map of locale tag to string. */
export interface CatalogueEntry {
  readonly value: string | Readonly<Record<string, string>>;
}

declare const DISPLAY_BRAND: unique symbol;

/** A presentation-plane value: a string at runtime, a distinct type (Spec-5.1). */
export type DisplayString = string & { readonly [DISPLAY_BRAND]: 'display' };

/** Brands a string as a presentation-plane value. */
export function asDisplayString(value: string): DisplayString {
  return value as DisplayString;
}

/** Narrows a value to a presentation-plane string; a `display` is a string at runtime. */
export function isDisplayString(value: unknown): value is DisplayString {
  return typeof value === 'string';
}

/** Canonicalises a locale tag: `fr_ca` becomes `fr-CA`. */
export function normalizeLocale(locale: Locale): string {
  const parts = locale.trim().replace(/_/g, '-').split('-').filter((part) => part.length > 0);
  if (parts.length === 0) return '';
  const language = (parts[0] ?? '').toLowerCase();
  const rest = parts.slice(1).map((part) => {
    if (part.length === 4) return `${(part[0] ?? '').toUpperCase()}${part.slice(1).toLowerCase()}`;
    if (part.length === 2 || part.length === 3) return part.toUpperCase();
    return part.toLowerCase();
  });
  return [language, ...rest].join('-');
}

/** The language-only form of a locale tag: `fr-CA` becomes `fr`. */
export function languageOf(locale: Locale): string {
  const parts = locale.trim().replace(/_/g, '-').split('-');
  const language = parts[0];
  return language === undefined ? '' : language.toLowerCase();
}

/** The locale fallback chain of Spec-12.4: exact locale, language-only form, default locale. */
export function resolveLocaleChain(locale: Locale, defaultLocale?: Locale): Locale[] {
  const chain: Locale[] = [];
  const push = (tag: string): void => {
    if (tag !== '' && !chain.includes(tag)) chain.push(tag);
  };

  const exact = normalizeLocale(locale);
  push(exact);
  push(languageOf(exact));

  if (defaultLocale !== undefined) {
    const fallback = normalizeLocale(defaultLocale);
    push(fallback);
    push(languageOf(fallback));
  }

  return chain;
}

const lookupLocale = (
  translations: Readonly<Record<string, string>>,
  tag: string,
): string | undefined => {
  const exact = translations[tag];
  if (exact !== undefined) return exact;
  const lowered = tag.toLowerCase();
  for (const [key, value] of Object.entries(translations)) {
    if (key.toLowerCase() === lowered) return value;
  }
  return undefined;
};

/** The catalogue of user-facing text of a document. */
export class TextCatalogue {
  private readonly entries: Readonly<Record<string, CatalogueEntry>>;

  constructor(entries: Readonly<Record<string, CatalogueEntry>>) {
    this.entries = entries;
  }

  /** Builds a catalogue from plain strings and locale maps. */
  static fromValues(
    entries: Readonly<Record<string, string | Readonly<Record<string, string>>>>,
  ): TextCatalogue {
    const converted: Record<string, CatalogueEntry> = {};
    for (const [key, value] of Object.entries(entries)) {
      converted[key] = { value: typeof value === 'string' ? value : { ...value } };
    }
    return new TextCatalogue(converted);
  }

  /** Every key of the catalogue. */
  keys(): readonly string[] {
    return Object.keys(this.entries);
  }

  /** Whether the catalogue holds an entry for the key. */
  has(key: string): boolean {
    return Object.prototype.hasOwnProperty.call(this.entries, key);
  }

  /** The raw entry for a key. */
  entry(key: string): CatalogueEntry | undefined {
    return this.entries[key];
  }

  /** The message for a key in a locale, or `undefined` when the key is not in the catalogue. */
  resolve(key: string, locale: Locale, defaultLocale?: Locale): string | undefined {
    const entry = this.entries[key];
    if (entry === undefined) return undefined;

    const value = entry.value;
    if (typeof value === 'string') return value;

    for (const tag of resolveLocaleChain(locale, defaultLocale)) {
      const hit = lookupLocale(value, tag);
      if (hit !== undefined) return hit;
    }

    return lookupLocale(value, DEFAULT_LOCALE_KEY);
  }

  /** The message for a key, falling back to the key itself so a missing translation stays visible. */
  resolveOrKey(key: string, locale: Locale, defaultLocale?: Locale): string {
    return this.resolve(key, locale, defaultLocale) ?? key;
  }

  /** The formatted message for a key, as a presentation-plane value (Spec-6.36). */
  resolveDisplay(
    key: string,
    locale: Locale,
    args?: IcuArgs,
    options?: IcuFormatOptions,
  ): DisplayString {
    const message = this.resolveOrKey(key, locale, options?.defaultLocale);
    const formatOptions: IcuFormatOptions = {
      locale: options?.locale ?? locale,
      defaultLocale: options?.defaultLocale,
    };
    return asDisplayString(formatIcuMessage(message, args, formatOptions));
  }
}
