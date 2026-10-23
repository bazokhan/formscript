/**
 * The two absence values (Spec-5.22). `null` means *unknown*; `inapplicable`
 * means *not applicable*. They are distinct first-class values and neither
 * equals anything under `==`, including itself.
 */
export const UNKNOWN: unique symbol = Symbol('formscript.unknown');
export const INAPPLICABLE: unique symbol = Symbol('formscript.inapplicable');

export type Absence = typeof UNKNOWN | typeof INAPPLICABLE;

export function isUnknown(value: unknown): value is typeof UNKNOWN {
  return value === UNKNOWN;
}

export function isInapplicable(value: unknown): value is typeof INAPPLICABLE {
  return value === INAPPLICABLE;
}

export function isAbsent(value: unknown): value is Absence {
  return value === UNKNOWN || value === INAPPLICABLE;
}

/**
 * Whether a value is `empty` (Spec-5.4): `null`, a zero-length string, an
 * empty array, or an empty choice. `0` and `false` are **not** empty.
 */
export function isEmpty(value: unknown): boolean {
  if (value === UNKNOWN) return true;
  if (typeof value === 'string') return value.length === 0;
  if (Array.isArray(value)) return value.length === 0;
  if (value !== null && typeof value === 'object' && 'length' in value) {
    return (value as { length: unknown }).length === 0;
  }
  return false;
}

/** `inapplicable` dominates `null` when the two meet (Spec-5.18). */
export function dominantAbsence(left: Absence, right: Absence): Absence {
  return left === INAPPLICABLE || right === INAPPLICABLE ? INAPPLICABLE : UNKNOWN;
}
