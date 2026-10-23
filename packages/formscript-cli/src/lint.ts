import { readFileSync } from 'node:fs';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { analyze } from '@formscript/analyzer';
import type { Diagnostic } from '@formscript/errors';
import type { CliIo } from './io.js';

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
  let source: string;
  try {
    source = readFileSync(path, 'utf8');
  } catch {
    io.err(`formscript: cannot read ${path}\n`);
    return 1;
  }

  const lexed = tokenize(source, { file: path });
  if (lexed.diagnostics.length > 0) {
    for (const diagnostic of lexed.diagnostics) io.out(`${formatDiagnostic(diagnostic, path)}\n`);
    return lexed.diagnostics.length;
  }

  const parsed = parse(lexed.tokens, { file: path });
  if (parsed.diagnostics.length > 0) {
    for (const diagnostic of parsed.diagnostics) io.out(`${formatDiagnostic(diagnostic, path)}\n`);
    return parsed.diagnostics.length;
  }
  if (parsed.document === null) {
    io.err(`formscript: ${path} did not parse into a document\n`);
    return 1;
  }

  const analysis = analyze(parsed.document, { file: path });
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
  let source: string;
  try {
    source = readFileSync(path, 'utf8');
  } catch {
    io.err(`formscript: cannot read ${path}\n`);
    return 1;
  }

  const lexed = tokenize(source, { file: path });
  if (lexed.diagnostics.length > 0) {
    for (const diagnostic of lexed.diagnostics) io.err(`${formatDiagnostic(diagnostic, path)}\n`);
    return 1;
  }

  const parsed = parse(lexed.tokens, { file: path });
  if (parsed.diagnostics.length > 0) {
    for (const diagnostic of parsed.diagnostics) io.err(`${formatDiagnostic(diagnostic, path)}\n`);
    return 1;
  }
  if (parsed.document === null) {
    io.err(`formscript: ${path} did not parse into a document\n`);
    return 1;
  }

  io.out(`${JSON.stringify(parsed.document, null, 2)}\n`);
  return 0;
}
