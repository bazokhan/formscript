/**
 * Replay a real QuestionnaireResponse through a converted corpus form.
 *
 * A converter that only produces documents proves very little. This script
 * takes the answers a real clinician gave in the SDC cardiology form and
 * pushes them through the FormScript document the converter produced, then
 * checks the output document against the answers that went in.
 *
 * Where an answer cannot be carried the script says so and counts it. The
 * count is the measurement, not a failure. A field whose content is
 * `unparsed` blocks the output document (Spec-4.35), so the answers are
 * offered twice: once whole, to find out which ones the language refuses,
 * and once without those, to check what the output document says.
 *
 *   npm run corpus:replay
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { analyze } from '@formscript/analyzer';
import { Engine } from '@formscript/engine';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CACHE_DIR = join(ROOT, 'corpus', 'cache');
const FORMS_DIR = join(ROOT, 'corpus', 'forms', 'fhir');
const CONVERSION = join(ROOT, 'corpus', 'reports', 'fhir-conversion.json');
const OUT = join(ROOT, 'corpus', 'reports', 'response-replay.json');

/** The response and the form it answers. */
const RESPONSE_ID = 'sdc-response-cardiology-maria-santos';
const FORM_ID = 'sdc-questionnaire-cardiology';

interface FhirAnswer {
  readonly valueString?: string;
  readonly valueInteger?: number;
  readonly valueDecimal?: number;
  readonly valueBoolean?: boolean;
  readonly valueDate?: string;
  readonly valueDateTime?: string;
  readonly valueCoding?: { readonly code?: string; readonly display?: string };
}

interface FhirResponseItem {
  readonly linkId?: string;
  readonly answer?: readonly (FhirAnswer & { readonly item?: readonly FhirResponseItem[] })[];
  readonly item?: readonly FhirResponseItem[];
}

interface ReplayGap {
  readonly code: string;
  readonly linkId: string;
  readonly detail: string;
}

interface Expected {
  /** The output path the answer should land on. */
  readonly path: string;
  readonly value: unknown;
  readonly linkId: string;
}

interface ReplayReport {
  readonly response: string;
  readonly form: string;
  readonly subject: string;
  readonly answersRead: number;
  readonly answersCarried: number;
  readonly answersLost: number;
  /** The questions that carried an answer. A question may carry several. */
  readonly carriedQuestions: number;
  readonly outputMatches: number;
  readonly outputMismatches: number;
  readonly gaps: readonly ReplayGap[];
  readonly mismatches: readonly { path: string; expected: unknown; actual: unknown }[];
}

/**
 * The value an answer carries, in the shape the runtime coerces.
 *
 * Spec-5.16: a number arrives as text or as a decimal, a boolean arrives as
 * a boolean, and an enum arrives as one of its declared keys. A JavaScript
 * number is not one of those, so it is carried as its text.
 */
function answerValue(answer: FhirAnswer): unknown {
  if (answer.valueString !== undefined) return answer.valueString;
  if (answer.valueInteger !== undefined) return String(answer.valueInteger);
  if (answer.valueDecimal !== undefined) return String(answer.valueDecimal);
  if (answer.valueBoolean !== undefined) return answer.valueBoolean;
  if (answer.valueDate !== undefined) return answer.valueDate;
  if (answer.valueDateTime !== undefined) return answer.valueDateTime;
  if (answer.valueCoding?.code !== undefined) return answer.valueCoding.code;
  return undefined;
}

function main(): void {
  const conversion = JSON.parse(readFileSync(CONVERSION, 'utf8')) as {
    documents: readonly {
      id: string;
      paths: Record<string, string>;
      types: Record<string, string>;
    }[];
  };
  const document = conversion.documents.find((entry) => entry.id === FORM_ID);
  if (!document) throw new Error(`the conversion report has no entry for '${FORM_ID}'`);
  const paths = document.paths;

  const response = JSON.parse(readFileSync(join(CACHE_DIR, `${RESPONSE_ID}.json`), 'utf8')) as {
    subject?: { display?: string };
    item?: readonly FhirResponseItem[];
  };

  const gaps: ReplayGap[] = [];
  const assignments: { path: string[]; value: unknown; linkId: string }[] = [];
  let answersRead = 0;
  let answersCarried = 0;

  const walk = (items: readonly FhirResponseItem[]): void => {
    for (const item of items) {
      const linkId = item.linkId ?? '';
      const answers = item.answer ?? [];

      // A question that has child questions carries them under its answer,
      // not under the item, when it answers with a value.
      const children = [
        ...(item.item ?? []),
        ...answers.flatMap((answer) => answer.item ?? []),
      ];

      if (answers.length > 0) {
        const values = answers.map(answerValue).filter((value) => value !== undefined);
        answersRead += values.length;

        const path = paths[linkId];
        const declaredType = document.types[linkId];

        if (declaredType === undefined) {
          // The question has no declared type, which means the conversion made
          // it a group — it had child questions — so its own answer has
          // nowhere to go.
          gaps.push({
            code: 'REPLAY-NESTED-ANSWER',
            linkId,
            detail:
              'the question had child questions, so the conversion made it a group; its own answer has nowhere to go',
          });
        } else if (values.length === 0) {
          gaps.push({
            code: 'REPLAY-UNREADABLE-ANSWER',
            linkId,
            detail: 'the answer carries a value FormScript has no type for',
          });
        } else if (path === undefined) {
          gaps.push({
            code: 'REPLAY-UNKNOWN-QUESTION',
            linkId,
            detail: 'the response answers a question the converted form does not have',
          });
        } else {
          // A question that takes several answers holds an array, so one
          // answer is still one element of it.
          const isArray = declaredType.startsWith('array');
          const value = isArray ? (Array.isArray(values[0]) ? values[0] : values) : values[0];
          assignments.push({ path: path.split('.'), value, linkId });
          answersCarried += values.length;
        }
      }

      if (children.length > 0) walk(children);
    }
  };
  walk(response.item ?? []);

  const formPath = join(FORMS_DIR, `${FORM_ID}.forms`);
  if (!existsSync(formPath)) throw new Error(`the converted form '${FORM_ID}' is missing`);
  const source = readFileSync(formPath, 'utf8');
  const parsed = parse(tokenize(source, { file: formPath }).tokens, { file: formPath });
  if (parsed.document === null) throw new Error(`the converted form '${FORM_ID}' did not parse`);
  const analysis = analyze(parsed.document, { file: formPath });
  if (!analysis.ok) throw new Error(`the converted form '${FORM_ID}' does not analyse cleanly`);

  const now = () => new Date('2026-01-15T09:00:00Z');

  // First pass: every answer. A field the runtime cannot coerce reads as
  // `unparsed`, and an unparsed field blocks the output document (Spec-4.35).
  const whole = new Engine(parsed.document, { now });
  const wholeResult = whole.applyInput(assignments.map((a) => ({ path: a.path, value: a.value })));
  const unparsed = new Set(
    whole
      .exportSnapshot()
      .fields.filter((field) => field.content === 'unparsed')
      .map((field) => field.path),
  );
  for (const assignment of assignments) {
    if (unparsed.has(assignment.path.join('.'))) {
      gaps.push({
        code: 'REPLAY-UNCOERCIBLE',
        linkId: assignment.linkId,
        detail:
          `the answer does not fit the declared type '${document.types[assignment.linkId] ?? 'unknown'}', ` +
          'so the runtime would not accept it',
      });
    }
  }

  // Second pass: the answers the runtime accepts, to check the output.
  const accepted = assignments.filter((assignment) => !unparsed.has(assignment.path.join('.')));
  const engine = new Engine(parsed.document, { now });
  const result = engine.applyInput(accepted.map((a) => ({ path: a.path, value: a.value })));
  const output = result.output ?? {};

  const expected: Expected[] = [];
  for (const assignment of accepted) {
    const value = assignment.value;
    expected.push({
      path: assignment.path.join('.'),
      value: Array.isArray(value) ? value : value,
      linkId: assignment.linkId,
    });
  }

  const mismatches: { path: string; expected: unknown; actual: unknown }[] = [];
  let outputMatches = 0;
  for (const entry of expected) {
    const actual = output[entry.path];
    if (JSON.stringify(actual) === JSON.stringify(entry.value)) {
      outputMatches += 1;
    } else {
      mismatches.push({ path: entry.path, expected: entry.value, actual });
    }
  }

  const report: ReplayReport = {
    response: RESPONSE_ID,
    form: FORM_ID,
    subject: response.subject?.display ?? '',
    answersRead,
    answersCarried,
    answersLost: answersRead - answersCarried,
    carriedQuestions: expected.length,
    outputMatches,
    outputMismatches: mismatches.length,
    gaps,
    mismatches,
  };

  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  process.stdout.write(
    `replay ${RESPONSE_ID} → ${FORM_ID}: ${answersRead} answers read, ${report.answersCarried} carried, ` +
      `${report.answersLost} lost, ${outputMatches} outputs matched, ${mismatches.length} mismatched\n`,
  );
  for (const mismatch of mismatches) {
    process.stdout.write(
      `  MISMATCH ${mismatch.path}: expected ${JSON.stringify(mismatch.expected)}, got ${JSON.stringify(mismatch.actual)}\n`,
    );
  }
  for (const diagnostic of result.diagnostics) {
    process.stdout.write(`  ${diagnostic.code} ${diagnostic.path ?? '-'} ${diagnostic.message}\n`);
  }
  if (wholeResult.output === null) {
    process.stdout.write('  note: the whole answer set produced no output document, because an unparsed field blocks it\n');
  }
}

main();
