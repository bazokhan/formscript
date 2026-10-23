import { describe, expect, it } from 'vitest';
import { EMPTY_SPAN } from '@formscript/ast';
import type {
  AttributeStatement,
  BlockKind,
  BlockStatement,
  CallExpression,
  Document,
  EnumOption,
  Expression,
  FormMeta,
  IdentifierExpression,
  LiteralExpression,
  Statement,
  TypeRef,
  TypeStatement,
} from '@formscript/ast';
import {
  A11Y_REQUIREMENTS,
  buildAccessibleTree,
  buildErrorSummary,
  checkA11y,
  ERROR_SUMMARY_ID,
  findAccessibleNode,
  type AccessibleNode,
  type FieldError,
} from '../src/index.js';

const span = EMPTY_SPAN;

function literal(value: string): LiteralExpression {
  return { kind: 'literal', literalKind: 'string', raw: JSON.stringify(value), value, span };
}

function bool(value: boolean): LiteralExpression {
  return { kind: 'literal', literalKind: 'boolean', raw: value ? 'true' : 'false', value: null, span };
}

function int(value: number): LiteralExpression {
  return { kind: 'literal', literalKind: 'integer', raw: String(value), value: null, span };
}

function textRef(key: string): CallExpression {
  const callee: IdentifierExpression = { kind: 'identifier', name: 't', span };
  return { kind: 'call', callee, args: [literal(key)], span };
}

function attr(name: string, value: Expression): AttributeStatement {
  return { kind: 'attribute', name, value, span };
}

function typeAttr(type: TypeRef): TypeStatement {
  return { kind: 'type-attribute', type, span };
}

function enumType(entries: readonly (readonly [string, string])[]): TypeRef {
  const options: EnumOption[] = entries.map(([key, label]) => ({ key, label, span }));
  return { kind: 'enum', options, span };
}

function scalar(name: 'string' | 'number' | 'integer' | 'boolean'): TypeRef {
  return { kind: 'scalar', name, span };
}

function block(kind: BlockKind, name: string, statements: readonly Statement[]): BlockStatement {
  return { kind: 'block', blockKind: kind, name, body: { statements, span }, span };
}

function textBlock(entries: Readonly<Record<string, string>>): Statement {
  return {
    kind: 'text',
    entries: Object.entries(entries).map(([key, value]) => ({ key, value, span })),
    span,
  };
}

function requiredConstraint(): Statement {
  return {
    kind: 'validate',
    validations: [{ severity: 'error', constraint: { kind: 'required', span }, span }],
    span,
  };
}

function documentOf(statements: readonly Statement[], meta: Partial<FormMeta> = {}): Document {
  const formMeta: FormMeta = {
    version: '2.0',
    title: 'Demo form',
    locale: 'en-GB',
    span,
    ...meta,
  };
  return {
    kind: 'document',
    namespaces: [],
    directives: [],
    form: {
      kind: 'form',
      name: 'demo',
      meta: formMeta,
      body: { statements, span },
      span,
    },
    span,
  };
}

function nodeAt(root: AccessibleNode, id: string): AccessibleNode {
  const found = findAccessibleNode(root, id);
  if (found === undefined) throw new Error(`no accessible node '${id}'`);
  return found;
}

function violationsFor(document: Document, options?: Parameters<typeof checkA11y>[1]): string[] {
  return checkA11y(document, options).map((violation) => violation.requirement);
}

describe('the §13.1 requirement table', () => {
  it('has at least eight entries', () => {
    expect(A11Y_REQUIREMENTS.length).toBeGreaterThanOrEqual(8);
  });

  it('gives every requirement a unique id', () => {
    expect(new Set(A11Y_REQUIREMENTS.map((requirement) => requirement.id)).size).toBe(
      A11Y_REQUIREMENTS.length,
    );
  });

  it('cites a specification section in every description', () => {
    for (const requirement of A11Y_REQUIREMENTS) {
      expect(requirement.description).toMatch(/§13/);
    }
  });

  it('names the entity kinds each requirement applies to', () => {
    for (const requirement of A11Y_REQUIREMENTS) {
      expect(requirement.appliesTo.length).toBeGreaterThan(0);
    }
  });

  it('covers every row of the §13.1 table', () => {
    const ids = A11Y_REQUIREMENTS.map((requirement) => requirement.id);
    expect(ids).toContain('A11Y-LABEL-ASSOCIATED');
    expect(ids).toContain('A11Y-ERROR-TEXT');
    expect(ids).toContain('A11Y-ERROR-SUGGESTION');
    expect(ids).toContain('A11Y-ERROR-SUMMARY');
    expect(ids).toContain('A11Y-INLINE-DESCRIBEDBY');
    expect(ids).toContain('A11Y-FOCUS-VISIBLE');
    expect(ids).toContain('A11Y-TARGET-SIZE');
    expect(ids).toContain('A11Y-NO-PLACEHOLDER-ONLY');
    expect(ids).toContain('A11Y-CHANGE-OF-CONTEXT');
  });
});

describe('the accessible tree', () => {
  it('names a labelled text field and gives it the textbox role', () => {
    const document = documentOf([
      block('field', 'email', [typeAttr(scalar('string')), attr('label', literal('Email address'))]),
    ]);
    const tree = buildAccessibleTree(document);
    const field = nodeAt(tree, 'email');
    expect(field.role).toBe('textbox');
    expect(field.name).toBe('Email address');
  });

  it('maps a boolean field to a checkbox and a numeric field to a spinbutton', () => {
    const document = documentOf([
      block('field', 'agree', [typeAttr(scalar('boolean')), attr('label', literal('I agree'))]),
      block('field', 'age', [typeAttr(scalar('integer')), attr('label', literal('Age'))]),
    ]);
    const tree = buildAccessibleTree(document);
    expect(nodeAt(tree, 'agree').role).toBe('checkbox');
    expect(nodeAt(tree, 'age').role).toBe('spinbutton');
  });

  it('exposes the form itself as a form region', () => {
    const tree = buildAccessibleTree(documentOf([]));
    expect(tree.role).toBe('form');
    expect(tree.name).toBe('Demo form');
  });

  it('gives a group a group label to use as its legend', () => {
    const document = documentOf([
      block('group', 'address', [
        attr('label', literal('Address')),
        block('field', 'city', [typeAttr(scalar('string')), attr('label', literal('City'))]),
      ]),
    ]);
    const group = nodeAt(buildAccessibleTree(document), 'address');
    expect(group.role).toBe('group');
    expect(group.groupLabel).toBe('Address');
    expect(group.children[0]?.id).toBe('address.city');
  });

  it('gives a repeat a group label and its bounds', () => {
    const document = documentOf([
      block('repeat', 'members', [
        attr('label', literal('Household member')),
        attr('min', int(1)),
        attr('max', int(12)),
      ]),
    ]);
    const repeat = nodeAt(buildAccessibleTree(document), 'members');
    expect(repeat.role).toBe('group');
    expect(repeat.groupLabel).toBe('Household member');
    expect(repeat.repeat?.min).toBe(1);
    expect(repeat.repeat?.max).toBe(12);
  });

  it('exposes a choice as a radio group carrying its options', () => {
    const document = documentOf([
      block('choice', 'status', [
        attr('label', literal('Employment status')),
        typeAttr(enumType([['employed', 'Employed'], ['other', 'Other']])),
      ]),
    ]);
    const choice = nodeAt(buildAccessibleTree(document), 'status');
    expect(choice.role).toBe('radiogroup');
    expect(choice.name).toBe('Employment status');
    expect(choice.options?.map((option) => option.value)).toEqual(['employed', 'other']);
    expect(choice.options?.[0]?.label).toBe('Employed');
  });

  it('turns a choice with more than six options into a select', () => {
    const entries: (readonly [string, string])[] = [];
    for (let index = 0; index < 7; index += 1) entries.push([`v${index}`, `Value ${index}`]);
    const document = documentOf([
      block('choice', 'many', [attr('label', literal('Many')), typeAttr(enumType(entries))]),
    ]);
    expect(nodeAt(buildAccessibleTree(document), 'many').role).toBe('combobox');
  });

  it('marks the option that matches the default as selected', () => {
    const document = documentOf([
      block('choice', 'status', [
        attr('label', literal('Status')),
        typeAttr(enumType([['a', 'A'], ['b', 'B']])),
        attr('default', literal('b')),
      ]),
    ]);
    const options = nodeAt(buildAccessibleTree(document), 'status').options ?? [];
    expect(options.find((option) => option.value === 'b')?.selected).toBe(true);
    expect(options.find((option) => option.value === 'a')?.selected).toBe(false);
  });

  it('exposes a section and a page as regions', () => {
    const document = documentOf([
      block('page', 'applicant', [
        attr('label', literal('Applicant details')),
        block('section', 'basics', [
          block('field', 'first_name', [
            typeAttr(scalar('string')),
            attr('label', literal('First name')),
          ]),
        ]),
      ]),
    ]);
    const tree = buildAccessibleTree(document);
    expect(nodeAt(tree, 'applicant').role).toBe('region');
    expect(nodeAt(tree, 'basics').role).toBe('region');
  });

  it('links a field to its hint, its help and its error through describedBy', () => {
    const document = documentOf([
      block('field', 'email', [
        typeAttr(scalar('string')),
        attr('label', literal('Email address')),
        attr('hint', literal('We only use this to reply')),
        attr('help', literal('More about email')),
      ]),
    ]);
    const errors: readonly FieldError[] = [
      { fieldId: 'email', code: 'E-VAL-01', message: 'Enter an email address' },
    ];
    const field = nodeAt(buildAccessibleTree(document, { errors }), 'email');
    expect(field.describedBy).toEqual(['email-hint', 'email-help', 'email-error']);
    expect(field.description).toBe('We only use this to reply');
  });

  it('takes the accessible name from a localised text reference', () => {
    const document = documentOf([
      textBlock({ 'form.email.label': 'Email address' }),
      block('field', 'email', [
        typeAttr(scalar('string')),
        attr('label', textRef('form.email.label')),
      ]),
    ]);
    expect(nodeAt(buildAccessibleTree(document), 'email').name).toBe('Email address');
  });

  it('falls back to the key when a translation is missing', () => {
    const document = documentOf([
      block('field', 'email', [
        typeAttr(scalar('string')),
        attr('label', textRef('form.email.missing')),
      ]),
    ]);
    expect(nodeAt(buildAccessibleTree(document), 'email').name).toBe('form.email.missing');
  });

  it('reads requiredness from the property and from a required constraint', () => {
    const document = documentOf([
      block('field', 'a', [
        typeAttr(scalar('string')),
        attr('label', literal('A')),
        attr('required', bool(true)),
      ]),
      block('field', 'b', [
        typeAttr(scalar('string')),
        attr('label', literal('B')),
        requiredConstraint(),
      ]),
      block('field', 'c', [typeAttr(scalar('string')), attr('label', literal('C'))]),
    ]);
    const tree = buildAccessibleTree(document);
    expect(nodeAt(tree, 'a').required).toBe(true);
    expect(nodeAt(tree, 'b').required).toBe(true);
    expect(nodeAt(tree, 'c').required).toBe(false);
  });

  it('treats a derived field as read-only', () => {
    const document = documentOf([
      block('field', 'total', [
        typeAttr(scalar('number')),
        attr('label', literal('Total')),
        attr('value', int(3)),
      ]),
    ]);
    expect(nodeAt(buildAccessibleTree(document), 'total').readOnly).toBe(true);
  });

  it('uses a declared id for the control', () => {
    const document = documentOf([
      block('field', 'email', [
        typeAttr(scalar('string')),
        attr('label', literal('Email address')),
        attr('id', literal('field-email')),
      ]),
    ]);
    expect(nodeAt(buildAccessibleTree(document), 'field-email').id).toBe('field-email');
  });
});

describe('checkA11y', () => {
  it('reports a field with no label', () => {
    const document = documentOf([block('field', 'email', [typeAttr(scalar('string'))])]);
    const violations = checkA11y(document);
    expect(violations.map((violation) => violation.requirement)).toContain(
      'A11Y-LABEL-ASSOCIATED',
    );
    expect(violations[0]?.severity).toBe('error');
    expect(violations[0]?.path).toBe('email');
  });

  it('reports a field whose only text is a placeholder', () => {
    const document = documentOf([
      block('field', 'email', [
        typeAttr(scalar('string')),
        attr('placeholder', literal('you@example.com')),
      ]),
    ]);
    const violations = checkA11y(document);
    expect(violations.map((violation) => violation.requirement)).toContain(
      'A11Y-NO-PLACEHOLDER-ONLY',
    );
    expect(violations.map((violation) => violation.requirement)).toContain(
      'A11Y-LABEL-ASSOCIATED',
    );
  });

  it('accepts a placeholder beside a label', () => {
    const document = documentOf([
      block('field', 'email', [
        typeAttr(scalar('string')),
        attr('label', literal('Email address')),
        attr('placeholder', literal('you@example.com')),
      ]),
    ]);
    expect(violationsFor(document)).toEqual([]);
  });

  it('reports a group without a legend', () => {
    const document = documentOf([block('group', 'address', [])]);
    expect(violationsFor(document)).toContain('A11Y-GROUP-REGION');
  });

  it('checks the fields nested inside a group', () => {
    const document = documentOf([
      block('group', 'address', [
        attr('label', literal('Address')),
        block('field', 'city', [typeAttr(scalar('string'))]),
      ]),
    ]);
    const violations = checkA11y(document);
    expect(violations.map((violation) => violation.requirement)).toContain(
      'A11Y-LABEL-ASSOCIATED',
    );
    expect(violations[0]?.path).toBe('address.city');
  });

  it('ignores a state declaration, which renders nothing', () => {
    const document = documentOf([
      block('state', 'cart', [block('field', 'total', [typeAttr(scalar('number'))])]),
    ]);
    expect(checkA11y(document)).toEqual([]);
  });

  it('warns about a conditional page', () => {
    const document = documentOf([
      block('page', 'applicant', [attr('when', bool(true)), attr('label', literal('Applicant'))]),
    ]);
    const violations = checkA11y(document);
    expect(violations.map((violation) => violation.requirement)).toContain(
      'A11Y-CHANGE-OF-CONTEXT',
    );
    expect(violations[0]?.severity).toBe('warning');
  });

  it('warns about an option without a label', () => {
    const document = documentOf([
      block('choice', 'status', [
        attr('label', literal('Status')),
        typeAttr(enumType([['a', 'A']])),
      ]),
    ]);
    expect(violationsFor(document)).not.toContain('A11Y-OPTION-LABEL');
    const bare = documentOf([
      block('field', 'status', [
        attr('label', literal('Status')),
        typeAttr({ kind: 'enum', options: [{ key: 'a', span }], span }),
      ]),
    ]);
    expect(violationsFor(bare)).toContain('A11Y-OPTION-LABEL');
  });

  it('warns about a repeat that does not expose its item count', () => {
    const document = documentOf([
      block('repeat', 'members', [attr('label', literal('Member')), attr('max', int(3))]),
    ]);
    expect(violationsFor(document, { repeatCounts: {} })).toContain('A11Y-REPEAT-COUNT');
    expect(violationsFor(document, { repeatCounts: { members: 2 } })).toEqual([]);
  });

  it('reports an error that carries no text', () => {
    const document = documentOf([
      block('field', 'email', [typeAttr(scalar('string')), attr('label', literal('Email'))]),
    ]);
    const errors: readonly FieldError[] = [
      { fieldId: 'email', code: 'E-VAL-01', message: '' },
    ];
    expect(violationsFor(document, { errors })).toContain('A11Y-ERROR-TEXT');
  });

  it('warns about an error that suggests no correction', () => {
    const document = documentOf([
      block('field', 'email', [typeAttr(scalar('string')), attr('label', literal('Email'))]),
    ]);
    const errors: readonly FieldError[] = [
      { fieldId: 'email', code: 'E-VAL-01', message: 'Invalid' },
    ];
    const violations = checkA11y(document, { errors });
    expect(violations.map((violation) => violation.requirement)).toContain(
      'A11Y-ERROR-SUGGESTION',
    );
    expect(violations[0]?.severity).toBe('warning');
  });

  it('reports a failing field the document does not declare', () => {
    const document = documentOf([
      block('field', 'email', [typeAttr(scalar('string')), attr('label', literal('Email'))]),
    ]);
    const errors: readonly FieldError[] = [
      { fieldId: 'nowhere', code: 'E-VAL-01', message: 'Enter a value' },
    ];
    expect(violationsFor(document, { errors })).toContain('A11Y-ERROR-SUMMARY');
  });

  it('links a field to its inline error', () => {
    const document = documentOf([
      block('field', 'email', [typeAttr(scalar('string')), attr('label', literal('Email'))]),
    ]);
    const errors: readonly FieldError[] = [
      { fieldId: 'email', code: 'E-VAL-01', message: 'Enter an email address' },
    ];
    expect(violationsFor(document, { errors })).not.toContain('A11Y-INLINE-DESCRIBEDBY');
  });

  it('finds nothing wrong with a conforming document', () => {
    const document = documentOf([
      block('field', 'email', [
        typeAttr(scalar('string')),
        attr('label', literal('Email address')),
        attr('hint', literal('We only use this to reply')),
      ]),
      block('group', 'address', [
        attr('label', literal('Address')),
        block('field', 'city', [typeAttr(scalar('string')), attr('label', literal('City'))]),
      ]),
    ]);
    expect(checkA11y(document)).toEqual([]);
  });
});

describe('the error summary', () => {
  const document = documentOf([
    block('field', 'alpha', [typeAttr(scalar('string')), attr('label', literal('Alpha'))]),
    block('field', 'beta', [typeAttr(scalar('string')), attr('label', literal('Beta'))]),
  ]);

  it('orders its entries in document order', () => {
    const errors: readonly FieldError[] = [
      { fieldId: 'beta', code: 'E-VAL-01', message: 'Beta is wrong' },
      { fieldId: 'alpha', code: 'E-VAL-01', message: 'Alpha is wrong' },
    ];
    const summary = buildErrorSummary(errors, { document });
    expect(summary.entries.map((entry) => entry.fieldId)).toEqual(['alpha', 'beta']);
  });

  it('names the element that takes focus', () => {
    const summary = buildErrorSummary([
      { fieldId: 'alpha', code: 'E-VAL-01', message: 'Alpha is wrong' },
    ]);
    expect(summary.focusTarget).toBe(ERROR_SUMMARY_ID);
    expect(summary.focusTarget).toBe('error-summary');
    expect(summary.live).toBe('assertive');
  });

  it('lists every failing constraint of a field', () => {
    const summary = buildErrorSummary([
      { fieldId: 'alpha', code: 'E-VAL-01', message: 'Alpha is required' },
      { fieldId: 'alpha', code: 'E-VAL-04', message: 'Alpha is too short' },
    ]);
    expect(summary.entries).toHaveLength(2);
    expect(summary.entries.map((entry) => entry.code)).toEqual(['E-VAL-01', 'E-VAL-04']);
  });

  it('carries the message and the code of each entry', () => {
    const summary = buildErrorSummary([
      { fieldId: 'alpha', code: 'E-VAL-01', message: 'Alpha is wrong' },
    ]);
    expect(summary.entries[0]?.message).toBe('Alpha is wrong');
    expect(summary.entries[0]?.code).toBe('E-VAL-01');
  });

  it('leaves warnings out unless they are asked for', () => {
    const errors: readonly FieldError[] = [
      { fieldId: 'alpha', code: 'E-VAL-01', message: 'Alpha is wrong' },
      { fieldId: 'beta', code: 'W-VAL-01', message: 'Beta is unusual', severity: 'warning' },
    ];
    expect(buildErrorSummary(errors).entries.map((entry) => entry.fieldId)).toEqual(['alpha']);
    expect(
      buildErrorSummary(errors, { includeWarnings: true }).entries.map((entry) => entry.fieldId),
    ).toEqual(['alpha', 'beta']);
  });

  it('collapses a repeated error', () => {
    const summary = buildErrorSummary([
      { fieldId: 'alpha', code: 'E-VAL-01', message: 'Alpha is wrong' },
      { fieldId: 'alpha', code: 'E-VAL-01', message: 'Alpha is wrong' },
    ]);
    expect(summary.entries).toHaveLength(1);
  });

  it('is empty when nothing failed', () => {
    const summary = buildErrorSummary([]);
    expect(summary.entries).toEqual([]);
    expect(summary.focusTarget).toBe(ERROR_SUMMARY_ID);
  });
});
