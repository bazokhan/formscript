import { describe, expect, it } from 'vitest';
import { diagnostic, type Diagnostic } from '@formscript/errors';
import { tokenize } from '../src/index.js';
import type { LexLocation, Token } from '../src/index.js';

const kinds = (tokens: Token[]): string[] => tokens.map((token) => token.kind);
const texts = (tokens: Token[]): string[] => tokens.map((token) => token.text);

const codes = (diagnostics: Diagnostic[]): string[] => diagnostics.map((entry) => entry.code);

const locationOf = (entry: Diagnostic): LexLocation => entry.location as LexLocation;

describe('comments', () => {
  it('skips a # line comment', () => {
    const result = tokenize('# a comment\nvalue');
    expect(codes(result.diagnostics)).toEqual([]);
    expect(texts(result.tokens)).toEqual(['value', '']);
  });

  it('skips a // line comment', () => {
    const result = tokenize('// a comment\nvalue');
    expect(codes(result.diagnostics)).toEqual([]);
    expect(texts(result.tokens)).toEqual(['value', '']);
  });

  it('skips a block comment', () => {
    const result = tokenize('/* a block\ncomment */ value');
    expect(codes(result.diagnostics)).toEqual([]);
    expect(texts(result.tokens)).toEqual(['value', '']);
  });

  it('does not nest block comments: the first */ terminates', () => {
    const result = tokenize('/* outer /* inner */ tail');
    expect(codes(result.diagnostics)).toEqual([]);
    expect(texts(result.tokens)).toEqual(['tail', '']);
  });

  it('does not start a block comment inside a line comment', () => {
    const result = tokenize('// /* not a block\nvalue');
    expect(codes(result.diagnostics)).toEqual([]);
    expect(texts(result.tokens)).toEqual(['value', '']);
  });

  it('does not start a line comment inside a block comment', () => {
    const result = tokenize('/* # not a line comment */ value');
    expect(codes(result.diagnostics)).toEqual([]);
    expect(texts(result.tokens)).toEqual(['value', '']);
  });
});

describe('identifiers and keywords', () => {
  it('lexes identifiers and keeps them case-sensitive', () => {
    const result = tokenize('email Email');
    expect(kinds(result.tokens)).toEqual(['identifier', 'identifier', 'eof']);
    expect(texts(result.tokens)).toEqual(['email', 'Email', '']);
  });

  it('allows digits and underscores inside an identifier', () => {
    const result = tokenize('field_2 x9');
    expect(texts(result.tokens)).toEqual(['field_2', 'x9', '']);
  });

  it('lexes hard keywords as keyword tokens', () => {
    const result = tokenize('and or not is between in if else as of any self this match warn');
    expect(kinds(result.tokens).slice(0, 13)).toEqual(Array<string>(13).fill('keyword'));
  });

  it('lexes soft keywords as identifier tokens', () => {
    const result = tokenize('field type page value when');
    expect(kinds(result.tokens).slice(0, 5)).toEqual(Array<string>(5).fill('identifier'));
  });

  it('reports an identifier that uses the reserved __ prefix', () => {
    const result = tokenize('__x');
    expect(codes(result.diagnostics)).toEqual(['E-SYN-06']);
    expect(texts(result.tokens)).toEqual(['__x', '']);
  });

  it('reports every reserved-prefix identifier in one document', () => {
    expect(codes(tokenize('__a __b ok').diagnostics)).toEqual(['E-SYN-06', 'E-SYN-06']);
  });

  it('accepts an identifier that only contains __ after the first character', () => {
    expect(codes(tokenize('a__b').diagnostics)).toEqual([]);
  });

  it('lexes true, false, null and inapplicable as their own kinds', () => {
    const result = tokenize('true false null inapplicable');
    expect(kinds(result.tokens)).toEqual(['boolean', 'boolean', 'null', 'inapplicable', 'eof']);
    const first = result.tokens[0];
    expect(first?.kind === 'boolean' && first.value).toBe(true);
    const second = result.tokens[1];
    expect(second?.kind === 'boolean' && second.value).toBe(false);
  });
});

describe('numeric literals', () => {
  it('lexes an integer', () => {
    const result = tokenize('42');
    expect(kinds(result.tokens)).toEqual(['integer', 'eof']);
    const token = result.tokens[0];
    expect(token?.kind === 'integer' && token.digits).toBe('42');
  });

  it('lexes a decimal and an exponent', () => {
    const result = tokenize('3.14 1.0e-3');
    expect(kinds(result.tokens)).toEqual(['number', 'number', 'eof']);
    const first = result.tokens[0];
    const second = result.tokens[1];
    expect(first?.kind === 'number' && first.digits).toBe('3.14');
    expect(second?.kind === 'number' && second.digits).toBe('1.0e-3');
  });

  it('strips underscore separators from the digits value', () => {
    const result = tokenize('1_000_000');
    const token = result.tokens[0];
    expect(token?.kind === 'integer' && token.digits).toBe('1000000');
    expect(token?.text).toBe('1_000_000');
  });

  it('lexes a leading minus as punctuation, not as part of the literal', () => {
    const result = tokenize('-7');
    expect(kinds(result.tokens)).toEqual(['punctuation', 'integer', 'eof']);
    expect(texts(result.tokens)).toEqual(['-', '7', '']);
  });

  it('reports a literal with more significant digits than the profile allows', () => {
    expect(codes(tokenize('123456789012345678901234567890.123456789').diagnostics)).toEqual([
      'E-LEX-06',
    ]);
    expect(codes(tokenize('1.2345678901234567890123456789012345e10').diagnostics)).toEqual([
      'E-LEX-06',
    ]);
  });

  it('reports a literal whose adjusted exponent is outside the profile', () => {
    expect(codes(tokenize('1e6145').diagnostics)).toEqual(['E-LEX-06']);
    expect(codes(tokenize('1e-6144').diagnostics)).toEqual(['E-LEX-06']);
  });

  it('accepts a literal at the edge of the profile', () => {
    expect(codes(tokenize('1e6144').diagnostics)).toEqual([]);
    expect(codes(tokenize('1e-6143').diagnostics)).toEqual([]);
    expect(codes(tokenize('1.234567890123456789012345678901234e10').diagnostics)).toEqual([]);
  });

  it('checks an int_literal against the integer domain and a dec_literal against the number domain', () => {
    expect(codes(tokenize('1234567890123456789012345678901234').diagnostics)).toEqual(['E-LEX-06']);
    expect(codes(tokenize('1234567890123456789012345678901234.0').diagnostics)).toEqual([]);
  });
});

describe('string literals', () => {
  it('decodes every escape sequence', () => {
    const body = '\\" \\\\ \\/ \\n \\t \\r \\b \\f \\u{1F600}';
    const result = tokenize(`"${body}"`);
    expect(codes(result.diagnostics)).toEqual([]);
    const token = result.tokens[0];
    expect(token?.kind === 'string' && token.value).toBe('" \\ / \n \t \r \b \f \u{1F600}');
  });

  it('reports an invalid escape sequence', () => {
    const result = tokenize('"\\q"');
    expect(codes(result.diagnostics)).toEqual(['E-LEX-02']);
  });

  it('reports a malformed \\u escape', () => {
    expect(codes(tokenize('"\\u12"').diagnostics)).toEqual(['E-LEX-02']);
    expect(codes(tokenize('"\\u{1234567}"').diagnostics)).toEqual(['E-LEX-02']);
    expect(codes(tokenize('"\\u{}"').diagnostics)).toEqual(['E-LEX-02']);
  });

  it('accepts an apostrophe inside a string', () => {
    const result = tokenize("\"it's fine\"");
    expect(codes(result.diagnostics)).toEqual([]);
    const token = result.tokens[0];
    expect(token?.kind === 'string' && token.value).toBe("it's fine");
  });

  it('reports an unterminated string', () => {
    const result = tokenize('"abc');
    expect(codes(result.diagnostics)).toEqual(['E-LEX-01']);
    const token = result.tokens[0];
    expect(token?.kind === 'string' && token.value).toBe('abc');
  });
});

describe('duration, date and datetime literals', () => {
  it('uses the longest match for duration units', () => {
    const result = tokenize('6mo 6m');
    expect(kinds(result.tokens)).toEqual(['duration', 'duration', 'eof']);
    const first = result.tokens[0];
    const second = result.tokens[1];
    expect(first?.kind === 'duration' && first.value).toBe('6mo');
    expect(second?.kind === 'duration' && second.value).toBe('6m');
  });

  it('lexes the short duration form', () => {
    const result = tokenize('30d 2y 1w 3h 45s');
    expect(kinds(result.tokens).slice(0, 5)).toEqual(Array<string>(5).fill('duration'));
  });

  it('lexes the ISO 8601 duration form', () => {
    const result = tokenize('PT30M P30D P1Y2M3D');
    expect(kinds(result.tokens).slice(0, 3)).toEqual(Array<string>(3).fill('duration'));
    const first = result.tokens[0];
    expect(first?.kind === 'duration' && first.value).toBe('PT30M');
  });

  it('lexes a date', () => {
    const result = tokenize('2026-10-10');
    expect(kinds(result.tokens)).toEqual(['date', 'eof']);
    const token = result.tokens[0];
    expect(token?.kind === 'date' && token.value).toBe('2026-10-10');
  });

  it('lexes a datetime', () => {
    const result = tokenize('2026-10-10T14:30:00Z');
    expect(kinds(result.tokens)).toEqual(['datetime', 'eof']);
    const token = result.tokens[0];
    expect(token?.kind === 'datetime' && token.value).toBe('2026-10-10T14:30:00Z');
  });

  it('treats a bare year as an integer', () => {
    const result = tokenize('2026');
    expect(kinds(result.tokens)).toEqual(['integer', 'eof']);
  });

  it('falls back to an integer when the date pattern does not match', () => {
    const result = tokenize('2026-10');
    expect(kinds(result.tokens)).toEqual(['integer', 'punctuation', 'integer', 'eof']);
  });
});

describe('punctuation', () => {
  it('uses the longest match', () => {
    const result = tokenize('->> -> ?? ? .. . != ! == =');
    expect(texts(result.tokens)).toEqual(['->>', '->', '??', '?', '..', '.', '!=', '!', '==', '=', '']);
  });

  it('lexes the separator, the sigil and the negation as punctuation', () => {
    const result = tokenize('; $ !');
    expect(kinds(result.tokens)).toEqual(['punctuation', 'punctuation', 'punctuation', 'eof']);
    expect(texts(result.tokens)).toEqual([';', '$', '!', '']);
  });

  it('lexes $ as a sigil followed by an identifier', () => {
    const result = tokenize('$env');
    expect(kinds(result.tokens)).toEqual(['punctuation', 'identifier', 'eof']);
  });
});

describe('lexical diagnostics', () => {
  it('reports an unterminated block comment', () => {
    const result = tokenize('/* never closed');
    expect(codes(result.diagnostics)).toEqual(['E-LEX-04']);
  });

  it('reports a lone carriage return', () => {
    const result = tokenize('a\rb');
    expect(codes(result.diagnostics)).toEqual(['E-LEX-05']);
  });

  it('accepts a CRLF pair as a line terminator', () => {
    const result = tokenize('a\r\nb');
    expect(codes(result.diagnostics)).toEqual([]);
  });

  it('rejects && and ||', () => {
    expect(codes(tokenize('a && b').diagnostics)).toEqual(['E-LEX-03']);
    expect(codes(tokenize('a || b').diagnostics)).toEqual(['E-LEX-03']);
  });

  it('rejects characters that start no terminal', () => {
    for (const source of ["'", '`', '~', '^', '@', '&', '|']) {
      expect(codes(tokenize(source).diagnostics)).toEqual(['E-LEX-03']);
    }
  });

  it('reports an integer outside the signed 64-bit range', () => {
    expect(codes(tokenize('9223372036854775808').diagnostics)).toEqual(['E-LEX-06']);
    expect(codes(tokenize('9223372036854775807').diagnostics)).toEqual([]);
  });

  it('collects several diagnostics from one broken document', () => {
    const result = tokenize('a\rb && c /* open');
    expect(codes(result.diagnostics)).toEqual(['E-LEX-05', 'E-LEX-03', 'E-LEX-04']);
  });

  it('reports an unterminated string before any later token', () => {
    const result = tokenize('&& "unterminated');
    expect(codes(result.diagnostics)).toEqual(['E-LEX-03', 'E-LEX-01']);
  });

  it('never throws on garbage input', () => {
    const garbage = '"unterminated && || \' ` ~ ^ @ 1.2.3 \\u{zz} /*';
    const result = tokenize(garbage);
    expect(result.tokens.at(-1)?.kind).toBe('eof');
    expect(result.diagnostics.length).toBeGreaterThan(0);
  });

  it('carries a location with line, column and offset', () => {
    const result = tokenize('a\n  b && c');
    const entry = result.diagnostics[0];
    expect(entry).toBeDefined();
    expect(locationOf(entry!).line).toBe(2);
    expect(locationOf(entry!).column).toBe(5);
    expect(locationOf(entry!).offset).toBe(6);
  });

  it('reports the file name in the location when one is given', () => {
    const result = tokenize('&&', { file: 'application.forms' });
    expect(locationOf(result.diagnostics[0]!).file).toBe('application.forms');
  });

  it('uses codes from the error catalogue', () => {
    const result = tokenize('&&');
    expect(result.diagnostics[0]?.code).toBe(diagnostic('E-LEX-03').code);
  });
});

describe('positions', () => {
  it('reports 1-based lines and columns and 0-based offsets', () => {
    const result = tokenize('a\n  b');
    const token = result.tokens[0];
    expect(token?.span.start).toEqual({ line: 1, column: 1, offset: 0 });
    expect(token?.span.end).toEqual({ line: 1, column: 2, offset: 1 });
    const second = result.tokens[1];
    expect(second?.span.start).toEqual({ line: 2, column: 3, offset: 4 });
  });

  it('counts a CRLF pair as one line terminator', () => {
    const result = tokenize('a\r\nb');
    expect(result.tokens[1]?.span.start).toEqual({ line: 2, column: 1, offset: 3 });
  });

  it('ends every result with an eof token', () => {
    const result = tokenize('field x');
    expect(result.tokens.at(-1)?.kind).toBe('eof');
    expect(result.tokens.at(-1)?.span.start.offset).toBe(7);
  });
});
