import type { BlockStatement, Expression, TypeRef } from '@formscript/ast';
import { DEFAULT_REPEAT_MAX } from '@formscript/types';
import type { RenderOption } from './intents.js';

/** The entity kinds that render (§7.1: a `state` declaration renders nothing). */
export type RenderEntityKind = 'field' | 'group' | 'repeat' | 'section' | 'choice' | 'page';

export interface RenderBound {
  readonly min?: number;
  readonly max?: number;
}

export interface RenderMember {
  readonly name: string;
  readonly type: RenderType;
}

/** The presentation view of a type reference; it keeps the labels a person reads. */
export type RenderType =
  | { readonly kind: 'any' }
  | {
      readonly kind: 'scalar';
      readonly name: 'string' | 'number' | 'integer' | 'boolean' | 'signature' | 'location';
      readonly bound?: RenderBound;
    }
  | {
      readonly kind: 'date';
      readonly name: 'date' | 'datetime' | 'duration';
      readonly format?: string;
    }
  | { readonly kind: 'enum'; readonly options: readonly RenderOption[] }
  | { readonly kind: 'file'; readonly mime: string; readonly maxSize?: number }
  | { readonly kind: 'geo'; readonly bound?: RenderBound }
  | { readonly kind: 'object'; readonly members: readonly RenderMember[] }
  | { readonly kind: 'array'; readonly element: RenderType; readonly bound?: RenderBound };

/** Where the choice set of a declaration comes from (Spec-4.25, Spec-4.26). */
export type RenderOptionsSource = 'declared' | 'enum-type';

/** Everything a renderer needs to choose a widget, resolved from the declaration alone. */
export interface RenderDeclaration {
  readonly kind: RenderEntityKind;
  /** The stable identity of the entity (§8.1 `id`). */
  readonly id: string;
  readonly name: string;
  readonly type?: RenderType;
  /** The choice set: the declared `options` or the `enum` type's own options. */
  readonly options?: readonly RenderOption[];
  readonly optionsSource?: RenderOptionsSource;
  /** The `source` named by `optionsFrom` (Spec-4.26). */
  readonly optionsFrom?: string;
  readonly required: boolean;
  readonly readOnly: boolean;
  /** `true` when the entity declares `hidden` and is therefore not rendered (Spec-8.32). */
  readonly hidden: boolean;
  /** `true` when the field declares `value` and is therefore derived (Spec-7.4). */
  readonly derived: boolean;
  /** `true` when a derived field may be overridden by the person (Spec-8.9). */
  readonly overridable: boolean;
  readonly label?: string;
  readonly hint?: string;
  readonly help?: string;
  readonly placeholder?: string;
  readonly unit?: string;
  readonly addLabel?: string;
  readonly removeLabel?: string;
  readonly format?: string;
  /** The `choice` entity's inline flag (§8.1). */
  readonly inline?: boolean;
  readonly min?: number;
  readonly max?: number;
  /** The zero-based index of the page being shown. */
  readonly index?: number;
  /** The number of pages in the form. */
  readonly total?: number;
  /** The resolved `when` gate; `false` means the entity is not rendered (Spec-8.3). */
  readonly applicable?: boolean;
}

/** The presentation-plane properties of §12.6. */
export const PRESENTATION_PROPERTIES = [
  'label',
  'hint',
  'help',
  'placeholder',
  'unit',
  'addLabel',
  'removeLabel',
  'format',
] as const;

export type PresentationProperty = (typeof PRESENTATION_PROPERTIES)[number];

/** The presentation plane of a declaration, as a person reads it (§12.6). */
export interface RenderPresentation {
  readonly label?: string;
  readonly hint?: string;
  readonly help?: string;
  readonly placeholder?: string;
  readonly unit?: string;
  readonly addLabel?: string;
  readonly removeLabel?: string;
  readonly format?: string;
}

/** Resolves a presentation expression to the text a person reads. */
export type RenderTextResolver = (expression: Expression | undefined) => string | undefined;

export interface RenderDeclarationOptions {
  /** Resolves a `t("key")` call to the text the catalogue holds for it. */
  readonly resolveText?: RenderTextResolver;
  /** The identity used when the block declares none. */
  readonly idFallback?: string;
}

/** Extracts the presentation plane; the data plane never reads these (§12.6). */
export function presentationPlane(declaration: RenderDeclaration): RenderPresentation {
  return {
    label: declaration.label,
    hint: declaration.hint,
    help: declaration.help,
    placeholder: declaration.placeholder,
    unit: declaration.unit,
    addLabel: declaration.addLabel,
    removeLabel: declaration.removeLabel,
    format: declaration.format,
  };
}

/** Converts a parsed type reference into the presentation view of a type. */
export function renderTypeFromRef(ref: TypeRef): RenderType {
  switch (ref.kind) {
    case 'any':
      return { kind: 'any' };
    case 'scalar':
      return {
        kind: 'scalar',
        name: ref.name,
        ...(ref.bound ? { bound: { ...ref.bound } } : {}),
      };
    case 'date-like':
      return { kind: 'date', name: ref.name, ...(ref.format ? { format: ref.format } : {}) };
    case 'enum':
      return {
        kind: 'enum',
        options: ref.options.map((option) => ({
          value: option.key,
          label: option.label,
          computed: false,
        })),
      };
    case 'file':
      return { kind: 'file', mime: ref.mime, ...(ref.maxSize ? { maxSize: ref.maxSize } : {}) };
    case 'geo':
      return { kind: 'geo', ...(ref.bound ? { bound: { ...ref.bound } } : {}) };
    case 'object':
      return {
        kind: 'object',
        members: ref.members.map((member) => ({
          name: member.name,
          type: renderTypeFromRef(member.type),
        })),
      };
    case 'array':
      return {
        kind: 'array',
        element: renderTypeFromRef(ref.element),
        ...(ref.bound ? { bound: { ...ref.bound } } : {}),
      };
    default:
      return { kind: 'any' };
  }
}

function literalString(expr: Expression | undefined): string | undefined {
  if (expr === undefined || expr.kind !== 'literal' || expr.literalKind !== 'string') return undefined;
  return expr.value ?? '';
}

function literalBoolean(expr: Expression | undefined): boolean | undefined {
  if (expr === undefined || expr.kind !== 'literal' || expr.literalKind !== 'boolean') return undefined;
  return expr.raw.trim().toLowerCase() === 'true';
}

function literalNumber(expr: Expression | undefined): number | undefined {
  if (expr === undefined || expr.kind !== 'literal') return undefined;
  if (expr.literalKind !== 'integer' && expr.literalKind !== 'number') return undefined;
  const parsed = Number(expr.raw);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function identifierName(expr: Expression | undefined): string | undefined {
  if (expr === undefined || expr.kind !== 'identifier') return undefined;
  return expr.name;
}

/** Reads a block into a declaration; only written-down values are resolved. */
export function renderDeclarationFromBlock(
  block: BlockStatement,
  settings?: RenderDeclarationOptions,
): RenderDeclaration | undefined {
  const kind = block.blockKind;
  if (kind === 'state') return undefined;

  const attributes = new Map<string, Expression>();
  let type: RenderType | undefined;
  let declaredOptions: readonly RenderOption[] | undefined;

  for (const statement of block.body.statements) {
    if (statement.kind === 'attribute') attributes.set(statement.name, statement.value);
    else if (statement.kind === 'type-attribute') type = renderTypeFromRef(statement.type);
    else if (statement.kind === 'options-attribute') {
      declaredOptions = statement.options.map((entry) => ({
        value: entry.key,
        label: entry.label,
        computed: entry.computed !== undefined,
      }));
    }
  }

  const enumOptions = type?.kind === 'enum' ? type.options : undefined;
  const options = declaredOptions ?? enumOptions;
  const optionsSource: RenderOptionsSource | undefined =
    declaredOptions !== undefined ? 'declared' : enumOptions !== undefined ? 'enum-type' : undefined;

  const text = (expression: Expression | undefined): string | undefined =>
    literalString(expression) ?? settings?.resolveText?.(expression);

  const label = text(attributes.get('label'));
  const id = text(attributes.get('id')) ?? settings?.idFallback ?? block.name;

  return {
    kind,
    id,
    name: block.name,
    type,
    options,
    optionsSource,
    optionsFrom: identifierName(attributes.get('optionsFrom')),
    required: literalBoolean(attributes.get('required')) ?? false,
    readOnly: literalBoolean(attributes.get('readonly')) ?? false,
    hidden: literalBoolean(attributes.get('hidden')) ?? false,
    derived: attributes.has('value'),
    overridable: literalBoolean(attributes.get('overridable')) ?? false,
    label,
    hint: text(attributes.get('hint')),
    help: text(attributes.get('help')),
    placeholder: text(attributes.get('placeholder')),
    unit: text(attributes.get('unit')),
    addLabel: text(attributes.get('addLabel')),
    removeLabel: text(attributes.get('removeLabel')),
    format: text(attributes.get('format')),
    inline: literalBoolean(attributes.get('inline')),
    min: literalNumber(attributes.get('min')),
    max:
      kind === 'repeat'
        ? (literalNumber(attributes.get('max')) ?? DEFAULT_REPEAT_MAX)
        : undefined,
  };
}
