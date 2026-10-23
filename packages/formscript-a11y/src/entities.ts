import type {
  Document,
  EnumOption,
  Expression,
  OptionEntry,
  Statement,
  TypeRef,
  Validation,
} from '@formscript/ast';

export type EntityKind = 'field' | 'group' | 'repeat' | 'section' | 'choice' | 'state' | 'page';

export interface Entity {
  readonly kind: EntityKind;
  readonly name: string;
  readonly path: string;
  readonly attributes: ReadonlyMap<string, Expression>;
  readonly type?: TypeRef;
  readonly options?: readonly OptionEntry[];
  readonly validations: readonly Validation[];
  readonly children: readonly Entity[];
}

export interface OptionSpec {
  readonly value: string;
  readonly label?: string;
  readonly computed: boolean;
}

export interface TextCatalogue {
  readonly entries: ReadonlyMap<string, string | Readonly<Record<string, string>>>;
}

/** `group`, `repeat` and `choice` introduce a data level; `section` and `page` do not (§7.14). */
const DATA_BEARING: ReadonlySet<EntityKind> = new Set<EntityKind>(['group', 'repeat', 'choice']);

export function isDataBearing(kind: EntityKind): boolean {
  return DATA_BEARING.has(kind);
}

/** A `state` declaration is not an entity and renders nothing (§7.1). */
export function isRenderable(entity: Entity): boolean {
  return entity.kind !== 'state';
}

function readEntities(statements: readonly Statement[], prefix: string): Entity[] {
  const entities: Entity[] = [];
  for (const statement of statements) {
    if (statement.kind !== 'block') continue;
    const attributes = new Map<string, Expression>();
    let type: TypeRef | undefined;
    let options: readonly OptionEntry[] | undefined;
    const validations: Validation[] = [];
    for (const inner of statement.body.statements) {
      if (inner.kind === 'attribute') attributes.set(inner.name, inner.value);
      else if (inner.kind === 'type-attribute') type = inner.type;
      else if (inner.kind === 'options-attribute') options = inner.options;
      else if (inner.kind === 'validate') validations.push(...inner.validations);
    }
    const path = prefix === '' ? statement.name : `${prefix}.${statement.name}`;
    const childPrefix = isDataBearing(statement.blockKind) ? path : prefix;
    entities.push({
      kind: statement.blockKind,
      name: statement.name,
      path,
      attributes,
      type,
      options,
      validations,
      children: readEntities(statement.body.statements, childPrefix),
    });
  }
  return entities;
}

/** The entities of the form body; namespace bodies belong to other documents (§4.4). */
export function collectEntities(document: Document): Entity[] {
  return readEntities(document.form.body.statements, '');
}

export function flattenEntities(entities: readonly Entity[]): Entity[] {
  const flat: Entity[] = [];
  const visit = (list: readonly Entity[]): void => {
    for (const entity of list) {
      flat.push(entity);
      visit(entity.children);
    }
  };
  visit(entities);
  return flat;
}

/** Every entity that renders, in document order; a `state` subtree renders nothing (§7.1). */
export function flattenRenderable(entities: readonly Entity[]): Entity[] {
  const flat: Entity[] = [];
  const visit = (list: readonly Entity[]): void => {
    for (const entity of list) {
      if (!isRenderable(entity)) continue;
      flat.push(entity);
      visit(entity.children);
    }
  };
  visit(entities);
  return flat;
}

export function buildCatalogue(document: Document): TextCatalogue {
  const entries = new Map<string, string | Readonly<Record<string, string>>>();
  const visit = (statements: readonly Statement[]): void => {
    for (const statement of statements) {
      if (statement.kind === 'text') {
        for (const entry of statement.entries) entries.set(entry.key, entry.value);
      } else if (statement.kind === 'block') {
        visit(statement.body.statements);
      }
    }
  };
  visit(document.form.body.statements);
  for (const namespace of document.namespaces) visit(namespace.body.statements);
  return { entries };
}

/** Locale fallback chain of §12.4: exact locale, language only, `default`. */
export function resolveCatalogueValue(
  value: string | Readonly<Record<string, string>> | undefined,
  locale: string,
): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string') return value;
  const language = locale.split('-')[0] ?? locale;
  return value[locale] ?? value[language] ?? value['default'];
}

/** `undefined` means the text is not statically resolvable; `''` means it resolves to nothing. */
export function resolveText(
  expr: Expression | undefined,
  catalogue: TextCatalogue,
  locale: string,
): string | undefined {
  if (expr === undefined) return undefined;
  if (expr.kind === 'literal') {
    return expr.literalKind === 'string' ? (expr.value ?? '') : undefined;
  }
  if (expr.kind === 'call' && expr.callee.kind === 'identifier' && expr.callee.name === 't') {
    const key = expr.args[0];
    if (key === undefined || key.kind !== 'literal' || key.literalKind !== 'string') return undefined;
    const name = key.value ?? '';
    return resolveCatalogueValue(catalogue.entries.get(name), locale) ?? name;
  }
  return undefined;
}

export function resolveBoolean(expr: Expression | undefined): boolean | undefined {
  if (expr === undefined) return undefined;
  if (expr.kind !== 'literal' || expr.literalKind !== 'boolean') return undefined;
  return expr.raw.trim().toLowerCase() === 'true';
}

export function resolveNumber(expr: Expression | undefined): number | undefined {
  if (expr === undefined) return undefined;
  if (expr.kind !== 'literal') return undefined;
  if (expr.literalKind !== 'integer' && expr.literalKind !== 'number') return undefined;
  const parsed = Number(expr.raw);
  return Number.isNaN(parsed) ? undefined : parsed;
}

export function readOptions(entity: Entity): readonly OptionSpec[] {
  if (entity.options !== undefined) {
    return entity.options.map((entry) => ({
      value: entry.key,
      label: entry.label,
      computed: entry.computed !== undefined,
    }));
  }
  const type = entity.type;
  if (type !== undefined && type.kind === 'enum') {
    return type.options.map((option: EnumOption) => ({
      value: option.key,
      label: option.label,
      computed: false,
    }));
  }
  return [];
}
