import { diagnostic, type Diagnostic, type ErrorCode, type SourceLocation } from '@formscript/errors';
import type { SourcePosition } from '@formscript/ast';
import { HARD_KEYWORDS } from './token.js';
import type { Token } from './token.js';

export interface LexOptions {
  readonly file?: string;
}

export interface LexResult {
  readonly tokens: Token[];
  readonly diagnostics: Diagnostic[];
}

/** A diagnostic location that also carries the 0-based source offset. */
export interface LexLocation extends SourceLocation {
  readonly offset: number;
}

const INT64_MAX = '9223372036854775807';

/** The number domain of the `core-2026.1` profile (Spec-5.28). */
const MAX_SIGNIFICANT_DIGITS = 34;
const MAX_ADJUSTED_EXPONENT = 6144;
const MIN_ADJUSTED_EXPONENT = -6143;

/** Multi-character punctuation, longest first so that the longest match wins. */
const MULTI_CHAR_PUNCTUATION = ['->>', '->', '??', '==', '!=', '<=', '>=', '..'] as const;

const SINGLE_CHAR_PUNCTUATION = new Set([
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
  '?',
  '$',
  '!',
  '<',
  '>',
  '+',
  '-',
  '*',
  '/',
  '%',
]);

/** Duration units, longest first: `mo` (months) must win over `m` (minutes). */
const DURATION_UNITS = ['mo', 's', 'm', 'h', 'd', 'w', 'y'] as const;

const WHITESPACE = new Set([' ', '\t', '\v', '\f', '\n', '\r', '\uFEFF']);

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isHexDigit(ch: string): boolean {
  return (
    (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F')
  );
}

function isLetter(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

/** True when the digit string does not fit the profile's signed 64-bit integer. */
function exceedsInt64(digits: string): boolean {
  const trimmed = digits.replace(/^0+/, '');
  if (trimmed.length === 0) return false;
  if (trimmed.length !== INT64_MAX.length) return trimmed.length > INT64_MAX.length;
  return trimmed > INT64_MAX;
}

class Lexer {
  private pos = 0;
  private line = 1;
  private column = 1;
  private readonly tokens: Token[] = [];
  private readonly diagnostics: Diagnostic[] = [];

  constructor(
    private readonly source: string,
    private readonly file: string | undefined,
  ) {}

  run(): LexResult {
    try {
      this.scan();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.report('E-LEX-03', this.position(), `internal lexer failure: ${message}`);
    }
    const end = this.position();
    this.tokens.push({ kind: 'eof', text: '', span: { start: end, end } });
    return { tokens: this.tokens, diagnostics: this.diagnostics };
  }

  private scan(): void {
    while (this.pos < this.source.length) {
      const ch = this.current();
      if (WHITESPACE.has(ch)) {
        this.advance();
        continue;
      }
      if (ch === '#' || (ch === '/' && this.at(this.pos + 1) === '/')) {
        this.skipLineComment();
        continue;
      }
      if (ch === '/' && this.at(this.pos + 1) === '*') {
        this.skipBlockComment();
        continue;
      }
      if (ch === '"') {
        this.lexString();
        continue;
      }
      if (isDigit(ch)) {
        this.lexNumber();
        continue;
      }
      if (ch === 'P') {
        const end = this.matchIsoDuration();
        if (end !== null) {
          this.emitDuration(end);
          continue;
        }
      }
      if (isLetter(ch)) {
        this.lexWord();
        continue;
      }
      if (this.lexPunctuation()) continue;
      this.lexInvalidCharacter();
    }
  }

  private lexWord(): void {
    const start = this.position();
    const startIndex = this.pos;
    while (isLetter(this.current()) || isDigit(this.current())) this.advance();
    const text = this.source.slice(startIndex, this.pos);
    const span = { start, end: this.position() };
    if (text === 'true') this.tokens.push({ kind: 'boolean', text, value: true, span });
    else if (text === 'false') this.tokens.push({ kind: 'boolean', text, value: false, span });
    else if (text === 'null') this.tokens.push({ kind: 'null', text, span });
    else if (text === 'inapplicable') this.tokens.push({ kind: 'inapplicable', text, span });
    else if (HARD_KEYWORDS.has(text)) this.tokens.push({ kind: 'keyword', text, span });
    else {
      if (text.startsWith('__')) {
        this.report('E-SYN-06', start, `identifier '${text}' uses the reserved prefix '__'`);
      }
      this.tokens.push({ kind: 'identifier', text, span });
    }
  }

  private lexNumber(): void {
    const start = this.position();
    const startIndex = this.pos;
    this.scanDigits();
    const rawDigits = this.source.slice(startIndex, this.pos);

    if (rawDigits.length === 4 && !rawDigits.includes('_')) {
      const date = this.matchDateTime();
      if (date !== null) {
        this.advanceTo(date.end);
        const text = this.source.slice(startIndex, this.pos);
        const span = { start, end: this.position() };
        if (date.kind === 'date') this.tokens.push({ kind: 'date', text, value: text, span });
        else this.tokens.push({ kind: 'datetime', text, value: text, span });
        return;
      }
    }

    const unit = this.matchDurationUnit();
    if (unit !== null) {
      this.advanceBy(unit.length);
      const text = this.source.slice(startIndex, this.pos);
      this.tokens.push({ kind: 'duration', text, value: text, span: { start, end: this.position() } });
      return;
    }

    let decimal = false;
    if (this.current() === '.' && isDigit(this.at(this.pos + 1))) {
      decimal = true;
      this.advance();
      this.scanDigits();
    }
    const exponent = this.current();
    if (exponent === 'e' || exponent === 'E') {
      const sign = this.at(this.pos + 1);
      const first = sign === '+' || sign === '-' ? this.at(this.pos + 2) : sign;
      if (isDigit(first)) {
        decimal = true;
        this.advance();
        if (sign === '+' || sign === '-') this.advance();
        this.scanDigits();
      }
    }

    const text = this.source.slice(startIndex, this.pos);
    const digits = text.replace(/_/g, '');
    const span = { start, end: this.position() };
    if (decimal) {
      this.checkDecimalRepresentable(digits, start);
      this.tokens.push({ kind: 'number', text, digits, span });
      return;
    }
    if (exceedsInt64(digits)) {
      this.report('E-LEX-06', start, `integer literal '${digits}' is outside the signed 64-bit range`);
    }
    this.tokens.push({ kind: 'integer', text, digits, span });
  }

  private lexString(): void {
    const start = this.position();
    const startIndex = this.pos;
    this.advance();
    let value = '';
    let terminated = false;
    while (this.pos < this.source.length) {
      const ch = this.current();
      if (ch === '"') {
        this.advance();
        terminated = true;
        break;
      }
      if (ch !== '\\') {
        value += ch;
        this.advance();
        continue;
      }
      const escapeStart = this.pos;
      const escapeAt = this.position();
      this.advance();
      const escape = this.current();
      switch (escape) {
        case '"':
          value += '"';
          this.advance();
          break;
        case '\\':
          value += '\\';
          this.advance();
          break;
        case '/':
          value += '/';
          this.advance();
          break;
        case 'n':
          value += '\n';
          this.advance();
          break;
        case 't':
          value += '\t';
          this.advance();
          break;
        case 'r':
          value += '\r';
          this.advance();
          break;
        case 'b':
          value += '\b';
          this.advance();
          break;
        case 'f':
          value += '\f';
          this.advance();
          break;
        case 'u': {
          this.advance();
          if (this.current() !== '{') {
            this.report('E-LEX-02', escapeAt, "invalid escape sequence '\\u'");
            value += this.source.slice(escapeStart, this.pos);
            break;
          }
          this.advance();
          let hex = '';
          while (hex.length < 6 && isHexDigit(this.current())) {
            hex += this.current();
            this.advance();
          }
          if (hex.length === 0 || this.current() !== '}') {
            this.report('E-LEX-02', escapeAt, 'invalid escape sequence');
            while (this.pos < this.source.length && this.current() !== '}' && this.current() !== '"') {
              this.advance();
            }
            if (this.current() === '}') this.advance();
            value += this.source.slice(escapeStart, this.pos);
            break;
          }
          this.advance();
          const code = Number.parseInt(hex, 16);
          if (!Number.isFinite(code) || code > 0x10ffff) {
            this.report('E-LEX-02', escapeAt, `invalid escape sequence '\\u{${hex}}'`);
            value += this.source.slice(escapeStart, this.pos);
            break;
          }
          value += String.fromCodePoint(code);
          break;
        }
        default:
          this.report('E-LEX-02', escapeAt, `invalid escape sequence '\\${escape}'`);
          if (escape !== '') this.advance();
          value += this.source.slice(escapeStart, this.pos);
          break;
      }
    }
    if (!terminated) this.report('E-LEX-01', start, 'unterminated string literal');
    this.tokens.push({
      kind: 'string',
      text: this.source.slice(startIndex, this.pos),
      value,
      span: { start, end: this.position() },
    });
  }

  private lexPunctuation(): boolean {
    for (const candidate of MULTI_CHAR_PUNCTUATION) {
      if (!this.source.startsWith(candidate, this.pos)) continue;
      const start = this.position();
      this.advanceBy(candidate.length);
      this.tokens.push({
        kind: 'punctuation',
        text: candidate,
        span: { start, end: this.position() },
      });
      return true;
    }
    const ch = this.current();
    if (!SINGLE_CHAR_PUNCTUATION.has(ch)) return false;
    const start = this.position();
    this.advance();
    this.tokens.push({ kind: 'punctuation', text: ch, span: { start, end: this.position() } });
    return true;
  }

  private lexInvalidCharacter(): void {
    const start = this.position();
    const ch = this.current();
    if ((ch === '&' || ch === '|') && this.at(this.pos + 1) === ch) {
      this.advanceBy(2);
      this.report(
        'E-LEX-03',
        start,
        `'${ch}${ch}' is not a token; use 'and' and 'or'`,
      );
      return;
    }
    this.advance();
    this.report('E-LEX-03', start, `invalid character '${ch}' in source`);
  }

  private skipLineComment(): void {
    while (this.pos < this.source.length) {
      const ch = this.current();
      if (ch === '\n' || ch === '\r') break;
      this.advance();
    }
  }

  private skipBlockComment(): void {
    const start = this.position();
    this.advanceBy(2);
    while (this.pos < this.source.length) {
      if (this.current() === '*' && this.at(this.pos + 1) === '/') {
        this.advanceBy(2);
        return;
      }
      this.advance();
    }
    this.report('E-LEX-04', start, 'unterminated block comment');
  }

  private matchDurationUnit(): string | null {
    for (const unit of DURATION_UNITS) {
      if (this.source.startsWith(unit, this.pos)) return unit;
    }
    return null;
  }

  /** Matches the ISO 8601 duration form, `P[nY][nM][nW|nD][T[nH][nM][nS]]`. */
  private matchIsoDuration(): number | null {
    let index = this.pos + 1;
    let components = 0;
    const take = (letter: string): boolean => {
      const next = this.scanDigitsFrom(index);
      if (next > index && this.at(next) === letter) {
        index = next + 1;
        components += 1;
        return true;
      }
      return false;
    };
    take('Y');
    take('M');
    if (!take('W')) take('D');
    if (this.at(index) === 'T') {
      const timeStart = index + 1;
      let timeIndex = timeStart;
      let timeComponents = 0;
      const takeTime = (letter: string): boolean => {
        const next = this.scanDigitsFrom(timeIndex);
        if (next > timeIndex && this.at(next) === letter) {
          timeIndex = next + 1;
          timeComponents += 1;
          return true;
        }
        return false;
      };
      takeTime('H');
      takeTime('M');
      takeTime('S');
      if (timeComponents > 0) {
        index = timeIndex;
        components += timeComponents;
      }
    }
    return components > 0 ? index : null;
  }

  private emitDuration(endIndex: number): void {
    const start = this.position();
    const startIndex = this.pos;
    this.advanceTo(endIndex);
    const text = this.source.slice(startIndex, this.pos);
    this.tokens.push({ kind: 'duration', text, value: text, span: { start, end: this.position() } });
  }

  /** Matches `YYYY-MM-DD` and the datetime extension of the same shape. */
  private matchDateTime(): { end: number; kind: 'date' | 'datetime' } | null {
    const index = this.pos;
    if (this.at(index) !== '-') return null;
    if (!isDigit(this.at(index + 1)) || !isDigit(this.at(index + 2))) return null;
    if (this.at(index + 3) !== '-') return null;
    if (!isDigit(this.at(index + 4)) || !isDigit(this.at(index + 5))) return null;
    const dateEnd = index + 6;
    if (this.at(dateEnd) === 'T') {
      const timeEnd = this.matchTime(dateEnd + 1);
      if (timeEnd !== null) return { end: timeEnd, kind: 'datetime' };
    }
    return { end: dateEnd, kind: 'date' };
  }

  private matchTime(index: number): number | null {
    if (!isDigit(this.at(index)) || !isDigit(this.at(index + 1))) return null;
    if (this.at(index + 2) !== ':') return null;
    if (!isDigit(this.at(index + 3)) || !isDigit(this.at(index + 4))) return null;
    if (this.at(index + 5) !== ':') return null;
    if (!isDigit(this.at(index + 6)) || !isDigit(this.at(index + 7))) return null;
    const end = index + 8;
    if (this.at(end) === 'Z') return end + 1;
    const sign = this.at(end);
    if (sign === '+' || sign === '-') {
      if (!isDigit(this.at(end + 1)) || !isDigit(this.at(end + 2))) return null;
      if (this.at(end + 3) !== ':') return null;
      if (!isDigit(this.at(end + 4)) || !isDigit(this.at(end + 5))) return null;
      return end + 6;
    }
    return end;
  }

  private scanDigits(): void {
    while (true) {
      const ch = this.current();
      if (isDigit(ch)) {
        this.advance();
        continue;
      }
      if (ch === '_' && isDigit(this.at(this.pos + 1))) {
        this.advance();
        continue;
      }
      break;
    }
  }

  private scanDigitsFrom(index: number): number {
    let cursor = index;
    while (isDigit(this.at(cursor))) cursor += 1;
    return cursor;
  }

  private current(): string {
    const code = this.source.codePointAt(this.pos);
    return code === undefined ? '' : String.fromCodePoint(code);
  }

  private at(index: number): string {
    return this.source[index] ?? '';
  }

  private advance(): string {
    const ch = this.current();
    if (ch === '') return '';
    const at = this.position();
    if (ch === '\r' && this.at(this.pos + 1) === '\n') {
      this.pos += 1;
      return ch;
    }
    this.pos += ch.length;
    if (ch === '\r') {
      this.report('E-LEX-05', at, 'lone carriage return');
      this.line += 1;
      this.column = 1;
    } else if (ch === '\n') {
      this.line += 1;
      this.column = 1;
    } else {
      this.column += 1;
    }
    return ch;
  }

  private advanceBy(count: number): void {
    for (let index = 0; index < count; index += 1) this.advance();
  }

  private advanceTo(index: number): void {
    while (this.pos < index) this.advance();
  }

  private position(): SourcePosition {
    return { line: this.line, column: this.column, offset: this.pos };
  }

  /**
   * A numeric literal denotes an exact decimal value; one that the profile's
   * number domain cannot represent is a lexical error (Spec-5.30).
   */
  private checkDecimalRepresentable(digits: string, at: SourcePosition): void {
    const match = /^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(digits);
    if (!match) return;

    const intPart = match[1] ?? '';
    const fracPart = match[2] ?? '';
    const exponent = match[3] ? Number(match[3]) : 0;

    const allDigits = intPart + fracPart;
    const withoutLeading = allDigits.replace(/^0+/, '');
    if (withoutLeading.length === 0) return;

    const significant = withoutLeading.replace(/0+$/, '');
    if (significant.length > MAX_SIGNIFICANT_DIGITS) {
      this.report(
        'E-LEX-06',
        at,
        `numeric literal '${digits}' has ${significant.length} significant digits, over the profile's ${MAX_SIGNIFICANT_DIGITS}`,
      );
      return;
    }

    const leadingZeros = allDigits.length - withoutLeading.length;
    const adjusted = exponent - fracPart.length + (allDigits.length - leadingZeros - 1);
    if (adjusted > MAX_ADJUSTED_EXPONENT || adjusted < MIN_ADJUSTED_EXPONENT) {
      this.report(
        'E-LEX-06',
        at,
        `numeric literal '${digits}' has an adjusted exponent of ${adjusted}, outside the profile's range`,
      );
    }
  }

  private report(code: ErrorCode, at: SourcePosition, message: string): void {
    const location: LexLocation =
      this.file === undefined
        ? { line: at.line, column: at.column, offset: at.offset }
        : { line: at.line, column: at.column, offset: at.offset, file: this.file };
    this.diagnostics.push(diagnostic(code, { location, message }));
  }
}

/** Lexes FormScript source text into tokens, collecting lexical diagnostics. */
export function tokenize(source: string, options: LexOptions = {}): LexResult {
  return new Lexer(source, options.file).run();
}
