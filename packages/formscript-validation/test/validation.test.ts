import { describe, expect, it } from 'vitest';
import type { Block, Document } from '@formscript/ast';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { Decimal } from '@formscript/decimal';
import { Evaluator } from '@formscript/evaluator';
import { UNKNOWN, typeRefToDescriptor, type TypeDescriptor } from '@formscript/types';
import {
  analyzePattern,
  analyzeSatisfiability,
  collectConstraints,
  evaluateField,
  judgeForm,
  validateOnOf,
  validatesOn,
  type ConstraintSpec,
  type FieldValidationInput,
  type ValidationEnvironment,
  type ValidateOn,
} from '../src/index.js';

function parseDocument(source: string): Document {
  const tokens = tokenize(source, { file: 'test.forms' });
  const parsed = parse(tokens.tokens, { file: 'test.forms' });
  if (!parsed.document) {
    throw new Error(`the document did not parse: ${JSON.stringify(parsed.diagnostics)}`);
  }
  return parsed.document;
}

function findBlock(block: Block, name: string): Block | null {
  for (const statement of block.statements) {
    if (statement.kind !== 'block') continue;
    if (statement.name === name) return statement.body;
    const found = findBlock(statement.body, name);
    if (found) return found;
  }
  return null;
}

interface FieldFixture {
  readonly constraints: readonly ConstraintSpec[];
  readonly type: TypeDescriptor | null;
  readonly validateOn: ValidateOn;
}

function fieldFixture(body: string): FieldFixture {
  const document = parseDocument(`form t version = "1.0" { field f { ${body} } }`);
  const block = findBlock(document.form.body, 'f');
  if (!block) throw new Error('the field was not found');
  let type: TypeDescriptor | null = null;
  for (const statement of block.statements) {
    if (statement.kind === 'type-attribute') type = typeRefToDescriptor(statement.type);
  }
  return { constraints: collectConstraints(block), type, validateOn: validateOnOf(block) };
}

interface Harness {
  readonly values: Readonly<Record<string, unknown>>;
  readonly peers?: Readonly<Record<string, readonly unknown[]>>;
}

function environment(harness: Harness): ValidationEnvironment {
  return {
    evaluate: (expression, context) =>
      new Evaluator({
        resolve: (path) => {
          const key = path.join('.');
          return key in harness.values ? harness.values[key] : UNKNOWN;
        },
        resolveNamespace: () => UNKNOWN,
        now: () => new Date(0),
        subject: () => context.value,
        locale: () => 'en',
      }).evaluate(expression),
    read: (path) => {
      const key = path.join('.');
      return key in harness.values ? harness.values[key] : UNKNOWN;
    },
    peers: (path) => harness.peers?.[path.join('.')] ?? [],
  };
}

function judge(
  fixture: FieldFixture,
  value: unknown,
  harness: Harness = { values: {} },
  overrides: Partial<FieldValidationInput> = {},
): ReturnType<typeof evaluateField> {
  const input: FieldValidationInput = {
    path: ['f'],
    type: fixture.type,
    state: {
      content: value === undefined || value === null ? 'empty' : 'value',
      touched: true,
      applicability: 'applicable',
    },
    value: value === undefined ? UNKNOWN : value,
    constraints: fixture.constraints,
    ...overrides,
  };
  return evaluateField(input, environment(harness));
}

describe('§10.1 — when validation runs', () => {
  it('defaults `validateOn` to blur (Spec-10.1)', () => {
    const fixture = fieldFixture('type = string');
    expect(fixture.validateOn).toBe('blur');
  });

  it('reads an explicit `validateOn` (Spec-10.2)', () => {
    const fixture = fieldFixture('type = string, validateOn = "change"');
    expect(fixture.validateOn).toBe('change');
  });

  it('validates on every keystroke for `change` (Spec-10.2)', () => {
    expect(validatesOn('change', 'change')).toBe(true);
    expect(validatesOn('change', 'blur')).toBe(false);
    expect(validatesOn('change', 'submit')).toBe(false);
  });

  it('validates only on submit for `submit` (Spec-10.3)', () => {
    expect(validatesOn('submit', 'submit')).toBe(true);
    expect(validatesOn('submit', 'blur')).toBe(false);
    expect(validatesOn('submit', 'change')).toBe(false);
  });

  it('validates on blur and on submit for `blur+submit` (Spec-10.1)', () => {
    expect(validatesOn('blur+submit', 'blur')).toBe(true);
    expect(validatesOn('blur+submit', 'submit')).toBe(true);
    expect(validatesOn('blur+submit', 'change')).toBe(false);
  });
});

describe('§10.2 — constraint declarations', () => {
  it('reports every failing constraint, not just the first (Spec-10.5)', () => {
    const fixture = fieldFixture(`
      type = integer
      validate {
        min = 18
        max = 5
      }
    `);
    const result = judge(fixture, Decimal.fromInt(10n));
    expect(result.violations.length).toBe(2);
    expect(result.violations.map((violation) => violation.kind)).toContain('numeric');
  });

  it('does not run a constraint whose guard is false (Spec-10.5)', () => {
    const fixture = fieldFixture(`
      type = integer
      validate { min = 18 when false }
    `);
    const result = judge(fixture, 5);
    expect(result.violations).toHaveLength(0);
    expect(result.validity).toBe('valid');
  });

  it('defers a constraint whose guard is undetermined (Spec-5.10, Spec-5.12)', () => {
    const fixture = fieldFixture(`
      type = integer
      validate { min = 18 when other }
    `);
    const result = judge(fixture, 5, { values: { other: UNKNOWN } });
    expect(result.validity).toBe('pending');
    expect(result.deferred).toHaveLength(1);
    expect(result.deferred[0]?.code).toBe('E-VAL-05');
    expect(result.violations).toHaveLength(0);
  });

  it('reports `required` as violated for an empty field (Spec-5.5)', () => {
    const fixture = fieldFixture('type = string, validate { required }');
    const first = judge(fixture, undefined);
    const result = first;
    expect(result.validity).toBe('invalid');
    expect(result.violations[0]?.code).toBe('E-VAL-01');
  });

  it('accepts `0` as an answer to `required` (Spec-5.4, Spec-5.5)', () => {
    const fixture = fieldFixture('type = integer, validate { required }');
    const result = judge(fixture, Decimal.fromInt(0n));
    expect(result.validity).toBe('valid');
  });

  it('fails `min` below the bound and `max` above it (Spec-10.2)', () => {
    const fixture = fieldFixture('type = integer, validate { min = 18, max = 120 }');
    expect(judge(fixture, Decimal.fromInt(10n)).validity).toBe('invalid');
    expect(judge(fixture, Decimal.fromInt(200n)).validity).toBe('invalid');
    expect(judge(fixture, Decimal.fromInt(30n)).validity).toBe('valid');
  });

  it('counts Unicode scalar values for `minLength` (Spec-5.35)', () => {
    const fixture = fieldFixture('type = string, validate { maxLength = 1 }');
    expect(judge(fixture, '😀').validity).toBe('valid');
    expect(judge(fixture, 'ab').validity).toBe('invalid');
  });

  it('fails `pattern` when the value does not match (Spec-10.2)', () => {
    const fixture = fieldFixture('type = string, validate { pattern = "^[A-Z]+$" }');
    expect(judge(fixture, 'ABC').validity).toBe('valid');
    expect(judge(fixture, 'abc').validity).toBe('invalid');
  });

  it('checks `in` and `notIn` membership (Spec-10.2)', () => {
    const inside = fieldFixture('type = string, validate { in = ["a", "b"] }');
    const outside = fieldFixture('type = string, validate { notIn = ["a", "b"] }');
    expect(judge(inside, 'a').validity).toBe('valid');
    expect(judge(inside, 'c').validity).toBe('invalid');
    expect(judge(outside, 'c').validity).toBe('valid');
    expect(judge(outside, 'a').validity).toBe('invalid');
  });

  it('checks `multipleOf` over the decimal domain (Spec-5.28)', () => {
    const fixture = fieldFixture('type = number, validate { multipleOf = 5 }');
    expect(judge(fixture, Decimal.fromString('10')).validity).toBe('valid');
    expect(judge(fixture, Decimal.fromString('11')).validity).toBe('invalid');
  });

  it('checks the `email`, `phone` and `url` formats (Spec-4.8)', () => {
    const email = fieldFixture('type = string, validate { email }');
    const phone = fieldFixture('type = string, validate { phone }');
    const url = fieldFixture('type = string, validate { url }');
    expect(judge(email, 'a@b.com').validity).toBe('valid');
    expect(judge(email, 'not-an-email').validity).toBe('invalid');
    expect(judge(phone, '+44 20 7946 0958').validity).toBe('valid');
    expect(judge(phone, 'abc').validity).toBe('invalid');
    expect(judge(url, 'https://example.com/x').validity).toBe('valid');
    expect(judge(url, 'example').validity).toBe('invalid');
  });

  it('checks `unique` against the peers of the field (Spec-4.8)', () => {
    const fixture = fieldFixture('type = string, validate { unique = peers.code }');
    const result = judge(fixture, 'x', { values: {}, peers: { 'peers.code': ['x'] } });
    expect(result.validity).toBe('invalid');
  });
});

describe('§10.2 — the `custom` constraint', () => {
  it('accepts `true` as valid (Spec-10.6)', () => {
    const fixture = fieldFixture('type = string, validate { custom = true }');
    expect(judge(fixture, 'x').validity).toBe('valid');
  });

  it('accepts `null` as valid (Spec-10.6)', () => {
    const fixture = fieldFixture('type = string, validate { custom = null }');
    expect(judge(fixture, 'x').validity).toBe('valid');
  });

  it('uses the returned string as the error message (Spec-10.6)', () => {
    const fixture = fieldFixture('type = string, validate { custom = "not good" }');
    const result = judge(fixture, 'x');
    expect(result.validity).toBe('invalid');
    expect(result.violations[0]?.message).toBe('not good');
  });

  it('evaluates `custom` in the field’s own context, so `self` is the value (Spec-10.7)', () => {
    const fixture = fieldFixture('type = integer, validate { custom = self > 10 }');
    expect(judge(fixture, Decimal.fromInt(20n)).validity).toBe('valid');
    expect(judge(fixture, Decimal.fromInt(2n)).validity).toBe('invalid');
  });
});

describe('§10.2.1 — the `accepted` constraint', () => {
  it('fails for an unassigned boolean (Spec-10.9)', () => {
    const fixture = fieldFixture('type = boolean, validate { accepted }');
    const result = judge(fixture, undefined);
    expect(result.validity).toBe('invalid');
    expect(result.violations[0]?.code).toBe('E-VAL-04');
  });

  it('fails for a `false` boolean (Spec-10.9)', () => {
    const fixture = fieldFixture('type = boolean, validate { accepted }');
    expect(judge(fixture, false).validity).toBe('invalid');
  });

  it('passes for a `true` boolean (Spec-10.9)', () => {
    const fixture = fieldFixture('type = boolean, validate { accepted }');
    expect(judge(fixture, true).validity).toBe('valid');
  });

  it('distinguishes "not agreed" from "not answered" (Spec-10.10)', () => {
    const fixture = fieldFixture('type = boolean, validate { accepted }');
    const notAnswered = judge(fixture, undefined);
    const notAgreed = judge(fixture, false);
    expect(notAnswered.violations[0]?.messageKey).toBe('validation.accepted.notAnswered');
    expect(notAgreed.violations[0]?.messageKey).toBe('validation.accepted.notAgreed');
    expect(notAnswered.violations[0]?.message).not.toBe(notAgreed.violations[0]?.message);
  });

  it('accepts `false` for `required` on a boolean (Spec-10.8)', () => {
    const fixture = fieldFixture('type = boolean, validate { required }');
    expect(judge(fixture, false).validity).toBe('valid');
  });
});

describe('§10.3 — cross-field validation', () => {
  it('reports the `cross` message when the values differ (Spec-10.12)', () => {
    const fixture = fieldFixture('type = string, validate { cross = email, "must match the email address" }');
    const result = judge(fixture, 'b@example.com', {
      values: { email: 'a@example.com' },
    });
    expect(result.validity).toBe('invalid');
    expect(result.violations[0]?.code).toBe('E-VAL-03');
    expect(result.violations[0]?.message).toBe('must match the email address');
  });

  it('passes `cross` when the values match (Spec-10.12)', () => {
    const fixture = fieldFixture('type = string, validate { cross = email, "must match" }');
    const result = judge(fixture, 'a@example.com', { values: { email: 'a@example.com' } });
    expect(result.validity).toBe('valid');
  });

  it('reports `equal` and `notEqual` violations as cross-field failures (Spec-10.4)', () => {
    const equal = fieldFixture('type = string, validate { equal = other }');
    const notEqual = fieldFixture('type = string, validate { notEqual = other }');
    expect(judge(equal, 'a', { values: { other: 'b' } }).violations[0]?.code).toBe('E-VAL-03');
    expect(judge(notEqual, 'a', { values: { other: 'a' } }).violations[0]?.code).toBe('E-VAL-03');
  });
});

describe('§10.4 — form-level validity', () => {
  function formResult(strict: boolean, invalid: number, pending: number) {
    const fields = [];
    for (let index = 0; index < invalid; index += 1) {
      fields.push({
        path: [`bad${index}`],
        result: {
          validity: 'invalid' as const,
          violations: [],
          deferred: [],
          mayShow: true,
          error: false,
        },
      });
    }
    for (let index = 0; index < pending; index += 1) {
      fields.push({
        path: [`later${index}`],
        result: {
          validity: 'pending' as const,
          violations: [],
          deferred: [],
          mayShow: true,
          error: false,
        },
      });
    }
    return judgeForm({ strict, fields });
  }

  it('is not submittable when a field is invalid (Spec-10.13)', () => {
    const result = formResult(false, 1, 0);
    expect(result.submittable).toBe(false);
    expect(result.valid).toBe(false);
  });

  it('is submittable when every field is valid (Spec-10.13)', () => {
    const result = formResult(false, 0, 0);
    expect(result.submittable).toBe(true);
    expect(result.valid).toBe(true);
  });

  it('blocks submission on a pending field under `strict` (Spec-10.14)', () => {
    const result = formResult(true, 0, 1);
    expect(result.submittable).toBe(false);
    expect(result.valid).toBe(true);
  });

  it('does not block submission on a pending field without `strict` (Spec-10.14)', () => {
    const result = formResult(false, 0, 1);
    expect(result.submittable).toBe(true);
    expect(result.valid).toBe(true);
    expect(result.pendingFields).toHaveLength(1);
  });

  it('does not let `strict` change the validity judgement (Spec-10.15)', () => {
    expect(formResult(true, 0, 1).valid).toBe(formResult(false, 0, 1).valid);
    expect(formResult(true, 1, 0).valid).toBe(formResult(false, 1, 0).valid);
  });

  it('reports the first failing field in document order (Spec-10.16)', () => {
    const result = formResult(false, 3, 0);
    expect(result.firstFailing).toEqual(['bad0']);
  });
});

describe('Spec-10.4 — showing violations', () => {
  it('does not allow a violation to be shown before the user interacts (Spec-10.4)', () => {
    const fixture = fieldFixture('type = string, validate { required }');
    const result = judge(fixture, undefined, { values: {} }, {
      state: { content: 'empty', touched: false, applicability: 'applicable' },
    });
    expect(result.validity).toBe('invalid');
    expect(result.mayShow).toBe(false);
  });

  it('allows a violation to be shown once the field is touched (Spec-10.4)', () => {
    const fixture = fieldFixture('type = string, validate { required }');
    const result = judge(fixture, undefined, { values: {} }, {
      state: { content: 'empty', touched: true, applicability: 'applicable' },
    });
    expect(result.mayShow).toBe(true);
  });
});

describe('Spec-5.6 — the type finding', () => {
  it('judges a field whose content is unparsed invalid (Spec-5.11)', () => {
    const fixture = fieldFixture('type = integer');
    const result = judge(fixture, undefined, { values: {} }, {
      state: { content: 'unparsed', touched: true, applicability: 'applicable' },
    });
    expect(result.validity).toBe('invalid');
  });

  it('judges a field whose content is failed invalid (Spec-5.9, Spec-5.11)', () => {
    const fixture = fieldFixture('type = integer');
    const result = judge(fixture, undefined, { values: {} }, {
      state: { content: 'failed', touched: false, applicability: 'applicable' },
    });
    expect(result.validity).toBe('invalid');
  });

  it('reports the finding against the field under E-EVAL-05 (Spec-5.6)', () => {
    const fixture = fieldFixture('type = integer');
    const result = judge(fixture, undefined, { values: {} }, {
      state: { content: 'unparsed', touched: true, applicability: 'applicable' },
    });
    expect(result.violations).toHaveLength(1);
    expect(result.violations[0]?.code).toBe('E-EVAL-05');
    expect(result.violations[0]?.path).toEqual(['f']);
  });

  it('judges no constraint on a field that holds no answer (Spec-5.6)', () => {
    const fixture = fieldFixture('type = integer, validate { required min = 18 }');
    const result = judge(fixture, undefined, { values: {} }, {
      state: { content: 'unparsed', touched: true, applicability: 'applicable' },
    });
    expect(result.violations.map((entry) => entry.code)).toEqual(['E-EVAL-05']);
  });

  it('leaves an inapplicable field alone (Spec-8.3)', () => {
    const fixture = fieldFixture('type = integer');
    const result = judge(fixture, undefined, { values: {} }, {
      state: { content: 'unparsed', touched: true, applicability: 'inapplicable' },
    });
    expect(result.validity).toBe('not_applicable');
    expect(result.violations).toEqual([]);
  });
});

describe('§10.5 — error severity', () => {
  it('defaults a constraint to the `error` severity (Spec-10.18)', () => {
    const fixture = fieldFixture('type = integer, validate { min = 18 }');
    expect(fixture.constraints[0]?.severity).toBe('error');
  });

  it('gives a `warn` prefix the `warning` severity (Spec-10.18)', () => {
    const fixture = fieldFixture('type = integer, validate { warn max = 400 }');
    expect(fixture.constraints[0]?.severity).toBe('warning');
  });

  it('does not let a warning block the form (Spec-10.18)', () => {
    const fixture = fieldFixture('type = integer, validate { warn max = 400 }');
    const result = judge(fixture, Decimal.fromInt(500n));
    // Spec-5.11: a warning is guidance, and guidance does not invalidate a field.
    expect(result.validity).toBe('valid');
    const form = judgeForm({
      strict: false,
      fields: [{ path: ['f'], result }],
    });
    expect(form.submittable).toBe(true);
    expect(form.violations[0]?.severity).toBe('warning');
  });

  it('still invalidates the field when a constraint of severity `error` fails (Spec-5.11)', () => {
    const fixture = fieldFixture('type = integer, validate { max = 400 }');
    const result = judge(fixture, Decimal.fromInt(500n));
    expect(result.validity).toBe('invalid');
    const form = judgeForm({
      strict: false,
      fields: [{ path: ['f'], result }],
    });
    expect(form.submittable).toBe(false);
  });

  it('reports a warning that fails without reporting it as a failure of the field (Spec-10.18)', () => {
    const fixture = fieldFixture('type = integer, validate { warn max = 400 }');
    const result = judge(fixture, Decimal.fromInt(500n));
    expect(result.violations.map((violation) => `${violation.code} ${violation.severity}`)).toEqual([
      'E-VAL-02 warning',
    ]);
  });
});

describe('Spec-8.29 — the `required` property is sugar', () => {
  it('turns `required = true` into a binding `required` constraint (Spec-8.29)', () => {
    const fixture = fieldFixture('type = string, required = true');
    expect(fixture.constraints).toHaveLength(1);
    expect(judge(fixture, undefined).validity).toBe('invalid');
  });

  it('turns `required = false` into a constraint that never binds (Spec-8.29, Spec-5.10)', () => {
    const fixture = fieldFixture('type = string, required = false');
    expect(fixture.constraints).toHaveLength(1);
    expect(judge(fixture, undefined).validity).toBe('valid');
  });

  it('turns `required = <expr>` into a guarded constraint (Spec-8.29)', () => {
    const fixture = fieldFixture('type = string, required = flag');
    expect(fixture.constraints).toHaveLength(1);
    expect(judge(fixture, undefined, { values: { flag: false } }).validity).toBe('valid');
    expect(judge(fixture, undefined, { values: { flag: true } }).validity).toBe('invalid');
  });
});

describe('§10.6 — satisfiability analysis', () => {
  function findings(source: string, tier: 'A1' | 'A1+A2' = 'A1+A2') {
    return analyzeSatisfiability(parseDocument(source), { tier });
  }

  it('reports E-SAT-01 when a pattern cannot match inside the length range (Spec-10.21, Spec-10.23)', () => {
    const report = findings(`
      form t version = "1.0" {
        field code { type = string(2..4), validate { pattern = "^[0-9]{6}$" } }
      }
    `);
    expect(report.tierA1.map((finding) => finding.code)).toContain('E-SAT-01');
  });

  it('does not report a field whose pattern is satisfiable (Spec-10.24)', () => {
    const report = findings(`
      form t version = "1.0" {
        field code { type = string(2..8), validate { pattern = "^[0-9]{6}$" } }
      }
    `);
    expect(report.findings).toHaveLength(0);
  });

  it('reports E-SAT-01 when `required` removes the only value of the domain (Spec-10.21)', () => {
    const report = findings(`
      form t version = "1.0" {
        field code { type = string(0..0), validate { required } }
      }
    `);
    expect(report.tierA1.map((finding) => finding.code)).toContain('E-SAT-01');
  });

  it('reports E-SAT-01 when `notIn` empties an enum (Spec-10.21, Spec-10.23)', () => {
    const report = findings(`
      form t version = "1.0" {
        field code { type = enum("a" = "A"), validate { notIn = ["a"] } }
      }
    `);
    expect(report.tierA1.map((finding) => finding.code)).toContain('E-SAT-01');
  });

  it('reports E-SAT-01 when the interval holds no multiple of the step (Spec-10.23)', () => {
    const report = findings(`
      form t version = "1.0" {
        field n { type = integer, validate { min = 1, max = 2, multipleOf = 3 } }
      }
    `);
    expect(report.tierA1.map((finding) => finding.code)).toContain('E-SAT-01');
  });

  it('does not report a field whose interval holds a multiple of the step (Spec-10.23)', () => {
    const report = findings(`
      form t version = "1.0" {
        field n { type = integer, validate { min = 1, max = 5, multipleOf = 3 } }
      }
    `);
    expect(report.findings).toHaveLength(0);
  });

  it('looks past a multiple that is not whole to one that is (Spec-10.23)', () => {
    // The first multiple of 0.5 at or above 1.2 is 1.5, which is not whole, and
    // the field is an integer: the procedure used to stop there and call the
    // domain empty, though 2 and 3 satisfy every constraint.
    const report = findings(`
      form t version = "1.0" {
        field n { type = integer, validate { min = 1.2, max = 3, multipleOf = 0.5 } }
      }
    `);
    expect(report.findings).toHaveLength(0);
  });

  it('looks past a multiple that is not whole at the negative end too (Spec-10.23)', () => {
    const report = findings(`
      form t version = "1.0" {
        field n { type = integer, validate { min = -1.99, max = -1.00, multipleOf = 0.5 } }
      }
    `);
    expect(report.findings).toHaveLength(0);
  });

  it('still reports an integer interval whose only multiples are not whole (Spec-10.23)', () => {
    const report = findings(`
      form t version = "1.0" {
        field n { type = integer, validate { min = 1.2, max = 1.4, multipleOf = 0.5 } }
      }
    `);
    expect(report.tierA1.map((finding) => finding.code)).toContain('E-SAT-01');
  });

  it('finds a whole multiple of a step that is not a unit fraction (Spec-10.23)', () => {
    // Whole multiples of 0.7 are the multiples of 7, so 7 is in [0.7, 7].
    const report = findings(`
      form t version = "1.0" {
        field n { type = integer, validate { min = 0.7, max = 7, multipleOf = 0.7 } }
      }
    `);
    expect(report.findings).toHaveLength(0);
  });

  it('treats a guarded constraint as not binding (Spec-10.25)', () => {
    const report = findings(`
      form t version = "1.0" {
        field n { type = integer, validate { min = 10 when flag, max = 5 } }
      }
    `);
    expect(report.findings.map((finding) => finding.code)).not.toContain('E-SAT-01');
  });

  it('does not report a field whose `custom` constraint cannot be expressed (Spec-10.24)', () => {
    const report = findings(`
      form t version = "1.0" {
        field n { type = integer, validate { min = 10, max = 5, custom = true } }
      }
    `);
    expect(report.findings.map((finding) => finding.code)).not.toContain('E-SAT-01');
  });

  it('reports E-SAT-02 when two constraints of one field are provably disjoint (Spec-10.28)', () => {
    const report = findings(`
      form t version = "1.0" {
        field code { type = string, validate { in = ["a"], notIn = ["a", "b"] } }
      }
    `);
    expect(report.tierA2.map((finding) => finding.code)).toContain('E-SAT-02');
  });

  it('reports E-SAT-03 for a contradiction that spans two fields (Spec-10.28)', () => {
    const report = findings(`
      form t version = "1.0" {
        field a { type = string, validate { equal = b } }
        field b { type = string, validate { notEqual = a } }
      }
    `);
    expect(report.tierA2.map((finding) => finding.code)).toContain('E-SAT-03');
  });

  it('reports W-SAT-01 for a field whose `when` is the literal false (Spec-10.28)', () => {
    const report = findings(`
      form t version = "1.0" {
        field a { type = string, when = false }
      }
    `);
    expect(report.tierA2.map((finding) => finding.code)).toContain('W-SAT-01');
  });

  it('reports W-SAT-01 for a field inside an entity that is never applicable (Spec-10.28)', () => {
    const report = findings(`
      form t version = "1.0" {
        group g { when = false, field a { type = string } }
      }
    `);
    expect(report.tierA2.map((finding) => finding.code)).toContain('W-SAT-01');
  });

  it('reports nothing for a field with no constraints (Spec-10.21)', () => {
    const report = findings(`
      form t version = "1.0" {
        field a { type = string }
      }
    `);
    expect(report.findings).toHaveLength(0);
  });

  it('runs only tier A1 when tier A2 is not requested (Spec-10.19)', () => {
    const report = findings(
      `
      form t version = "1.0" {
        field a { type = string, when = false }
      }
    `,
      'A1',
    );
    expect(report.tierA2).toHaveLength(0);
  });

  it('does not report a field whose type bound is contradictory (Spec-10.22)', () => {
    const report = findings(`
      form t version = "1.0" {
        field n { type = integer, validate { min = 10, max = 5 } }
      }
    `);
    expect(report.findings.map((finding) => finding.code)).not.toContain('E-SAT-01');
  });
});

describe('the pattern length analysis', () => {
  it('computes the minimum and maximum match length (Spec-10.23)', () => {
    expect(analyzePattern('^[0-9]{6}$')).toMatchObject({ minLength: 6, maxLength: 6, anchored: true });
    expect(analyzePattern('^a+$')).toMatchObject({ minLength: 1, maxLength: null, anchored: true });
    expect(analyzePattern('abc')).toMatchObject({ minLength: 3, maxLength: 3, anchored: false });
  });
});

describe('§10.7 — the choice set as a constraint', () => {
  it('fails a value that is not among the option keys (Spec-10.30)', () => {
    const fixture = fieldFixture('type = string');
    const result = judge(fixture, 'z', { values: {} }, { choiceSet: ['nl', 'usa'] });
    expect(result.validity).toBe('invalid');
    expect(result.violations.map((violation) => violation.code)).toEqual(['E-VAL-02']);
    expect(result.violations[0]?.kind).toBe('membership');
  });

  it('passes a value that is among the option keys (Spec-10.30)', () => {
    const fixture = fieldFixture('type = string');
    const result = judge(fixture, 'nl', { values: {} }, { choiceSet: ['nl', 'usa'] });
    expect(result.validity).toBe('valid');
    expect(result.violations).toEqual([]);
  });

  it('accepts any value when the choice set is empty (Spec-10.31)', () => {
    const fixture = fieldFixture('type = string');
    const result = judge(fixture, 'z', { values: {} }, { choiceSet: [] });
    expect(result.validity).toBe('valid');
    expect(result.violations).toEqual([]);
  });
});

describe('§10.8 — a constraint over a field that holds nothing', () => {
  it('does not judge a bound over a field that holds nothing (Spec-10.32)', () => {
    const fixture = fieldFixture(`type = integer, validate { min = 18 }`);
    const result = judge(fixture, undefined);
    expect(result.validity).toBe('valid');
    expect(result.violations).toEqual([]);
  });

  it('judges `required` over a field that holds nothing (Spec-10.32)', () => {
    const fixture = fieldFixture(`type = string, validate { required }`);
    const result = judge(fixture, undefined);
    expect(result.validity).toBe('invalid');
    expect(result.violations.map((violation) => violation.code)).toEqual(['E-VAL-01']);
  });

  it('judges a `custom` constraint over a field that holds nothing (Spec-10.32)', () => {
    const fixture = fieldFixture(`type = string, validate { custom = other == "yes" }`);
    const result = judge(fixture, undefined, { values: { other: 'yes' } });
    expect(result.validity).toBe('valid');
    expect(result.violations).toEqual([]);
  });

  it('defers a cross-field constraint over an absent value (Spec-10.33)', () => {
    const fixture = fieldFixture(`type = string, validate { equal = other }`);
    const result = judge(fixture, undefined, { values: { other: 'yes' } });
    expect(result.validity).toBe('pending');
    expect(result.violations).toEqual([]);
    expect(result.deferred.map((violation) => violation.code)).toEqual(['E-VAL-05']);
  });

  it('defers a cross-field constraint when the other field is unanswered (Spec-10.33)', () => {
    const fixture = fieldFixture(`type = string, validate { notEqual = other }`);
    const result = judge(fixture, 'yes', { values: {} });
    expect(result.validity).toBe('pending');
    expect(result.deferred.map((violation) => violation.code)).toEqual(['E-VAL-05']);
  });

  it('judges a cross-field constraint when both values are present (Spec-10.33)', () => {
    const fixture = fieldFixture(`type = string, validate { equal = other }`);
    const result = judge(fixture, 'yes', { values: { other: 'yes' } });
    expect(result.validity).toBe('valid');
    expect(result.deferred).toEqual([]);
  });
});

describe('§10.5 — error severity', () => {
  it('reports a warning that fails, and does not invalidate the field (Spec-5.11, Spec-10.18)', () => {
    const fixture = fieldFixture(`type = number, validate { warn max = 5 }`);
    const result = judge(fixture, Decimal.fromInt(10n));
    expect(result.validity).toBe('valid');
    expect(result.violations.map((violation) => `${violation.code} ${violation.severity}`)).toEqual([
      'E-VAL-02 warning',
    ]);
  });

  it('reports a warning that fails as no violation at all (Spec-10.18)', () => {
    const fixture = fieldFixture(`type = number, validate { warn max = 5 }`);
    const result = judge(fixture, Decimal.fromInt(1n));
    expect(result.validity).toBe('valid');
    expect(result.violations).toEqual([]);
  });
});

describe('the severity of a violation', () => {
  it('carries the severity of the constraint that produced it (Spec-10.18)', () => {
    const error = judge(fieldFixture('type = integer, validate { max = 400 }'), Decimal.fromInt(500n));
    const warning = judge(
      fieldFixture('type = integer, validate { warn max = 400 }'),
      Decimal.fromInt(500n),
    );
    expect(error.violations.map((violation) => violation.severity)).toEqual(['error']);
    expect(warning.violations.map((violation) => violation.severity)).toEqual(['warning']);
  });
});
