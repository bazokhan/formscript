import { childExpressions, type Expression } from '@formscript/ast';
import { resolveReference, type Declaration, type Scope } from '@formscript/scope';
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
export function referencePath(expression: Expression): string[] | null {
  switch (expression.kind) {
    case 'identifier':
      return [expression.name];
    case 'selector': {
      const base = referencePath(expression.target);
      return base ? [...base, expression.property] : null;
    }
    default:
      return null;
  }
}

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

/** Finds a cycle by depth-first search with a colouring scheme (Spec-9.4). */
export function findCycle(graph: Graph): string[] | null {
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
