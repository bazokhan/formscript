import {
  childExpressions,
  expressionsOf,
  referencePath,
  type Block,
  type BlockStatement,
  type Document,
  type Expression,
  type Statement,
} from '@formscript/ast';
import { buildScopes, resolveReference, type Declaration, type Scope } from '@formscript/scope';
import type { IterationResolver } from '@formscript/cost';

export type Graph = Map<string, readonly string[]>;

/** Resolves a reference path, falling back to an object's declared members. */
export function resolvePath(scope: Scope, path: readonly string[]): Declaration | null {
  const first = path[0];
  if (!first) return null;
  const head = resolveReference(scope, [first]);
  if (!head) return null;
  if (path.length === 1) return head;

  const nested = resolveReference(scope, path);
  if (nested) return nested;

  if (head.type?.name === 'object') {
    const member = path[1] ? head.type.members?.[memberKey(path[1])] : undefined;
    if (member) return head;
  }
  return null;
}

function memberKey(name: string): string {
  return name;
}

/** The path of a reference expression, or `null` when it is not a plain path. */
export { referencePath } from '@formscript/ast';
/** The declaration paths an expression reads. */
export function readPaths(expression: Expression, scope: Scope): string[] {
  const found: string[] = [];

  const walk = (node: Expression): void => {
    const path = referencePath(node);
    if (path) {
      const declaration = resolvePath(scope, path);
      if (declaration) found.push(declaration.path.join('.'));
      return;
    }
    for (const child of childExpressions(node)) walk(child);
  };

  walk(expression);
  return found;
}

/** The scope a block's body sits in; a `section` and a `page` open none (Spec-7.14). */
function childScopeOf(statement: BlockStatement, scope: Scope, root: Scope): Scope {
  if (statement.blockKind === 'section' || statement.blockKind === 'page') return scope;
  const declaration =
    statement.blockKind === 'state'
      ? root.declarations.get(statement.name)
      : scope.declarations.get(statement.name);
  return declaration?.scope ?? scope;
}

/**
 * Every declaration path a document reads, as paths from the form root.
 *
 * A reference is resolved in the scope it was written in, walking outward
 * (Spec-6.20), so the paths are absolute: `household.members` names the
 * declaration at that path, wherever the reference was written.
 */
export function documentReadPaths(document: Document): string[] {
  const scopes = buildScopes(document);
  const found: string[] = [];

  const record = (scope: Scope, path: readonly string[]): void => {
    const declaration = resolvePath(scope, path);
    if (declaration) found.push(declaration.path.join('.'));
  };

  const visitStatement = (statement: Statement, scope: Scope): void => {
    if (statement.kind === 'block') {
      visitBlock(statement.body, childScopeOf(statement, scope, scopes.root));
      return;
    }
    if (statement.kind === 'action' || statement.kind === 'source') {
      visitBlock(statement.body, scope.declarations.get(statement.name)?.scope ?? scope);
      return;
    }
    for (const expression of expressionsOf(statement)) {
      found.push(...readPaths(expression, scope));
    }
    if (statement.kind === 'output') {
      for (const entry of statement.entries) record(scope, entry.path);
    }
    if (statement.kind === 'validate') {
      for (const validation of statement.validations) {
        const constraint = validation.constraint;
        if (
          constraint.kind === 'unique' ||
          constraint.kind === 'equality' ||
          constraint.kind === 'cross'
        ) {
          record(scope, constraint.path);
        }
      }
    }
    if (statement.kind === 'relation') {
      record(scope, statement.hold);
      for (const equation of statement.equations) record(scope, equation.path);
    }
  };

  const visitBlock = (block: Block, scope: Scope): void => {
    for (const statement of block.statements) visitStatement(statement, scope);
  };

  visitBlock(document.form.body, scopes.root);
  return found;
}

/** Finds a cycle by depth-first search with a colouring scheme (Spec-9.4). */export function findCycle(graph: Graph): string[] | null {
  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];

  const visit = (node: string): string[] | null => {
    const current = state.get(node);
    if (current === 'done') return null;
    if (current === 'visiting') {
      const index = stack.indexOf(node);
      return [...stack.slice(index), node];
    }

    state.set(node, 'visiting');
    stack.push(node);
    for (const dependency of graph.get(node) ?? []) {
      const cycle = visit(dependency);
      if (cycle) return cycle;
    }
    stack.pop();
    state.set(node, 'done');
    return null;
  };

  for (const node of graph.keys()) {
    const cycle = visit(node);
    if (cycle) return cycle;
  }
  return null;
}

/** The declared maximum size of an iterated collection (Spec-6.46). */
export function iterationResolver(scope: Scope): IterationResolver {
  return {
    maxIterations: (collection: Expression): number | null => {
      const path = referencePath(collection);
      if (!path) return null;
      const declaration = resolvePath(scope, path);
      if (!declaration) return null;
      if (declaration.kind === 'repeat') return declaration.max;
      const type = declaration.type;
      if (!type) return null;
      if (type.name === 'array') return type.bound?.max ?? null;
      return null;
    },
  };
}
