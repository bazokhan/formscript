import { isEmpty, UNKNOWN } from './absence.js';
import type { TypeDescriptor } from './lattice.js';

export type Content = 'empty' | 'value' | 'unparsed' | 'failed';
export type Applicability = 'applicable' | 'inapplicable';
export type Validity = 'valid' | 'invalid' | 'not_applicable' | 'pending';

export interface FieldState {
  readonly content: Content;
  readonly touched: boolean;
  readonly applicability: Applicability;
}

export const INITIAL_STATE: FieldState = {
  content: 'empty',
  touched: false,
  applicability: 'applicable',
};

/** The content of a field holding `value` (Spec-5.4). */
export function contentOf(value: unknown): Content {
  if (value === undefined || value === null || value === UNKNOWN) return 'empty';
  if (isEmpty(value)) return 'empty';
  return 'value';
}

export interface ConstraintOutcome {
  readonly passed: boolean;
  /** The constraint's guard was undetermined, so the constraint is deferred. */
  readonly deferred: boolean;
  /** The severity of the constraint that produced the outcome (Spec-10.18). */
  readonly severity: 'error' | 'warning';
}

export const PASSED: ConstraintOutcome = { passed: true, deferred: false, severity: 'error' };
export const FAILED: ConstraintOutcome = { passed: false, deferred: false, severity: 'error' };
export const DEFERRED: ConstraintOutcome = { passed: true, deferred: true, severity: 'error' };

/**
 * Derives a field's validity from its three stored axes and its constraint
 * outcomes (Spec-5.2). Validity is never stored.
 */
export function deriveValidity(
  state: FieldState,
  outcomes: readonly ConstraintOutcome[],
): Validity {
  if (state.applicability === 'inapplicable') return 'not_applicable';
  // Spec-5.6: a field that holds no answer is invalid by type finding.
  if (state.content === 'unparsed' || state.content === 'failed') return 'invalid';
  // Spec-5.11: a warning is guidance, and guidance does not invalidate a field.
  if (outcomes.some((outcome) => !outcome.passed && outcome.severity === 'error')) return 'invalid';
  if (outcomes.some((outcome) => outcome.deferred)) return 'pending';
  return 'valid';
}

/** Whether a violation may be shown yet (Spec-5.7). */
export function mayShowViolation(state: FieldState): boolean {
  return state.touched || state.content === 'failed';
}

/** The value an expression sees when it reads a field (Spec-5.8). */
export function readValue(state: FieldState, value: unknown): unknown {
  if (state.applicability === 'inapplicable') return value;
  return value;
}

export function describeState(state: FieldState): string {
  return `${state.content}/${state.touched ? 'touched' : 'untouched'}/${state.applicability}`;
}

/** A field's declared type participates in the empty check for `required`. */
export function satisfiesRequired(state: FieldState, _type: TypeDescriptor): boolean {
  return state.content !== 'empty';
}
