import { INAPPLICABLE, UNKNOWN } from '@formscript/types';
import { ERROR, truthOf, type Truth } from './value.js';

/**
 * Kleene strong three-valued logic, extended so that the two absences are the
 * "undetermined" value and the error value is absorbed by the dominant value
 * (Spec-6.12).
 */

const AND: Readonly<Record<Truth, Readonly<Record<Truth, Truth>>>> = {
  T: { T: 'T', F: 'F', N: 'N', I: 'I', E: 'E' },
  F: { T: 'F', F: 'F', N: 'F', I: 'F', E: 'F' },
  N: { T: 'N', F: 'F', N: 'N', I: 'I', E: 'E' },
  I: { T: 'I', F: 'F', N: 'I', I: 'I', E: 'E' },
  E: { T: 'E', F: 'F', N: 'E', I: 'E', E: 'E' },
};

const OR: Readonly<Record<Truth, Readonly<Record<Truth, Truth>>>> = {
  T: { T: 'T', F: 'T', N: 'T', I: 'T', E: 'T' },
  F: { T: 'T', F: 'F', N: 'N', I: 'I', E: 'E' },
  N: { T: 'T', F: 'N', N: 'N', I: 'I', E: 'E' },
  I: { T: 'T', F: 'I', N: 'I', I: 'I', E: 'E' },
  E: { T: 'T', F: 'E', N: 'E', I: 'E', E: 'E' },
};

export interface LogicOutcome {
  readonly truth: Truth;
  /** An error value was absorbed by a dominant operand (Spec-6.18). */
  readonly absorbed: boolean;
}

export function and(left: unknown, right: unknown): LogicOutcome {
  const a = truthOf(left);
  const b = truthOf(right);
  const truth = AND[a][b];
  return { truth, absorbed: truth !== 'E' && (a === 'E' || b === 'E') };
}

export function or(left: unknown, right: unknown): LogicOutcome {
  const a = truthOf(left);
  const b = truthOf(right);
  const truth = OR[a][b];
  return { truth, absorbed: truth !== 'E' && (a === 'E' || b === 'E') };
}

/** `!a` is `F` for `T`, `T` for `F`, and `a` itself for `N`, `I` and `E`. */
export function negate(value: unknown): Truth {
  const truth = truthOf(value);
  if (truth === 'T') return 'F';
  if (truth === 'F') return 'T';
  return truth;
}

/**
 * The result of a strict operation when an operand is absent (Spec-6.8):
 * `inapplicable` dominates `null`.
 */
export function dominantAbsence(left: unknown, right: unknown): unknown {
  if (left === INAPPLICABLE || right === INAPPLICABLE) return INAPPLICABLE;
  return UNKNOWN;
}

/** The result of a strict operation when an operand is the error value. */
export const ERROR_RESULT = ERROR;
