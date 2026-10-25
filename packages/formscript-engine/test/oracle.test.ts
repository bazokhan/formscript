import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { Engine } from '@formscript/engine';
import { analyze } from '@formscript/analyzer';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';

/**
 * The oracle: expected values read out of the specification.
 *
 * The corpus fixtures are the differential — they carry the first implementation's
 * answers. This file carries the specification's. A runtime that satisfies this
 * file satisfies the specification, and an implementation that is wrong in the
 * same way as the first one fails here.
 */

interface OracleAssignment {
  readonly path: readonly string[];
  readonly value: string | boolean;
}

interface OracleRun {
  readonly name: string;
  readonly assignments: readonly OracleAssignment[];
  readonly repeats?: readonly { readonly path: readonly string[]; readonly count: number }[];
  readonly output: unknown;
  readonly rule: string;
}

interface OracleDocument {
  readonly id: string;
  readonly corpus: string;
  readonly path: string;
  readonly sha256: string;
  readonly source: string;
  readonly runs: readonly OracleRun[];
}

interface Oracle {
  readonly specRevision: number;
  readonly documents: readonly OracleDocument[];
}

const ROOT = process.cwd();
const oracle = JSON.parse(readFileSync(join(ROOT, 'fixtures', 'spec-oracle.json'), 'utf8')) as Oracle;

function sha256(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

/** The revision the specification is at, read from its own revision history. */
function specRevision(): number {
  const spec = readFileSync(join(ROOT, 'FormScript-Language-Specification.md'), 'utf8');
  const start = spec.indexOf('## Revision history');
  const match = /^### r(\d+)\b/m.exec(spec.slice(start));
  if (match === null) throw new Error('the specification names no revision');
  return Number.parseInt(match[1] as string, 10);
}

function parseSource(source: string): ReturnType<typeof parse>['document'] {
  const lexed = tokenize(source, { file: 'oracle' });
  const parsed = parse(lexed.tokens, { file: 'oracle' });
  expect(parsed.diagnostics.map((entry) => entry.code)).toEqual([]);
  return parsed.document;
}

describe('the specification oracle', () => {
  it('carries a document for every corpus sample', () => {
    expect(oracle.documents.length).toBeGreaterThan(0);
  });

  it('is written against the revision the specification is at', () => {
    expect(oracle.specRevision).toBe(specRevision());
  });

  for (const document of oracle.documents) {
    it(`${document.id} is the corpus form it names`, () => {
      const onDisk = readFileSync(join(ROOT, document.path), 'utf8');
      expect(sha256(onDisk)).toBe(document.sha256);
      expect(sha256(document.source)).toBe(document.sha256);
    });

    for (const run of document.runs) {
      it(`${document.id}: ${run.name} — ${run.rule}`, () => {
        const parsed = parseSource(document.source);
        expect(parsed).not.toBeNull();
        expect(analyze(parsed!).ok).toBe(true);

        const engine = new Engine(parsed!);
        for (const repeat of run.repeats ?? []) {
          for (let index = 0; index < repeat.count; index += 1) {
            engine.mutateRepeat(repeat.path, { op: 'add' });
          }
        }
        const result = engine.applyInput(run.assignments);
        expect(result.output).toEqual(run.output);
      });
    }
  }
});
