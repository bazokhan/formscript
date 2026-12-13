/**
 * Publishes the fixtures a second implementation is judged by.
 *
 * The fixtures are the instrument. A second runtime that shares no code with
 * this one has to be checked against the *specification*, not against this
 * implementation — otherwise the two implementations agree by construction and
 * the agreement says nothing.
 *
 * So the fixtures come from the specification and from the corpus:
 *
 *   - `fixtures/conformance.json` — the rows of §18, read out of the
 *     specification, with the values the specification says they must have.
 *   - `fixtures/corpus.json` — every converted questionnaire, with the output
 *     document this implementation produces for it. The corpus is the
 *     *differential* instrument: two implementations that disagree on a
 *     converted form disagree about the language.
 *   - `fixtures/corpus-forms.json` — the converted forms themselves, with the
 *     errors this implementation reports for them. A second implementation
 *     runs its own analyzer over the same forms and must reach the same
 *     verdict.
 *   - `fixtures/manifest.json` — the revision of the specification the
 *     fixtures were taken from, and the hash of every file.
 *
 *   npm run corpus:fixtures
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { verifyManifest } from './verify-manifest.js';

import { analyze } from '@formscript/analyzer';
import { buildFormModel, Engine } from '@formscript/engine';
import type { OptionModel } from '@formscript/engine';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { readSuite } from '@formscript/conformance';
import type { TypeDescriptor } from '@formscript/types';


const ROOT = process.cwd();
const SPEC = join(ROOT, 'FormScript-Language-Specification.md');
const OUT = join(ROOT, 'fixtures');

interface CorpusDocument {
  readonly id: string;
  readonly title?: string;
  readonly gaps: readonly { readonly code: string; readonly severity: string }[];
}

interface CorpusConversion {
  readonly documents: readonly CorpusDocument[];
}

interface CorpusFixture {
  readonly corpus: 'fhir' | 'xforms';
  readonly id: string;
  readonly title: string;
  /** The converted form, as a path in this repository. */
  readonly path: string;
  /** The hash of the converted form. */
  readonly sha256: string;
  /** The output document the engine produces for it. */
  readonly output: Record<string, unknown> | null;
  /** The validity judgement of the empty run. */
  readonly validity: CorpusValidity | null;
  /** The filled run: the assignments, and the output document they produce. */
  readonly filled: CorpusFilled | null;
}

/**
 * The validity judgement of a run.
 *
 * Spec-15.6 asks two runtimes to agree on the validity states as well as on the
 * output, so the judgement travels with the output. The values are the
 * specification's own (Spec-5.2): `valid`, `invalid`, `pending` and
 * `not_applicable`.
 */
interface CorpusValidity {
  readonly valid: boolean;
  readonly submittable: boolean;
  readonly firstFailing: readonly string[] | null;
  readonly fields: readonly CorpusFieldValidity[];
}

/** The judgement of one field. */
interface CorpusFieldValidity {
  readonly path: readonly string[];
  readonly validity: string;
  /** The violations of the field, by the code the specification names. */
  readonly violations: readonly { readonly code: string; readonly kind: string; readonly severity: string }[];
}

/** An assignment of the filled run. */
interface CorpusAssignment {
  readonly path: string[];
  readonly value: string | boolean;
}

/** The filled run of a converted form. */
interface CorpusFilled {
  readonly assignments: CorpusAssignment[];
  readonly output: Record<string, unknown> | null;
  readonly validity: CorpusValidity | null;
}

/** One converted form, with the errors this implementation reports for it. */
interface CorpusFormFixture {
  readonly corpus: 'fhir' | 'xforms';
  readonly id: string;
  readonly title: string;
  /** The hash of the converted form. */
  readonly sha256: string;
  /** The converted form, as FormScript. */
  readonly source: string;
  /** The errors the analyzer reports, in the order the specification states. */
  readonly errors: readonly { readonly code: string; readonly severity: string }[];
}

function sha256(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

/** The revision the specification is at, read from its revision history. */
function specRevision(spec: string): number {
  const start = spec.indexOf('## Revision history');
  if (start < 0) throw new Error('the specification has no revision history');
  const match = /^### r(\d+)\b/m.exec(spec.slice(start));
  if (match === null) throw new Error('the revision history names no revision');
  return Number.parseInt(match[1] as string, 10);
}

/**
 * The value the filled run assigns to a field of the given type.
 *
 * A number is assigned as a *string*, because a value the engine cannot coerce
 * leaves the field unparsed, and an unparsed field withholds the whole output
 * document (Spec-9.13).
 *
 * A field with a choice set is answered with one of its option keys. The
 * choice set constrains the value (Spec-10.30), so a fill the form forbids
 * would be an answer no person could have given, and the fixture would say
 * about the generator rather than about the form.
 */
function sampleValue(
  type: TypeDescriptor | null,
  options: readonly OptionModel[],
): string | boolean | null {
  const permitted = options
    .map((option) => option.key)
    .filter((key) => type === null || type.name !== 'enum' || (type.options ?? []).includes(key));
  if (permitted.length > 0) return permitted[0] as string;
  if (type === null) return 'example';
  switch (type.name) {
    case 'number':
    case 'integer':
      return '42';
    case 'boolean':
      return true;
    case 'date':
      return '2026-01-01';
    case 'datetime':
      return '2026-01-01T00:00:00Z';
    case 'duration':
      return 'P1D';
    case 'enum':
      return type.options?.[0] ?? null;
    case 'array':
    case 'object':
      // These are coerced from a structured value, which the fixture does not
      // carry; the field stays empty and its output entry is null.
      return null;
    default:
      return 'example';
  }
}

/**
 * The validity judgement of a run: the form's, and every field's.
 *
 * Spec-15.6 asks two runtimes to agree on the validity states as well as on
 * the output, so the judgement travels with the output. The values are the
 * specification's own (Spec-5.2) and the violation codes are the catalogue's.
 */
function validityOf(engine: Engine): CorpusValidity {
  const judgement = engine.validity;
  return {
    valid: judgement.valid,
    submittable: judgement.submittable,
    firstFailing: judgement.firstFailing,
    fields: engine.fieldValidities().map((field) => ({
      path: field.path,
      validity: field.result.validity,
      violations: field.result.violations.map((violation) => ({
        code: violation.code,
        kind: violation.kind,
        severity: violation.severity,
      })),
    })),
  };
}

/** The two runs of a converted form: the empty one, and the filled one. */
function corpusRuns(
  source: string,
  path: string,
): {
  output: Record<string, unknown> | null;
  validity: CorpusValidity | null;
  filled: CorpusFilled | null;
} {
  const lexed = tokenize(source, { file: path });
  if (lexed.diagnostics.length > 0) return { output: null, validity: null, filled: null };
  const parsed = parse(lexed.tokens, { file: path });
  if (parsed.document === null) return { output: null, validity: null, filled: null };
  const analysis = analyze(parsed.document, { file: path });
  if (!analysis.ok) return { output: null, validity: null, filled: null };

  const model = buildFormModel(parsed.document);
  const emptyEngine = new Engine(parsed.document);
  const output = emptyEngine.applyInput([]).output;
  const validity = validityOf(emptyEngine);

  // Two elements in every repeat, so the repeat machinery is exercised.
  const engine = new Engine(parsed.document);
  for (const entity of model.entities) {
    if (entity.kind !== 'repeat') continue;
    engine.mutateRepeat(entity.path, { op: 'add' });
    engine.mutateRepeat(entity.path, { op: 'add' });
  }

  const assignments: CorpusAssignment[] = [];
  for (const entity of model.entities) {
    if (entity.kind !== 'field' && entity.kind !== 'choice') continue;
    const value = sampleValue(entity.type, entity.options);
    if (value === null) continue;
    const repeat = entity.repeatPath;
    const instances = repeat === null ? 1 : 2;
    for (let index = 0; index < instances; index += 1) {
      const prefix = repeat === null ? [] : [...repeat, String(index)];
      const rest = repeat === null ? entity.path : entity.path.slice(repeat.length);
      assignments.push({ path: [...prefix, ...rest], value });
    }
  }

  const filled = engine.applyInput(assignments);
  return {
    output,
    validity,
    filled: { assignments, output: filled.output, validity: validityOf(engine) },
  };
}

/** The errors this implementation reports for a converted form. */
function errorsOf(source: string, path: string): { code: string; severity: string }[] {
  const lexed = tokenize(source, { file: path });
  if (lexed.diagnostics.length > 0) {
    return lexed.diagnostics
      .filter((entry) => entry.severity === 'error')
      .map((entry) => ({ code: entry.code, severity: entry.severity }));
  }
  const parsed = parse(lexed.tokens, { file: path });
  if (parsed.document === null) {
    return parsed.diagnostics
      .filter((entry) => entry.severity === 'error')
      .map((entry) => ({ code: entry.code, severity: entry.severity }));
  }
  const analysis = analyze(parsed.document, { file: path });
  return analysis.errors.map((entry) => ({ code: entry.code, severity: entry.severity }));
}

function corpusFixture(
  corpus: 'fhir' | 'xforms',
  document: CorpusDocument,
  formsDirectory: string,
): CorpusFixture | null {
  const path = join(formsDirectory, `${document.id}.forms`);
  if (!existsSync(path)) return null;
  const source = readFileSync(path, 'utf8');
  const runs = corpusRuns(source, path);
  return {
    corpus,
    id: document.id,
    title: document.title ?? document.id,
    path: `${corpus}/forms/${corpus}/${document.id}.forms`,
    sha256: sha256(source),
    output: runs.output,
    validity: runs.validity,
    filled: runs.filled,
  };
}

function corpusFormFixture(
  corpus: 'fhir' | 'xforms',
  document: CorpusDocument,
  formsDirectory: string,
): CorpusFormFixture | null {
  const path = join(formsDirectory, `${document.id}.forms`);
  if (!existsSync(path)) return null;
  const source = readFileSync(path, 'utf8');
  return {
    corpus,
    id: document.id,
    title: document.title ?? document.id,
    sha256: sha256(source),
    source,
    errors: errorsOf(source, path),
  };
}

/** Every document of a case directory, keyed by its path below the fixture root. */
function documentsOf(directory: string, prefix: string): Record<string, string> {
  if (!existsSync(directory)) return {};
  const files: Record<string, string> = {};
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      Object.assign(files, documentsOf(path, `${prefix}/${entry.name}`));
      continue;
    }
    if (!entry.name.endsWith('.forms')) continue;
    files[`${prefix}/${entry.name}`] = readFileSync(path, 'utf8');
  }
  return files;
}

function main(): void {
  const spec = readFileSync(SPEC, 'utf8');
  const revision = specRevision(spec);
  mkdirSync(OUT, { recursive: true });

  // The rows of §18, read out of the specification.
  const suite = readSuite(SPEC);
  const conformance = {
    description:
      'The rows of §18 of the FormScript specification, read out of the specification itself. ' +
      'A second implementation is judged against these rows, not against the first implementation.',
    specRevision: revision,
    mustParse: suite.mustParse,
    mustReject: suite.mustReject,
    evaluation: suite.evaluation,
    mustCompile: suite.mustCompile,
    flagship: suite.flagship,
  };
  writeFileSync(join(OUT, 'conformance.json'), `${JSON.stringify(conformance, null, 2)}\n`, 'utf8');

  // The §18.7 rows: the cases, and the documents each of them names. An
  // include names a file, and the file has to exist for the row to mean
  // anything, so these rows are directories of documents.
  const includeCases = suite.multiDocument.map((testCase) => ({
    name: testCase.name,
    expectation: testCase.expectation,
    files: documentsOf(join(ROOT, 'fixtures', 'includes', testCase.name), testCase.name),
  }));
  writeFileSync(
    join(OUT, 'includes.json'),
    `${JSON.stringify(
      {
        description:
          'The §18.7 rows of the FormScript specification: the cases that need more than one document, ' +
          'with the documents each of them names and what the implementation has to do with them.',
        specRevision: revision,
        cases: includeCases,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  // The corpus: every converted form, with the output this implementation gives.
  const fixtures: CorpusFixture[] = [];
  for (const corpus of ['fhir', 'xforms'] as const) {
    const conversionPath = join(ROOT, 'corpus', 'reports', `${corpus}-conversion.json`);
    if (!existsSync(conversionPath)) continue;
    const conversion = JSON.parse(readFileSync(conversionPath, 'utf8')) as CorpusConversion;
    const formsDirectory = join(ROOT, 'corpus', 'forms', corpus);
    if (!existsSync(formsDirectory)) continue;
    for (const document of conversion.documents) {
      const fixture = corpusFixture(corpus, document, formsDirectory);
      if (fixture !== null) fixtures.push(fixture);
    }
  }
  writeFileSync(
    join(OUT, 'corpus.json'),
    `${JSON.stringify(
      {
        description:
          'Every converted questionnaire in the corpus, with the output document this implementation ' +
          'produces for it, and the filled run that gives every field a value. Two implementations that ' +
          'disagree here disagree about the language.',
        specRevision: revision,
        documents: fixtures,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  // The converted forms themselves, with the errors this implementation reports.
  const forms: CorpusFormFixture[] = [];
  for (const corpus of ['fhir', 'xforms'] as const) {
    const conversionPath = join(ROOT, 'corpus', 'reports', `${corpus}-conversion.json`);
    if (!existsSync(conversionPath)) continue;
    const conversion = JSON.parse(readFileSync(conversionPath, 'utf8')) as CorpusConversion;
    const formsDirectory = join(ROOT, 'corpus', 'forms', corpus);
    if (!existsSync(formsDirectory)) continue;
    for (const document of conversion.documents) {
      const fixture = corpusFormFixture(corpus, document, formsDirectory);
      if (fixture !== null) forms.push(fixture);
    }
  }
  writeFileSync(
    join(OUT, 'corpus-forms.json'),
    `${JSON.stringify({
      description:
        'The converted forms of the corpus, with the errors this implementation reports for them. A second ' +
        'implementation runs its own analyzer over the same forms and has to reach the same verdict.',
      specRevision: revision,
      documents: forms,
    })}\n`,
    'utf8',
  );

  // The manifest: what the fixtures are and what they hash to.
  const files = readdirSync(OUT)
    .filter((name) => name.endsWith('.json') && name !== 'manifest.json')
    .sort()
    .map((name) => {
      const content = readFileSync(join(OUT, name));
      return { path: `fixtures/${name}`, bytes: content.byteLength, sha256: sha256(content) };
    });
  const manifest = {
    description:
      'The fixtures a second implementation is judged by, and the revision of the specification they ' +
      'were taken from. A second implementation pins this revision; when the specification moves on, ' +
      'the pin has to move with it.',
    specRevision: revision,
    specSha256: sha256(spec),
    files,
  };
  writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  // The manifest is the pin a second implementation is judged by, so it is
  // checked against the files it describes before this command succeeds: a
  // manifest that disagrees with its own files would fail in the other
  // repository, where nothing can be done about it.
  const problems = verifyManifest(manifest, { root: ROOT, specPath: SPEC });
  if (problems.length > 0) {
    process.stderr.write(`fixtures: the manifest does not describe what was published\n`);
    for (const problem of problems) process.stderr.write(`  ${problem}\n`);
    process.exitCode = 1;
    return;
  }

  process.stdout.write(
    `fixtures: revision r${revision}, ${suite.mustParse.length} parse rows, ` +
      `${suite.mustReject.length} reject rows, ${suite.evaluation.length} evaluation rows, ` +
      `${suite.mustCompile.length} compile rows, ${fixtures.length} corpus documents, ` +
      `${forms.length} converted forms\n`,
  );
}

main();
