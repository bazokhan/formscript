/**
 * The §18.7 rows: cases that need more than one document.
 *
 * An `include` names a file, and the file has to exist for the row to mean
 * anything, so these rows are directories of documents rather than documents.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { analyze } from '@formscript/analyzer';
import { Engine } from '@formscript/engine';
import { tokenize } from '@formscript/lexer';
import { resolveIncludes } from '@formscript/loader';
import { nodeResolver } from '@formscript/loader/node';
import { parse } from '@formscript/parser';

import type { MultiDocumentCase } from './spec.js';

export interface MultiDocumentOutcome {
  readonly passed: boolean;
  readonly expected: string;
  readonly actual: readonly string[];
}

/** Runs one §18.7 row against the directory of documents it names. */
export function runMultiDocumentCase(
  testCase: MultiDocumentCase,
  fixturesRoot: string | null,
): MultiDocumentOutcome {
  if (fixturesRoot === null) {
    return { passed: false, expected: 'the fixture directory', actual: ['no fixture root was given'] };
  }

  const main = join(fixturesRoot, testCase.name, 'main.forms');
  let source: string;
  try {
    source = readFileSync(main, 'utf8');
  } catch {
    return { passed: false, expected: 'the document main.forms', actual: ['it could not be read'] };
  }

  const lexed = tokenize(source, { file: main });
  if (lexed.diagnostics.length > 0) {
    return {
      passed: false,
      expected: 'a document that parses',
      actual: lexed.diagnostics.map((entry) => entry.code),
    };
  }

  const parsed = parse(lexed.tokens, { file: main });
  if (parsed.diagnostics.length > 0) {
    return {
      passed: false,
      expected: 'a document that parses',
      actual: parsed.diagnostics.map((entry) => entry.code),
    };
  }
  if (parsed.document === null) {
    return { passed: false, expected: 'a document that parses', actual: ['it did not parse'] };
  }

  const resolved = resolveIncludes(parsed.document, { path: main, resolver: nodeResolver });
  const codes = resolved.diagnostics.map((entry) => entry.code);

  if (testCase.expectation.kind === 'rejected') {
    if (codes[0] === testCase.expectation.code) {
      return { passed: true, expected: testCase.expectation.code, actual: codes };
    }
    return { passed: false, expected: testCase.expectation.code, actual: codes };
  }

  if (codes.length > 0) {
    return { passed: false, expected: 'no error while resolving the includes', actual: codes };
  }

  const analysis = analyze(resolved.document, { file: main });
  if (analysis.errors.length > 0) {
    return {
      passed: false,
      expected: 'no semantic error',
      actual: analysis.errors.map((entry) => entry.code),
    };
  }

  const output = new Engine(resolved.document, { now: () => new Date(0) }).submit().output;
  if (output === null) {
    return { passed: false, expected: 'an output document', actual: ['none'] };
  }

  if (testCase.expectation.kind === 'output-key') {
    const keys = Object.keys(output);
    if (keys.includes(testCase.expectation.path)) {
      return { passed: true, expected: testCase.expectation.path, actual: keys };
    }
    return { passed: false, expected: testCase.expectation.path, actual: keys };
  }

  const expected = JSON.stringify(JSON.parse(testCase.expectation.json));
  const actual = JSON.stringify(output);
  if (actual === expected) {
    return { passed: true, expected: testCase.expectation.json, actual: [actual] };
  }
  return { passed: false, expected: testCase.expectation.json, actual: [actual] };
}
