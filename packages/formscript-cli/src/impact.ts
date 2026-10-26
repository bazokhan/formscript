import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

import { documentReadPaths } from '@formscript/analyzer';
import type { BlockStatement, Bound, Document, Statement, TypeRef } from '@formscript/ast';
import { resolveIncludes } from '@formscript/loader';
import { nodeResolver } from '@formscript/loader/node';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';

import type { CliIo } from './io.js';

/** The entity kinds that contribute data (Spec-7.2). */
const DATA_KINDS = new Set(['field', 'group', 'repeat', 'choice']);

/** One include, with the module it names as a path relative to the tree. */
interface RelativeEdge {
  /** The document that writes the include, relative to the root of the tree. */
  readonly from: string;
  /** The document the include names, relative to the root of the tree. */
  readonly to: string;
  /** The data path of the scope the include was written in (Spec-4.50). */
  readonly prefix: readonly string[];
  /** The alias, when the include had one. */
  readonly alias?: string;
}

/** One document of a tree. */
interface TreeDocument {
  /** The path of the document, relative to the root of the tree. */
  readonly relative: string;
  /** Whether the document parsed and every include of it resolved. */
  readonly sound: boolean;
  /** The declarations the document makes itself: `street` → its contract. */
  readonly own: ReadonlyMap<string, Contract>;
  /** The paths the document reads, merged document and all. */
  readonly read: readonly string[];
  /** The includes the document writes. */
  readonly edges: readonly RelativeEdge[];
}

export interface Tree {
  readonly root: string;
  readonly documents: ReadonlyMap<string, TreeDocument>;
}

export interface ImpactChange {
  /** The module the declaration belongs to, relative to the root of the tree. */
  readonly module: string;
  readonly kind: 'removed' | 'added' | 'changed';
  /** The path of the declaration inside its module. */
  readonly name: string;
  readonly before: string | null;
  readonly after: string | null;
  /** Whether the change is in the rules rather than in the type. */
  readonly rules?: boolean;
}

export interface ImpactUse {
  /** The document that reads the declaration, relative to the root of the tree. */
  readonly consumer: string;
  /** The path the consumer reads it by. */
  readonly reference: string;
}

/** A read of a declaration, with the module that declares it. */
interface Use extends ImpactUse {
  readonly module: string;
  readonly name: string;
}

export interface ImpactBreak {
  readonly change: ImpactChange;
  readonly uses: readonly ImpactUse[];
}

export interface ImpactModule {
  /** The path of the module, relative to the root of the tree. */
  readonly path: string;
  /** The declarations the module makes itself. */
  readonly declarations: number;
  /** The documents that include the module. */
  readonly dependents: number;
  /** The documents that include the module. */
  readonly consumers: readonly string[];
}

export interface ImpactReport {
  readonly changes: readonly ImpactChange[];
  /** The changes that break a consumer, and the consumers they break. */
  readonly breaking: readonly ImpactBreak[];
  /** The modules of the tree, and who depends on them. */
  readonly modules: readonly ImpactModule[];
  readonly documents: number;
}

/** The bound a type carries, as the specification writes it. */
function boundText(bound: Bound | undefined): string {
  if (!bound) return '';
  if (bound.min !== undefined && bound.max !== undefined) return `(${bound.min}..${bound.max})`;
  if (bound.min !== undefined) return `(>=${bound.min})`;
  if (bound.max !== undefined) return `(<=${bound.max})`;
  return '';
}

/** The type of a declared entity, as the specification writes it. */
function typeText(type: TypeRef): string {
  switch (type.kind) {
    case 'any':
      return 'any';
    case 'scalar':
      return `${type.name}${boundText(type.bound)}`;
    case 'date-like':
      return type.format === undefined ? type.name : `${type.name}("${type.format}")`;
    case 'enum':
      return `enum(${type.options.map((option) => option.key).join(', ')})`;
    case 'file':
      return `file("${type.mime}"${type.maxSize === undefined ? '' : `, ${type.maxSize}`})`;
    case 'geo':
      return `geo${boundText(type.bound)}`;
    case 'object':
      return `object(${type.members
        .map((member) => `${member.name}: ${typeText(member.type)}`)
        .join(', ')})`;
    case 'array':
      return `array of ${typeText(type.element)}${boundText(type.bound)}`;
  }
}

/** The attributes that make up a declaration's contract. */
const CONTRACT_ATTRIBUTES = new Set(['default', 'value', 'when']);

/**
 * A value with every span removed.
 *
 * Two declarations have the same contract when their contracts are the same
 * once the spans are gone: the spans say where a thing was written, which
 * is not part of what it says.
 */
function withoutSpans(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutSpans);
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([key]) => key !== 'span')
      .map(([key, item]) => [key, withoutSpans(item)]);
    return Object.fromEntries(entries);
  }
  return value;
}

/**
 * The contract a declaration offers.
 *
 * The type is what a consumer's data has to be; the rules are what it has to
 * satisfy; the options are what it may be. A change to any of them can
 * break a consumer. A change to the label cannot, so the label is not part
 * of the contract.
 */
interface Contract {
  /** The type the declaration gives the field. */
  readonly type: string;
  /** The type and the rules, as the shape of the statements that declare them. */
  readonly shape: string;
}

/** The contract of a block. */
function contractOf(statement: BlockStatement): Contract {
  const parts: unknown[] = [];

  for (const inner of statement.body.statements) {
    if (inner.kind === 'type-attribute' || inner.kind === 'options-attribute') {
      parts.push(inner);
      continue;
    }
    if (inner.kind === 'attribute' && CONTRACT_ATTRIBUTES.has(inner.name)) {
      parts.push(inner);
      continue;
    }
    if (inner.kind === 'validate') parts.push(inner);
  }

  const attribute = statement.body.statements.find((inner) => inner.kind === 'type-attribute');
  const type =
    statement.blockKind === 'group'
      ? 'object'
      : statement.blockKind === 'repeat'
        ? 'array'
        : attribute && attribute.kind === 'type-attribute'
          ? typeText(attribute.type)
          : 'any';

  return { type, shape: JSON.stringify(withoutSpans(parts)) };
}

/**
 * The declarations a document makes itself.
 *
 * A `section` and a `page` contribute no data (Spec-7.14), so the fields
 * inside one keep the path of the scope around them.
 */
function ownSurface(document: Document): Map<string, Contract> {
  const surface = new Map<string, Contract>();

  const visit = (statements: readonly Statement[], prefix: readonly string[]): void => {
    for (const statement of statements) {
      if (statement.kind !== 'block') continue;
      if (statement.blockKind === 'section' || statement.blockKind === 'page') {
        visit(statement.body.statements, prefix);
        continue;
      }
      if (!DATA_KINDS.has(statement.blockKind)) continue;
      const path = [...prefix, statement.name];
      surface.set(path.join('.'), contractOf(statement));
      visit(statement.body.statements, path);
    }
  };

  visit(document.form.body.statements, []);
  return surface;
}

/** Every `.forms` file under a path, sorted. */
export function collectForms(path: string): string[] {
  if (!existsSync(path)) return [];
  if (!statSync(path).isDirectory()) return [path];

  const found: string[] = [];
  const visit = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const child = join(directory, entry.name);
      if (entry.isDirectory()) {
        visit(child);
        continue;
      }
      if (entry.name.endsWith('.forms')) found.push(child);
    }
  };
  visit(path);
  return found.sort();
}

/** A path relative to the root of a tree, written the way a document writes it. */
function treePath(root: string, path: string): string {
  return relative(root, path).split(sep).join('/');
}

/** Loads a tree: every document under a path, and the includes between them. */
export function loadTree(path: string): Tree {
  const root = resolve(path);
  const documents = new Map<string, TreeDocument>();
  const pending = collectForms(root);

  while (pending.length > 0) {
    const file = pending.shift()!;
    const name = treePath(root, file);
    if (documents.has(name)) continue;

    const source = readFileSync(file, 'utf8');
    const lexed = tokenize(source, { file });
    const parsed = lexed.diagnostics.length > 0 ? null : parse(lexed.tokens, { file });

    if (parsed === null || parsed.diagnostics.length > 0 || parsed.document === null) {
      documents.set(name, {
        relative: name,
        sound: false,
        own: new Map(),
        read: [],
        edges: [],
      });
      continue;
    }

    const resolved = resolveIncludes(parsed.document, { path: file, resolver: nodeResolver });
    const edges: RelativeEdge[] = resolved.edges.map((edge) => ({
      from: treePath(root, edge.from),
      to: treePath(root, edge.to),
      prefix: edge.prefix,
      ...(edge.alias !== undefined ? { alias: edge.alias } : {}),
    }));

    documents.set(name, {
      relative: name,
      sound: resolved.diagnostics.length === 0,
      own: ownSurface(parsed.document),
      read: documentReadPaths(resolved.document),
      edges,
    });

    for (const edge of edges) {
      const target = resolve(root, edge.to);
      if (!documents.has(edge.to) && existsSync(target)) pending.push(target);
    }
  }

  return { root, documents };
}

/** A declaration of a module, and where it lands in the document that reaches it. */
interface Reached {
  /** The module that declares it, relative to the root of the tree. */
  readonly module: string;
  /** The path of the declaration inside its module. */
  readonly name: string;
  /** The path the declaration takes in the document that reaches it. */
  readonly placed: string;
}

/**
 * Every declaration a document reaches through its includes.
 *
 * A module included by a module is reached at the path it takes in the form
 * that names it, so the declaration a consumer reads is the declaration the
 * module made.
 */
function reachable(
  tree: Tree,
  document: TreeDocument,
  surfaces: ReadonlyMap<string, ReadonlyMap<string, Contract>>,
): Reached[] {
  const reached: Reached[] = [];

  const visit = (owner: TreeDocument, at: readonly string[], seen: readonly string[]): void => {
    for (const edge of owner.edges) {
      if (seen.includes(edge.to)) continue;
      const module = tree.documents.get(edge.to);
      if (!module) continue;
      const prefix = [
        ...at,
        ...edge.prefix,
        ...(edge.alias !== undefined ? [edge.alias] : []),
      ];
      const surface = surfaces.get(edge.to) ?? module.own;
      for (const name of surface.keys()) {
        reached.push({
          module: edge.to,
          name,
          placed: [...prefix, ...name.split('.')].join('.'),
        });
      }
      visit(module, prefix, [...seen, edge.to]);
    }
  };

  visit(document, [], []);
  return reached;
}

/** The changes between two surfaces of the same module. */
function changesBetween(
  module: string,
  before: ReadonlyMap<string, Contract>,
  after: ReadonlyMap<string, Contract>,
): ImpactChange[] {
  const changes: ImpactChange[] = [];
  for (const [name, contract] of before) {
    const now = after.get(name);
    if (now === undefined) {
      changes.push({ module, kind: 'removed', name, before: contract.type, after: null });
      continue;
    }
    if (now.shape === contract.shape) continue;
    changes.push({
      module,
      kind: 'changed',
      name,
      before: contract.type,
      after: now.type,
      rules: now.type === contract.type,
    });
  }
  for (const [name, contract] of after) {
    if (!before.has(name)) {
      changes.push({ module, kind: 'added', name, before: null, after: contract.type });
    }
  }
  return changes;
}

/** The modules of a tree, and the documents that depend on them. */
export function modulesOf(tree: Tree): ImpactModule[] {
  const consumers = new Map<string, Set<string>>();

  for (const document of tree.documents.values()) {
    for (const edge of document.edges) {
      const known = consumers.get(edge.to) ?? new Set<string>();
      known.add(document.relative);
      consumers.set(edge.to, known);
    }
  }

  const modules: ImpactModule[] = [];
  for (const document of tree.documents.values()) {
    const dependents = consumers.get(document.relative);
    if (!dependents) continue;
    modules.push({
      path: document.relative,
      declarations: document.own.size,
      dependents: dependents.size,
      consumers: [...dependents].sort(),
    });
  }
  return modules.sort((left, right) => left.path.localeCompare(right.path));
}

/** The reads of every document of a tree, keyed by the document's path. */
function readsOf(tree: Tree): Map<string, Set<string>> {
  const reads = new Map<string, Set<string>>();
  for (const document of tree.documents.values()) {
    reads.set(document.relative, new Set(document.read));
  }
  return reads;
}

/**
 * Compares two trees and reports what a change breaks.
 *
 * A consumer breaks when it reads a declaration the change removed, or one
 * whose type changed. A consumer that reaches a module through another module
 * breaks the same way: the declaration it reads is the one the change made.
 */
export function compareTrees(before: Tree, after: Tree): ImpactReport {
  const changes: ImpactChange[] = [];

  const paths = new Set<string>();
  for (const document of before.documents.values()) paths.add(document.relative);
  for (const document of after.documents.values()) paths.add(document.relative);

  for (const path of [...paths].sort()) {
    const beforeDocument = before.documents.get(path);
    const afterDocument = after.documents.get(path);
    if (beforeDocument && !beforeDocument.sound) continue;
    if (afterDocument && !afterDocument.sound) continue;

    const beforeSurface = beforeDocument?.own ?? new Map<string, Contract>();
    const afterSurface = afterDocument?.own ?? new Map<string, Contract>();
    changes.push(...changesBetween(path, beforeSurface, afterSurface));
  }

  // The surface every module declares, from both trees, so that a declaration
  // a change removed is still reachable.
  const surfaces = new Map<string, Map<string, Contract>>();
  for (const tree of [before, after]) {
    for (const document of tree.documents.values()) {
      if (!document.sound) continue;
      const known = surfaces.get(document.relative) ?? new Map<string, Contract>();
      for (const [name, contract] of document.own) known.set(name, contract);
      surfaces.set(document.relative, known);
    }
  }

  // Every document of both trees, and the declarations it reads.
  const uses = new Map<string, Use[]>();
  const collect = (tree: Tree, reads: Map<string, Set<string>>): void => {
    for (const document of tree.documents.values()) {
      if (!document.sound) continue;
      const read = reads.get(document.relative) ?? new Set<string>();
      const found = uses.get(document.relative) ?? [];
      for (const reached of reachable(tree, document, surfaces)) {
        for (const reference of read) {
          if (reference !== reached.placed && !reference.startsWith(`${reached.placed}.`)) continue;
          found.push({
            consumer: document.relative,
            reference,
            module: reached.module,
            name: reached.name,
          });
        }
      }
      uses.set(document.relative, found);
    }
  };
  collect(after, readsOf(after));
  collect(before, readsOf(before));

  const breaking: ImpactBreak[] = [];
  for (const change of changes) {
    if (change.kind === 'added') continue;
    const found: ImpactUse[] = [];
    const seen = new Set<string>();
    for (const list of uses.values()) {
      for (const use of list) {
        if (use.module !== change.module || use.name !== change.name) continue;
        const key = `${use.consumer} ${use.reference}`;
        if (seen.has(key)) continue;
        seen.add(key);
        found.push({ consumer: use.consumer, reference: use.reference });
      }
    }
    if (found.length > 0) breaking.push({ change, uses: found.sort(byConsumer) });
  }

  return { changes, breaking, modules: modulesOf(after), documents: after.documents.size };
}

function byConsumer(left: ImpactUse, right: ImpactUse): number {
  return left.consumer === right.consumer
    ? left.reference.localeCompare(right.reference)
    : left.consumer.localeCompare(right.consumer);
}

/** Runs the impact report and writes it. */
export function impact(
  before: string,
  after: string | null,
  options: { readonly json: boolean },
  io: CliIo,
): number {
  const tree = loadTree(after ?? before);

  if (after === null) {
    const report: ImpactReport = {
      changes: [],
      breaking: [],
      modules: modulesOf(tree),
      documents: tree.documents.size,
    };
    if (options.json) {
      io.out(`${JSON.stringify(report, null, 2)}\n`);
      return 0;
    }
    io.out(`formscript impact — ${report.documents} documents, ${report.modules.length} modules\n`);
    for (const module of report.modules) {
      io.out(
        `  ${module.path}  ${module.declarations} declarations, ${module.dependents} dependents\n`,
      );
      for (const consumer of module.consumers) io.out(`    ${consumer}\n`);
    }
    return 0;
  }

  const report = compareTrees(loadTree(before), tree);

  if (options.json) {
    io.out(`${JSON.stringify(report, null, 2)}\n`);
    return report.breaking.length > 0 ? 1 : 0;
  }

  io.out(
    `formscript impact — ${report.documents} documents, ${report.modules.length} modules, ${report.changes.length} changes\n`,
  );
  for (const change of report.changes) {
    const from = change.before ?? '';
    const to = change.after ?? '';
    const detail = change.rules ? 'the rules changed' : `${from} → ${to}`;
    io.out(`  ${change.kind.padEnd(7)} ${change.module}  ${change.name}  ${detail}\n`);
    const entry = report.breaking.find((candidate) => candidate.change === change);
    for (const use of entry?.uses ?? []) io.out(`            ${use.consumer} reads ${use.reference}\n`);
  }

  const breaking = report.breaking.length;
  io.out(`\n${breaking} breaking change${breaking === 1 ? '' : 's'}\n`);
  return breaking > 0 ? 1 : 0;
}
