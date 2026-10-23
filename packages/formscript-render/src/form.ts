import type { Document, Statement } from '@formscript/ast';
import {
  renderDeclarationFromBlock,
  type RenderDeclaration,
  type RenderEntityKind,
  type RenderTextResolver,
} from './declaration.js';
import type { RenderIntent } from './intents.js';
import { computeRenderIntent } from './select.js';

/** One entity of the form, with the declaration and the intent it selects. */
export interface RenderNode {
  /** The identity of the node in the document, the hierarchy included. */
  readonly key: string;
  /** The data path the engine addresses the node by. */
  readonly path: readonly string[];
  /** The name of the entity in the document. */
  readonly name: string;
  readonly kind: RenderEntityKind;
  readonly declaration: RenderDeclaration;
  /** The intent the node selects; `undefined` when it renders nothing. */
  readonly intent: RenderIntent | undefined;
  readonly children: readonly RenderNode[];
}

export interface RenderFormTreeOptions {
  /** Resolves a presentation expression to the text a person reads. */
  readonly resolveText?: RenderTextResolver;
}

/** A `section` and a `page` introduce no data level; every other kind does (Spec-7.14). */
function isDataLevel(kind: string): boolean {
  return kind !== 'section' && kind !== 'page';
}

/** The number of `page` blocks the document holds. */
function countPages(statements: readonly Statement[]): number {
  let total = 0;
  for (const statement of statements) {
    if (statement.kind !== 'block') continue;
    if (statement.blockKind === 'page') total += 1;
    total += countPages(statement.body.statements);
  }
  return total;
}

function readNodes(
  statements: readonly Statement[],
  prefix: readonly string[],
  hierarchy: readonly string[],
  options: RenderFormTreeOptions | undefined,
  pages: { count: number; index: number },
): RenderNode[] {
  const nodes: RenderNode[] = [];
  for (const statement of statements) {
    if (statement.kind !== 'block') continue;
    // Spec-7.1: a state declaration renders nothing.
    if (statement.blockKind === 'state') continue;
    const kind = statement.blockKind as RenderEntityKind;
    const path = isDataLevel(kind) ? [...prefix, statement.name] : prefix;
    const key = [...hierarchy, statement.name].join('.');
    const declaration = renderDeclarationFromBlock(statement, {
      resolveText: options?.resolveText,
      idFallback: key,
    });
    if (declaration === undefined) continue;
    const numbered =
      kind === 'page' ? { ...declaration, index: pages.index, total: pages.count } : declaration;
    if (kind === 'page') pages.index += 1;
    nodes.push({
      key,
      path,
      name: statement.name,
      kind,
      declaration: numbered,
      intent: computeRenderIntent(numbered),
      children: readNodes(
        statement.body.statements,
        path,
        [...hierarchy, statement.name],
        options,
        pages,
      ),
    });
  }
  return nodes;
}

/** The form's entities, in document order, with the intent each one selects. */
export function renderFormTree(
  document: Document,
  options?: RenderFormTreeOptions,
): readonly RenderNode[] {
  const pages = { count: countPages(document.form.body.statements), index: 0 };
  return readNodes(document.form.body.statements, [], [], options, pages);
}

/** Every node of the tree, in document order. */
export function flattenRenderNodes(nodes: readonly RenderNode[]): RenderNode[] {
  const flat: RenderNode[] = [];
  const visit = (list: readonly RenderNode[]): void => {
    for (const node of list) {
      flat.push(node);
      visit(node.children);
    }
  };
  visit(nodes);
  return flat;
}

/** The node a path names, or `undefined` when no node has it. */
export function findRenderNode(
  nodes: readonly RenderNode[],
  path: readonly string[],
): RenderNode | undefined {
  for (const node of flattenRenderNodes(nodes)) {
    if (node.path.join('.') === path.join('.') && node.path.length === path.length) return node;
  }
  return undefined;
}
