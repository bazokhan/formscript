/**
 * Publishes the cross-runtime scenarios.
 *
 * The corpus runs each converted form twice, empty and filled with one sample
 * value per field. Two paths a form can take are never reached that way: a
 * constraint with the `warn` prefix that actually fails (the sample value is
 * chosen not to trip anything), and a choice set that a host resolved from a
 * `source` (the corpus has no host). Until now only the specification oracle
 * proved those, one form each.
 *
 * A scenario is a form from `fixtures/scenario-forms/`, plus a run: the
 * assignments, the repeat elements, and the state of every source. The first
 * implementation's answer is written down with the four surfaces of Spec-15.6.
 * A second runtime has to reach the same four.
 *
 * Each scenario also states the violation codes the *specification* gives for
 * it, written by hand from Spec-10.13 and Spec-10.18. Publishing fails if the
 * first implementation disagrees, so the file cannot hold an answer that was
 * only ever the first implementation's.
 *
 *   npm run corpus:scenarios
 */

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { analyze } from '@formscript/analyzer';
import { Decimal } from '@formscript/decimal';
import { Engine } from '@formscript/engine';
import { isError } from '@formscript/evaluator';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { INAPPLICABLE, UNKNOWN } from '@formscript/types';

export const SCENARIO_NOW = '2026-03-04T05:06:07.890Z';

interface Scenario {
  readonly form: 'warn-matrix' | 'source-matrix';
  readonly name: string;
  readonly assignments: readonly { readonly path: readonly string[]; readonly value: string | boolean }[];
  readonly repeats?: readonly { readonly path: readonly string[]; readonly count: number }[];
  readonly sources?: Readonly<Record<string, { readonly status: string; readonly value?: unknown }>>;
  /** What the specification gives for the violations, written by hand. */
  readonly codes: readonly string[];
  /** The statement that gives it. */
  readonly rule: string;
  /** Whether the form is submittable, written by hand. */
  readonly submittable: boolean;
}

const COUNTRIES = [
  { value: 'nl', label: 'Netherlands' },
  { value: 'usa', label: 'United States' },
];
const CITIES = [
  { value: 'ams', label: 'Amsterdam' },
  { value: 'nyc', label: 'New York' },
];
const READY = {
  countries: { status: 'ready', value: COUNTRIES },
  cities: { status: 'ready', value: CITIES },
};

const W10_18 = 'Spec-10.18: a failing `warn` constraint is reported with severity warning and does not invalidate the field';

export const SCENARIOS: readonly Scenario[] = [
  {
    form: 'warn-matrix',
    name: 'nothing answered',
    assignments: [],
    codes: ['note: E-VAL-01: warning'],
    submittable: true,
    rule: 'Spec-10.18 and Spec-10.13: an empty `warn required` is reported as a warning and the form stays submittable; the other constraints hold vacuously (Spec-10.7)',
  },
  {
    form: 'warn-matrix',
    name: 'a warning fails alone',
    assignments: [
      { path: ['income'], value: '900000' },
      { path: ['note'], value: 'ok' },
    ],
    codes: ['income: E-VAL-02: warning'],
    submittable: true,
    rule: W10_18,
  },
  {
    form: 'warn-matrix',
    name: 'an error and a warning on different fields',
    assignments: [
      { path: ['income'], value: '-5' },
      { path: ['handle'], value: 'abc' },
      { path: ['note'], value: 'ok' },
    ],
    codes: ['income: E-VAL-02: error', 'handle: E-VAL-02: warning'],
    submittable: false,
    rule: 'Spec-10.13: the error blocks submission, and the warning on another field is reported beside it (Spec-10.18)',
  },
  {
    form: 'warn-matrix',
    name: 'an error and a warning on the same field',
    assignments: [
      { path: ['handle'], value: 'abc-def-ghi' },
      { path: ['note'], value: 'ok' },
    ],
    codes: ['handle: E-VAL-02: error'],
    submittable: false,
    rule: 'Spec-10.5: maxLength fails as an error; the warn minLength holds for eleven characters, so only the error is reported',
  },
  {
    form: 'warn-matrix',
    name: 'both constraints of one field fail',
    assignments: [
      { path: ['handle'], value: 'ab' },
      { path: ['note'], value: 'ok' },
    ],
    codes: ['handle: E-VAL-02: warning'],
    submittable: true,
    rule: W10_18,
  },
  {
    form: 'warn-matrix',
    name: 'a warning of another kind, and a warning on a value that is not a number',
    assignments: [
      { path: ['mail'], value: 'not-an-address' },
      { path: ['score'], value: '7' },
      { path: ['note'], value: 'ok' },
    ],
    codes: ['mail: E-VAL-02: warning', 'score: E-VAL-02: warning'],
    submittable: true,
    rule: 'Spec-10.18: `email` and `in` carry E-VAL-02 (the table of §14.6); both fail as warnings and neither blocks',
  },
  {
    form: 'warn-matrix',
    name: 'a warning behind a when that holds',
    assignments: [
      { path: ['strict_flag'], value: true },
      { path: ['guarded'], value: '50' },
      { path: ['note'], value: 'ok' },
    ],
    codes: ['guarded: E-VAL-02: warning'],
    submittable: true,
    rule: 'Spec-10.18: the `when` is exactly true, so the constraint is active, and it fails as a warning',
  },
  {
    form: 'warn-matrix',
    name: 'a warning behind a when that does not hold',
    assignments: [
      { path: ['strict_flag'], value: false },
      { path: ['guarded'], value: '50' },
      { path: ['note'], value: 'ok' },
    ],
    codes: [],
    submittable: true,
    rule: 'Spec-10.18: the `when` is false, so the constraint is not active and reports nothing',
  },
  {
    form: 'warn-matrix',
    name: 'warnings in two elements of a repeat',
    assignments: [
      { path: ['items', 'line', '0', 'amount'], value: '500' },
      { path: ['items', 'line', '1', 'amount'], value: '50' },
      { path: ['items', 'line', '2', 'amount'], value: '101' },
      { path: ['note'], value: 'ok' },
    ],
    repeats: [{ path: ['items', 'line'], count: 3 }],
    codes: ['items.line.0.amount: E-VAL-02: warning', 'items.line.2.amount: E-VAL-02: warning'],
    submittable: true,
    rule: 'Spec-10.4 and Spec-10.18: each element is judged under its own address, and a warning in an element does not block',
  },
  {
    form: 'source-matrix',
    name: 'both sources have resolved, and every value is among the options',
    assignments: [
      { path: ['country'], value: 'nl' },
      { path: ['city'], value: 'ams' },
      { path: ['trips', 'trip', '0', 'destination'], value: 'usa' },
    ],
    repeats: [{ path: ['trips', 'trip'], count: 1 }],
    sources: READY,
    codes: [],
    submittable: true,
    rule: 'Spec-10.30: a value among the options of a resolved source satisfies the choice set',
  },
  {
    form: 'source-matrix',
    name: 'a resolved source, and a value outside its options in a repeat',
    assignments: [
      { path: ['country'], value: 'nl' },
      { path: ['city'], value: 'ams' },
      { path: ['trips', 'trip', '0', 'destination'], value: 'usa' },
      { path: ['trips', 'trip', '1', 'destination'], value: 'de' },
    ],
    repeats: [{ path: ['trips', 'trip'], count: 2 }],
    sources: READY,
    codes: ['trips.trip.1.destination: E-VAL-02: error'],
    submittable: false,
    rule: 'Spec-10.30: de is not among the options the source yielded, in the element that holds it only',
  },
  {
    form: 'source-matrix',
    name: 'the two sources are in different states',
    assignments: [
      { path: ['country'], value: 'de' },
      { path: ['city'], value: 'zzz' },
    ],
    sources: { countries: { status: 'pending' }, cities: READY.cities },
    codes: ['city: E-VAL-02: error'],
    submittable: false,
    rule: 'Spec-10.30: the choice set of a source that has not resolved is empty and does not constrain; the resolved source does',
  },
  {
    form: 'source-matrix',
    name: 'a source that failed, and one that never started',
    assignments: [
      { path: ['country'], value: 'de' },
      { path: ['city'], value: 'zzz' },
    ],
    sources: { countries: { status: 'error' }, cities: { status: 'idle' } },
    codes: [],
    submittable: true,
    rule: 'Spec-10.30: a failed or idle source leaves the choice set empty, so neither value is constrained',
  },
  {
    form: 'source-matrix',
    name: 'a source that resolved to no options',
    assignments: [{ path: ['country'], value: 'nl' }, { path: ['city'], value: 'ams' }],
    sources: { countries: { status: 'ready', value: [] }, cities: { status: 'ready', value: [] } },
    codes: [],
    submittable: true,
    rule: 'Spec-4.28 and Spec-10.31: a source that yields no values leaves an empty choice set, which accepts any value; it is not an error',
  },
  {
    form: 'source-matrix',
    name: 'nothing answered while the sources are ready',
    assignments: [],
    sources: READY,
    codes: ['city: E-VAL-01: error'],
    submittable: false,
    rule: 'Spec-10.7: an empty choice field is vacuously within its options; `required` on city fails (Spec-10.8)',
  },
];

function sha256(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

function readValueOf(value: unknown): unknown {
  if (value === UNKNOWN) return null;
  if (value === INAPPLICABLE) return 'inapplicable';
  if (isError(value)) return 'error';
  if (value instanceof Decimal) return value.toString();
  if (value instanceof Date) return value.toISOString();
  return value;
}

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

export function buildScenarios(root: string): Record<string, unknown> {
  const documents = new Map<string, { id: string; corpus: string; path: string; sha256: string; source: string; runs: unknown[] }>();
  for (const scenario of SCENARIOS) {
    const path = `fixtures/scenario-forms/${scenario.form}.forms`;
    const source = readFileSync(join(root, path), 'utf8');
    let document = documents.get(scenario.form);
    if (document === undefined) {
      document = { id: scenario.form, corpus: 'authored', path, sha256: sha256(source), source, runs: [] };
      documents.set(scenario.form, document);
    }
    const lexed = tokenize(source, { file: path });
    const parsed = parse(lexed.tokens, { file: path });
    if (parsed.document === null) throw new Error(`${path} does not parse`);
    if (!analyze(parsed.document).ok) throw new Error(`${path} does not analyze`);

    const sources = scenario.sources ?? {};
    const engine = new Engine(parsed.document, {
      now: () => new Date(SCENARIO_NOW),
      sourceStatus: (name) => sources[name]?.status as never,
      sourceValue: (name) => sources[name]?.value,
    });
    for (const repeat of scenario.repeats ?? []) {
      for (let index = 0; index < repeat.count; index += 1) engine.mutateRepeat([...repeat.path], { op: 'add' });
    }
    const result = engine.applyInput(scenario.assignments.map((entry) => ({ path: [...entry.path], value: entry.value })));

    const codes = result.violations.map((entry) => `${entry.path.join('.')}: ${entry.code}: ${entry.severity}`);
    if (JSON.stringify(codes) !== JSON.stringify(scenario.codes)) {
      throw new Error(
        `${scenario.form}: ${scenario.name}: the specification gives ${JSON.stringify(scenario.codes)}, ` +
          `the first implementation gives ${JSON.stringify(codes)}`,
      );
    }
    if (result.validity.submittable !== scenario.submittable) {
      throw new Error(`${scenario.form}: ${scenario.name}: submittable should be ${scenario.submittable}`);
    }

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

    document.runs.push({
      name: scenario.name,
      assignments: scenario.assignments,
      ...(scenario.repeats === undefined ? {} : { repeats: scenario.repeats }),
      fields,
      validity: {
        valid: result.validity.valid,
        submittable: result.validity.submittable,
        firstFailing: result.validity.firstFailing?.join('.') ?? null,
        invalid: result.validity.invalidFields.map((path) => path.join('.')),
        pending: result.validity.pendingFields.map((path) => path.join('.')),
      },
      codes,
      deferred: result.deferred.map((entry) => `${entry.path.join('.')}: ${entry.code}: ${entry.severity}`),
      diagnostics: result.diagnostics.map((entry) => entry.code),
      ...(scenario.sources === undefined ? {} : { sources: scenario.sources }),
      output: result.output,
      rule: scenario.rule,
    });
  }
  const spec = readFileSync(join(root, 'FormScript-Language-Specification.md'), 'utf8');
  const start = spec.indexOf('## Revision history');
  const match = /^### r(\d+)\b/m.exec(spec.slice(start));
  return {
    description:
      'Runs the corpus never makes: constraints with the `warn` prefix that fail, and choice sets that a host ' +
      'resolved from a source. The violation codes of every run were written by hand from the specification and ' +
      'checked against the first implementation when this file was published; the rest of each run is the first ' +
      'implementation\'s answer. A second runtime has to reach the same four surfaces (Spec-15.6).',
    specRevision: Number.parseInt((match as RegExpExecArray)[1] as string, 10),
    now: SCENARIO_NOW,
    documents: [...documents.values()],
  };
}

if (process.argv[1]?.endsWith('publish-scenarios.ts')) {
  const root = process.cwd();
  writeFileSync(join(root, 'fixtures', 'scenarios.json'), `${JSON.stringify(buildScenarios(root), null, 2)}\n`, 'utf8');
  process.stdout.write(`scenarios: ${SCENARIOS.length} runs\n`);
}
