import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE_KEY,
  IcuError,
  SUPPORTED_ORDINAL_LOCALES,
  SUPPORTED_PLURAL_LOCALES,
  TextCatalogue,
  asDisplayString,
  formatIcuMessage,
  isDisplayString,
  isSupportedPluralLocale,
  languageOf,
  normalizeLocale,
  ordinalCategory,
  parseIcuMessage,
  pluralCategory,
  resolveLocaleChain,
} from '../src/index.js';

const catalogue = new TextCatalogue({
  'form.title': { value: 'Loan application' },
  'form.greeting': { value: { default: 'Welcome', ar: 'مرحبا', fr: 'Bienvenue' } },
});

describe('the locale fallback chain', () => {
  it('starts at the exact locale and falls back to the language-only form', () => {
    expect(resolveLocaleChain('fr-CA')).toEqual(['fr-CA', 'fr']);
    expect(resolveLocaleChain('fr')).toEqual(['fr']);
    expect(resolveLocaleChain('pt-BR')).toEqual(['pt-BR', 'pt']);
  });

  it('continues with the document default locale', () => {
    expect(resolveLocaleChain('fr-CA', 'en')).toEqual(['fr-CA', 'fr', 'en']);
    expect(resolveLocaleChain('fr-CA', 'en-GB')).toEqual(['fr-CA', 'fr', 'en-GB', 'en']);
  });

  it('canonicalises locale tags', () => {
    expect(normalizeLocale('fr_ca')).toBe('fr-CA');
    expect(normalizeLocale('ZH-hant-tw')).toBe('zh-Hant-TW');
    expect(languageOf('fr-CA')).toBe('fr');
    expect(languageOf('fr')).toBe('fr');
  });
});

describe('the text catalogue', () => {
  it('resolves an entry with a single value for every locale', () => {
    expect(catalogue.resolve('form.title', 'en')).toBe('Loan application');
    expect(catalogue.resolve('form.title', 'fr-CA')).toBe('Loan application');
    expect(catalogue.resolve('form.title', 'xx-XX')).toBe('Loan application');
  });

  it('resolves a locale map through the fallback chain', () => {
    expect(catalogue.resolve('form.greeting', 'fr')).toBe('Bienvenue');
    expect(catalogue.resolve('form.greeting', 'fr-CA')).toBe('Bienvenue');
    expect(catalogue.resolve('form.greeting', 'ar')).toBe('مرحبا');
  });

  it('falls back to the default entry for an unknown locale', () => {
    expect(catalogue.resolve('form.greeting', 'xx-XX')).toBe('Welcome');
    expect(catalogue.resolve('form.greeting', 'de')).toBe('Welcome');
  });

  it('prefers the document default locale over the default entry', () => {
    const withDefaultLocale = new TextCatalogue({
      'k': { value: { default: 'D', en: 'EN' } },
    });
    expect(withDefaultLocale.resolve('k', 'fr', 'en')).toBe('EN');
    expect(withDefaultLocale.resolve('k', 'fr')).toBe('D');
    expect(DEFAULT_LOCALE_KEY).toBe('default');
  });

  it('reports a missing key', () => {
    expect(catalogue.resolve('form.missing', 'en')).toBeUndefined();
    expect(catalogue.has('form.missing')).toBe(false);
    expect(catalogue.keys()).toEqual(['form.title', 'form.greeting']);
  });

  it('falls back to the key itself so a missing translation stays visible', () => {
    expect(catalogue.resolveOrKey('form.missing', 'en')).toBe('form.missing');
  });

  it('builds a catalogue from plain values', () => {
    const plain = TextCatalogue.fromValues({ 'a': 'A', 'b': { default: 'B', fr: 'Bb' } });
    expect(plain.resolve('a', 'en')).toBe('A');
    expect(plain.resolve('b', 'fr-CA')).toBe('Bb');
    expect(plain.resolve('b', 'de')).toBe('B');
  });
});

describe('ICU simple placeables', () => {
  it('substitutes a named argument', () => {
    expect(formatIcuMessage('Hello {name}', { name: 'Ada' })).toBe('Hello Ada');
    expect(formatIcuMessage('{count} files', { count: 3 })).toBe('3 files');
  });

  it('keeps an unsupplied argument visible', () => {
    expect(formatIcuMessage('Hello {name}')).toBe('Hello {name}');
  });

  it('formats the simple argument types', () => {
    expect(formatIcuMessage('{count, number}', { count: 1234 })).toBe('1234');
    expect(formatIcuMessage('{name, string}', { name: 'Ada' })).toBe('Ada');
    expect(formatIcuMessage('{when, date}', { when: new Date('2026-10-22T00:00:00Z') })).toBe(
      '2026-10-22',
    );
  });

  it('parses a message into nodes', () => {
    expect(parseIcuMessage('a {b}')).toEqual([
      { kind: 'text', value: 'a ' },
      { kind: 'argument', name: 'b' },
    ]);
  });
});

describe('ICU plural forms', () => {
  const message = '{count, plural, =0 {No files} one {One file} other {# files}}';

  it('selects the exact match before the plural category', () => {
    expect(formatIcuMessage(message, { count: 0 })).toBe('No files');
  });

  it('selects the one category', () => {
    expect(formatIcuMessage(message, { count: 1 })).toBe('One file');
  });

  it('selects the other category and renders the hash', () => {
    expect(formatIcuMessage(message, { count: 3 })).toBe('3 files');
    expect(formatIcuMessage(message, { count: 42 })).toBe('42 files');
  });

  it('subtracts the offset from the hash and the category', () => {
    const offset = '{count, plural, offset:1 one {you and # other} other {you and # others}}';
    expect(formatIcuMessage(offset, { count: 2 })).toBe('you and 1 other');
    expect(formatIcuMessage(offset, { count: 5 })).toBe('you and 4 others');
  });

  it('selects the category of the message locale', () => {
    const french = '{count, plural, one {un fichier} other {# fichiers}}';
    expect(formatIcuMessage(french, { count: 0 }, { locale: 'fr' })).toBe('un fichier');
    expect(formatIcuMessage(french, { count: 1 }, { locale: 'fr' })).toBe('un fichier');
    expect(formatIcuMessage(french, { count: 2 }, { locale: 'fr' })).toBe('2 fichiers');
  });
});

describe('ICU select and selectordinal forms', () => {
  it('selects a branch by value', () => {
    const message = '{gender, select, female {She} male {He} other {They}} applied.';
    expect(formatIcuMessage(message, { gender: 'female' })).toBe('She applied.');
    expect(formatIcuMessage(message, { gender: 'male' })).toBe('He applied.');
    expect(formatIcuMessage(message, { gender: 'other' })).toBe('They applied.');
    expect(formatIcuMessage(message, { gender: 'unknown' })).toBe('They applied.');
  });

  it('selects an ordinal branch', () => {
    const message = '{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}';
    expect(formatIcuMessage(message, { n: 1 }, { locale: 'en' })).toBe('1st');
    expect(formatIcuMessage(message, { n: 2 }, { locale: 'en' })).toBe('2nd');
    expect(formatIcuMessage(message, { n: 3 }, { locale: 'en' })).toBe('3rd');
    expect(formatIcuMessage(message, { n: 4 }, { locale: 'en' })).toBe('4th');
    expect(formatIcuMessage(message, { n: 11 }, { locale: 'en' })).toBe('11th');
  });
});

describe('ICU quoting', () => {
  it('escapes a literal brace', () => {
    expect(formatIcuMessage("'{'")).toBe('{');
    expect(formatIcuMessage("'}'")).toBe('}');
    expect(formatIcuMessage("a '{' b '}' c")).toBe('a { b } c');
  });

  it('escapes a literal hash', () => {
    expect(formatIcuMessage("'#'")).toBe('#');
    expect(formatIcuMessage('{count, plural, other {\'#\' files}}', { count: 2 })).toBe('# files');
  });

  it('keeps a lone apostrophe literal', () => {
    expect(formatIcuMessage("it's here")).toBe("it's here");
    expect(formatIcuMessage("it''s here")).toBe("it's here");
  });
});

describe('ICU errors', () => {
  it('rejects a malformed message', () => {
    expect(() => formatIcuMessage('{count')).toThrow(IcuError);
    expect(() => formatIcuMessage('{count, bogus}')).toThrow(IcuError);
    expect(() => formatIcuMessage('{count, plural, one {x}')).toThrow(IcuError);
    expect(() => formatIcuMessage('unclosed }')).toThrow(IcuError);
  });

  it('reports where the message failed', () => {
    let error: unknown;
    try {
      formatIcuMessage('{count, bogus}');
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(IcuError);
    expect((error as IcuError).position).toBe(0);
    expect((error as IcuError).source).toBe('{count, bogus}');
    expect((error as IcuError).name).toBe('IcuError');
  });
});

describe('CLDR plural categories', () => {
  it('selects the English categories', () => {
    expect(pluralCategory('en', 1)).toBe('one');
    expect(pluralCategory('en', 2)).toBe('other');
    expect(pluralCategory('en', 0)).toBe('other');
  });

  it('selects the French categories', () => {
    expect(pluralCategory('fr', 0)).toBe('one');
    expect(pluralCategory('fr', 1)).toBe('one');
    expect(pluralCategory('fr', 2)).toBe('other');
    expect(pluralCategory('fr-CA', 0)).toBe('one');
  });

  it('selects the Russian categories', () => {
    expect(pluralCategory('ru', 1)).toBe('one');
    expect(pluralCategory('ru', 2)).toBe('few');
    expect(pluralCategory('ru', 5)).toBe('many');
    expect(pluralCategory('ru', 11)).toBe('many');
    expect(pluralCategory('ru', 21)).toBe('one');
    expect(pluralCategory('ru', 22)).toBe('few');
  });

  it('selects all six Arabic categories', () => {
    expect(pluralCategory('ar', 0)).toBe('zero');
    expect(pluralCategory('ar', 1)).toBe('one');
    expect(pluralCategory('ar', 2)).toBe('two');
    expect(pluralCategory('ar', 3)).toBe('few');
    expect(pluralCategory('ar', 11)).toBe('many');
    expect(pluralCategory('ar', 100)).toBe('other');
  });

  it('selects the Japanese category', () => {
    expect(pluralCategory('ja', 0)).toBe('other');
    expect(pluralCategory('ja', 1)).toBe('other');
    expect(pluralCategory('ja', 5)).toBe('other');
  });

  it('selects the three Polish and Czech categories', () => {
    expect(pluralCategory('pl', 1)).toBe('one');
    expect(pluralCategory('pl', 2)).toBe('few');
    expect(pluralCategory('pl', 5)).toBe('many');
    expect(pluralCategory('cs', 1)).toBe('one');
    expect(pluralCategory('cs', 3)).toBe('few');
    expect(pluralCategory('cs', 1.5)).toBe('many');
  });

  it('selects the Welsh and Irish categories', () => {
    expect(pluralCategory('cy', 0)).toBe('zero');
    expect(pluralCategory('cy', 3)).toBe('few');
    expect(pluralCategory('cy', 6)).toBe('many');
    expect(pluralCategory('ga', 1)).toBe('one');
    expect(pluralCategory('ga', 4)).toBe('few');
    expect(pluralCategory('ga', 8)).toBe('many');
  });

  it('selects the ordinal categories', () => {
    expect(ordinalCategory('en', 1)).toBe('one');
    expect(ordinalCategory('en', 2)).toBe('two');
    expect(ordinalCategory('en', 3)).toBe('few');
    expect(ordinalCategory('en', 4)).toBe('other');
    expect(ordinalCategory('en', 21)).toBe('one');
    expect(ordinalCategory('ja', 1)).toBe('other');
  });

  it('documents the locales it implements exactly', () => {
    expect(SUPPORTED_PLURAL_LOCALES).toContain('ar');
    expect(SUPPORTED_PLURAL_LOCALES).toContain('ru');
    expect(SUPPORTED_PLURAL_LOCALES).toContain('ja');
    expect(SUPPORTED_PLURAL_LOCALES).toContain('fr');
    expect(SUPPORTED_PLURAL_LOCALES).toHaveLength(27);
    expect(SUPPORTED_ORDINAL_LOCALES).toContain('en');
    expect(isSupportedPluralLocale('fr-CA')).toBe(true);
    expect(isSupportedPluralLocale('xx')).toBe(false);
  });
});

describe('presentation-plane values', () => {
  it('brands a message as a display value', () => {
    const display = catalogue.resolveDisplay('form.greeting', 'fr');
    expect(display).toBe('Bienvenue');
    expect(isDisplayString(display)).toBe(true);
    expect(isDisplayString(42)).toBe(false);
    expect(asDisplayString('x')).toBe('x');
  });

  it('formats the arguments of a catalogue message', () => {
    const withArguments = new TextCatalogue({
      'files': { value: { default: '{count, plural, one {One file} other {# files}}' } },
    });
    expect(withArguments.resolveDisplay('files', 'en', { count: 1 })).toBe('One file');
    expect(withArguments.resolveDisplay('files', 'en', { count: 4 })).toBe('4 files');
  });

  it('falls back to the key for a missing message', () => {
    expect(catalogue.resolveDisplay('form.missing', 'en')).toBe('form.missing');
  });
});
