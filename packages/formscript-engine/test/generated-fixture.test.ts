import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { Engine } from '../src/index.js';

/**
 * The generated fixture, checked against this engine.
 *
 * `fixtures/generated-oracle.json` is written by `npm run fixture:oracle` from the
 * generator and the verified core. It constrains two surfaces — the field values
 * and the output document — and says in the file that the other four are
 * unconstrained, because the core has no model of them.
 *
 * This test enforces both halves of that: the engine matches what the fixture
 * constrains, and the fixture does not constrain what it cannot derive. A fixture
 * that quietly grew a `validity` expectation would be asserting it from whichever
 * engine wrote it, which is the thing this whole exercise exists to avoid.
 */

interface FixtureRun {
  readonly name: string;
  readonly assignments: readonly { readonly path: readonly string[]; readonly value: unknown }[];
  readonly output: Record<string, unknown>;
  readonly fields: readonly { readonly path: string; readonly value: unknown }[];
}

interface FixtureDocument {
  readonly id: string;
  readonly seed: number;
  readonly source: string;
  readonly runs: readonly FixtureRun[];
}

interface Fixture {
  readonly description: string;
  readonly specRevision: number;
  readonly surfaces: readonly string[];
  readonly unconstrained: readonly string[];
  readonly documents: readonly FixtureDocument[];
}

const fixture = JSON.parse(
  readFileSync(join(process.cwd(), 'fixtures', 'generated-oracle.json'), 'utf8'),
) as Fixture;

describe('the generated fixture', () => {
  it('constrains something, and says what it does not constrain', () => {
    expect(fixture.surfaces).toEqual(['fieldValues', 'output']);
    expect(fixture.unconstrained).toEqual([
      'validity',
      'codes',
      'diagnostics',
      'content',
      'applicability',
      'touched',
    ]);
    expect(fixture.documents.length).toBeGreaterThan(0);

    const constrained = fixture.documents.filter((document) =>
      document.runs.some((run) => Object.keys(run.output).length > 0 || run.fields.length > 0),
    );
    // A fixture that constrains nothing passes every runtime and proves nothing.
    expect(constrained.length).toBe(fixture.documents.length);
  });

  it('does not constrain a surface the oracle cannot derive', () => {
    for (const document of fixture.documents) {
      for (const run of document.runs) {
        const keys = Object.keys(run) as (keyof FixtureRun)[];
        for (const forbidden of ['validity', 'codes', 'diagnostics'] as const) {
          expect(keys, `${document.id}: ${forbidden} is not the oracle's to constrain`).not.toContain(forbidden);
        }
      }
    }
  });

  it('is satisfied by this engine on every case', () => {
    const failures: string[] = [];
    for (const document of fixture.documents) {
      const lexed = tokenize(document.source, { file: document.id });
      const parsed = parse(lexed.tokens, { file: document.id });
      if (!parsed.document) {
        failures.push(`${document.id}: did not parse`);
        continue;
      }
      for (const run of document.runs) {
        const engine = new Engine(parsed.document, { now: () => new Date(0) });
        const result = engine.applyInput(run.assignments.map((item) => ({ ...item })) as never);
        if (!result.committed) {
          failures.push(`${document.id}: the transaction did not commit`);
          continue;
        }
        for (const field of run.fields) {
          const actual = engine.valueOf(field.path.split('.'));
          const asNumber =
            typeof actual === 'boolean'
              ? actual
                ? 1
                : 0
              : typeof actual === 'number'
                ? actual
                : Number(String(actual));
          const expected = typeof field.value === 'boolean' ? (field.value ? 1 : 0) : Number(field.value);
          if (asNumber !== expected) {
            failures.push(`${document.id}: ${field.path}: engine ${String(actual)}, oracle ${String(field.value)}`);
          }
        }
        for (const [path, expected] of Object.entries(run.output)) {
          const actual = (result.output as Record<string, unknown> | null)?.[path];
          const asNumber =
            typeof actual === 'boolean'
              ? actual
                ? 1
                : 0
              : typeof actual === 'number'
                ? actual
                : Number(String(actual));
          const wanted = typeof expected === 'boolean' ? (expected ? 1 : 0) : Number(expected);
          if (asNumber !== wanted) {
            failures.push(`${document.id}: output ${path}: engine ${String(actual)}, oracle ${String(expected)}`);
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });
});
