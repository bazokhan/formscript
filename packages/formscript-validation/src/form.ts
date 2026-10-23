import type { Validity } from '@formscript/types';
import type { FieldValidationResult, Violation } from './runtime.js';

export interface FormFieldValidation {
  readonly path: readonly string[];
  readonly result: FieldValidationResult;
}

export interface FormValidationInput {
  /** The form's `strict` property (Spec-10.14). */
  readonly strict: boolean;
  /** Every field of the form, in document order. */
  readonly fields: readonly FormFieldValidation[];
}

export interface FormValidationResult {
  /** The value of `$form.valid` (Spec-10.17, Spec-5.13). */
  readonly valid: boolean;
  /** Whether the form may be submitted (Spec-10.13, Spec-10.14). */
  readonly submittable: boolean;
  /** The first failing field, in document order (Spec-10.16). */
  readonly firstFailing: readonly string[] | null;
  readonly invalidFields: readonly (readonly string[])[];
  readonly pendingFields: readonly (readonly string[])[];
  /** Every failure of every field, in document order (Spec-10.5). */
  readonly violations: readonly Violation[];
  /** Every deferred constraint, reported as `E-VAL-05` (Spec-5.12). */
  readonly deferred: readonly Violation[];
}

/** Judges the form as a whole; `valid` never depends on `strict` (Spec-10.15). */
export function judgeForm(input: FormValidationInput): FormValidationResult {
  const invalidFields: (readonly string[])[] = [];
  const pendingFields: (readonly string[])[] = [];
  const violations: Violation[] = [];
  const deferred: Violation[] = [];

  for (const field of input.fields) {
    const validity: Validity = field.result.validity;
    if (validity === 'invalid') invalidFields.push(field.path);
    if (validity === 'pending') pendingFields.push(field.path);
    violations.push(...field.result.violations);
    deferred.push(...field.result.deferred);
  }

  const valid = invalidFields.length === 0;
  const submittable = valid && (!input.strict || pendingFields.length === 0);
  const first = invalidFields[0] ?? null;

  return {
    valid,
    submittable,
    firstFailing: first,
    invalidFields,
    pendingFields,
    violations,
    deferred,
  };
}
