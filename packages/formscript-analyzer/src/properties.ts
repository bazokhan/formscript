export type EntityKind =
  | 'form'
  | 'field'
  | 'group'
  | 'repeat'
  | 'choice'
  | 'section'
  | 'state'
  | 'page'
  | 'action'
  | 'source';

export interface PropertyDefinition {
  readonly name: string;
  readonly required: boolean;
}

const COMMON: readonly PropertyDefinition[] = [
  { name: 'label', required: false },
  { name: 'hint', required: false },
  { name: 'help', required: false },
  { name: 'when', required: false },
  { name: 'id', required: false },
  { name: 'hidden', required: false },
];

const FIELD: readonly PropertyDefinition[] = [
  { name: 'type', required: true },
  { name: 'default', required: false },
  { name: 'value', required: false },
  { name: 'overridable', required: false },
  { name: 'required', required: false },
  { name: 'readonly', required: false },
  { name: 'placeholder', required: false },
  { name: 'autocomplete', required: false },
  { name: 'format', required: false },
  { name: 'unit', required: false },
  { name: 'options', required: false },
  { name: 'optionsFrom', required: false },
  { name: 'validateOn', required: false },
  { name: 'render', required: false },
  { name: 'span', required: false },
  { name: 'order', required: false },
];

const GROUP: readonly PropertyDefinition[] = [];
const REPEAT: readonly PropertyDefinition[] = [
  { name: 'min', required: false },
  { name: 'max', required: false },
  { name: 'addLabel', required: false },
  { name: 'removeLabel', required: false },
  { name: 'key', required: false },
];
const CHOICE: readonly PropertyDefinition[] = [
  { name: 'type', required: true },
  { name: 'default', required: false },
  { name: 'inline', required: false },
  { name: 'render', required: false },
  { name: 'readonly', required: false },
];
const SECTION: readonly PropertyDefinition[] = [{ name: 'columns', required: false }];
const STATE: readonly PropertyDefinition[] = [];
const PAGE: readonly PropertyDefinition[] = [{ name: 'columns', required: false }];
const ACTION: readonly PropertyDefinition[] = [
  { name: 'method', required: false },
  { name: 'url', required: true },
  { name: 'when', required: false },
  { name: 'body', required: false },
  { name: 'timeout', required: false },
  { name: 'retry', required: false },
  { name: 'conflict', required: false },
];
const SOURCE: readonly PropertyDefinition[] = [
  { name: 'method', required: false },
  { name: 'url', required: true },
  { name: 'when', required: false },
  { name: 'params', required: false },
  { name: 'timeout', required: false },
  { name: 'cache', required: false },
  { name: 'type', required: false },
];
const FORM: readonly PropertyDefinition[] = [
  { name: 'title', required: false },
  { name: 'locale', required: false },
  { name: 'version', required: false },
  { name: 'profile', required: false },
  { name: 'strict', required: false },
];

const BY_KIND: Readonly<Record<EntityKind, readonly PropertyDefinition[]>> = {
  form: FORM,
  field: FIELD,
  group: GROUP,
  repeat: REPEAT,
  choice: CHOICE,
  section: SECTION,
  state: STATE,
  page: PAGE,
  action: ACTION,
  source: SOURCE,
};

/** Every property name the language defines, for the unknown-property check. */
export const ALL_PROPERTY_NAMES: readonly string[] = [
  ...new Set([
    ...COMMON,
    ...FIELD,
    ...GROUP,
    ...REPEAT,
    ...CHOICE,
    ...SECTION,
    ...STATE,
    ...PAGE,
    ...ACTION,
    ...SOURCE,
    ...FORM,
  ].map((property) => property.name)),
].sort();

export function propertiesFor(kind: EntityKind): readonly PropertyDefinition[] {
  return [...COMMON, ...BY_KIND[kind]];
}

export function isPropertyKnown(kind: EntityKind, name: string): boolean {
  return propertiesFor(kind).some((property) => property.name === name);
}

export function requiredPropertiesFor(kind: EntityKind): readonly string[] {
  return propertiesFor(kind)
    .filter((property) => property.required)
    .map((property) => property.name);
}
