import { readFileSync } from 'node:fs';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { analyze } from '@formscript/analyzer';
import { Engine } from '@formscript/engine';
import type { CliIo } from './io.js';

/**
 * A `path=value` argument.
 *
 * The value is the raw text the user typed, so the engine applies the
 * coercions of Spec-5.16 to it rather than to a JavaScript value.
 */
export function parseAssignment(entry: string): { path: string[]; value: string } {
  const index = entry.indexOf('=');
  if (index < 0) return { path: entry.split('.'), value: '' };
  return { path: entry.slice(0, index).split('.').filter((part) => part.length > 0), value: entry.slice(index + 1) };
}

export interface RunOptions {
  /** Print the state of every field, not only the output document. */
  readonly state: boolean;
  /** Print the output document as JSON. */
  readonly json: boolean;
}

/** Evaluates a form with the given assignments and writes the result. */
export function runFile(path: string, assignments: readonly string[], options: RunOptions, io: CliIo): number {
  let source: string;
  try {
    source = readFileSync(path, 'utf8');
  } catch {
    io.err(`formscript: cannot read ${path}\n`);
    return 1;
  }

  const lexed = tokenize(source, { file: path });
  if (lexed.diagnostics.length > 0) {
    for (const diagnostic of lexed.diagnostics) io.err(`${diagnostic.code}  ${diagnostic.message}\n`);
    return 1;
  }

  const parsed = parse(lexed.tokens, { file: path });
  if (parsed.diagnostics.length > 0) {
    for (const diagnostic of parsed.diagnostics) io.err(`${diagnostic.code}  ${diagnostic.message}\n`);
    return 1;
  }
  if (parsed.document === null) {
    io.err(`formscript: ${path} did not parse into a document\n`);
    return 1;
  }

  const analysis = analyze(parsed.document, { file: path });
  if (!analysis.ok) {
    for (const diagnostic of analysis.errors) io.err(`${diagnostic.code}  ${diagnostic.message}\n`);
    return 1;
  }

  const engine = new Engine(parsed.document, { now: () => new Date(0) });
  const result = engine.applyInput(
    assignments.map((entry) => {
      const { path: segments, value } = parseAssignment(entry);
      return { path: segments, value, raw: value };
    }),
  );

  for (const diagnostic of result.diagnostics) {
    io.out(`${diagnostic.code}  ${diagnostic.path ?? '-'}  ${diagnostic.message}\n`);
  }
  for (const violation of result.violations) {
    io.out(`violation  ${violation.path.join('.')}  ${violation.message}\n`);
  }

  if (options.state) {
    for (const entity of engine.model.entities) {
      const state = engine.stateOf(entity.path);
      if (!state) continue;
      io.out(
        `  ${entity.path.join('.')}  ${state.content}/${state.touched ? 'touched' : 'untouched'}/${state.applicability}\n`,
      );
    }
  }

  if (options.json) {
    io.out(`${JSON.stringify(result.output, null, 2)}\n`);
  } else if (result.output === null) {
    io.out('output: (none)\n');
  } else {
    io.out(`output: ${JSON.stringify(result.output)}\n`);
  }

  for (const effect of result.effects) io.out(`effect  ${effect.kind}  ${JSON.stringify(effect.value)}\n`);

  return result.committed ? 0 : 1;
}
