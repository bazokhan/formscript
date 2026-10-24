import type {
  Block,
  BlockStatement,
  Document,
  Expression,
  SourceSpan,
  TypeRef,
} from '@formscript/ast';
import { typeRefToDescriptor, type TypeDescriptor, DEFAULT_REPEAT_MAX } from '@formscript/types';

export type DeclarationKind =
  | 'field'
  | 'group'
  | 'repeat'
  | 'section'
  | 'choice'
  | 'state'
  | 'state-member'
  | 'page'
  | 'action'
  | 'source'
  | 'relation';

export interface Declaration {
  readonly name: string;
  readonly kind: DeclarationKind;
  /** The path from the form root, for example `['household', 'members']`. */
  readonly path: readonly string[];
  readonly span: SourceSpan;
  readonly type: TypeDescriptor | null;
  /** The declared `max` of a `repeat`, used by the cost model. */
  readonly max: number | null;
  readonly children: readonly Declaration[];
  /** The scope in which this declaration's children are visible. */
  readonly scope: Scope;
}

interface MutableDeclaration {
  name: string;
  kind: DeclarationKind;
  path: string[];
  span: SourceSpan;
  type: TypeDescriptor | null;
  max: number | null;
  children: Declaration[];
  scope: Scope;
}

export interface Scope {
  readonly parent: Scope | null;
  readonly declarations: Map<string, Declaration>;
  readonly span: SourceSpan;
}

export function createScope(parent: Scope | null, span: SourceSpan): Scope {
  return { parent, declarations: new Map(), span };
}

export interface ScopeResult {
  readonly root: Scope;
  readonly declarations: readonly Declaration[];
  /** A declaration that shadows another with the same name in the same scope. */
  readonly duplicates: readonly DuplicateDeclaration[];
}

export interface DuplicateDeclaration {
  readonly name: string;
  readonly span: SourceSpan;
  /** The path of the repeated declaration. */
  readonly path: readonly string[];
}

const BLOCK_KIND_TO_DECLARATION: Readonly<Record<string, DeclarationKind>> = {
  field: 'field',
  group: 'group',
  repeat: 'repeat',
  section: 'section',
  choice: 'choice',
  state: 'state',
  page: 'page',
};

/** Whether a block kind introduces a data level (Spec-7.1, Spec-7.14). */
export function isDataBearing(kind: string): boolean {
  return kind !== 'section' && kind !== 'page' && kind !== 'state';
}

function attributeValue(block: Block, name: string): Expression | null {
  for (const statement of block.statements) {
    if (statement.kind === 'attribute' && statement.name === name) return statement.value;
  }
  return null;
}

function literalNumber(expression: Expression | null): number | null {
  if (!expression || expression.kind !== 'literal') return null;
  if (expression.literalKind !== 'integer' && expression.literalKind !== 'number') return null;
  const value = Number(expression.raw.replace(/_/g, ''));
  return Number.isFinite(value) ? value : null;
}

function declaredType(block: Block): TypeDescriptor | null {
  for (const statement of block.statements) {
    if (statement.kind === 'type-attribute') return typeRefToDescriptor(statement.type as TypeRef);
  }
  return null;
}

/** Collects every declaration in a document into a scope tree. */
export function buildScopes(document: Document): ScopeResult {
  const root = createScope(null, document.form.span);
  const declarations: MutableDeclaration[] = [];
  const duplicates: DuplicateDeclaration[] = [];

  const declare = (scope: Scope, declaration: MutableDeclaration): void => {
    const existing = scope.declarations.get(declaration.name);
    declarations.push(declaration);
    if (!existing) {
      scope.declarations.set(declaration.name, declaration);
      return;
    }
    duplicates.push({ name: declaration.name, span: declaration.span, path: declaration.path });
    // Spec-8.7: a state name must not shadow a field name.
    if (declaration.kind === 'state' && existing.kind !== 'state') return;
    scope.declarations.set(declaration.name, declaration);
  };

  /** Declares a `state` block: its name in the root scope, its members in its own (Spec-8.5). */
  const declareState = (statement: BlockStatement): void => {
    const memberScope = createScope(root, statement.span);
    declare(root, {
      name: statement.name,
      kind: 'state',
      path: [statement.name],
      span: statement.span,
      type: null,
      max: null,
      children: [],
      scope: memberScope,
    });
    for (const member of statement.body.statements) {
      if (member.kind !== 'attribute') continue;
      declare(memberScope, {
        name: member.name,
        kind: 'state-member',
        path: [statement.name, member.name],
        span: member.span,
        type: null,
        max: null,
        children: [],
        scope: createScope(memberScope, member.span),
      });
    }
  };

  const visitBlock = (block: Block, scope: Scope, prefix: readonly string[]): void => {
    for (const statement of block.statements) {
      if (statement.kind === 'block') {
        const kind = BLOCK_KIND_TO_DECLARATION[statement.blockKind] ?? 'field';
        if (kind === 'state') {
          // Spec-8.7: the state name is a declaration in the form root scope.
          declareState(statement);
          continue;
        }
        if (!isDataBearing(kind)) {
          // Spec-7.14: a section and a page are presentation-only and introduce no data level.
          visitBlock(statement.body, scope, prefix);
          continue;
        }
        const childScope = createScope(scope, statement.span);
        const path = [...prefix, statement.name];
        const declaration: MutableDeclaration = {
          name: statement.name,
          kind,
          path,
          span: statement.span,
          type: declaredType(statement.body),
          max:
            kind === 'repeat'
              ? (literalNumber(attributeValue(statement.body, 'max')) ?? DEFAULT_REPEAT_MAX)
              : null,
          children: [],
          scope: childScope,
        };
        declare(scope, declaration);
        visitBlock(statement.body, childScope, path);
        continue;
      }

      if (statement.kind === 'action' || statement.kind === 'source') {
        const childScope = createScope(scope, statement.span);
        const declaration: MutableDeclaration = {
          name: statement.name,
          kind: statement.kind,
          path: [...prefix, statement.name],
          span: statement.span,
          type: declaredType(statement.body),
          max: null,
          children: [],
          scope: childScope,
        };
        declare(scope, declaration);
        visitBlock(statement.body, childScope, declaration.path);
        continue;
      }

      if (statement.kind === 'relation') {
        const declaration: MutableDeclaration = {
          name: statement.name,
          kind: 'relation',
          path: [...prefix, statement.name],
          span: statement.span,
          type: null,
          max: null,
          children: [],
          scope: createScope(scope, statement.span),
        };
        declare(scope, declaration);
      }
    }
  };

  visitBlock(document.form.body, root, []);

  const attachChildren = (declaration: MutableDeclaration): void => {
    const children = [...declaration.scope.declarations.values()];
    declaration.children = children;
    for (const child of children) attachChildren(child as MutableDeclaration);
  };

  for (const declaration of declarations) {
    attachChildren(declaration);
  }

  return { root, declarations: declarations as Declaration[], duplicates };
}

/** Resolves a reference path from a scope, walking outward (Spec-6.20). */
export function resolveReference(scope: Scope, path: readonly string[]): Declaration | null {
  if (path.length === 0) return null;

  const first = path[0];
  if (first === undefined) return null;

  let current: Scope | null = scope;
  while (current) {
    const declaration = current.declarations.get(first);
    if (declaration) {
      let found = declaration;
      for (const segment of path.slice(1)) {
        const next = found.scope.declarations.get(segment);
        if (!next) return null;
        found = next;
      }
      return found;
    }
    current = current.parent;
  }

  return null;
}

/** The scopes visible from a point, innermost first. */
export function scopeChain(scope: Scope): Scope[] {
  const chain: Scope[] = [];
  for (let current: Scope | null = scope; current; current = current.parent) chain.push(current);
  return chain;
}

export function findDeclaration(
  result: ScopeResult,
  path: readonly string[],
): Declaration | null {
  return resolveReference(result.root, path);
}
