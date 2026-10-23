/**
 * The §18.5 flagship document.
 *
 * Spec-18.1 requires the §17.2 document to parse, to pass semantic analysis,
 * and to produce a single well-defined output document for a given input
 * sequence, and to be shipped as a test fixture.
 */
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { analyze } from '@formscript/analyzer';
import { Engine, type Assignment, type TransactionResult } from '@formscript/engine';
import type { Diagnostic } from '@formscript/errors';

/** The input sequence the fixture is run with, as the raw text a user would type. */
export const FLAGSHIP_ASSIGNMENTS: readonly Assignment[] = [
  { path: ['first_name'], value: 'Ada' },
  { path: ['last_name'], value: 'Lovelace' },
  { path: ['annual_income'], value: '30000' },
  { path: ['employment'], value: 'employed' },
];

/** The keys the §17.2 `output` block declares. */
export const FLAGSHIP_OUTPUT_KEYS: readonly string[] = [
  'first_name',
  'last_name',
  'birthdate',
  'country',
  'postcode',
  'employment',
  'employer',
  'annual_income',
  'amount',
  'term',
  'rate',
  'monthly_payment',
  'guarantor.guarantor_name',
  'guarantor.guarantor_consent',
  'total_existing_debt',
  'previous_loans',
];

/**
 * The output document the fixture must produce.
 *
 * A `number` is carried as its canonical decimal text (Spec-4.36); an
 * applicable but unanswered field is an explicit `null` (Spec-4.35).
 */
export const FLAGSHIP_OUTPUT: Readonly<Record<string, unknown>> = {
  first_name: 'Ada',
  last_name: 'Lovelace',
  birthdate: null,
  country: null,
  employment: 'employed',
  employer: null,
  annual_income: '30000',
  amount: '10000',
  term: '24',
  rate: null,
  monthly_payment: null,
  total_existing_debt: '0',
  previous_loans: [],
};

/**
 * The output keys that must be **absent**: their entity is inapplicable, so
 * they were never asked (Spec-4.35).
 */
export const FLAGSHIP_ABSENT_KEYS: readonly string[] = [
  'postcode',
  'guarantor.guarantor_name',
  'guarantor.guarantor_consent',
];

export interface FlagshipOutcome {
  readonly parsed: boolean;
  readonly analysisErrors: readonly Diagnostic[];
  readonly output: Record<string, unknown> | null;
  readonly violations: readonly string[];
  readonly diagnostics: readonly Diagnostic[];
}

/** Runs the flagship document through the pipeline of §18.5. */
export function runFlagship(source: string): FlagshipOutcome {
  const lexed = tokenize(source);
  if (lexed.diagnostics.length > 0) {
    return {
      parsed: false,
      analysisErrors: lexed.diagnostics,
      output: null,
      violations: [],
      diagnostics: lexed.diagnostics,
    };
  }

  const parsed = parse(lexed.tokens);
  if (parsed.diagnostics.length > 0 || parsed.document === null) {
    return {
      parsed: false,
      analysisErrors: parsed.diagnostics,
      output: null,
      violations: [],
      diagnostics: parsed.diagnostics,
    };
  }

  const analysis = analyze(parsed.document);
  if (analysis.errors.length > 0) {
    return {
      parsed: true,
      analysisErrors: analysis.errors,
      output: null,
      violations: [],
      diagnostics: analysis.errors,
    };
  }

  const engine = new Engine(parsed.document, { now: () => new Date(0) });
  const result: TransactionResult = engine.applyInput(FLAGSHIP_ASSIGNMENTS);

  return {
    parsed: true,
    analysisErrors: [],
    output: result.output,
    violations: result.violations.map((violation) => `${violation.path.join('.')}: ${violation.message}`),
    diagnostics: result.diagnostics,
  };
}

/** Flattens a nested output document into dotted keys (Spec-4.35). */
export function flattenOutput(value: unknown, prefix = ''): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return prefix === '' ? {} : { [prefix]: value };
  }
  const entries = value as Record<string, unknown>;
  const flat: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(entries)) {
    const path = prefix === '' ? key : `${prefix}.${key}`;
    if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
      Object.assign(flat, flattenOutput(item, path));
    } else {
      flat[path] = item;
    }
  }
  return flat;
}
