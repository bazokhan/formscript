export { ERROR_CATALOGUE, ERROR_CODES } from './catalogue.generated.js';
export type { ErrorCode, ErrorCategory, CatalogueEntry } from './catalogue.generated.js';
export { diagnostic, isErrorCode, catalogueMessage } from './diagnostic.js';
export type { Diagnostic, DiagnosticInit, DiagnosticContext, Severity, SourceLocation } from './diagnostic.js';
export { editDistance, suggest, nearMisses } from './suggest.js';
export type { SuggestionOptions } from './suggest.js';
