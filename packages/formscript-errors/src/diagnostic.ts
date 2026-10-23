import { ERROR_CATALOGUE, type ErrorCode } from './catalogue.generated.js';

export type Severity = 'error' | 'warning';

export interface SourceLocation {
  readonly line: number;
  readonly column: number;
  readonly file?: string;
}

export interface DiagnosticContext {
  readonly suggestions?: readonly string[];
  readonly near_misses?: readonly string[];
  readonly expected?: readonly string[];
  readonly [key: string]: unknown;
}

export interface Diagnostic {
  readonly code: ErrorCode;
  readonly message: string;
  readonly severity: Severity;
  readonly location?: SourceLocation;
  readonly path?: string;
  readonly context?: DiagnosticContext;
}

export interface DiagnosticInit {
  readonly message?: string;
  readonly severity?: Severity;
  readonly location?: SourceLocation;
  readonly path?: string;
  readonly context?: DiagnosticContext;
}

/**
 * Builds a diagnostic for a catalogue code. The code is the only required
 * field; the message defaults to the catalogue's.
 */
export function diagnostic(code: ErrorCode, init: DiagnosticInit = {}): Diagnostic {
  const entry = ERROR_CATALOGUE[code];
  const result: {
    code: ErrorCode;
    message: string;
    severity: Severity;
    location?: SourceLocation;
    path?: string;
    context?: DiagnosticContext;
  } = {
    code,
    message: init.message ?? entry.message,
    severity: init.severity ?? 'error',
  };

  if (init.location) result.location = init.location;
  if (init.path !== undefined) result.path = init.path;
  if (init.context) result.context = init.context;

  return result;
}

export function isErrorCode(value: string): value is ErrorCode {
  return Object.prototype.hasOwnProperty.call(ERROR_CATALOGUE, value);
}

export function catalogueMessage(code: ErrorCode): string {
  return ERROR_CATALOGUE[code].message;
}
