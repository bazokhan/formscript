import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { analyze } from '@formscript/analyzer';
import { Decimal } from '@formscript/decimal';
import { Engine } from '@formscript/engine';
import { isError } from '@formscript/evaluator';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { INAPPLICABLE, UNKNOWN } from '@formscript/types';

/**
 * The oracle: expected values read out of the specification.
 *
 * The corpus fixtures are the differential — they carry the first implementation's
 * answers. This file carries the specification's. A runtime that satisfies this
 * file satisfies the specification, and an implementation that is wrong in the
 * same way as the first one fails here.
 *
 * Spec-15.6 names the four surfaces two runtimes must agree on: the field
 * values, the validity states, the validation error codes, and the output
 * documents. Every run below states all four, so a runtime that agrees on the
 * output document alone has not been checked.
 */

interface OracleAssignment {
  readonly path: readonly string[];
  readonly value: string | boolean;
}

/** The state of one field, on the three stored axes and the value read (Spec-5.2). */
interface OracleField {
  /** The field's address, with the index of its repeat element (Spec-10.4). */
  readonly path: string;
  /** The content axis (Spec-5.2). */
  readonly content: 'empty' | 'value' | 'unparsed' | 'failed';
  /** The applicability axis (Spec-8.2). */
  readonly applicability: 'applicable' | 'inapplicable';
  /** The Touched axis (Spec-5.7). */
  readonly touched: boolean;
  /** The value an expression reads (Spec-5.8). */
  readonly value: unknown;
}

/** The validity judgement of the form as a whole (Spec-10.13). */
interface OracleValidity {
  /** `$form.valid` (Spec-10.17). */
  readonly valid: boolean;
  /** Whether the form may be submitted (Spec-10.13). */
  readonly submittable: boolean;
  /** The first failing field, in document order (Spec-10.16). */
  readonly firstFailing: string | null;
  /** The invalid fields (Spec-5.11). */
  readonly invalid: readonly string[];
  /** The pending fields (Spec-5.13). */
  readonly pending: readonly string[];
}

interface OracleRun {
  readonly name: string;
  readonly assignments: readonly OracleAssignment[];
  readonly repeats?: readonly { readonly path: readonly string[]; readonly count: number }[];
  readonly fields: readonly OracleField[];
  readonly validity: OracleValidity;
  /** The violations, as `path: code: severity`, in document order (Spec-10.5). */
  readonly codes: readonly string[];
  /** The deferred constraints, as `path: code: severity` (Spec-5.12). */
  readonly deferred: readonly string[];
  /** The diagnostics the transaction reports, by code (Spec-14.1). */
  readonly diagnostics: readonly string[];
  /**
   * The state of the sources the host resolves, by name (Spec-11.7).
   *
   * A source is resolved by the host, not by the document, so the oracle says
   * what the host said: the status of each source, and the value it yielded.
   */
  readonly sources?: Readonly<Record<string, { readonly status: string; readonly value?: unknown }>>;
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
  /** The instant every run is evaluated at, so a computed value can be pinned. */
  readonly now: string;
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

/**
 * The value an expression reads, in the vocabulary of the specification.
 *
 * The two absences are distinct values (Spec-5.22), so `null` and
 * `inapplicable` are told apart here; the error value is told apart from both
 * (Spec-5.8); and a number is its canonical decimal form (Spec-4.36).
 */
function readValueOf(value: unknown): unknown {
  if (value === UNKNOWN) return null;
  if (value === INAPPLICABLE) return 'inapplicable';
  if (isError(value)) return 'error';
  if (value instanceof Decimal) return value.toString();
  if (value instanceof Date) return value.toISOString();
  return value;
}

/** The address a field instance is judged under (Spec-10.4). */
function addressOf(engine: Engine, key: string, index: number): string {
  const entity = engine.model.byKey.get(key);
  if (!entity) return key;
  const repeat = entity.repeatPath;
  if (repeat === null || repeat.length === 0) return entity.path.join('.');
  return [...repeat, String(index), ...entity.path.slice(repeat.length)].join('.');
}

function byPath(left: { readonly path: string }, right: { readonly path: string }): number {
  return left.path.localeCompare(right.path);
}

describe('the specification oracle', () => {
  it('carries a document for every corpus sample', () => {
    expect(oracle.documents.length).toBeGreaterThan(0);
  });

  it('is written against the revision the specification is at', () => {
    expect(oracle.specRevision).toBe(specRevision());
  });

  for (const document of oracle.documents) {
    it(`${document.id} is the form it names`, () => {
      const onDisk = readFileSync(join(ROOT, document.path), 'utf8');
      expect(sha256(onDisk)).toBe(document.sha256);
      expect(sha256(document.source)).toBe(document.sha256);
    });

    for (const run of document.runs) {
      it(`${document.id}: ${run.name} — ${run.rule}`, () => {
        const parsed = parseSource(document.source);
        expect(parsed).not.toBeNull();
        expect(analyze(parsed!).ok).toBe(true);

        const sources = run.sources ?? {};
        const engine = new Engine(parsed!, {
          now: () => new Date(oracle.now),
          sourceStatus: (name) => sources[name]?.status as never,
          sourceValue: (name) => sources[name]?.value,
        });
        for (const repeat of run.repeats ?? []) {
          for (let index = 0; index < repeat.count; index += 1) {
            engine.mutateRepeat(repeat.path, { op: 'add' });
          }
        }
        const result = engine.applyInput(run.assignments);

        // The field values: the three stored axes, and the value read (Spec-5.8).
        const fields = engine
          .exportSnapshot()
          .fields.map((field) => {
            const address = addressOf(engine, field.path, field.index);
            return {
              path: address,
              content: field.content,
              applicability: field.applicability,
              touched: field.touched,
              value: readValueOf(engine.valueOf(address.split('.'))),
            };
          })
          .sort(byPath);
        expect(fields).toEqual([...run.fields].sort(byPath));

        // The validity states: the form's judgement, and the fields behind it.
        expect({
          valid: result.validity.valid,
          submittable: result.validity.submittable,
          firstFailing: result.validity.firstFailing?.join('.') ?? null,
          invalid: result.validity.invalidFields.map((path) => path.join('.')),
          pending: result.validity.pendingFields.map((path) => path.join('.')),
        }).toEqual(run.validity);

        // The validation error codes: what failed, what was deferred, and how
        // severe each of them is (Spec-10.18).
        expect(
          result.violations.map((entry) => `${entry.path.join('.')}: ${entry.code}: ${entry.severity}`),
        ).toEqual([...run.codes]);
        expect(
          result.deferred.map((entry) => `${entry.path.join('.')}: ${entry.code}: ${entry.severity}`),
        ).toEqual([...run.deferred]);
        expect(result.diagnostics.map((entry) => entry.code)).toEqual([...run.diagnostics]);

        // The output document.
        expect(result.output).toEqual(run.output);
      });
    }
  }
});
