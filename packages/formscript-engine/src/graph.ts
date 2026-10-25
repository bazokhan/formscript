import { childExpressions, type Expression } from '@formscript/ast';
import { resolveReference, type Declaration, type Scope } from '@formscript/scope';
import { enclosingRepeat, type FieldModel, type FormModel } from './model.js';

export type NodeKind = 'value' | 'applicability' | 'derived' | 'relation' | 'collection' | 'state';

export interface GraphNode {
  readonly id: string;
  readonly kind: NodeKind;
  readonly key: string;
  readonly path: readonly string[];
  readonly property: string;
  /** The document order of the node, for tie-breaking (Spec-9.9). */
  readonly order: number;
}

export interface DependencyGraph {
  readonly nodes: readonly GraphNode[];
  readonly nodeById: ReadonlyMap<string, GraphNode>;
  /** A node id and the node ids it reads. */
  readonly reads: ReadonlyMap<string, readonly string[]>;
  /** A node id and the node ids that read it. */
  readonly dependents: ReadonlyMap<string, readonly string[]>;
  findCycle(): readonly string[] | null;
  dirtyFrom(changed: Iterable<string>): ReadonlySet<string>;
  topologicalOrder(dirty: ReadonlySet<string>): readonly string[];
}

export function valueNodeId(key: string): string {
  return `value:${key}`;
}

export function applicabilityNodeId(key: string): string {
  return `applicability:${key}`;
}

export function derivedNodeId(key: string, property: string): string {
  return `derived:${key}:${property}`;
}

export function collectionNodeId(key: string): string {
  return `collection:${key}`;
}

/**
 * The node that holds the number of elements in a repeat.
 *
 * It is separate from the collection node because the collection holds the
 * repeat's *value*, which is composed of its elements, and an element that
 * reads `position()` would then depend on the value that contains it.
 */
export function countNodeId(key: string): string {
  return `count:${key}`;
}

export function relationNodeId(name: string, key: string): string {
  return `relation:${name}:${key}`;
}

/** The node that holds a `state`'s members (Spec-8.5). */
export function stateNodeId(name: string): string {
  return `state:${name}`;
}

/** The node that holds `$form.valid` (Spec-10.17). */
export const FORM_VALID_NODE_ID = 'form:valid';

/** Whether an expression reads `$form.valid`. */
export function readsFormValid(expression: Expression): boolean {
  let found = false;
  const walk = (node: Expression): void => {
    if (found) return;
    if (node.kind === 'namespace' && node.namespace === 'form' && node.path[0] === 'valid') {
      found = true;
      return;
    }
    for (const child of childExpressions(node)) walk(child);
  };
  walk(expression);
  return found;
}

/**
 * Whether an expression reads `position()` (Spec-6.54).
 *
 * The answer to `position()` is a property of the element the expression is
 * evaluated for, so an expression that reads it changes when the enclosing
 * repeat gains or loses an element — even when it reads no field at all.
 */
export function readsPosition(expression: Expression): boolean {
  let found = false;
  const walk = (node: Expression): void => {
    if (found) return;
    if (node.kind === 'call' && node.callee.kind === 'identifier' && node.callee.name === 'position') {
      found = true;
      return;
    }
    for (const child of childExpressions(node)) walk(child);
  };
  walk(expression);
  return found;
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

/** The longest prefix of a path that names a declaration (Spec-6.20). */
export function resolveLongest(scope: Scope, path: readonly string[]): Declaration | null {
  for (let length = path.length; length > 0; length -= 1) {
    const declaration = resolveReference(scope, path.slice(0, length));
    if (declaration) return declaration;
  }
  return null;
}

/**
 * The paths a form-state builtin is given (Spec-6.38, Spec-8.22).
 *
 * `isActive(path)`, `shadow(path)`, and `isOverridden(path)` name a path, and the
 * answer they give is a property of that path, so the expression that calls them
 * reads it.
 */
export function formStateReads(expression: Expression): string[] {
  const found: string[] = [];

  const walk = (node: Expression): void => {
    if (
      node.kind === 'call' &&
      node.callee.kind === 'identifier' &&
      FORM_STATE_BUILTINS.has(node.callee.name)
    ) {
      const path = pathArgument(node.args[0]);
      if (path) found.push(path.join('.'));
    }
    for (const child of childExpressions(node)) walk(child);
  };

  walk(expression);
  return found;
}

/** The builtins whose argument is a path. */
const FORM_STATE_BUILTINS: ReadonlySet<string> = new Set(['isActive', 'shadow', 'isOverridden']);

/** The path a form-state builtin is given, when it is written as a literal. */
function pathArgument(argument: Expression | undefined): string[] | null {
  if (!argument || argument.kind !== 'array-literal') return null;
  const segments: string[] = [];
  for (const element of argument.elements) {
    if (element.kind !== 'literal' || element.literalKind !== 'string') return null;
    if (element.value === null) return null;
    segments.push(element.value);
  }
  return segments.length > 0 ? segments : null;
}

/** The paths an expression reads. */
export function readPaths(expression: Expression, scope: Scope): string[] {
  const found: string[] = [];

  const walk = (node: Expression): void => {
    const path = referencePath(node);
    if (path) {
      const declaration = resolveLongest(scope, path);
      if (declaration) {
        found.push(declaration.path.join('.'));
        return;
      }
    }
    for (const child of childExpressions(node)) walk(child);
  };

  walk(expression);
  return found;
}

/** The states an expression reads (Spec-8.7). */
export function stateReads(expression: Expression, scope: Scope): string[] {
  const found: string[] = [];

  const walk = (node: Expression): void => {
    const path = referencePath(node);
    if (path) {
      const declaration = resolveLongest(scope, path);
      const name = stateNameOf(declaration);
      if (name !== null) {
        found.push(name);
        return;
      }
    }
    for (const child of childExpressions(node)) walk(child);
  };

  walk(expression);
  return found;
}

function stateNameOf(declaration: Declaration | null): string | null {
  if (!declaration) return null;
  if (declaration.kind === 'state') return declaration.name;
  if (declaration.kind === 'state-member') return declaration.path[0] ?? null;
  return null;
}

interface GraphBuilder {
  readonly nodes: Map<string, GraphNode>;
  readonly reads: Map<string, Set<string>>;
  order: number;
}

function addNode(
  builder: GraphBuilder,
  id: string,
  kind: NodeKind,
  key: string,
  path: readonly string[],
  property: string,
): string {
  if (builder.nodes.has(id)) return id;
  const node: GraphNode = { id, kind, key, path, property, order: builder.order };
  builder.order += 1;
  builder.nodes.set(id, node);
  return id;
}

function addRead(builder: GraphBuilder, nodeId: string, dependencyId: string): void {
  if (nodeId === dependencyId) return;
  const reads = builder.reads.get(nodeId) ?? new Set<string>();
  reads.add(dependencyId);
  builder.reads.set(nodeId, reads);
}

export interface GraphOptions {
  /** The held member of each relation, by relation name (Spec-8.12). */
  readonly holders: ReadonlyMap<string, string>;
}

/** Builds the dependency graph of §9.2; an edge `X → Y` exists iff expression `Y` reads node `X` (Spec-9.3). */
export function buildDependencyGraph(model: FormModel, options: GraphOptions): DependencyGraph {
  const builder: GraphBuilder = { nodes: new Map(), reads: new Map(), order: 0 };

  const holderOf = new Map<string, string>();
  for (const relation of model.relations) {
    holderOf.set(relation.name, options.holders.get(relation.name) ?? relation.hold.join('.'));
  }

  const relationOfMember = new Map<string, { name: string; held: string }>();
  for (const relation of model.relations) {
    const held = holderOf.get(relation.name) ?? relation.hold.join('.');
    for (const member of relation.members) {
      relationOfMember.set(member.join('.'), { name: relation.name, held });
    }
  }

  /** The node that produces a path's value. */
  const producerOf = (key: string): string | null => {
    const entity = model.byKey.get(key);
    if (!entity) return null;
    if (entity.kind === 'repeat') return collectionNodeId(key);
    if (entity.kind === 'group') return derivedNodeId(key, 'composition');
    if (entity.valueExpression) {
      // An overridable field has two producers: the computed value, and the manual
      // value that overrides it. Its effective content is the value node, which
      // reads the computed one.
      return entity.overridable ? valueNodeId(key) : derivedNodeId(key, 'value');
    }
    const relation = relationOfMember.get(key);
    if (relation && relation.held !== key) return relationNodeId(relation.name, key);
    return valueNodeId(key);
  };

  /** The applicability node of an entity, when it has one. */
  const applicabilityOf = (key: string): string | null => {
    const entity = model.byKey.get(key);
    if (!entity || !entity.when) return null;
    return applicabilityNodeId(key);
  };

  const ancestorsOfKey = (key: string): string[] => {
    const segments = key.split('.');
    const ancestors: string[] = [];
    for (let length = 1; length < segments.length; length += 1) {
      ancestors.push(segments.slice(0, length).join('.'));
    }
    return ancestors;
  };

  /** Adds the reads of a path to a node (Spec-9.3). */
  const addPathReads = (nodeId: string, key: string): void => {
    const producer = producerOf(key);
    if (producer) addRead(builder, nodeId, producer);
    const applicability = applicabilityOf(key);
    if (applicability) addRead(builder, nodeId, applicability);
    for (const ancestor of ancestorsOfKey(key)) {
      const ancestorApplicability = applicabilityOf(ancestor);
      if (ancestorApplicability) addRead(builder, nodeId, ancestorApplicability);
    }
  };

  const addExpressionReads = (
    nodeId: string,
    expression: Expression,
    scope: Scope,
    entity?: FieldModel,
  ): void => {
    for (const key of readPaths(expression, scope)) addPathReads(nodeId, key);
    for (const key of formStateReads(expression)) addPathReads(nodeId, key);
    for (const name of stateReads(expression, scope)) addRead(builder, nodeId, stateNodeId(name));
    if (readsFormValid(expression)) addRead(builder, nodeId, FORM_VALID_NODE_ID);
    if (entity && readsPosition(expression)) {
      // The answer to `position()` changes when the repeat gains or loses an
      // element, so the expression reads the repeat's element count, and not
      // the repeat's value, which is composed of the elements themselves.
      const repeat = enclosingRepeat(model, entity.path);
      if (repeat) addRead(builder, nodeId, countNodeId(repeat.key));
    }
  };

  addNode(builder, FORM_VALID_NODE_ID, 'derived', '', [], 'form-valid');

  // Value nodes for the input fields.
  for (const entity of model.entities) {
    if (entity.kind !== 'field' && entity.kind !== 'choice') continue;
    if (entity.valueExpression) continue;
    const relation = relationOfMember.get(entity.key);
    if (relation && relation.held !== entity.key) continue;
    addNode(builder, valueNodeId(entity.key), 'value', entity.key, entity.path, 'content');
  }

  // The value node of an overridable derived field holds its effective content: the
  // manual value while the source is manual, and the computed value otherwise.
  for (const entity of model.entities) {
    if (entity.kind !== 'field' && entity.kind !== 'choice') continue;
    if (!entity.valueExpression || !entity.overridable) continue;
    const id = addNode(builder, valueNodeId(entity.key), 'value', entity.key, entity.path, 'content');
    addRead(builder, id, derivedNodeId(entity.key, 'value'));
  }

  // Collection nodes for the repeats.
  for (const entity of model.entities) {
    if (entity.kind !== 'repeat') continue;
    addNode(builder, collectionNodeId(entity.key), 'collection', entity.key, entity.path, 'elements');
    addNode(builder, countNodeId(entity.key), 'collection', entity.key, entity.path, 'count');
  }

  // State nodes for the `state` declarations (Spec-8.5).
  for (const state of model.states) {
    const id = addNode(builder, stateNodeId(state.name), 'state', state.name, [state.name], 'state');
    for (const member of state.members) {
      addExpressionReads(id, member.expression, state.scope);
    }
  }

  // Composition nodes for the groups.
  for (const entity of model.entities) {
    if (entity.kind !== 'group') continue;
    addNode(builder, derivedNodeId(entity.key, 'composition'), 'derived', entity.key, entity.path, 'composition');
  }

  // Derived nodes for the expressions of the entities.
  for (const entity of model.entities) {
    if (entity.when) {
      const id = addNode(
        builder,
        applicabilityNodeId(entity.key),
        'applicability',
        entity.key,
        entity.path,
        'when',
      );
      addExpressionReads(id, entity.when, entity.scope, entity);
    }

    if (entity.valueExpression) {
      const id = addNode(builder, derivedNodeId(entity.key, 'value'), 'derived', entity.key, entity.path, 'value');
      addExpressionReads(id, entity.valueExpression, entity.scope, entity);
    }

    if (entity.defaultExpression) {
      const id = addNode(builder, valueNodeId(entity.key), 'value', entity.key, entity.path, 'content');
      addExpressionReads(id, entity.defaultExpression, entity.scope, entity);
    }

    if (entity.readonlyExpression) {
      const id = addNode(builder, derivedNodeId(entity.key, 'readonly'), 'derived', entity.key, entity.path, 'readonly');
      addExpressionReads(id, entity.readonlyExpression, entity.scope, entity);
    }

    const computedOptions = entity.options.filter((option) => option.expression !== null);
    if (computedOptions.length > 0) {
      const id = addNode(builder, derivedNodeId(entity.key, 'options'), 'derived', entity.key, entity.path, 'options');
      for (const option of computedOptions) {
        if (!option.expression) continue;
        addExpressionReads(id, option.expression, entity.scope, entity);
      }
    }
    for (let index = 0; index < entity.constraints.length; index += 1) {
      const spec = entity.constraints[index];
      if (!spec) continue;
      const guard = 'when' in spec.constraint ? spec.constraint.when : undefined;
      if (!guard) continue;
      const id = addNode(
        builder,
        derivedNodeId(entity.key, `constraint-guard:${index}`),
        'derived',
        entity.key,
        entity.path,
        'constraint-guard',
      );
      addExpressionReads(id, guard, entity.scope, entity);
    }

    for (let index = 0; index < entity.constraints.length; index += 1) {
      const spec = entity.constraints[index];
      if (!spec || spec.constraint.kind !== 'custom') continue;
      const id = addNode(
        builder,
        derivedNodeId(entity.key, `validate:${index}`),
        'derived',
        entity.key,
        entity.path,
        'validate',
      );
      addExpressionReads(id, spec.constraint.value, entity.scope, entity);
    }
  }

  // Relation nodes for the members that are not held.
  for (const relation of model.relations) {
    const held = holderOf.get(relation.name) ?? relation.hold.join('.');
    for (const equation of relation.equations) {
      const key = equation.path.join('.');
      if (key === held) continue;
      const entity = model.byKey.get(key);
      if (!entity) continue;
      const id = addNode(builder, relationNodeId(relation.name, key), 'relation', key, entity.path, 'equation');
      addExpressionReads(id, equation.value, entity.scope, entity);
      for (const member of relation.members) {
        const memberKey = member.join('.');
        if (memberKey === key) continue;
        const producer = producerOf(memberKey);
        if (producer) addRead(builder, id, producer);
      }
    }
  }

  // A composition node reads its members; a collection node reads its elements.
  for (const entity of model.entities) {
    if (entity.kind === 'group') {
      const id = derivedNodeId(entity.key, 'composition');
      for (const child of entity.children) {
        const producer = producerOf(child.key);
        if (producer) addRead(builder, id, producer);
      }
      continue;
    }
    if (entity.kind === 'repeat') {
      const id = collectionNodeId(entity.key);
      for (const child of entity.children) {
        const producer = producerOf(child.key);
        if (producer) addRead(builder, id, producer);
      }
    }
  }

  // The applicability of an entity depends on the applicability of its ancestors.
  for (const entity of model.entities) {
    if (!entity.when) continue;
    const id = applicabilityNodeId(entity.key);
    for (const ancestor of ancestorsOfKey(entity.key)) {
      const ancestorApplicability = applicabilityOf(ancestor);
      if (ancestorApplicability) addRead(builder, id, ancestorApplicability);
    }
  }

  const nodes = [...builder.nodes.values()];
  const reads = new Map<string, readonly string[]>();
  for (const [id, set] of builder.reads) reads.set(id, [...set]);

  const dependents = new Map<string, string[]>();
  for (const [id, dependencies] of reads) {
    for (const dependency of dependencies) {
      const list = dependents.get(dependency) ?? [];
      list.push(id);
      dependents.set(dependency, list);
    }
  }

  const nodeById = new Map(nodes.map((node) => [node.id, node]));

  const findCycle = (): readonly string[] | null => {
    const state = new Map<string, 'visiting' | 'done'>();
    const stack: string[] = [];

    const visit = (id: string): string[] | null => {
      const current = state.get(id);
      if (current === 'done') return null;
      if (current === 'visiting') {
        const index = stack.indexOf(id);
        return [...stack.slice(index), id];
      }
      state.set(id, 'visiting');
      stack.push(id);
      for (const dependency of reads.get(id) ?? []) {
        const cycle = visit(dependency);
        if (cycle) return cycle;
      }
      stack.pop();
      state.set(id, 'done');
      return null;
    };

    for (const node of nodes) {
      const cycle = visit(node.id);
      if (cycle) return cycle;
    }
    return null;
  };

  const dirtyFrom = (changed: Iterable<string>): ReadonlySet<string> => {
    const dirty = new Set<string>();
    const queue: string[] = [];
    for (const id of changed) {
      if (!nodeById.has(id)) continue;
      dirty.add(id);
      queue.push(id);
    }
    while (queue.length > 0) {
      const id = queue.shift();
      if (id === undefined) break;
      for (const dependent of dependents.get(id) ?? []) {
        if (dirty.has(dependent)) continue;
        dirty.add(dependent);
        queue.push(dependent);
      }
    }
    return dirty;
  };

  const topologicalOrder = (dirty: ReadonlySet<string>): readonly string[] => {
    const remaining = new Map<string, number>();
    const members = [...dirty].filter((id) => nodeById.has(id));

    for (const id of members) {
      const dependencies = (reads.get(id) ?? []).filter((dependency) => dirty.has(dependency));
      remaining.set(id, dependencies.length);
    }

    const ready = members.filter((id) => remaining.get(id) === 0);
    const order: string[] = [];

    while (ready.length > 0) {
      let bestIndex = 0;
      for (let index = 1; index < ready.length; index += 1) {
        const candidate = nodeById.get(ready[index] as string);
        const current = nodeById.get(ready[bestIndex] as string);
        if (!candidate || !current) continue;
        if (candidate.order < current.order) bestIndex = index;
      }
      const next = ready.splice(bestIndex, 1)[0];
      if (next === undefined) break;
      order.push(next);

      for (const dependent of dependents.get(next) ?? []) {
        if (!dirty.has(dependent)) continue;
        const count = remaining.get(dependent);
        if (count === undefined) continue;
        remaining.set(dependent, count - 1);
        if (count - 1 === 0) ready.push(dependent);
      }
    }

    return order;
  };

  return {
    nodes,
    nodeById,
    reads,
    dependents: new Map([...dependents].map(([id, list]) => [id, [...list]])),
    findCycle,
    dirtyFrom,
    topologicalOrder,
  };
}

/** The nodes that hold a field's value. */
export function producerNodeIds(model: FormModel, graph: DependencyGraph, key: string): readonly string[] {
  const found: string[] = [];
  for (const node of graph.nodes) {
    if (node.key === key && (node.kind === 'value' || node.kind === 'derived' || node.kind === 'relation')) {
      found.push(node.id);
    }
  }
  return found;
}

/** The entity a node belongs to. */
export function entityOfNode(model: FormModel, node: GraphNode): FieldModel | null {
  return model.byKey.get(node.key) ?? null;
}
