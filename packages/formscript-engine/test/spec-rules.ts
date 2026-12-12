/**
 * The rules the specification states about a finished transaction, as checks.
 *
 * Each rule names the statement it comes from, so a failure in the corpus run
 * says which sentence of the specification was broken rather than which
 * implementation disagrees with which. These are the checks the oracle in
 * `corpus-oracle.test.ts` runs over every document of the corpus; the tests in
 * `spec-rules.test.ts` feed them deliberately broken results, so a rule that
 * cannot fail is visible as a rule that never fires.
 */

/** What a rule may look at: the four surfaces of Spec-15.6, reduced to what a rule needs. */
export interface RuleInput {
  /** The output document, or `null` when the runtime produced none (Spec-4.35). */
  readonly output: Record<string, unknown> | null;
  readonly diagnostics: readonly { readonly code: string }[];
  readonly validity: {
    readonly valid: boolean;
    readonly submittable: boolean;
    /** The path of the first failing field, in document order (Spec-10.16). */
    readonly firstFailing: readonly string[] | null;
    readonly invalidFields: readonly (readonly string[])[];
  };
}

function findNumber(value: unknown, path: string): string | null {
  if (typeof value === 'number') return path;
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const found = findNumber(value[index], `${path}[${index}]`);
      if (found !== null) return found;
    }
    return null;
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      const found = findNumber(item, path === '' ? key : `${path}.${key}`);
      if (found !== null) return found;
    }
  }
  return null;
}

function findUndefined(value: unknown, path: string): string | null {
  if (value === undefined) return path;
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const found = findUndefined(value[index], `${path}[${index}]`);
      if (found !== null) return found;
    }
    return null;
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      const found = findUndefined(item, path === '' ? key : `${path}.${key}`);
      if (found !== null) return found;
    }
  }
  return null;
}

/**
 * Every way the result breaks a statement, as `statement: what is wrong`.
 *
 * An empty list means the result keeps every rule below. It does not mean the
 * result is right: a rule only catches the failure it names.
 */
export function ruleViolations(
  result: RuleInput,
  catalogue: ReadonlySet<string>,
): readonly string[] {
  const violations: string[] = [];

  // Spec-4.36: a number or an integer is a JSON string carrying the canonical
  // decimal form, and a JSON number cannot carry decimal128 without loss.
  if (result.output !== null) {
    const number = findNumber(result.output, '');
    if (number !== null) {
      violations.push(`Spec-4.36: the output carries a JSON number at '${number}'`);
    }
    // Spec-4.35: the output distinguishes the two absences; `undefined` is a
    // third absence, and it has no meaning on the wire.
    const missing = findUndefined(result.output, '');
    if (missing !== null) {
      violations.push(`Spec-4.35: the output carries 'undefined' at '${missing}'`);
    }
  }

  // Spec-14: every diagnostic carries a code from the catalogue, which is
  // generated from the specification's own table.
  for (const item of result.diagnostics) {
    if (!catalogue.has(item.code)) {
      violations.push(`Spec-14: the diagnostic code '${item.code}' is not in the catalogue`);
      break;
    }
  }

  // Spec-10.16: the first failing field is reported in document order.
  const { firstFailing, invalidFields } = result.validity;
  const named = firstFailing === null ? null : firstFailing.join('.');
  const first = invalidFields.length === 0 ? null : (invalidFields[0] ?? []).join('.');
  if (invalidFields.length === 0) {
    if (named !== null) {
      violations.push(`Spec-10.16: '${named}' is named first failing while no field is invalid`);
    }
  } else if (named !== first) {
    violations.push(
      `Spec-10.16: the first failing field is '${String(named)}' and the first invalid field is '${String(first)}'`,
    );
  }

  // Spec-10.13 and Spec-10.17: `$form.valid` is the submittability judgement
  // without the `strict` adjustment, so a form that is not strict reports the
  // same answer on both. `strict` can only make a form harder to submit.
  if (result.validity.submittable && !result.validity.valid) {
    violations.push(
      'Spec-10.13: the form is submittable while `$form.valid` is false, which no rule allows',
    );
  }

  return violations;
}
