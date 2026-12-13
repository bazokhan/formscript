import type { Block, Document, Expression, SourceSpan } from '@formscript/ast';
import { buildScopes, isDataBearing, type Declaration, type Scope } from '@formscript/scope';
import { ANY, typeRefToDescriptor, type TypeDescriptor } from '@formscript/types';
import {
  collectConstraints,
  validateOnOf,
  type ConstraintSpec,
  type ValidateOn,
} from '@formscript/validation';

export type EntityKind = 'field' | 'choice' | 'group' | 'repeat' | 'section' | 'page';

/** A declared option of a field's choice set (Spec-4.25). */
export interface OptionModel {
  readonly key: string;
  /** The static label, when the option is written `key = "label"` (Spec-4.25). */
  readonly label: string | null;
  /** The computed label, when the option is written `key -> expression` (Spec-4.25). */
  readonly expression: Expression | null;
}

/** A member of a `state` block (Spec-8.5). */
export interface StateMemberModel {
  readonly name: string;
  readonly expression: Expression;
}

/** A `state` declaration; it contributes no data level (Spec-7.1, Spec-8.5). */
export interface StateModel {
  readonly name: string;
  readonly members: readonly StateMemberModel[];
  readonly scope: Scope;
}

/** An option of a materialised choice set (Spec-4.26). */
export interface ChoiceOption {
  readonly key: string;
  readonly label: string | null;
}

/** The choice set of a field, materialised from its `options` or from its source (Spec-4.26, Spec-4.27). */
export interface ChoiceSet {
  readonly options: readonly ChoiceOption[];
  /** The source the choice set came from, or `null` when the field declares `options`. */
  readonly source: string | null;
  /** True while the source has not resolved (Spec-11.7). */
  readonly pending: boolean;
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
  /** The declared `options` entries, in document order (Spec-4.24). */
  readonly options: readonly OptionModel[];
  /** The source that supplies the choice set, when the field declares `optionsFrom` (Spec-4.26). */
  readonly optionsFrom: string | null;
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
  /** The `state` declarations, in document order (Spec-8.5). */
  readonly states: readonly StateModel[];
  readonly statesByName: ReadonlyMap<string, StateModel>;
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
        // Spec-7.1: a state is not an entity and contributes no data level.
        if (statement.blockKind === 'state') continue;
        const kind = statement.blockKind as EntityKind;
        // Spec-7.14: a section and a page introduce no data level.
        const dataBearing = isDataBearing(kind);
        const path = dataBearing ? [...prefix, statement.name] : prefix;
        const key = dataBearing ? pathKey(path) : `#${pathKey([...hierarchy, statement.name])}`;
        const declaration = declarations.get(key) ?? null;
        const scope = declaration ? (declaration.scope.parent ?? scopeResult.root) : scopeResult.root;

        const options: OptionModel[] = [];
        for (const inner of statement.body.statements) {
          if (inner.kind !== 'options-attribute') continue;
          for (const option of inner.options) {
            options.push({ key: option.key, label: option.label ?? null, expression: option.computed ?? null });
          }
        }
        const optionsFrom = attributeExpression(statement.body, 'optionsFrom');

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
          options,
          optionsFrom: optionsFrom?.kind === 'identifier' ? optionsFrom.name : null,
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

  const states: StateModel[] = [];
  const collectStates = (block: Block): void => {
    for (const statement of block.statements) {
      if (statement.kind !== 'block') continue;
      if (statement.blockKind === 'state') {
        const declaration = scopeResult.root.declarations.get(statement.name) ?? null;
        const members: StateMemberModel[] = [];
        for (const inner of statement.body.statements) {
          if (inner.kind !== 'attribute') continue;
          members.push({ name: inner.name, expression: inner.value });
        }
        states.push({ name: statement.name, members, scope: declaration?.scope ?? scopeResult.root });
        continue;
      }
      collectStates(statement.body);
    }
  };
  collectStates(document.form.body);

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
  let sawOutputBlock = false;
  for (const statement of document.form.body.statements) {
    if (statement.kind === 'output') {
      sawOutputBlock = true;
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

  // Spec-4.67: a form with no `output` block submits everything — every
  // declared field, choice, and repeat, in declaration order, at its own
  // data path and with its declared type (a repeat's entry is `array`).
  if (!sawOutputBlock) {
    const ordered = [...entities].sort((a, b) => a.order - b.order);
    for (const entity of ordered) {
      if (entity.kind !== 'field' && entity.kind !== 'choice' && entity.kind !== 'repeat') continue;
      // Spec-4.45: the members of a `repeat` are projected inside each element,
      // named by their own names. Listing an entity that lives in a repeat as an
      // entry of its own would project one value twice, the second time under a
      // dotted key that is not a path the output document has.
      if (entity.repeatPath !== null) continue;
      output.push({ path: entity.path, type: entity.type ?? { name: 'array', element: ANY } });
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
    states,
    statesByName: new Map(states.map((state) => [state.name, state])),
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
