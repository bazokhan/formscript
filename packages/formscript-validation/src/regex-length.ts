/** The length analysis a `pattern` constraint needs for tier A1 (Spec-10.23); it enumerates no values (Spec-10.20). */

export interface PatternInfo {
  /** Whether the pattern is a regular expression this implementation can use. */
  readonly valid: boolean;
  /** The minimum length of a match; `null` when the language is empty. */
  readonly minLength: number | null;
  /** The maximum length of a match; `null` when it is unbounded. */
  readonly maxLength: number | null;
  /** Whether the pattern can only match a whole string. */
  readonly anchored: boolean;
  /** Whether the pattern's language is empty. */
  readonly empty: boolean;
}

interface LengthRange {
  readonly min: number;
  readonly max: number | null;
}

const EMPTY: PatternInfo = {
  valid: false,
  minLength: null,
  maxLength: null,
  anchored: false,
  empty: true,
};

type Atom =
  | { readonly kind: 'literal' }
  | { readonly kind: 'anchorStart' }
  | { readonly kind: 'anchorEnd' }
  | { readonly kind: 'group'; readonly options: readonly (readonly Term[])[] };

interface Term {
  readonly atom: Atom;
  readonly min: number;
  readonly max: number | null;
  readonly lazy: boolean;
}

class PatternReader {
  private index = 0;

  constructor(private readonly text: string) {}

  atEnd(): boolean {
    return this.index >= this.text.length;
  }

  peek(): string {
    return this.text.charAt(this.index);
  }

  take(): string {
    const character = this.text.charAt(this.index);
    this.index += 1;
    return character;
  }

  eof(): boolean {
    return this.atEnd();
  }

  reset(index: number): void {
    this.index = index;
  }

  position(): number {
    return this.index;
  }
}

function isLiteralCharacter(character: string): boolean {
  return character.length === 1 && !'\\^$.[]|()?*+{}/'.includes(character);
}

/** Parses a pattern into its top-level alternatives. */
function parsePattern(text: string): { options: (Term[])[] } | null {
  const reader = new PatternReader(text);
  const options = parseAlternation(reader);
  if (options === null) return null;
  if (!reader.eof()) return null;
  return { options };
}

function parseAlternation(reader: PatternReader): (Term[])[] | null {
  const options: (Term[])[] = [];
  const sequence = parseSequence(reader);
  if (sequence === null) return null;
  options.push(sequence);

  while (!reader.eof() && reader.peek() === '|') {
    reader.take();
    const next = parseSequence(reader);
    if (next === null) return null;
    options.push(next);
  }

  return options;
}

function parseSequence(reader: PatternReader): Term[] | null {
  const terms: Term[] = [];

  while (!reader.eof()) {
    const character = reader.peek();
    if (character === '|' || character === ')') break;

    const atom = parseAtom(reader);
    if (atom === null) return null;
    const quantified = parseQuantifier(reader, atom);
    terms.push(quantified);
  }

  return terms;
}

function parseAtom(reader: PatternReader): Atom | null {
  const character = reader.take();

  switch (character) {
    case '^':
      return { kind: 'anchorStart' };
    case '$':
      return { kind: 'anchorEnd' };
    case '.': {
      skipClassEscape(reader);
      return { kind: 'literal' };
    }
    case '(': {
      if (reader.peek() === '?') {
        const marker = reader.take();
        if (marker !== '?') return null;
        if (reader.peek() === ':') {
          reader.take();
        } else if (reader.peek() === '<') {
          reader.take();
          const name = reader.take();
          if (name === '=' || name === '!') return null;
          while (!reader.eof() && reader.peek() !== '>') reader.take();
          if (reader.eof()) return null;
          reader.take();
        } else {
          return null;
        }
      }
      const options = parseAlternation(reader);
      if (options === null) return null;
      if (reader.eof() || reader.peek() !== ')') return null;
      reader.take();
      return { kind: 'group', options };
    }
    case '[': {
      if (!skipCharacterClass(reader)) return null;
      return { kind: 'literal' };
    }
    case '\\': {
      if (!skipEscape(reader)) return null;
      return { kind: 'literal' };
    }
    default: {
      if (!isLiteralCharacter(character)) return null;
      return { kind: 'literal' };
    }
  }
}

/** Consumes an escape sequence, reporting whether it is one this profile allows. */
function skipEscape(reader: PatternReader): boolean {
  if (reader.eof()) return false;
  const character = reader.take();

  switch (character) {
    case 'd':
    case 'D':
    case 'w':
    case 'W':
    case 's':
    case 'S':
      return true;
    case 'p':
    case 'P': {
      if (reader.eof() || reader.peek() !== '{') return false;
      while (!reader.eof() && reader.peek() !== '}') reader.take();
      if (reader.eof()) return false;
      reader.take();
      return true;
    }
    case 'b':
    case 'B':
    case 'A':
    case 'Z':
      return true;
    case 'x': {
      for (let index = 0; index < 2; index += 1) {
        if (reader.eof()) return false;
        reader.take();
      }
      return true;
    }
    case 'u': {
      for (let index = 0; index < 4; index += 1) {
        if (reader.eof()) return false;
        reader.take();
      }
      return true;
    }
    default:
      return true;
  }
}

function skipClassEscape(reader: PatternReader): void {
  if (!reader.eof() && reader.peek() === '\\') {
    reader.take();
    skipEscape(reader);
  }
}

function skipCharacterClass(reader: PatternReader): boolean {
  if (!reader.eof() && reader.peek() === '^') reader.take();
  if (!reader.eof() && reader.peek() === ']') reader.take();

  while (!reader.eof()) {
    const character = reader.take();
    if (character === '\\') {
      if (!skipEscape(reader)) return false;
      continue;
    }
    if (character === ']') return true;
  }

  return false;
}

function parseQuantifier(reader: PatternReader, atom: Atom): Term {
  let min = 1;
  let max: number | null = 1;
  let quantified = false;

  if (!reader.eof()) {
    const character = reader.peek();
    if (character === '*') {
      reader.take();
      min = 0;
      max = null;
      quantified = true;
    } else if (character === '+') {
      reader.take();
      min = 1;
      max = null;
      quantified = true;
    } else if (character === '?') {
      reader.take();
      min = 0;
      max = 1;
      quantified = true;
    } else if (character === '{') {
      const bounds = parseBraceQuantifier(reader);
      if (bounds !== null) {
        min = bounds.min;
        max = bounds.max;
        quantified = true;
      }
    }
  }

  let lazy = false;
  if (quantified && !reader.eof() && reader.peek() === '?') {
    reader.take();
    lazy = true;
  }

  return { atom, min, max, lazy };
}

function parseBraceQuantifier(reader: PatternReader): { min: number; max: number | null } | null {
  const start = reader.position();
  reader.take();

  let minText = '';
  while (!reader.eof() && /[0-9]/.test(reader.peek())) minText += reader.take();

  if (minText.length === 0) {
    reader.reset(start);
    return null;
  }

  if (!reader.eof() && reader.peek() === '}') {
    reader.take();
    const value = Number(minText);
    return { min: value, max: value };
  }

  if (!reader.eof() && reader.peek() === ',') {
    reader.take();
    let maxText = '';
    while (!reader.eof() && /[0-9]/.test(reader.peek())) maxText += reader.take();
    if (reader.eof() || reader.peek() !== '}') {
      reader.reset(start);
      return null;
    }
    reader.take();
    const min = Number(minText);
    const max = maxText.length === 0 ? null : Number(maxText);
    return { min, max };
  }

  reader.reset(start);
  return null;
}

function rangeOfAtom(atom: Atom): LengthRange | null {
  switch (atom.kind) {
    case 'literal':
      return { min: 1, max: 1 };
    case 'anchorStart':
    case 'anchorEnd':
      return { min: 0, max: 0 };
    case 'group': {
      const range = rangeOfAlternation(atom.options);
      return range;
    }
    default:
      return null;
  }
}

function rangeOfAlternation(options: readonly (readonly Term[])[]): LengthRange | null {
  const ranges: LengthRange[] = [];
  for (const option of options) {
    const range = rangeOfSequence(option);
    if (range !== null) ranges.push(range);
  }
  if (ranges.length === 0) return null;

  let min = Number.POSITIVE_INFINITY;
  let max: number | null = null;
  let unbounded = false;
  for (const range of ranges) {
    if (range.min < min) min = range.min;
    if (range.max === null) {
      unbounded = true;
      continue;
    }
    if (!unbounded) max = max === null ? range.max : Math.max(max, range.max);
  }
  return { min, max: unbounded ? null : max };
}

function rangeOfSequence(terms: readonly Term[]): LengthRange | null {
  let min = 0;
  let max: number | null = 0;

  for (const term of terms) {
    const range = rangeOfTerm(term);
    if (range === null) return null;
    min += range.min;
    if (range.max === null) max = null;
    else if (max !== null) max += range.max;
  }

  return { min, max };
}

function rangeOfTerm(term: Term): LengthRange | null {
  const inner = rangeOfAtom(term.atom);
  if (inner === null) {
    if (term.min === 0) return { min: 0, max: 0 };
    return null;
  }

  const min = term.min * inner.min;
  if (term.max === null) {
    const max = inner.max === 0 ? 0 : null;
    return { min, max };
  }
  const max = inner.max === null ? null : term.max * inner.max;
  return { min, max };
}

/** The lengths a pattern can match, and whether it can only match whole strings. */
export function analyzePattern(pattern: string): PatternInfo {
  let compiled: RegExp;
  try {
    compiled = new RegExp(pattern, 'u');
  } catch {
    return EMPTY;
  }
  void compiled;

  const parsed = parsePattern(pattern);
  if (parsed === null) return EMPTY;

  const range = rangeOfAlternation(parsed.options);
  if (range === null) {
    return { valid: true, minLength: null, maxLength: null, anchored: false, empty: true };
  }

  return {
    valid: true,
    minLength: range.min,
    maxLength: range.max,
    anchored: isFullyAnchored(parsed.options),
    empty: false,
  };
}

function isFullyAnchored(options: readonly (readonly Term[])[]): boolean {
  if (options.length !== 1) return false;
  const terms = options[0];
  if (!terms || terms.length < 2) return false;

  const first = terms[0];
  const last = terms[terms.length - 1];
  if (!first || !last) return false;

  const firstIsAnchor = first.atom.kind === 'anchorStart' && first.min === 1 && first.max === 1;
  const lastIsAnchor = last.atom.kind === 'anchorEnd' && last.min === 1 && last.max === 1;
  return firstIsAnchor && lastIsAnchor;
}
