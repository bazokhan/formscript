import { describe, expect, it } from 'vitest';

import { ERROR_CATALOGUE } from '@formscript/errors';

import { ruleViolations, type RuleInput } from './spec-rules.js';

/**
 * The check on the check: every rule must reject the result it names.
 *
 * The corpus run in `corpus-oracle.test.ts` passes. That is worth nothing on its
 * own — a rule that never fires passes too. Each test here hands a rule the
 * result it exists to catch, and fails if the rule stays quiet.
 */

const catalogue = new Set(Object.keys(ERROR_CATALOGUE));

const clean: RuleInput = {
  output: { name: 'Ada', age: '41', note: null },
  diagnostics: [{ code: 'W-EVAL-01' }],
  validity: {
    valid: true,
    submittable: true,
    firstFailing: null,
    invalidFields: [],
  },
};

describe('the rules of the corpus oracle bite', () => {
  it('accepts a result that keeps them', () => {
    expect(ruleViolations(clean, catalogue)).toEqual([]);
  });

  it('rejects a JSON number in the output (Spec-4.36)', () => {
    const violations = ruleViolations({ ...clean, output: { age: 41 } }, catalogue);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('Spec-4.36');
    expect(violations[0]).toContain('age');
  });

  it('rejects a JSON number nested in a repeat (Spec-4.36)', () => {
    const violations = ruleViolations(
      { ...clean, output: { household: [{ age: 41 }] } },
      catalogue,
    );
    expect(violations[0]).toContain('household[0].age');
  });

  it('rejects an undefined in the output (Spec-4.35)', () => {
    const violations = ruleViolations(
      { ...clean, output: { name: undefined } as unknown as Record<string, unknown> },
      catalogue,
    );
    expect(violations[0]).toContain('Spec-4.35');
  });

  it('rejects a diagnostic code that is not in the catalogue (Spec-14)', () => {
    const violations = ruleViolations(
      { ...clean, diagnostics: [{ code: 'E-NOT-A-CODE-99' }] },
      catalogue,
    );
    expect(violations[0]).toContain('Spec-14');
  });

  it('rejects a first failing field that is not the first invalid one (Spec-10.16)', () => {
    const violations = ruleViolations(
      {
        ...clean,
        validity: {
          valid: false,
          submittable: false,
          firstFailing: ['note'],
          invalidFields: [['name'], ['note']],
        },
      },
      catalogue,
    );
    expect(violations[0]).toContain('Spec-10.16');
  });

  it('rejects a form that is submittable while `$form.valid` is false (Spec-10.13)', () => {
    const violations = ruleViolations(
      {
        ...clean,
        validity: {
          valid: false,
          submittable: true,
          firstFailing: ['name'],
          invalidFields: [['name']],
        },
      },
      catalogue,
    );
    expect(violations.some((violation) => violation.includes('Spec-10.13'))).toBe(true);
  });

  it('rejects a named first failing field when nothing is invalid (Spec-10.16)', () => {
    const violations = ruleViolations(
      {
        ...clean,
        validity: { valid: true, submittable: true, firstFailing: ['name'], invalidFields: [] },
      },
      catalogue,
    );
    expect(violations[0]).toContain('Spec-10.16');
  });

  it('has a rule for every statement it names', () => {
    const named = new Set(
      [
        ...ruleViolations({ ...clean, output: { a: 1 } }, catalogue),
        ...ruleViolations({ ...clean, output: { a: undefined } as never }, catalogue),
        ...ruleViolations({ ...clean, diagnostics: [{ code: 'X' }] }, catalogue),
        ...ruleViolations(
          {
            ...clean,
            validity: {
              valid: false,
              submittable: false,
              firstFailing: ['b'],
              invalidFields: [['a']],
            },
          },
          catalogue,
        ),
      ].map((violation) => violation.split(':')[0]),
    );
    expect([...named].sort()).toEqual(['Spec-10.16', 'Spec-14', 'Spec-4.35', 'Spec-4.36']);
  });
});
