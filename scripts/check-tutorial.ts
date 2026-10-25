/**
 * Checks that every example in the tutorial is a document the runtime accepts.
 *
 * The tutorial teaches by showing code, and a tutorial that shows code which
 * does not compile is worse than no tutorial. This script reads every example
 * out of the tutorial and puts it through the same lexer, parser and analyser
 * the conformance suite uses.
 *
 * There are three kinds of example, and each is held to a different rule:
 *
 * - a `forms` block is a **complete document**. It must analyse without an
 *   error, and the engine must evaluate it.
 * - a `forms-fragment` block is a **fragment** of a document: the fields and
 *   the properties that do not stand on their own. It is read in the context
 *   of a form and it must parse; the names it uses are declared elsewhere, so
 *   the analysis of a fragment would report every one of them as unresolved.
 * - a `forms-invalid` block is a document with an **error in it**, and the
 *   comment at the top of the block names the code the reader is expected to
 *   meet. That code must be the one reported.
 *
 * A fourth rule is about the output documents the pages show. A `json` block
 * states what a form produces, so the engine has to produce it: the block is
 * compared with the output document of the nearest complete document before
 * it, given the answers the prose in between names as `path=value`.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { analyze } from '@formscript/analyzer';
import { Engine } from '@formscript/engine';

const ROOT = process.cwd();
const TUTORIAL = join(ROOT, 'site', 'content', 'tutorial');

/** One example, as it was found in the page. */
interface Example {
  readonly file: string;
  readonly kind: 'forms' | 'forms-fragment' | 'forms-invalid';
  readonly source: string;
  /** The code the example is expected to produce, for an invalid example. */
  readonly expected?: string;
}

/** One fenced block of a page, with the prose that precedes it. */
interface Block {
  readonly kind: string;
  readonly source: string;
  /** The prose between this block and the one before it. */
  readonly prose: string;
}

/** Every fenced block of a page, in the order they appear. */
function blocks(source: string): readonly Block[] {
  const found: Block[] = [];
  let cursor = 0;
  for (const match of source.matchAll(/```([a-z-]*)\n([\s\S]*?)```/g)) {
    found.push({
      kind: match[1] as string,
      source: match[2] ?? '',
      prose: source.slice(cursor, match.index),
    });
    cursor = match.index + match[0].length;
  }
  return found;
}

/**
 * The answers a page says to give a form, read out of its prose.
 *
 * An answer is a `path=value` in backticks: no space around the `=` and no
 * quotation marks, so that a sentence like "`form hello version = "1.0"`" is
 * not read as an answer.
 */
function answers(prose: string): readonly { path: readonly string[]; value: string }[] {
  const found: { path: readonly string[]; value: string }[] = [];
  for (const match of prose.matchAll(/`([A-Za-z_][A-Za-z0-9_.]*)=([^`\s"']+)`/g)) {
    found.push({
      path: (match[1] as string).split('.'),
      value: match[2] as string,
    });
  }
  return found;
}

/** Two documents are the same when they have the same entries and the same values. */
function sameDocument(left: unknown, right: unknown): boolean {
  if (typeof left !== 'object' || left === null) return left === right;
  if (typeof right !== 'object' || right === null) return false;
  const leftKeys = Object.keys(left as Record<string, unknown>).sort();
  const rightKeys = Object.keys(right as Record<string, unknown>).sort();
  if (leftKeys.join(',') !== rightKeys.join(',')) return false;
  return leftKeys.every((key) =>
    sameDocument((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]),
  );
}

/** The examples of every page of the tutorial. */
function examples(): readonly Example[] {
  const found: Example[] = [];
  for (const file of readdirSync(TUTORIAL).sort()) {
    if (!file.endsWith('.md')) continue;
    const source = readFileSync(join(TUTORIAL, file), 'utf8');
    for (const match of source.matchAll(/```(forms|forms-fragment|forms-invalid)\n([\s\S]*?)```/g)) {
      const kind = match[1] as Example['kind'];
      const body = match[2] ?? '';
      const expected = /^\s*\/\/\s*(E-[A-Z]+-\d+|W-[A-Z]+-\d+)/m.exec(body)?.[1];
      found.push({ file, kind, source: body, expected });
    }
  }
  return found;
}

/** The diagnostics a source produces, and whether it parsed at all. */
function diagnose(source: string, file: string): readonly { code: string; message: string }[] {
  const lexed = tokenize(source, { file });
  const parsed = parse(lexed.tokens, { file });
  if (parsed.document === null) {
    return lexed.diagnostics.map((diagnostic) => ({ code: diagnostic.code, message: diagnostic.message }));
  }
  const analysed = analyze(parsed.document, { file });
  return analysed.reported.map((diagnostic) => ({ code: diagnostic.code, message: diagnostic.message }));
}

const problems: string[] = [];
let checks = 0;

for (const example of examples()) {
  const where = `${example.file}`;
  checks += 1;

  if (example.kind === 'forms-invalid') {
    if (example.expected === undefined) {
      problems.push(`${where}: an invalid example does not say which code it expects`);
      continue;
    }
    const codes = diagnose(example.source, where).map((diagnostic) => diagnostic.code);
    if (!codes.includes(example.expected)) {
      problems.push(
        `${where}: the example says it produces ${example.expected}, and the runtime produced ${
          codes.length === 0 ? 'no error' : codes.join(', ')
        }`,
      );
    }
    continue;
  }

  // A fragment is read in the context of a form, so the parser sees it where
  // it belongs.
  if (example.kind === 'forms-fragment') {
    const source = `form tutorial_example version = "1.0" {\n${example.source}\n}\n`;
    const lexed = tokenize(source, { file: where });
    const parsed = parse(lexed.tokens, { file: where });
    if (parsed.document === null) {
      const messages = lexed.diagnostics
        .map((diagnostic) => `${diagnostic.code} ${diagnostic.message}`)
        .join('; ');
      problems.push(`${where}: the fragment does not parse — ${messages}`);
    }
    continue;
  }

  const diagnostics = diagnose(example.source, where);
  const errors = diagnostics.filter((diagnostic) => !diagnostic.code.startsWith('W-'));
  if (errors.length > 0) {
    problems.push(
      `${where}: ${errors.map((diagnostic) => `${diagnostic.code} ${diagnostic.message}`).join('; ')}`,
    );
    continue;
  }

  // A complete document must also run.
  const lexed = tokenize(example.source, { file: where });
  const parsed = parse(lexed.tokens, { file: where });
  if (parsed.document === null) continue;
  try {
    const engine = new Engine(parsed.document);
    engine.submit();
  } catch (error) {
    problems.push(`${where}: the engine threw on the example — ${(error as Error).message}`);
  }
}

// A JSON block states an output document, and it has to be the one the engine
// produces. The form is the nearest complete document before it; the answers
// are the `path=value` pairs the prose in between names.
for (const file of readdirSync(TUTORIAL).sort()) {
  if (!file.endsWith('.md')) continue;
  const page = blocks(readFileSync(join(TUTORIAL, file), 'utf8'));

  page.forEach((block, index) => {
    if (block.kind !== 'json') return;
    checks += 1;
    const where = file;

    let form: Block | undefined;
    for (let back = index - 1; back >= 0; back -= 1) {
      if (page[back]?.kind === 'forms') {
        form = page[back];
        break;
      }
    }
    if (form === undefined) {
      problems.push(`${where}: a JSON block has no form before it to check it against`);
      return;
    }

    const lexed = tokenize(form.source, { file: where });
    const parsed = parse(lexed.tokens, { file: where });
    if (parsed.document === null) {
      problems.push(`${where}: the form before a JSON block does not parse`);
      return;
    }

    const engine = new Engine(parsed.document, { now: () => new Date(0) });
    const result = engine.applyInput(
      answers(block.prose).map((answer) => ({
        path: answer.path,
        value: answer.value,
        raw: answer.value,
      })),
    );
    const errors = result.diagnostics.filter((diagnostic) => !diagnostic.code.startsWith('W-'));
    if (errors.length > 0) {
      problems.push(
        `${where}: the answers to the form behind a JSON block are rejected — ${errors
          .map((diagnostic) => `${diagnostic.code} ${diagnostic.message}`)
          .join('; ')}`,
      );
      return;
    }

    let expected: unknown;
    try {
      expected = JSON.parse(block.source);
    } catch (error) {
      problems.push(`${where}: a JSON block is not JSON — ${(error as Error).message}`);
      return;
    }

    if (!sameDocument(result.output, expected)) {
      problems.push(
        `${where}: the JSON block says ${JSON.stringify(expected)}, and the engine produces ${JSON.stringify(result.output)}`,
      );
    }
  });
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`FAIL ${problem}`);
  console.error(`tutorial: ${problems.length} of ${checks} checks failed`);
  process.exit(1);
}

console.log(`tutorial: ${checks} checks passed — every example analyses and runs, and every output document is the engine's`);
