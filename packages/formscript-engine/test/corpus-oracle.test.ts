import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { Engine } from '@formscript/engine';
import { ERROR_CATALOGUE } from '@formscript/errors';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';

import { ruleViolations } from './spec-rules.js';

/**
 * The specification's own rules, run over every document of the corpus.
 *
 * The corpus fixtures are the differential: they carry the first
 * implementation's answers, so they catch a runtime that disagrees with it and
 * cannot catch a misreading the two share. This file asks a different question
 * of the same 219 documents — does each result keep the sentences of the
 * specification that are true of *every* finished transaction? — and it asks it
 * with no expected value borrowed from any implementation.
 *
 * The rules live in `spec-rules.ts`, each naming its statement, and
 * `spec-rules.test.ts` feeds them deliberately broken results so a rule that
 * cannot fail is visible as a rule that never fires.
 */

interface CorpusDocument {
  readonly id: string;
  readonly corpus: string;
  readonly path: string;
  readonly filled: {
    readonly assignments: readonly { readonly path: readonly string[]; readonly value: unknown }[];
  };
}

interface Corpus {
  readonly specRevision: number;
  readonly documents: readonly CorpusDocument[];
}

const ROOT = process.cwd();
const corpus = JSON.parse(readFileSync(join(ROOT, 'fixtures', 'corpus.json'), 'utf8')) as Corpus;
const catalogue = new Set(Object.keys(ERROR_CATALOGUE));

function evaluate(source: string, assignments: CorpusDocument['filled']['assignments']) {
  const lexed = tokenize(source, { file: 'corpus' });
  const parsed = parse(lexed.tokens, { file: 'corpus' });
  if (!parsed.document) {
    throw new Error(`the document did not parse: ${JSON.stringify(parsed.diagnostics)}`);
  }
  const engine = new Engine(parsed.document, { now: () => new Date(0) });
  const result = engine.applyInput(assignments.map((entry) => ({ ...entry })));
  return { engine, result };
}

describe('every corpus document keeps the rules of the specification', () => {
  it('evaluates all of them and breaks none of them', () => {
    const failures: string[] = [];

    for (const document of corpus.documents) {
      const source = readFileSync(join(ROOT, 'corpus', 'forms', document.corpus, basename(document.path)), 'utf8');
      const first = evaluate(source, document.filled.assignments);

      for (const violation of ruleViolations(
        {
          output: first.result.output,
          diagnostics: [...first.engine.diagnostics, ...first.result.diagnostics],
          validity: first.result.validity,
        },
        catalogue,
      )) {
        failures.push(`${document.id}: ${violation}`);
      }

      // Spec-9.1: a fixed document and a fixed script of actions determine the
      // snapshot, so a second run of the same script must produce the same one.
      const second = evaluate(source, document.filled.assignments);
      if (JSON.stringify(second.result.output) !== JSON.stringify(first.result.output)) {
        failures.push(`${document.id}: Spec-9.1: the output document is not deterministic`);
      }
      if (JSON.stringify(second.result.validity) !== JSON.stringify(first.result.validity)) {
        failures.push(`${document.id}: Spec-9.1: the validity judgement is not deterministic`);
      }
    }

    expect(failures).toEqual([]);
    expect(corpus.documents.length).toBeGreaterThan(200);
  });

  it('ran the rules over every document the corpus publishes', () => {
    expect(corpus.documents.length).toBe(219);
    expect(corpus.specRevision).toBeGreaterThan(0);
  });
});
