import type { Block, Document, Expression, SourceSpan } from '@formscript/ast';
import { buildScopes, isDataBearing, type Declaration, type Scope } from '@formscript/scope';
import { typeRefToDescriptor, type TypeDescriptor } from '@formscript/types';
import {
  collectConstraints,
  validateOnOf,
  type ConstraintSpec,
  type ValidateOn,
} from '@formscript/validation';

export type EntityKind = 'field' | 'choice' | 'group' | 'repeat' | 'section' | 'page';

export interface ComputedOption {
  readonly key: string;
  readonly expression: Expression;
}

export interface FieldModel {
  readonly path: readonly string[];
  readonly key: string;
  readonly name: string;
  readonly kind: EntityKind;
  readonly type: TypeDescriptor | null;
  readonly constraints: readonly ConstraintSpec[];
  readonly when: Expression | null;
  readonly valueExpression: Expression | null;
  readonly defaultExpression: Expression | null;
  readonly overridable: boolean;
  readonly readonlyExpression: Expression | null;
  readonly computedOptions: readonly ComputedOption[];
  readonly validateOn: ValidateOn;
  readonly span: SourceSpan;
  /** The order in which the entity appears in the document (Spec-9.9). */
  readonly order: number;
  readonly parent: FieldModel | null;
  readonly children: readonly FieldModel[];
  /** The path of the innermost enclosing repeat, or `null`. */
  readonly repeatPath: readonly string[] | null;
  /** The scope the entity's body is written in (Spec-6.20). */
  readonly scope: Scope;
  /** The declaration of the entity, when the scope tree has one. */
  readonly declaration: Declaration | null;
}

export interface RelationEquationModel {
  readonly path: readonly string[];
  readonly value: Expression;
}

export interface RelationModel {
  readonly name: string;
  readonly hold: readonly string[];
  readonly equations: readonly RelationEquationModel[];
  /** The member paths, in document order. */
  readonly members: readonly (readonly string[])[];
}

export interface OutputEntryModel {
  readonly path: readonly string[];
  readonly type: TypeDescriptor;
}

export interface EffectModel {
  readonly kind: 'navigate' | 'notify' | 'focus' | 'reset';
  readonly expression: Expression;
}

export interface FormModel {
  readonly document: Document;
  readonly name: string;
  readonly version: string;
  readonly profile: string;
  readonly strict: boolean;
  /** Every entity, in document order. */
  readonly entities: readonly FieldModel[];
  readonly byKey: ReadonlyMap<string, FieldModel>;
  readonly relations: readonly RelationModel[];
  readonly output: readonly OutputEntryModel[];
  readonly effects: readonly EffectModel[];
  readonly rootScope: Scope;
}

export function attributeExpression(block: Block, name: string): Expression | null {
  for (const statement of block.statements) {
    if (statement.kind === 'attribute' && statement.name === name) return statement.value;
  }
  return null;
}

export function literalBoolean(expression: Expression | null): boolean | null {
  if (!expression || expression.kind !== 'literal' || expression.literalKind !== 'boolean') return null;
  return expression.raw === 'true';
}

function literalString(expression: Expression | null): string | null {
  if (!expression || expression.kind !== 'literal' || expression.literalKind !== 'string') return null;
  return expression.value ?? '';
}

function pathKey(path: readonly string[]): string {
  return path.join('.');
}

export function buildFormModel(document: Document): FormModel {
  const scopeResult = buildScopes(document);
  const declarations = new Map<string, Declaration>();
  for (const declaration of scopeResult.declarations) {
    declarations.set(pathKey(declaration.path), declaration);
  }

  const entities: FieldModel[] = [];
  const relations: RelationModel[] = [];
  let order = 0;

  const visit = (
    block: Block,
    prefix: readonly string[],
    hierarchy: readonly string[],
    parent: FieldModel | null,
    repeatPath: readonly string[] | null,
  ): void => {
    for (const statement of block.statements) {
      if (statement.kind === 'block') {
        const kind = statement.blockKind === 'state' ? 'group' : (statement.blockKind as EntityKind);
        // Spec-7.14: a section and a page introduce no data level.
        const dataBearing = isDataBearing(kind);
        const path = dataBearing ? [...prefix, statement.name] : prefix;
        const key = dataBearing ? pathKey(path) : `#${pathKey([...hierarchy, statement.name])}`;
        const declaration = declarations.get(key) ?? null;
        const scope = declaration ? (declaration.scope.parent ?? scopeResult.root) : scopeResult.root;

        const computedOptions: ComputedOption[] = [];
        for (const inner of statement.body.statements) {
          if (inner.kind !== 'options-attribute') continue;
          for (const option of inner.options) {
            if (option.computed) computedOptions.push({ key: option.key, expression: option.computed });
          }
        }

        const model: FieldModel = {
          path,
          key,
          name: statement.name,
          kind,
          type: declaration?.type ?? null,
          constraints: collectConstraints(statement.body),
          when: attributeExpression(statement.body, 'when'),
          valueExpression: attributeExpression(statement.body, 'value'),
          defaultExpression: attributeExpression(statement.body, 'default'),
          overridable: literalBoolean(attributeExpression(statement.body, 'overridable')) === true,
          readonlyExpression: attributeExpression(statement.body, 'readonly'),
          computedOptions,
          validateOn: validateOnOf(statement.body),
          span: statement.span,
          order,
          parent,
          children: [],
          repeatPath,
          scope,
          declaration,
        };
        order += 1;
        entities.push(model);

        const childRepeat = kind === 'repeat' ? path : repeatPath;
        visit(statement.body, path, [...hierarchy, statement.name], model, childRepeat);
        continue;
      }

      if (statement.kind === 'relation') {
        relations.push({
          name: statement.name,
          hold: statement.hold,
          equations: statement.equations.map((equation) => ({
            path: equation.path,
            value: equation.value,
          })),
          members: statement.equations.map((equation) => equation.path),
        });
      }
    }
  };

  visit(document.form.body, [], [], null, null);

  const byKey = new Map<string, FieldModel>();
  const attach = (model: FieldModel): void => {
    byKey.set(model.key, model);
    for (const child of model.children) attach(child);
  };
  for (const model of entities) {
    if (model.parent) {
      (model.parent.children as FieldModel[]).push(model);
    }
  }
  for (const model of entities) attach(model);

  const output: OutputEntryModel[] = [];
  const effects: EffectModel[] = [];
  for (const statement of document.form.body.statements) {
    if (statement.kind === 'output') {
      for (const entry of statement.entries) {
        output.push({ path: entry.path, type: typeRefToDescriptor(entry.type) });
      }
      continue;
    }
    if (statement.kind === 'attribute') {
      if (
        statement.name === 'navigate' ||
        statement.name === 'notify' ||
        statement.name === 'focus' ||
        statement.name === 'reset'
      ) {
        effects.push({ kind: statement.name, expression: statement.value });
      }
    }
  }

  return {
    document,
    name: document.form.name,
    version: document.form.meta.version,
    profile: document.form.meta.profile ?? 'core-2026.1',
    strict: literalBoolean(attributeExpression(document.form.body, 'strict')) === true,
    entities,
    byKey,
    relations,
    output,
    effects,
    rootScope: scopeResult.root,
  };
}

/** The entities of a kind, in document order. */
export function entitiesOfKind(model: FormModel, kind: EntityKind): readonly FieldModel[] {
  return model.entities.filter((entity) => entity.kind === kind);
}

/** The field-like entities: those that hold a value. */
export function dataEntities(model: FormModel): readonly FieldModel[] {
  return model.entities.filter(
    (entity) => entity.kind === 'field' || entity.kind === 'choice' || entity.kind === 'group',
  );
}

/** The enclosing entities of a path, outermost first. */
export function ancestorsOf(model: FormModel, path: readonly string[]): readonly FieldModel[] {
  const ancestors: FieldModel[] = [];
  for (let length = 1; length < path.length; length += 1) {
    const ancestor = model.byKey.get(pathKey(path.slice(0, length)));
    if (ancestor) ancestors.push(ancestor);
  }
  return ancestors;
}

/** The repeat that encloses a path, or `null`. */
export function enclosingRepeat(model: FormModel, path: readonly string[]): FieldModel | null {
  for (let length = path.length - 1; length > 0; length -= 1) {
    const candidate = model.byKey.get(pathKey(path.slice(0, length)));
    if (candidate && candidate.kind === 'repeat') return candidate;
  }
  return null;
}

/** The literal string of an attribute, when it has one. */
export function attributeString(block: Block, name: string): string | null {
  return literalString(attributeExpression(block, name));
}
