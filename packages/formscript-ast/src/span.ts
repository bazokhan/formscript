/** A half-open source range, 1-based line and column. */
export interface SourceSpan {
  readonly start: SourcePosition;
  readonly end: SourcePosition;
  /** The file the range is in, when the range came from another document. */
  readonly file?: string;
}

export interface SourcePosition {
  readonly line: number;
  readonly column: number;
  readonly offset: number;
}

export const EMPTY_SPAN: SourceSpan = {
  start: { line: 1, column: 1, offset: 0 },
  end: { line: 1, column: 1, offset: 0 },
};

export function spanBetween(start: SourceSpan, end: SourceSpan): SourceSpan {
  return { start: start.start, end: end.end };
}
