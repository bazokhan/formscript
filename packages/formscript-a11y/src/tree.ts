import type { Document } from '@formscript/ast';
import { DEFAULT_REPEAT_MAX } from '@formscript/types';
import {
  buildCatalogue,
  collectEntities,
  isRenderable,
  readOptions,
  resolveBoolean,
  resolveNumber,
  resolveText,
  type Entity,
  type OptionSpec,
  type TextCatalogue,
} from './entities.js';
import type { FieldError } from './summary.js';

export type AccessibleRole =
  | 'form'
  | 'group'
  | 'radiogroup'
  | 'region'
  | 'textbox'
  | 'checkbox'
  | 'combobox'
  | 'spinbutton'
  | 'button';

export interface AccessibleOption {
  readonly value: string;
  readonly label: string;
  readonly selected: boolean;
}

export interface RepeatInfo {
  readonly min?: number;
  readonly max?: number;
  readonly itemCount?: number;
  readonly addLabel?: string;
  readonly removeLabel?: string;
}

export interface AccessibleNode {
  readonly id: string;
  readonly role: AccessibleRole;
  readonly name: string;
  readonly description?: string;
  readonly required: boolean;
  readonly readOnly: boolean;
  readonly describedBy: readonly string[];
  readonly children: readonly AccessibleNode[];
  readonly groupLabel?: string;
  readonly options?: readonly AccessibleOption[];
  readonly path?: string;
  readonly conditional?: boolean;
  readonly repeat?: RepeatInfo;
}

export interface AccessibleTreeOptions {
  readonly locale?: string;
  readonly errors?: readonly FieldError[];
  readonly repeatCounts?: Readonly<Record<string, number>>;
}

/** A `choice` becomes a select once its option set passes this size (§7.12). */
export const CHOICE_SELECT_THRESHOLD = 6;

interface BuildContext {
  readonly locale: string;
  readonly catalogue: TextCatalogue;
  readonly errorsByField: ReadonlyMap<string, readonly FieldError[]>;
  readonly repeatCounts: Readonly<Record<string, number>>;
}

function groupErrors(errors: readonly FieldError[]): Map<string, readonly FieldError[]> {
  const grouped = new Map<string, FieldError[]>();
  for (const error of errors) {
    const bucket = grouped.get(error.fieldId);
    if (bucket === undefined) grouped.set(error.fieldId, [error]);
    else bucket.push(error);
  }
  return grouped;
}

function choiceRole(options: readonly OptionSpec[]): AccessibleRole {
  return options.length > CHOICE_SELECT_THRESHOLD ? 'combobox' : 'radiogroup';
}

function fieldRole(entity: Entity, options: readonly OptionSpec[]): AccessibleRole {
  const type = entity.type;
  if (type === undefined) return 'textbox';
  switch (type.kind) {
    case 'any':
      return 'group';
    case 'scalar':
      if (type.name === 'boolean') return 'checkbox';
      if (type.name === 'number' || type.name === 'integer') return 'spinbutton';
      if (type.name === 'signature') return 'button';
      if (type.name === 'location') return 'group';
      if (type.name === 'string') return options.length > 0 ? 'combobox' : 'textbox';
      return 'textbox';
    case 'date-like':
      return 'textbox';
    case 'enum':
      return choiceRole(options);
    case 'file':
      return 'button';
    case 'geo':
      return 'group';
    case 'object':
      return 'group';
    case 'array':
      return 'group';
  }
}

function roleFor(entity: Entity, options: readonly OptionSpec[], ctx: BuildContext): AccessibleRole {
  const render = resolveText(entity.attributes.get('render'), ctx.catalogue, ctx.locale)
    ?.trim()
    .toLowerCase();
  if (render === 'textarea' || render === 'text') return 'textbox';
  if (render === 'checkbox') return 'checkbox';
  if (render === 'radio') return 'radiogroup';
  if (render === 'select' || render === 'combobox') return 'combobox';
  if (render === 'number') return 'spinbutton';
  switch (entity.kind) {
    case 'choice':
      return choiceRole(options);
    case 'group':
    case 'repeat':
      return 'group';
    case 'section':
    case 'page':
      return 'region';
    case 'state':
      return 'group';
    case 'field':
      return fieldRole(entity, options);
  }
}

function computeRequired(entity: Entity): boolean {
  const attribute = entity.attributes.get('required');
  if (attribute !== undefined) return resolveBoolean(attribute) ?? true;
  return entity.validations.some(
    (validation) =>
      validation.constraint.kind === 'required' || validation.constraint.kind === 'accepted',
  );
}

function computeReadOnly(entity: Entity): boolean {
  const attribute = entity.attributes.get('readonly');
  if (attribute !== undefined) return resolveBoolean(attribute) ?? true;
  if (entity.attributes.has('value')) {
    return resolveBoolean(entity.attributes.get('overridable')) !== true;
  }
  return false;
}

function buildOptions(
  entity: Entity,
  specs: readonly OptionSpec[],
  ctx: BuildContext,
): readonly AccessibleOption[] | undefined {
  if (specs.length === 0) return undefined;
  const selected = resolveText(entity.attributes.get('default'), ctx.catalogue, ctx.locale);
  return specs.map((spec) => ({
    value: spec.value,
    label: spec.label ?? spec.value,
    selected: selected === spec.value,
  }));
}

function buildRepeat(entity: Entity, ctx: BuildContext): RepeatInfo | undefined {
  if (entity.kind !== 'repeat') return undefined;
  return {
    min: resolveNumber(entity.attributes.get('min')),
    max: resolveNumber(entity.attributes.get('max')) ?? DEFAULT_REPEAT_MAX,
    itemCount: ctx.repeatCounts[entity.path],
    addLabel: resolveText(entity.attributes.get('addLabel'), ctx.catalogue, ctx.locale),
    removeLabel: resolveText(entity.attributes.get('removeLabel'), ctx.catalogue, ctx.locale),
  };
}

function buildNode(entity: Entity, ctx: BuildContext): AccessibleNode {
  const label = resolveText(entity.attributes.get('label'), ctx.catalogue, ctx.locale);
  const hint = resolveText(entity.attributes.get('hint'), ctx.catalogue, ctx.locale);
  const help = resolveText(entity.attributes.get('help'), ctx.catalogue, ctx.locale);
  const id = resolveText(entity.attributes.get('id'), ctx.catalogue, ctx.locale) ?? entity.path;
  const options = readOptions(entity);
  const errors = ctx.errorsByField.get(id) ?? ctx.errorsByField.get(entity.path);
  const describedBy: string[] = [];
  if (entity.attributes.has('hint')) describedBy.push(`${id}-hint`);
  if (entity.attributes.has('help')) describedBy.push(`${id}-help`);
  if (errors !== undefined) describedBy.push(`${id}-error`);
  const labelled = entity.kind === 'group' || entity.kind === 'repeat' || entity.kind === 'choice';
  return {
    id,
    role: roleFor(entity, options, ctx),
    name: label ?? '',
    description: hint ?? help,
    required: computeRequired(entity),
    readOnly: computeReadOnly(entity),
    describedBy,
    children: entity.children.filter(isRenderable).map((child) => buildNode(child, ctx)),
    groupLabel: labelled ? label : undefined,
    options: buildOptions(entity, options, ctx),
    path: entity.path,
    conditional: entity.attributes.has('when'),
    repeat: buildRepeat(entity, ctx),
  };
}

/** The accessibility tree of a document, with the `aria-describedby` wiring of each control. */
export function buildAccessibleTree(
  document: Document,
  options?: AccessibleTreeOptions,
): AccessibleNode {
  const locale = options?.locale ?? document.form.meta.locale ?? 'default';
  const ctx: BuildContext = {
    locale,
    catalogue: buildCatalogue(document),
    errorsByField: groupErrors(options?.errors ?? []),
    repeatCounts: options?.repeatCounts ?? {},
  };
  const entities = collectEntities(document).filter(isRenderable);
  return {
    id: document.form.name,
    role: 'form',
    name: document.form.meta.title ?? document.form.name,
    required: false,
    readOnly: false,
    describedBy: [],
    children: entities.map((entity) => buildNode(entity, ctx)),
  };
}

export function findAccessibleNode(root: AccessibleNode, id: string): AccessibleNode | undefined {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findAccessibleNode(child, id);
    if (found !== undefined) return found;
  }
  return undefined;
}
