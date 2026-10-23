import type { SourceSpan } from '@formscript/ast';

export type TokenKind =
  | 'identifier'
  | 'keyword'
  | 'integer'
  | 'number'
  | 'string'
  | 'boolean'
  | 'null'
  | 'inapplicable'
  | 'duration'
  | 'date'
  | 'datetime'
  | 'punctuation'
  | 'eof';

export interface TokenBase {
  readonly kind: TokenKind;
  /** The raw lexeme as it appeared in the source. */
  readonly text: string;
  readonly span: SourceSpan;
}

export interface IdentifierToken extends TokenBase {
  readonly kind: 'identifier';
}

/** A hard keyword (§3.5). Soft keywords are lexed as identifiers. */
export interface KeywordToken extends TokenBase {
  readonly kind: 'keyword';
}

export interface NumberToken extends TokenBase {
  readonly kind: 'integer' | 'number';
  /** The digits and exponent, without separators. */
  readonly digits: string;
}

export interface StringToken extends TokenBase {
  readonly kind: 'string';
  /** The decoded contents, with escape sequences resolved. */
  readonly value: string;
}

export interface BooleanToken extends TokenBase {
  readonly kind: 'boolean';
  readonly value: boolean;
}

export interface NullToken extends TokenBase {
  readonly kind: 'null';
}

export interface InapplicableToken extends TokenBase {
  readonly kind: 'inapplicable';
}

export interface DurationToken extends TokenBase {
  readonly kind: 'duration';
  readonly value: string;
}

export interface DateToken extends TokenBase {
  readonly kind: 'date';
  readonly value: string;
}

export interface DateTimeToken extends TokenBase {
  readonly kind: 'datetime';
  readonly value: string;
}

export interface PunctuationToken extends TokenBase {
  readonly kind: 'punctuation';
}

export interface EofToken extends TokenBase {
  readonly kind: 'eof';
}

export type Token =
  | IdentifierToken
  | KeywordToken
  | NumberToken
  | StringToken
  | BooleanToken
  | NullToken
  | InapplicableToken
  | DurationToken
  | DateToken
  | DateTimeToken
  | PunctuationToken
  | EofToken;

/** The hard keywords of §20, in the order §3.5 lists them. */
export const HARD_KEYWORDS = new Set([
  'and',
  'any',
  'as',
  'between',
  'else',
  'false',
  'if',
  'in',
  'inapplicable',
  'is',
  'match',
  'not',
  'null',
  'of',
  'or',
  'self',
  'this',
  'true',
  'warn',
]);

export const PUNCTUATION = [
  '{',
  '}',
  '(',
  ')',
  '[',
  ']',
  ':',
  ',',
  ';',
  '=',
  '.',
  '..',
  '?',
  '$',
  '->',
  '->>',
  '??',
  '!',
  '==',
  '!=',
  '<=',
  '>=',
  '<',
  '>',
  '+',
  '-',
  '*',
  '/',
  '%',
] as const;

export type Punctuation = (typeof PUNCTUATION)[number];
