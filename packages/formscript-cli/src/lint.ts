import { analyze } from '@formscript/analyzer';
import type { Diagnostic } from '@formscript/errors';
import type { CliIo } from './io.js';
import { loadDocument } from './document.js';

/** Where a diagnostic sits, as `file:line:column`. */
function where(diagnostic: Diagnostic, fallback: string): string {
  const location = diagnostic.location;
  const file = location?.file ?? fallback;
  if (!location) return file;
  return `${file}:${location.line}:${location.column}`;
}

/** A single diagnostic as one line of output. */
export function formatDiagnostic(diagnostic: Diagnostic, fallback: string): string {
  const parts = [where(diagnostic, fallback), diagnostic.code, diagnostic.message];
  if (diagnostic.path) parts.push(`(${diagnostic.path})`);
  return parts.join('  ');
}

export interface LintOptions {
  /** Report every diagnostic, not only the earliest stage's errors (Spec-2.5). */
  readonly all: boolean;
}

/**
 * Lints one document and writes its diagnostics.
 *
 * Returns the number of errors, so the caller can set the exit code.
 */
export function lintFile(path: string, options: LintOptions, io: CliIo): number {
  const loaded = loadDocument(path);
  if (loaded.kind === 'unreadable') {
    io.err(`formscript: cannot read ${path}\n`);
    return 1;
  }
  if (loaded.kind === 'failed') {
    if (loaded.note !== undefined) {
      io.err(`formscript: ${loaded.note}\n`);
      return 1;
    }
    for (const diagnostic of loaded.diagnostics) io.out(`${formatDiagnostic(diagnostic, path)}\n`);
    return loaded.diagnostics.length;
  }

  const analysis = analyze(loaded.document, { file: path });
  const reported = options.all ? analysis.diagnostics : analysis.reported;
  for (const diagnostic of reported) {
    io.out(`${formatDiagnostic(diagnostic, path)}\n`);
    const suggestions = diagnostic.context?.suggestions;
    if (suggestions && suggestions.length > 0) {
      io.out(`  did you mean: ${suggestions.join(', ')}?\n`);
    }
  }

  const errors = analysis.errors.length;
  const warnings = analysis.warnings.length;
  io.out(`${path}: ${errors} errors, ${warnings} warnings\n`);
  return errors;
}

/** Parses one document and writes its AST as JSON. */
export function astFile(path: string, io: CliIo): number {
  const loaded = loadDocument(path);
  if (loaded.kind === 'unreadable') {
    io.err(`formscript: cannot read ${path}\n`);
    return 1;
  }
  if (loaded.kind === 'failed') {
    if (loaded.note !== undefined) {
      io.err(`formscript: ${loaded.note}\n`);
      return 1;
    }
    for (const diagnostic of loaded.diagnostics) io.err(`${formatDiagnostic(diagnostic, path)}\n`);
    return 1;
  }

  io.out(`${JSON.stringify(loaded.document, null, 2)}\n`);
  return 0;
}
