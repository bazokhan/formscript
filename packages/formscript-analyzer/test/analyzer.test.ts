import { describe, expect, it } from 'vitest';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import type { Document } from '@formscript/ast';
import { analyze, applyDiagnosticOrder } from '../src/index.js';

function parseOk(source: string): Document {
  const lexed = tokenize(source);
  expect(lexed.diagnostics.map((entry) => entry.code)).toEqual([]);
  const result = parse(lexed.tokens);
  expect(result.diagnostics.map((entry) => entry.code)).toEqual([]);
  if (result.document === null) throw new Error('expected a document');
  return result.document;
}

function codesOf(source: string): string[] {
  return analyze(parseOk(source)).errors.map((entry) => entry.code);
}

function allCodesOf(source: string): string[] {
  return analyze(parseOk(source)).diagnostics.map((entry) => entry.code);
}

const FORM = 'form a version = "1.0" { ';

describe('a clean document (Spec-2.3)', () => {
  it('reports nothing for a well-formed form', () => {
    expect(codesOf(`${FORM} field x { type = string, label = "Name" } }`)).toEqual([]);
  });

  it('reports nothing for a nested form with constraints', () => {
    expect(
      codesOf(
        `${FORM} group g { field x { type = number(1..10), validate { min = 2; max = 8 } } } }`,
      ),
    ).toEqual([]);
  });

  it('reports nothing for a relation over input fields', () => {
    expect(
      codesOf(
        `${FORM} field a { type = number } field b { type = number } relation r { hold a, a = 1 + 1, b = 2 * 2 } }`,
      ),
    ).toEqual([]);
  });

  it('reports nothing for a field inside a section (Spec-7.14)', () => {
    expect(
      codesOf(`${FORM} section address { field postcode { type = string } } }`),
    ).toEqual([]);
  });

  it('reports nothing for a field inside a page (Spec-7.14)', () => {
    expect(codesOf(`${FORM} page "loan" { field term { type = integer } } }`)).toEqual([]);
  });

  it('resolves a member of a comprehension binding', () => {
    expect(
      codesOf(
        `${FORM} repeat r { max = 10, field balance { type = number } } field x { type = number, value = sum(item in r, item.balance) } }`,
      ),
    ).toEqual([]);
  });

  it('accepts a repeat as an output path', () => {
    expect(
      codesOf(`${FORM} repeat r { max = 10, field balance { type = number } } output { r: array of object { balance: number } } }`),
    ).not.toContain('E-OUT-01');
  });
});

describe('references (Spec-2.3 items 2 and 3)', () => {
  it('reports an undefined reference', () => {
    expect(codesOf(`${FORM} field x { type = string, value = missing } }`)).toContain('E-REF-01');
  });

  it('suggests a near miss for an undefined reference', () => {
    const result = analyze(
      parseOk(`${FORM} field name { type = string } field x { type = string, value = nmae } }`),
    );
    const reference = result.errors.find((entry) => entry.code === 'E-REF-01');
    expect(reference?.context?.suggestions).toContain('name');
  });

  it('reports a duplicate declaration in the same scope', () => {
    expect(
      codesOf(`${FORM} field x { type = string } field x { type = string } }`),
    ).toContain('E-REF-02');
  });

  it('does not report a shadowing declaration in a nested scope', () => {
    expect(
      codesOf(`${FORM} field x { type = string } group g { field x { type = string } } }`),
    ).not.toContain('E-REF-02');
  });
});

describe('properties (Spec-2.3 items 7 and 10)', () => {
  it('reports an unknown property', () => {
    expect(codesOf(`${FORM} field x { type = string, wibble = 1 } }`)).toContain('E-PROP-01');
  });

  it('reports a property that is not valid on the entity', () => {
    expect(codesOf(`${FORM} group g { type = string } }`)).toContain('E-PROP-02');
  });

  it('reports a missing required property', () => {
    expect(codesOf(`${FORM} field x { label = "X" } }`)).toContain('E-PROP-07');
  });

  it('accepts a repeat with no max, whose default maximum is 100 (Spec-7.9)', () => {
    expect(codesOf(`${FORM} repeat r { min = 1 } }`)).toEqual([]);
  });

  it('reports a hidden property whose value is not a boolean literal (Spec-8.32)', () => {
    expect(codesOf(`${FORM} field x { type = string, hidden = "yes" } }`)).toContain(
      'E-PROP-08',
    );
  });

  it('accepts a hidden property whose value is a boolean literal', () => {
    expect(codesOf(`${FORM} field x { type = string, hidden = true } }`)).toEqual([]);
  });
});

describe('a choice (Spec-7.13)', () => {
  it('accepts a choice whose type is an enum', () => {
    expect(
      codesOf(`${FORM} choice c { type = enum("a" = "A", "b" = "B") } }`),
    ).toEqual([]);
  });

  it('reports options on a choice', () => {
    expect(
      codesOf(`${FORM} choice c { type = enum("a" = "A"), options = ["a" = "A"] } }`),
    ).toContain('E-PROP-02');
  });

  it('reports optionsFrom on a choice', () => {
    expect(
      codesOf(
        `${FORM} source s { url = "https://api.example.com/x", type = array(0..10) of object { value: string, label: string } } choice c { type = enum("a" = "A"), optionsFrom = s } }`,
      ),
    ).toContain('E-PROP-02');
  });

  it('reports a choice whose type is not an enum', () => {
    expect(codesOf(`${FORM} choice c { type = string } }`)).toContain('E-TYPE-02');
  });
});

describe('conflicts', () => {
  it('reports value and default together', () => {
    expect(
      codesOf(`${FORM} field x { type = string, value = "a", default = "b" } }`),
    ).toContain('E-CONFLICT-01');
  });

  it('reports overridable without value', () => {
    expect(codesOf(`${FORM} field x { type = string, overridable = true } }`)).toContain(
      'E-CONFLICT-04',
    );
  });

  it('reports options and optionsFrom together', () => {
    expect(
      codesOf(
        `${FORM} field src { type = array of object { value: string, label: string } } field x { type = string, options = ["a" = "A"], optionsFrom = src } }`,
      ),
    ).toContain('E-CONFLICT-06');
  });

  it('reports a duplicate option key', () => {
    expect(codesOf(`${FORM} field x { type = string, options = ["a" = "A", "a" = "B"] } }`)).toContain(
      'E-CONFLICT-02',
    );
  });

  it('reports required as both a property and a constraint', () => {
    expect(
      codesOf(`${FORM} field x { type = string, required = true, validate { required } } }`),
    ).toContain('E-CONFLICT-05');
  });
});

describe('types (Spec-2.3 item 4)', () => {
  it('reports a value that does not match the declared type', () => {
    expect(codesOf(`${FORM} field x { type = string, value = 42 } }`)).toContain('E-TYPE-02');
  });

  it('accepts an integer for a number field', () => {
    expect(codesOf(`${FORM} field x { type = number, value = 42 } }`)).not.toContain('E-TYPE-02');
  });

  it('reports an operator that is not defined for the operands', () => {
    expect(codesOf(`${FORM} field x { type = number, value = "a" + 1 } }`)).toContain('E-TYPE-01');
  });

  it('reports a builtin called with the wrong number of arguments', () => {
    expect(codesOf(`${FORM} field x { type = number, value = len() } }`)).toContain('E-TYPE-05');
  });

  it('reports an unknown builtin', () => {
    expect(codesOf(`${FORM} field x { type = number, value = frobnicate(1) } }`)).toContain(
      'E-TYPE-06',
    );
  });

  it('reports a comparison with an absence literal', () => {
    expect(
      codesOf(`${FORM} field y { type = string } field x { type = boolean, value = y == null } }`),
    ).toContain('E-TYPE-07');
  });

  it('accepts an absence test instead', () => {
    expect(
      codesOf(`${FORM} field y { type = string } field x { type = boolean, value = y is known } }`),
    ).not.toContain('E-TYPE-07');
  });

  it('reports a presentation value in a data position', () => {
    expect(codesOf(`${FORM} field x { type = string, value = t("k") } }`)).toContain('E-TYPE-08');
  });

  it('accepts a presentation value in a label', () => {
    expect(codesOf(`${FORM} field x { type = string, label = t("k") } }`)).not.toContain(
      'E-TYPE-08',
    );
  });

  it('reports a presentation value that reaches a data result through a call', () => {
    expect(codesOf(`${FORM} field x { type = integer, value = len(t("k")) } }`)).toContain(
      'E-TYPE-08',
    );
  });
});

describe('cycles (Spec-2.3 item 5)', () => {
  it('reports a cycle between two derived fields', () => {
    expect(
      codesOf(
        `${FORM} field x { type = number, value = y } field y { type = number, value = x } }`,
      ),
    ).toContain('E-CYCLE-01');
  });

  it('accepts a one-way dependency', () => {
    expect(
      codesOf(
        `${FORM} field x { type = number, value = 1 } field y { type = number, value = x + 1 } }`,
      ),
    ).not.toContain('E-CYCLE-01');
  });
});

describe('output and profile (Spec-2.3 items 11 and 16)', () => {
  it('reports an output path that does not resolve', () => {
    expect(codesOf(`${FORM} output { missing: string } }`)).toContain('E-OUT-01');
  });

  it('accepts an output path that resolves', () => {
    expect(codesOf(`${FORM} field x { type = string } output { x: string } }`)).not.toContain(
      'E-OUT-01',
    );
  });

  it('reports an unsupported profile', () => {
    expect(codesOf('form a version = "1.0", profile = "core-1999.1" { }')).toContain('E-PROF-01');
  });

  it('accepts the supported profile', () => {
    expect(codesOf('form a version = "1.0", profile = "core-2026.1" { }')).not.toContain(
      'E-PROF-01',
    );
  });
});

describe('relations (Spec-2.3 item 14)', () => {
  it('reports a hold that does not name a member', () => {
    expect(
      codesOf(
        `${FORM} field a { type = number } field b { type = number } relation r { hold a, b = 1 } }`,
      ),
    ).toContain('E-REL-03');
  });

  it('reports a member that is not an input field', () => {
    expect(
      codesOf(
        `${FORM} field a { type = number, value = 1 } field b { type = number } relation r { hold b, a = 1, b = 2 } }`,
      ),
    ).toContain('E-REL-03');
  });

  it('reports a field that belongs to two relations', () => {
    expect(
      codesOf(
        `${FORM} field a { type = number } field b { type = number } relation r { hold a, a = 1, b = 2 } relation s { hold b, a = 3, b = 4 } }`,
      ),
    ).toContain('E-REL-03');
  });
});

describe('satisfiability (Spec-2.3 item 15)', () => {
  it('reports min above max', () => {
    expect(
      codesOf(`${FORM} field x { type = number, validate { min = 10; max = 5 } } }`),
    ).toContain('E-BOUND-01');
  });

  it('reports a max above the type bound', () => {
    expect(
      codesOf(`${FORM} field x { type = number(1..10), validate { max = 20 } } }`),
    ).toContain('E-BOUND-02');
  });

  it('reports a min above the type bound', () => {
    expect(
      codesOf(`${FORM} field x { type = number(1..10), validate { min = 20 } } }`),
    ).toContain('E-BOUND-03');
  });

  it('reports a repeat whose min is above its max', () => {
    expect(codesOf(`${FORM} repeat r { min = 5, max = 2 } }`)).toContain('E-BOUND-05');
  });

  it('accepts a satisfiable field', () => {
    expect(
      codesOf(`${FORM} field x { type = number(1..10), validate { min = 2; max = 8 } } }`),
    ).not.toContain('E-BOUND-01');
  });

  // The rules below are the decision procedure's, not the analyzer's. They are
  // reported here because the analyzer asks it, and these tests are what says so:
  // each one fails if the analyzer stops asking.
  it('reports E-SAT-01 when `in` and `notIn` leave nothing (Spec-10.23)', () => {
    expect(
      codesOf(`${FORM} field x { type = string, validate { in = ["a", "b"]; notIn = ["a", "b"] } } }`),
    ).toContain('E-SAT-01');
  });

  it('reports E-SAT-01 when a pattern cannot match inside the length range (Spec-10.23)', () => {
    expect(
      codesOf(`${FORM} field x { type = string(2..4), validate { pattern = "^[0-9]{6}$" } } }`),
    ).toContain('E-SAT-01');
  });

  it('reports E-SAT-01 when `required` removes the only value of the domain (Spec-10.23)', () => {
    expect(
      codesOf(`${FORM} field x { type = string(0..0), validate { required } } }`),
    ).toContain('E-SAT-01');
  });

  it('reports E-SAT-01 when the interval holds no multiple of the step (Spec-10.23)', () => {
    expect(
      codesOf(`${FORM} field x { type = integer, validate { min = 1; max = 2; multipleOf = 3 } } }`),
    ).toContain('E-SAT-01');
  });

  it('keeps E-BOUND-01 rather than E-SAT-01 for min above max (Spec-10.22)', () => {
    const codes = codesOf(`${FORM} field x { type = number, validate { min = 10; max = 5 } } }`);
    expect(codes).toContain('E-BOUND-01');
    expect(codes).not.toContain('E-SAT-01');
  });

  it('reports nothing for a form whose every field can be satisfied (Spec-10.24)', () => {
    expect(
      codesOf(
        `${FORM} field x { type = integer, validate { min = 1; max = 5; multipleOf = 2 } } field y { type = string(2..8), validate { pattern = "^[0-9]{6}$" } } }`,
      ),
    ).toEqual([]);
  });
});

describe('the diagnostic stage order (Spec-2.5)', () => {
  it('reports only the earliest stage', () => {
    const codes = codesOf(
      `${FORM} field x { type = string, value = 42 } field y { } }`,
    );
    expect(codes).toContain('E-PROP-07');
    expect(codes).not.toContain('E-TYPE-02');
  });

  it('keeps a warning alongside the errors of the earliest stage', () => {
    const result = analyze(
      parseOk(`${FORM} field x { type = string, label = "Name" } field y { } }`),
    );
    expect(result.errors.map((entry) => entry.code)).toContain('E-PROP-07');
    expect(result.warnings.map((entry) => entry.code)).toContain('W-TEXT-01');
  });

  it('suppresses a later stage in applyDiagnosticOrder', () => {
    const diagnostics = analyze(parseOk(`${FORM} field x { type = string, value = 42 } }`)).diagnostics;
    expect(diagnostics.map((entry) => entry.code)).toContain('E-TYPE-02');
    expect(applyDiagnosticOrder(diagnostics).map((entry) => entry.code)).toEqual(['E-TYPE-02']);
  });
});

describe('warnings', () => {
  it('reports a deprecated builtin', () => {
    const result = analyze(parseOk(`${FORM} field x { type = number, value = ifNull(1, 2) } }`));
    expect(result.warnings.map((entry) => entry.code)).toContain('W-BUILTIN-01');
  });

  it('reports required on a boolean field', () => {
    const result = analyze(
      parseOk(`${FORM} field x { type = boolean, validate { required } } }`),
    );
    expect(result.warnings.map((entry) => entry.code)).toContain('W-VAL-01');
  });

  it('reports inlined user-facing text', () => {
    const result = analyze(parseOk(`${FORM} field x { type = string, label = "Name" } }`));
    expect(result.warnings.map((entry) => entry.code)).toContain('W-TEXT-01');
  });
});

describe('a state declaration (Spec-7.1, Spec-8.6, Spec-8.7)', () => {
  it('resolves a member of a state', () => {
    expect(
      codesOf(
        `${FORM} field x { type = string } state draft { page = "applicant" } field y { type = string, value = draft.page } }`,
      ),
    ).toEqual([]);
  });

  it('resolves a member of a state that reads a field (Spec-8.6)', () => {
    expect(codesOf(`${FORM} field x { type = string } state draft { page = x } }`)).toEqual([]);
  });

  it('reports a state that shadows a field name', () => {
    expect(
      codesOf(`${FORM} field name { type = string } state name { page = "applicant" } }`),
    ).toContain('E-REF-02');
  });

  it('keeps the field a state shadows in the output projection', () => {
    expect(
      codesOf(
        `${FORM} field name { type = string } state name { page = "applicant" } output { name: string } }`,
      ),
    ).not.toContain('E-OUT-01');
  });

  it('reports a nested state that reads a field of the enclosing group (Spec-8.7)', () => {
    expect(
      codesOf(`${FORM} group g { field x { type = string } state draft { page = x } } }`),
    ).toContain('E-REF-01');
  });

  it('reports two states of the same name (Spec-8.7)', () => {
    expect(
      codesOf(
        `${FORM} group g { state draft { page = "one" } } group h { state draft { page = "two" } } }`,
      ),
    ).toContain('E-REF-02');
  });

  it('reports an output path that names a state', () => {
    expect(
      codesOf(
        `${FORM} field x { type = string } state draft { page = "applicant" } output { draft: string } }`,
      ),
    ).toContain('E-OUT-01');
  });
});

describe('the reported set', () => {
  it('keeps every diagnostic it produced before the stage order is applied', () => {
    const codes = allCodesOf(`${FORM} field x { type = string, value = 42 } field y { } }`);
    expect(codes).toContain('E-PROP-07');
    expect(codes).toContain('E-TYPE-02');
  });

  it('is not ok when an error survives the stage order', () => {
    expect(analyze(parseOk(`${FORM} field y { } }`)).ok).toBe(false);
  });

  it('is ok for a clean document', () => {
    expect(analyze(parseOk(`${FORM} field x { type = string } }`)).ok).toBe(true);
  });
});
