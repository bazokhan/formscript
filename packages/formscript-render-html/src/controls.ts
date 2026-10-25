import { serializeValue } from '@formscript/engine';
import { CHOICE_SELECT_THRESHOLD } from '@formscript/a11y';
import type { RenderDeclaration, RenderIntent } from '@formscript/render';
import { attributes, escapeHtml, join } from './escape.js';

/** An option of a choice set, with the label a person reads. */
export interface ResolvedOption {
  readonly value: string;
  readonly label: string;
}

/** Everything the control renderer needs to write one control. */
export interface ControlContext {
  /** The DOM id of the control. */
  readonly id: string;
  /** The name the control posts under: the path of the field instance. */
  readonly name: string;
  /** The label the field shows. */
  readonly label: string;
  readonly intent: RenderIntent;
  readonly declaration: RenderDeclaration;
  readonly options: readonly ResolvedOption[];
  /** The value the engine holds for the field. */
  readonly value: unknown;
  /** The ids of the paragraphs that describe the control. */
  readonly describedBy: readonly string[];
  readonly required: boolean;
  readonly readOnly: boolean;
  readonly invalid: boolean;
  /** The label of the blank option of a select. */
  readonly blankLabel: string;
}

/** The markup of a control, and the way its label is attached. */
export interface RenderedControl {
  readonly html: string;
  /** `for` when the label points at the control, `legend` when the control carries it. */
  readonly labelStyle: 'for' | 'legend';
}

/** The text a control shows for the value the engine holds. */
export function displayText(value: unknown): string {
  const serialised = serializeValue(value);
  if (serialised === null || serialised === undefined) return '';
  if (typeof serialised === 'string') return serialised;
  if (typeof serialised === 'boolean') return serialised ? 'true' : 'false';
  if (typeof serialised === 'number') return String(serialised);
  return JSON.stringify(serialised);
}

/** The attributes every control carries. */
function common(ctx: ControlContext, extra: readonly (readonly [string, string | undefined])[]): string {
  const pairs: (readonly [string, string | undefined])[] = [
    ['id', ctx.id],
    ['name', ctx.name],
    ['aria-describedby', ctx.describedBy.length > 0 ? ctx.describedBy.join(' ') : undefined],
    ['aria-required', ctx.required ? 'true' : undefined],
    ['aria-invalid', ctx.invalid ? 'true' : undefined],
  ];
  if (ctx.readOnly) pairs.push(['aria-readonly', 'true']);
  return attributes([...pairs, ...extra]);
}

/** A text control; the type decides what the browser accepts. */
function textControl(ctx: ControlContext, type: string, extra: readonly (readonly [string, string | undefined])[]): string {
  const value = displayText(ctx.value);
  const pairs: (readonly [string, string | undefined])[] = [
    ...extra,
    ['value', value],
    ['readonly', ctx.readOnly ? 'readonly' : undefined],
  ];
  return `<input${attributes([['class', 'fs-input'], ...pairs])} type="${type}"${common(ctx, [])}>`;
}

function numberControl(ctx: ControlContext): string {
  const type = ctx.declaration.type;
  const bound = type !== undefined && type.kind === 'scalar' ? type.bound : undefined;
  return textControl(ctx, 'number', [
    ['step', 'any'],
    ['inputmode', 'decimal'],
    ['min', bound?.min === undefined ? undefined : String(bound.min)],
    ['max', bound?.max === undefined ? undefined : String(bound.max)],
  ]);
}

function toggleControl(ctx: ControlContext): string {
  const checked = ctx.value === true;
  // A box that is not ticked posts nothing, so a hidden answer stands in for it.
  const hidden = `<input${attributes([
    ['type', 'hidden'],
    ['name', ctx.name],
    ['value', 'false'],
  ])}>`;
  const pairs: (readonly [string, string | undefined])[] = [
    ['class', 'fs-toggle'],
    ['type', 'checkbox'],
    ['value', 'true'],
    ['checked', checked ? 'checked' : undefined],
  ];
  return `${hidden}<input${attributes(pairs)}${common(ctx, [])}>`;
}

function dateControl(ctx: ControlContext): string {
  const type = ctx.declaration.type;
  const datetime = type !== undefined && type.kind === 'date' && type.name === 'datetime';
  const text = displayText(ctx.value);
  const value = text.length === 0 ? '' : datetime ? text.slice(0, 16) : text.slice(0, 10);
  return textControl(ctx, datetime ? 'datetime-local' : 'date', [['value', value]]);
}

function fileControl(ctx: ControlContext): string {
  const intent = ctx.intent.intent === 'RenderFile' ? ctx.intent : undefined;
  return `<input${attributes([
    ['class', 'fs-input'],
    ['type', 'file'],
    ['accept', intent?.mime],
  ])}${common(ctx, [])}>`;
}

function signatureControl(ctx: ControlContext): string {
  // A server has no canvas to draw on, so the signature is typed.
  return `<input${attributes([
    ['class', 'fs-input fs-signature-text'],
    ['type', 'text'],
    ['value', displayText(ctx.value)],
    ['readonly', ctx.readOnly ? 'readonly' : undefined],
  ])}${common(ctx, [])}>`;
}

function locationControl(ctx: ControlContext): string {
  const record = ctx.value !== null && typeof ctx.value === 'object' ? (ctx.value as Record<string, unknown>) : {};
  const latitude = record['latitude'];
  const longitude = record['longitude'];
  const input = (id: string, label: string, value: unknown): string =>
    `<input${attributes([
      ['class', 'fs-input'],
      ['type', 'number'],
      ['step', 'any'],
      ['id', `${ctx.id}-${id}`],
      ['name', `${ctx.name}.${id}`],
      ['placeholder', label],
      ['value', value === null || value === undefined ? '' : displayText(value)],
      ['readonly', ctx.readOnly ? 'readonly' : undefined],
      ['aria-describedby', ctx.describedBy.length > 0 ? ctx.describedBy.join(' ') : undefined],
      ['aria-required', ctx.required ? 'true' : undefined],
      ['aria-invalid', ctx.invalid ? 'true' : undefined],
    ])}>`;
  return join([
    `<div class="fs-location"${attributes([['id', ctx.id]])}>`,
    input('latitude', 'latitude', latitude),
    input('longitude', 'longitude', longitude),
    '</div>',
  ]);
}

/** A radio group or a group of checkboxes; the legend carries the label. */
function optionGroup(ctx: ControlContext, kind: 'radio' | 'checkbox'): string {
  const chosen = Array.isArray(ctx.value) ? ctx.value.map((entry) => displayText(entry)) : [];
  const selected = kind === 'radio' ? displayText(ctx.value) : undefined;
  const options = ctx.options.map((option) => {
    const checked = kind === 'radio' ? option.value === selected : chosen.includes(option.value);
    return join([
      '<label class="fs-option">',
      `<input${attributes([
        ['class', 'fs-choice-input'],
        ['type', kind],
        ['name', ctx.name],
        ['value', option.value],
        ['checked', checked ? 'checked' : undefined],
        ['disabled', ctx.readOnly ? 'disabled' : undefined],
        ['aria-required', ctx.required ? 'true' : undefined],
        ['aria-invalid', ctx.invalid ? 'true' : undefined],
        ['aria-describedby', ctx.describedBy.length > 0 ? ctx.describedBy.join(' ') : undefined],
      ])}>`,
      ` ${escapeHtml(option.label)}`,
      '</label>',
    ]);
  });
  return join([
    `<fieldset class="fs-choice"${attributes([['id', ctx.id]])}>`,
    `<legend class="fs-label">${escapeHtml(ctx.label)}</legend>`,
    join(options),
    '</fieldset>',
  ]);
}

function selectControl(ctx: ControlContext, multiple: boolean): string {
  const chosen = Array.isArray(ctx.value) ? ctx.value.map((entry) => displayText(entry)) : [];
  const selected = multiple ? undefined : displayText(ctx.value);
  const options = ctx.options.map((option) => {
    const isSelected = multiple ? chosen.includes(option.value) : option.value === selected;
    return `<option${attributes([
      ['value', option.value],
      ['selected', isSelected ? 'selected' : undefined],
    ])}>${escapeHtml(option.label)}</option>`;
  });
  const blank = multiple
    ? ''
    : `<option${attributes([['value', ''], ['selected', selected === '' ? 'selected' : undefined]])}>${escapeHtml(ctx.blankLabel)}</option>`;
  return `<select${attributes([
    ['class', 'fs-select'],
    ['multiple', multiple ? 'multiple' : undefined],
  ])}${common(ctx, [])}>${blank}${join(options)}</select>`;
}

/** Builds the control an intent maps to (§15.2), as markup. */
export function renderControl(ctx: ControlContext): RenderedControl {
  const intent = ctx.intent;
  switch (intent.intent) {
    case 'RenderTextInput':
      return {
        html: textControl(ctx, 'text', [['placeholder', intent.placeholder]]),
        labelStyle: 'for',
      };
    case 'RenderNumberInput':
      return {
        html: numberControl(ctx),
        labelStyle: 'for',
      };
    case 'RenderToggle':
      return { html: toggleControl(ctx), labelStyle: 'for' };
    case 'RenderDate':
      return { html: dateControl(ctx), labelStyle: 'for' };
    case 'RenderChoice':
      return ctx.options.length > CHOICE_SELECT_THRESHOLD
        ? { html: selectControl(ctx, false), labelStyle: 'for' }
        : { html: optionGroup(ctx, 'radio'), labelStyle: 'legend' };
    case 'RenderMultiSelect':
      return ctx.options.length > CHOICE_SELECT_THRESHOLD
        ? { html: selectControl(ctx, true), labelStyle: 'for' }
        : { html: optionGroup(ctx, 'checkbox'), labelStyle: 'legend' };
    case 'RenderFile':
      return { html: fileControl(ctx), labelStyle: 'for' };
    case 'RenderSignature':
      return { html: signatureControl(ctx), labelStyle: 'for' };
    case 'RenderLocation':
      return { html: locationControl(ctx), labelStyle: 'for' };
    default:
      return { html: textControl(ctx, 'text', []), labelStyle: 'for' };
  }
}
