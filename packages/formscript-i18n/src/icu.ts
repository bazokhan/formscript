/** ICU MessageFormat parsing and formatting for the subset required by Spec-12.5. */

import { ordinalCategory, pluralCategory } from './plural.js';
import type { Locale } from './plural.js';

/** A value that can be substituted into a message. */
export type IcuValue = string | number | boolean | Date | null | undefined;

/** Named arguments supplied to a message. */
export interface IcuArgs {
  readonly [name: string]: IcuValue;
}

/** Options that control how a message is formatted. */
export interface IcuFormatOptions {
  /** The locale the message is rendered for; drives plural selection. */
  readonly locale?: Locale;
  /** Fallback locale used when no locale is given. */
  readonly defaultLocale?: Locale;
}

/** A parsed message node. */
export type IcuNode =
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'hash' }
  | { readonly kind: 'argument'; readonly name: string }
  | {
      readonly kind: 'format';
      readonly name: string;
      readonly format: 'number' | 'string' | 'date' | 'time';
      readonly style?: string;
    }
  | {
      readonly kind: 'plural';
      readonly name: string;
      readonly ordinal: boolean;
      readonly offset: number;
      readonly options: Readonly<Record<string, readonly IcuNode[]>>;
    }
  | {
      readonly kind: 'select';
      readonly name: string;
      readonly options: Readonly<Record<string, readonly IcuNode[]>>;
    };

/** The error raised for a malformed message. */
export class IcuError extends Error {
  /** Offset in the source message where the error was detected. */
  readonly position: number;
  /** The message that failed to parse. */
  readonly source: string;

  constructor(message: string, position: number, source: string) {
    super(`${message} at position ${position}`);
    this.name = 'IcuError';
    this.position = position;
    this.source = source;
  }
}

const WHITESPACE = new Set([' ', '\t', '\n', '\r', '\f', '\v']);

class MessageParser {
  private index = 0;

  constructor(private readonly source: string) {}

  parse(): IcuNode[] {
    const nodes = this.parseMessage(false, false);
    if (this.index < this.source.length) this.fail('unexpected "}"');
    return nodes;
  }

  private fail(message: string, at: number = this.index): never {
    throw new IcuError(message, at, this.source);
  }

  private peek(): string | undefined {
    return this.source[this.index];
  }

  private skipWhitespace(): void {
    while (this.index < this.source.length) {
      const ch = this.source[this.index];
      if (ch === undefined || !WHITESPACE.has(ch)) break;
      this.index += 1;
    }
  }

  private readUntil(stops: readonly string[]): string {
    const start = this.index;
    while (this.index < this.source.length) {
      const ch = this.source[this.index];
      if (ch === undefined || stops.includes(ch)) break;
      this.index += 1;
    }
    return this.source.slice(start, this.index);
  }

  private expect(ch: string): void {
    if (this.source[this.index] !== ch) this.fail(`expected "${ch}"`);
    this.index += 1;
  }

  private parseMessage(stopAtBrace: boolean, hashIsSpecial: boolean): IcuNode[] {
    const nodes: IcuNode[] = [];
    let text = '';
    const flush = (): void => {
      if (text !== '') {
        nodes.push({ kind: 'text', value: text });
        text = '';
      }
    };

    while (this.index < this.source.length) {
      const ch = this.source[this.index];
      if (ch === undefined) break;

      if (ch === '}') {
        if (stopAtBrace) break;
        this.fail('unexpected "}"');
      }

      if (ch === '{') {
        flush();
        nodes.push(this.parseArgument());
        continue;
      }

      if (ch === '#' && hashIsSpecial) {
        flush();
        nodes.push({ kind: 'hash' });
        this.index += 1;
        continue;
      }

      if (ch === "'") {
        text += this.parseQuoted();
        continue;
      }

      text += ch;
      this.index += 1;
    }

    flush();
    return nodes;
  }

  private parseQuoted(): string {
    const start = this.index;
    this.index += 1;
    const next = this.source[this.index];

    if (next === "'") {
      this.index += 1;
      return "'";
    }

    if (next === '{' || next === '}' || next === '#') {
      let literal = '';
      while (this.index < this.source.length) {
        const ch = this.source[this.index];
        if (ch === undefined) break;
        if (ch === "'") {
          if (this.source[this.index + 1] === "'") {
            literal += "'";
            this.index += 2;
            continue;
          }
          this.index += 1;
          return literal;
        }
        literal += ch;
        this.index += 1;
      }
      this.fail('unterminated quoted literal', start);
    }

    return "'";
  }

  private parseArgument(): IcuNode {
    const start = this.index;
    this.expect('{');
    this.skipWhitespace();
    const name = this.readUntil([',', '}']).trim();
    if (name === '') this.fail('expected an argument name', start);

    if (this.peek() === '}') {
      this.index += 1;
      return { kind: 'argument', name };
    }

    this.expect(',');
    this.skipWhitespace();
    const type = this.readUntil([',', '}']).trim();

    switch (type) {
      case 'number':
      case 'string':
      case 'date':
      case 'time': {
        let style: string | undefined;
        this.skipWhitespace();
        if (this.peek() === ',') {
          this.index += 1;
          style = this.readUntil(['}']).trim();
        }
        this.expect('}');
        return { kind: 'format', name, format: type, style };
      }
      case 'plural':
      case 'selectordinal': {
        this.expect(',');
        const offset = this.parseOffset();
        const options = this.parseOptions(true);
        return { kind: 'plural', name, ordinal: type === 'selectordinal', offset, options };
      }
      case 'select': {
        this.expect(',');
        const options = this.parseOptions(false);
        return { kind: 'select', name, options };
      }
      default:
        this.fail(`unknown argument type "${type}"`, start);
    }
  }

  private parseOffset(): number {
    this.skipWhitespace();
    if (!this.source.startsWith('offset:', this.index)) return 0;
    this.index += 'offset:'.length;
    this.skipWhitespace();
    const text = this.readUntil([',', ' ', '\t', '\n', '\r', '}']).trim();
    const offset = Number(text);
    if (!Number.isFinite(offset)) this.fail(`invalid plural offset "${text}"`);
    return offset;
  }

  private parseOptions(hashIsSpecial: boolean): Record<string, IcuNode[]> {
    const options: Record<string, IcuNode[]> = {};

    for (;;) {
      this.skipWhitespace();
      if (this.peek() === '}') {
        this.index += 1;
        return options;
      }

      const selector = this.readUntil(['{', ',']).trim();
      if (selector === '') this.fail('expected a selector');
      this.skipWhitespace();
      this.expect('{');
      const message = this.parseMessage(true, hashIsSpecial);
      this.expect('}');
      options[selector] = message;

      this.skipWhitespace();
      if (this.peek() === ',') this.index += 1;
    }
  }
}

/** Parses an ICU MessageFormat message into its node tree. */
export function parseIcuMessage(message: string): IcuNode[] {
  return new MessageParser(message).parse();
}

const toNumber = (value: IcuValue): number | undefined => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
};

const toDate = (value: IcuValue): Date | undefined => {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value;
  if (typeof value === 'number' && Number.isFinite(value)) return new Date(value);
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }
  return undefined;
};

const plainNumber = (value: number): string => {
  if (!Number.isFinite(value)) return String(value);
  const text = String(value);
  if (!text.includes('e') && !text.includes('E')) return text;
  const [integerPart, fractionPart] = decimalParts(value);
  return fractionPart === '' ? integerPart : `${integerPart}.${fractionPart}`;
};

const decimalParts = (value: number): readonly [string, string] => {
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

const formatNumberValue = (value: number, locale: Locale | undefined): string => {
  if (locale !== undefined && typeof Intl !== 'undefined') {
    try {
      return new Intl.NumberFormat(locale).format(value);
    } catch {
      // Falls back to the locale-independent rendering below.
    }
  }
  return plainNumber(value);
};

const pad = (value: number, width: number): string => String(value).padStart(width, '0');

const isoDate = (date: Date): string =>
  `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}`;

const isoTime = (date: Date): string =>
  `${pad(date.getUTCHours(), 2)}:${pad(date.getUTCMinutes(), 2)}:${pad(date.getUTCSeconds(), 2)}`;

const formatDateValue = (value: IcuValue, style: string | undefined, locale: Locale | undefined): string => {
  const date = toDate(value);
  if (date === undefined) return value === undefined || value === null ? '' : String(value);
  if (locale !== undefined && typeof Intl !== 'undefined') {
    try {
      const dateStyle = style === 'short' ? 'short' : style === 'long' ? 'long' : 'medium';
      return new Intl.DateTimeFormat(locale, { dateStyle, timeZone: 'UTC' }).format(date);
    } catch {
      // Falls back to the ISO rendering below.
    }
  }
  return isoDate(date);
};

const formatTimeValue = (value: IcuValue, style: string | undefined, locale: Locale | undefined): string => {
  const date = toDate(value);
  if (date === undefined) return value === undefined || value === null ? '' : String(value);
  if (locale !== undefined && typeof Intl !== 'undefined') {
    try {
      const timeStyle = style === 'short' ? 'short' : 'medium';
      return new Intl.DateTimeFormat(locale, { timeStyle, timeZone: 'UTC' }).format(date);
    } catch {
      // Falls back to the ISO rendering below.
    }
  }
  return isoTime(date);
};

interface FormatContext {
  readonly args: IcuArgs;
  /** Locale that drives plural and ordinal selection. */
  readonly locale: Locale;
  /** Locale that drives number and date formatting; unset means no CLDR data. */
  readonly numberLocale: Locale | undefined;
}

const formatNodes = (
  nodes: readonly IcuNode[],
  context: FormatContext,
  pluralValue: number | undefined,
): string => {
  let output = '';

  for (const node of nodes) {
    switch (node.kind) {
      case 'text':
        output += node.value;
        break;
      case 'hash':
        output += pluralValue === undefined ? '#' : formatNumberValue(pluralValue, context.numberLocale);
        break;
      case 'argument': {
        const value = context.args[node.name];
        output += value === undefined || value === null ? `{${node.name}}` : String(value);
        break;
      }
      case 'format': {
        const value = context.args[node.name];
        if (value === undefined || value === null) {
          output += `{${node.name}}`;
          break;
        }
        if (node.format === 'string') output += String(value);
        else if (node.format === 'number') {
          const numeric = toNumber(value);
          output += numeric === undefined ? String(value) : formatNumberValue(numeric, context.numberLocale);
        } else if (node.format === 'date') {
          output += formatDateValue(value, node.style, context.numberLocale);
        } else output += formatTimeValue(value, node.style, context.numberLocale);
        break;
      }
      case 'plural': {
        const numeric = toNumber(context.args[node.name]);
        if (numeric === undefined) {
          output += `{${node.name}}`;
          break;
        }
        const exact = node.options[`=${numeric}`];
        if (exact !== undefined) {
          output += formatNodes(exact, context, numeric - node.offset);
          break;
        }
        const adjusted = numeric - node.offset;
        const category = node.ordinal
          ? ordinalCategory(context.locale, adjusted)
          : pluralCategory(context.locale, adjusted);
        const branch = node.options[category] ?? node.options['other'];
        output += branch === undefined ? `{${node.name}}` : formatNodes(branch, context, adjusted);
        break;
      }
      case 'select': {
        const value = context.args[node.name];
        const selector = value === undefined || value === null ? '' : String(value);
        const branch = node.options[selector] ?? node.options['other'];
        output += branch === undefined ? `{${node.name}}` : formatNodes(branch, context, undefined);
        break;
      }
    }
  }

  return output;
};

/** Formats an ICU message, selecting plurals with the locale's CLDR rules. */
export function formatIcuMessage(
  message: string,
  args: IcuArgs = {},
  options: IcuFormatOptions = {},
): string {
  const locale = options.locale ?? options.defaultLocale ?? 'en';
  // Numbers and dates use the host CLDR data only when a locale is supplied (Spec-12.8).
  const context: FormatContext = {
    args,
    locale,
    numberLocale: options.locale ?? options.defaultLocale,
  };
  return formatNodes(parseIcuMessage(message), context, undefined);
}
