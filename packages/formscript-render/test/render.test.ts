import { describe, expect, it } from 'vitest';
import { EMPTY_SPAN } from '@formscript/ast';
import type {
  AttributeStatement,
  BlockKind,
  BlockStatement,
  EnumOption,
  Expression,
  LiteralExpression,
  OptionEntry,
  Statement,
  TypeRef,
  TypeStatement,
} from '@formscript/ast';
import {
  checkIntentCoverage,
  checkRenderObligations,
  computeRenderIntent,
  computeRenderIntents,
  errorSummaryIntent,
  messageIntent,
  PRESENTATION_PROPERTIES,
  presentationPlane,
  renderDeclarationFromBlock,
  renderSkipReason,
  renderTypeFromRef,
  RENDER_INTENT_KINDS,
  selectRenderIntent,
  type RenderDeclaration,
  type RenderIntent,
  type RenderType,
} from '../src/index.js';

const span = EMPTY_SPAN;

function literalString(value: string): LiteralExpression {
  return { kind: 'literal', literalKind: 'string', raw: JSON.stringify(value), value, span };
}

function literalBool(value: boolean): LiteralExpression {
  return { kind: 'literal', literalKind: 'boolean', raw: value ? 'true' : 'false', value: null, span };
}

function literalInt(value: number): LiteralExpression {
  return { kind: 'literal', literalKind: 'integer', raw: String(value), value: null, span };
}

function attr(name: string, value: Expression): AttributeStatement {
  return { kind: 'attribute', name, value, span };
}

function typeAttr(type: TypeRef): TypeStatement {
  return { kind: 'type-attribute', type, span };
}

function optionsAttr(entries: readonly (readonly [string, string])[]): Statement {
  const options: OptionEntry[] = entries.map(([key, label]) => ({ key, label, span }));
  return { kind: 'options-attribute', options, span };
}

function block(kind: BlockKind, name: string, statements: readonly Statement[]): BlockStatement {
  return { kind: 'block', blockKind: kind, name, body: { statements, span }, span };
}

function scalarType(name: 'string' | 'number' | 'integer' | 'boolean' | 'signature' | 'location'): TypeRef {
  return { kind: 'scalar', name, span };
}

function enumType(entries: readonly (readonly [string, string])[]): TypeRef {
  const options: EnumOption[] = entries.map(([key, label]) => ({ key, label, span }));
  return { kind: 'enum', options, span };
}

function arrayType(element: TypeRef): TypeRef {
  return { kind: 'array', element, span };
}

function fileType(mime: string, maxSize?: number): TypeRef {
  return { kind: 'file', mime, ...(maxSize !== undefined ? { maxSize } : {}), span };
}

function geoType(): TypeRef {
  return { kind: 'geo', span };
}

function dateType(name: 'date' | 'datetime' | 'duration', format?: string): TypeRef {
  return { kind: 'date-like', name, ...(format !== undefined ? { format } : {}), span };
}

function declaration(overrides: Partial<RenderDeclaration> = {}): RenderDeclaration {
  return {
    kind: 'field',
    id: 'field',
    name: 'field',
    type: { kind: 'scalar', name: 'string' },
    required: false,
    readOnly: false,
    hidden: false,
    derived: false,
    overridable: false,
    ...overrides,
  };
}

describe('§15.2 render intents', () => {
  it('declares exactly the fourteen intents of the specification (§15.2)', () => {
    expect(RENDER_INTENT_KINDS).toHaveLength(14);
    expect(new Set(RENDER_INTENT_KINDS).size).toBe(14);
    expect([...RENDER_INTENT_KINDS]).toEqual([
      'RenderTextInput',
      'RenderNumberInput',
      'RenderChoice',
      'RenderMultiSelect',
      'RenderDate',
      'RenderToggle',
      'RenderFile',
      'RenderSignature',
      'RenderLocation',
      'RenderGroup',
      'RenderRepeat',
      'RenderProgress',
      'RenderErrorSummary',
      'RenderMessage',
    ]);
  });

  it('selects RenderTextInput for a string field (§15.2)', () => {
    const intent = computeRenderIntent(declaration({ type: { kind: 'scalar', name: 'string' } }));
    expect(intent?.intent).toBe('RenderTextInput');
  });

  it('selects RenderNumberInput for a number field (§15.2)', () => {
    const intent = computeRenderIntent(declaration({ type: { kind: 'scalar', name: 'number' } }));
    expect(intent?.intent).toBe('RenderNumberInput');
  });

  it('selects RenderNumberInput for an integer field (§15.2)', () => {
    const intent = computeRenderIntent(declaration({ type: { kind: 'scalar', name: 'integer' } }));
    expect(intent?.intent).toBe('RenderNumberInput');
  });

  it('selects RenderToggle for a boolean field (§15.2)', () => {
    const intent = computeRenderIntent(declaration({ type: { kind: 'scalar', name: 'boolean' } }));
    expect(intent?.intent).toBe('RenderToggle');
  });

  it('selects RenderDate for a date field (§15.2)', () => {
    const intent = computeRenderIntent(declaration({ type: { kind: 'date', name: 'date' } }));
    expect(intent?.intent).toBe('RenderDate');
  });

  it('selects RenderDate for a datetime field (§15.2)', () => {
    const intent = computeRenderIntent(declaration({ type: { kind: 'date', name: 'datetime' } }));
    expect(intent?.intent).toBe('RenderDate');
  });

  it('selects RenderFile for a file field and carries its mime type (§15.2)', () => {
    const intent = computeRenderIntent(
      declaration({ type: { kind: 'file', mime: 'image/png', maxSize: 1024 } }),
    );
    expect(intent?.intent).toBe('RenderFile');
    expect(intent?.intent === 'RenderFile' && intent.mime).toBe('image/png');
    expect(intent?.intent === 'RenderFile' && intent.maxSize).toBe(1024);
  });

  it('selects RenderSignature for a signature field (§15.2)', () => {
    const intent = computeRenderIntent(declaration({ type: { kind: 'scalar', name: 'signature' } }));
    expect(intent?.intent).toBe('RenderSignature');
  });

  it('selects RenderLocation for a location field (§15.2)', () => {
    const intent = computeRenderIntent(declaration({ type: { kind: 'scalar', name: 'location' } }));
    expect(intent?.intent).toBe('RenderLocation');
  });

  it('selects RenderLocation for a geo field (§15.2)', () => {
    const intent = computeRenderIntent(declaration({ type: { kind: 'geo' } }));
    expect(intent?.intent).toBe('RenderLocation');
  });

  it('selects RenderChoice for an enum field (§15.2)', () => {
    const intent = computeRenderIntent(
      declaration({
        type: {
          kind: 'enum',
          options: [{ value: 'child', label: 'Child', computed: false }],
        },
      }),
    );
    expect(intent?.intent).toBe('RenderChoice');
  });

  it('selects RenderChoice for a string field that declares options (Spec-4.24, §15.2)', () => {
    const intent = computeRenderIntent(
      declaration({
        type: { kind: 'scalar', name: 'string' },
        options: [{ value: 'a', label: 'A', computed: false }],
        optionsSource: 'declared',
      }),
    );
    expect(intent?.intent).toBe('RenderChoice');
  });

  it('selects RenderMultiSelect for an array field (§15.2)', () => {
    const intent = computeRenderIntent(
      declaration({ type: { kind: 'array', element: { kind: 'scalar', name: 'string' } } }),
    );
    expect(intent?.intent).toBe('RenderMultiSelect');
  });

  it('takes the options of a multi-select from the element enum (§15.2)', () => {
    const intent = computeRenderIntent(
      declaration({
        type: {
          kind: 'array',
          element: { kind: 'enum', options: [{ value: 'a', label: 'A', computed: false }] },
        },
      }),
    );
    expect(intent?.intent === 'RenderMultiSelect' && intent.options).toEqual([
      { value: 'a', label: 'A', computed: false },
    ]);
  });

  it('selects RenderGroup for a group entity (§15.2)', () => {
    const intent = computeRenderIntent(declaration({ kind: 'group', type: undefined }));
    expect(intent?.intent).toBe('RenderGroup');
  });

  it('selects RenderRepeat for a repeat entity and carries its bounds (§15.2, §8.1)', () => {
    const intent = computeRenderIntent(
      declaration({
        kind: 'repeat',
        type: undefined,
        min: 1,
        max: 12,
        addLabel: 'Add member',
        removeLabel: 'Remove member',
      }),
    );
    expect(intent?.intent).toBe('RenderRepeat');
    expect(intent?.intent === 'RenderRepeat' && intent.max).toBe(12);
    expect(intent?.intent === 'RenderRepeat' && intent.addLabel).toBe('Add member');
  });

  it('selects RenderProgress for a page entity (§15.2)', () => {
    const intent = computeRenderIntent(declaration({ kind: 'page', type: undefined, index: 1, total: 3 }));
    expect(intent?.intent).toBe('RenderProgress');
    expect(intent?.intent === 'RenderProgress' && intent.index).toBe(1);
  });

  it('selects RenderGroup for a section, which contributes no data (§7.14, §15.2)', () => {
    const intent = computeRenderIntent(declaration({ kind: 'section', type: undefined }));
    expect(intent?.intent).toBe('RenderGroup');
  });

  it('never produces an intent outside the fourteen of §15.2', () => {
    const declarations = [
      declaration({ type: { kind: 'scalar', name: 'string' } }),
      declaration({ type: { kind: 'scalar', name: 'number' } }),
      declaration({ type: { kind: 'scalar', name: 'boolean' } }),
      declaration({ type: { kind: 'date', name: 'date' } }),
      declaration({ type: { kind: 'array', element: { kind: 'scalar', name: 'string' } } }),
      declaration({ kind: 'group', type: undefined }),
      declaration({ kind: 'repeat', type: undefined }),
      declaration({ kind: 'page', type: undefined }),
    ];
    const intents = computeRenderIntents(declarations);
    for (const intent of intents) {
      expect(RENDER_INTENT_KINDS).toContain(intent.intent);
    }
  });

  it('selects RenderTextInput for a duration field, which has no intent of its own (§15.2)', () => {
    const intent = computeRenderIntent(declaration({ type: { kind: 'date', name: 'duration' } }));
    expect(intent?.intent).toBe('RenderTextInput');
  });

  it('selects RenderTextInput for a field of type any (§15.2)', () => {
    const intent = computeRenderIntent(declaration({ type: { kind: 'any' } }));
    expect(intent?.intent).toBe('RenderTextInput');
  });

  it('selects RenderGroup for an object-typed field (§15.2)', () => {
    const intent = computeRenderIntent(declaration({ type: { kind: 'object', members: [] } }));
    expect(intent?.intent).toBe('RenderGroup');
  });
});

describe('§15.2 rules that select an intent', () => {
  it('produces no intent for a field that declares no type (Spec-7.6)', () => {
    const result = computeRenderIntent(declaration({ type: undefined }));
    expect(result).toBeUndefined();
    expect(renderSkipReason(declaration({ type: undefined }))).toBe('missing-type');
  });

  it('produces no intent when options conflict with the declared type (Spec-4.24)', () => {
    const conflicted = declaration({
      type: { kind: 'scalar', name: 'number' },
      options: [{ value: 'a', label: 'A', computed: false }],
      optionsSource: 'declared',
    });
    expect(computeRenderIntent(conflicted)).toBeUndefined();
    expect(renderSkipReason(conflicted)).toBe('options-type-conflict');
  });

  it('recognises a choice set that declares no source (Spec-4.24)', () => {
    const conflicted = declaration({
      type: { kind: 'scalar', name: 'number' },
      options: [{ value: 'a', label: 'A', computed: false }],
    });
    expect(renderSkipReason(conflicted)).toBe('options-type-conflict');
    const choice = declaration({
      type: { kind: 'scalar', name: 'string' },
      options: [{ value: 'a', label: 'A', computed: false }],
    });
    expect(computeRenderIntent(choice)?.intent).toBe('RenderChoice');
  });

  it('keeps the labels an enum type declares (Spec-4.25)', () => {
    const intent = computeRenderIntent(
      declaration({
        type: {
          kind: 'enum',
          options: [
            { value: 'child', label: 'Child', computed: false },
            { value: 'spouse', label: 'Spouse', computed: false },
          ],
        },
      }),
    );
    expect(intent?.intent === 'RenderChoice' && intent.options.map((option) => option.label)).toEqual([
      'Child',
      'Spouse',
    ]);
  });

  it('prefers a declared options list over the enum type (Spec-4.24, Spec-4.25)', () => {
    const intent = computeRenderIntent(
      declaration({
        type: { kind: 'enum', options: [{ value: 'child', label: 'Child', computed: false }] },
        options: [{ value: 'child', label: 'Declared child', computed: false }],
        optionsSource: 'declared',
      }),
    );
    expect(intent?.intent === 'RenderChoice' && intent.options[0]?.label).toBe('Declared child');
  });

  it('marks a computed option label as computed (Spec-4.25)', () => {
    const intent = computeRenderIntent(
      declaration({
        type: { kind: 'scalar', name: 'string' },
        options: [{ value: 'a', computed: true }],
        optionsSource: 'declared',
      }),
    );
    expect(intent?.intent === 'RenderChoice' && intent.options[0]?.computed).toBe(true);
  });

  it('produces no intent for an inapplicable entity (Spec-8.3)', () => {
    const hidden = declaration({ applicable: false });
    expect(computeRenderIntent(hidden)).toBeUndefined();
    expect(renderSkipReason(hidden)).toBe('inapplicable');
  });

  it('still selects the widget of an inapplicable field (Spec-8.3)', () => {
    const hidden = declaration({ applicable: false, type: { kind: 'scalar', name: 'number' } });
    expect(selectRenderIntent(hidden)?.intent).toBe('RenderNumberInput');
  });

  it('skips the inapplicable entities when a form is rendered (Spec-8.3)', () => {
    const intents = computeRenderIntents([
      declaration({ id: 'a', name: 'a' }),
      declaration({ id: 'b', name: 'b', applicable: false }),
    ]);
    expect(intents.map((intent) => intent.id)).toEqual(['a']);
  });

  it('marks a derived field as not editable (Spec-7.4)', () => {
    const intent = computeRenderIntent(declaration({ derived: true }));
    expect(intent?.editable).toBe(false);
  });

  it('marks an overridable derived field as editable (Spec-8.9)', () => {
    const intent = computeRenderIntent(declaration({ derived: true, overridable: true }));
    expect(intent?.editable).toBe(true);
  });

  it('marks a readonly field as not editable (§8.1)', () => {
    const intent = computeRenderIntent(declaration({ readOnly: true }));
    expect(intent?.readOnly).toBe(true);
    expect(intent?.editable).toBe(false);
  });

  it('carries the requiredness of the field (§8.11)', () => {
    const intent = computeRenderIntent(declaration({ required: true }));
    expect(intent?.required).toBe(true);
  });

  it('carries the label, hint and help of the field (§13.3)', () => {
    const intent = computeRenderIntent(
      declaration({ label: 'Email address', hint: 'Work address', help: 'Longer help' }),
    );
    expect(intent?.label).toBe('Email address');
    expect(intent?.hint).toBe('Work address');
    expect(intent?.help).toBe('Longer help');
  });

  it('carries the placeholder and unit of a numeric field (§8.1)', () => {
    const intent = computeRenderIntent(
      declaration({
        type: { kind: 'scalar', name: 'number' },
        placeholder: '0',
        unit: 'kg',
        format: '0.00',
      }),
    );
    expect(intent?.intent === 'RenderNumberInput' && intent.unit).toBe('kg');
    expect(intent?.intent === 'RenderNumberInput' && intent.placeholder).toBe('0');
    expect(intent?.intent === 'RenderNumberInput' && intent.format).toBe('0.00');
  });

  it('carries the source a choice set comes from (Spec-4.26)', () => {
    const intent = computeRenderIntent(
      declaration({
        type: { kind: 'scalar', name: 'string' },
        optionsFrom: 'countries',
      }),
    );
    expect(intent?.intent).toBe('RenderChoice');
    expect(intent?.intent === 'RenderChoice' && intent.optionsFrom).toBe('countries');
  });
});

describe('§12.6 the two planes', () => {
  it('lists the presentation-plane properties (§12.6)', () => {
    expect([...PRESENTATION_PROPERTIES]).toEqual([
      'label',
      'hint',
      'help',
      'placeholder',
      'unit',
      'addLabel',
      'removeLabel',
      'format',
    ]);
  });

  it('separates the presentation plane from the declaration (§12.6)', () => {
    const plane = presentationPlane(
      declaration({ label: 'Name', hint: 'Hint', help: 'Help', placeholder: 'Type', unit: 'kg' }),
    );
    expect(plane.label).toBe('Name');
    expect(plane.placeholder).toBe('Type');
    expect(Object.keys(plane)).not.toContain('required');
    expect(Object.keys(plane)).not.toContain('readOnly');
  });

  it('does not let the value expression change the intent (Spec-12.9)', () => {
    const first = renderDeclarationFromBlock(
      block('field', 'total', [typeAttr(scalarType('number')), attr('value', literalInt(1))]),
    );
    const second = renderDeclarationFromBlock(
      block('field', 'total', [typeAttr(scalarType('number')), attr('value', literalInt(2))]),
    );
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(computeRenderIntent(first!)).toEqual(computeRenderIntent(second!));
  });
});

describe('§15.3 renderer obligations', () => {
  const labelled: RenderIntent = {
    intent: 'RenderTextInput',
    id: 'email',
    name: 'email',
    label: 'Email address',
    required: false,
    readOnly: false,
    editable: true,
  };

  it('reports a control with no label (Spec-15.4, §13.3)', () => {
    const obligations = checkRenderObligations([{ ...labelled, label: undefined }]);
    expect(obligations).toHaveLength(1);
    expect(obligations[0]?.id).toBe('RENDER-LABEL-PRESENT');
    expect(obligations[0]?.severity).toBe('error');
  });

  it('reports a placeholder used as the only user-facing text (Spec-13.2)', () => {
    const obligations = checkRenderObligations([
      { ...labelled, label: undefined, placeholder: 'you@example.com' },
    ]);
    expect(obligations).toHaveLength(1);
    expect(obligations[0]?.id).toBe('RENDER-PLACEHOLDER-NOT-SOLE');
  });

  it('reports an intent with no stable identity (Spec-15.4)', () => {
    const obligations = checkRenderObligations([{ ...labelled, id: '' }]);
    expect(obligations.map((obligation) => obligation.id)).toContain('RENDER-IDENTITY-STABLE');
  });

  it('reports nothing for a labelled, identified control (Spec-15.4)', () => {
    expect(checkRenderObligations([labelled])).toEqual([]);
  });

  it('reports an unmapped intent as a warning (Spec-15.2)', () => {
    const obligations = checkIntentCoverage([labelled], ['RenderToggle']);
    expect(obligations).toHaveLength(1);
    expect(obligations[0]?.id).toBe('RENDER-INTENT-UNMAPPED');
    expect(obligations[0]?.severity).toBe('warning');
  });

  it('reports nothing when every intent is mapped (Spec-15.2)', () => {
    expect(checkIntentCoverage([labelled], ['RenderTextInput'])).toEqual([]);
  });
});

describe('§13.4 the error summary and inline messages', () => {
  it('builds the error summary intent with every failing field (§13.4)', () => {
    const intent = errorSummaryIntent(
      [
        { id: 'email', code: 'E-VAL-01', message: 'Enter an email address' },
        { id: 'name', code: 'E-VAL-01', message: 'Enter your name' },
      ],
      { id: 'error-summary' },
    );
    expect(intent.intent).toBe('RenderErrorSummary');
    expect(intent.errors).toHaveLength(2);
    expect(intent.errors[0]?.id).toBe('email');
  });

  it('builds the inline message intent (§15.2)', () => {
    const intent = messageIntent('Saved', { id: 'saved', level: 'info' });
    expect(intent.intent).toBe('RenderMessage');
    expect(intent.message).toBe('Saved');
    expect(intent.level).toBe('info');
  });
});

describe('declaration reading', () => {
  it('reads the properties a declaration writes down (§8.1)', () => {
    const declaration = renderDeclarationFromBlock(
      block('field', 'email', [
        typeAttr(scalarType('string')),
        attr('label', literalString('Email address')),
        attr('required', literalBool(true)),
        attr('readonly', literalBool(true)),
        attr('placeholder', literalString('you@example.com')),
        attr('unit', literalString('kg')),
      ]),
    );
    expect(declaration?.label).toBe('Email address');
    expect(declaration?.required).toBe(true);
    expect(declaration?.readOnly).toBe(true);
    expect(declaration?.placeholder).toBe('you@example.com');
    expect(declaration?.unit).toBe('kg');
  });

  it('leaves a computed label to the host, because it needs a locale (§12.1, Spec-12.9)', () => {
    const declaration = renderDeclarationFromBlock(
      block('field', 'email', [
        typeAttr(scalarType('string')),
        {
          kind: 'attribute',
          name: 'label',
          value: {
            kind: 'call',
            callee: { kind: 'identifier', name: 't', span },
            args: [literalString('form.email.label')],
            span,
          },
          span,
        },
      ]),
    );
    expect(declaration?.label).toBeUndefined();
  });

  it('marks a field with a value expression as derived (Spec-7.4)', () => {
    const declaration = renderDeclarationFromBlock(
      block('field', 'total', [typeAttr(scalarType('number')), attr('value', literalInt(1))]),
    );
    expect(declaration?.derived).toBe(true);
  });

  it('reads the options of a field (Spec-4.25)', () => {
    const declaration = renderDeclarationFromBlock(
      block('field', 'status', [
        typeAttr(scalarType('string')),
        optionsAttr([
          ['a', 'A'],
          ['b', 'B'],
        ]),
      ]),
    );
    expect(declaration?.options).toHaveLength(2);
    expect(declaration?.optionsSource).toBe('declared');
  });

  it('takes the options of an enum type when none are declared (Spec-4.25)', () => {
    const declaration = renderDeclarationFromBlock(
      block('field', 'status', [
        typeAttr(
          enumType([
            ['a', 'A'],
            ['b', 'B'],
          ]),
        ),
      ]),
    );
    expect(declaration?.optionsSource).toBe('enum-type');
    expect(declaration?.options?.[0]?.label).toBe('A');
  });

  it('reads optionsFrom as the name of a source (Spec-4.26)', () => {
    const declaration = renderDeclarationFromBlock(
      block('field', 'country', [
        typeAttr(scalarType('string')),
        attr('optionsFrom', { kind: 'identifier', name: 'countries', span }),
      ]),
    );
    expect(declaration?.optionsFrom).toBe('countries');
  });

  it('renders nothing for a state declaration (Spec-7.1)', () => {
    expect(renderDeclarationFromBlock(block('state', 'draft', []))).toBeUndefined();
  });

  it('converts a type reference into its presentation view (§4.4)', () => {
    const type: RenderType = renderTypeFromRef(
      arrayType(enumType([['a', 'A']])),
    );
    expect(type.kind).toBe('array');
    expect(type.kind === 'array' && type.element.kind).toBe('enum');
  });

  it('keeps the bound of a scalar type (§5.6)', () => {
    const type = renderTypeFromRef({
      kind: 'scalar',
      name: 'number',
      bound: { min: 0, max: 100, span },
      span,
    });
    expect(type.kind === 'scalar' && type.bound?.max).toBe(100);
  });

  it('keeps the format of a date type (§8.1)', () => {
    const type = renderTypeFromRef(dateType('date', 'YYYY-MM-DD'));
    expect(type.kind === 'date' && type.format).toBe('YYYY-MM-DD');
  });

  it('keeps the mime type of a file type (§4.4)', () => {
    const type = renderTypeFromRef(fileType('application/pdf', 2048));
    expect(type.kind === 'file' && type.mime).toBe('application/pdf');
  });

  it('keeps the bound of a geo type (§4.4)', () => {
    const type = renderTypeFromRef(geoType());
    expect(type.kind).toBe('geo');
  });
});
