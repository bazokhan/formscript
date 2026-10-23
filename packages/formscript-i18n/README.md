# `@formscript/i18n`

Internationalisation: the text catalogue, locale resolution and ICU message
formatting, per [§12](../FormScript-Language-Specification-v2_0_0-r7.md) of the
specification.

## The catalogue

```ts
import { Catalogue } from '@formscript/i18n';

const catalogue = new Catalogue({
  'greeting': { default: 'Hello', fr: 'Bonjour' },
});

catalogue.resolve('greeting', 'fr-GB', { name: 'Ada' });
```

Resolution follows the fallback chain of §12.2: the exact locale, then the
language, then the default. A key that resolves nowhere yields the key itself,
so a missing translation is visible rather than silent.

## ICU messages

The parser is a recursive descent over the ICU `MessageFormat` grammar, so a
malformed message is reported with a position rather than throwing.

```ts
parseMessage('Hello {name}, you have {count, plural, =0 {no messages} one {# message} other {# messages}}.');
```

## Plural rules

The plural categories follow **CLDR 46**, for 27 locales and 40 ordinal
locales. Languages with three or six forms — Polish, Russian, Arabic, Welsh —
are handled by the rules, not by a hardcoded `one/other` table.

The fallback is the host platform's CLDR data, never a guess.
