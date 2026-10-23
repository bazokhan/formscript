import type { ActionStatement, Expression, SourceStatement, TypeRef } from '@formscript/ast';
import {
  DEFAULT_ACTION_METHOD,
  DEFAULT_CACHE_POLICY,
  DEFAULT_CONFLICT_POLICY,
  DEFAULT_SOURCE_METHOD,
  isConflictPolicy,
  isHttpMethod,
  type ActionDeclaration,
  type CachePolicy,
  type ConflictPolicy,
  type HttpMethod,
  type ParameterMap,
  type SourceDeclaration,
} from './declaration.js';
import { parseDuration } from './duration.js';

/** The document-level properties of an action, before evaluation (Spec-11.1). */
export interface ActionProperties {
  readonly name: string;
  readonly method: HttpMethod;
  readonly url?: Expression;
  readonly body?: Expression;
  readonly when?: Expression;
  readonly timeout?: number;
  readonly retry: number;
  readonly conflict: ConflictPolicy;
  readonly conflictDeclared: boolean;
}

/** The document-level properties of a source, before evaluation (§11.2). */
export interface SourceProperties {
  readonly name: string;
  readonly method: HttpMethod;
  readonly url?: Expression;
  readonly params?: Expression;
  readonly when?: Expression;
  readonly timeout?: number;
  readonly cache: CachePolicy;
  readonly type?: TypeRef;
}

/** The values a host has evaluated for a declaration. */
export interface ActionResolution {
  readonly url: string;
  readonly body?: unknown;
  readonly when?: boolean;
  readonly params?: ParameterMap;
  readonly headers?: Readonly<Record<string, string>>;
}

export interface SourceResolution {
  readonly url: string;
  readonly params?: ParameterMap;
  readonly when?: boolean;
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}

function readAttributes(statement: ActionStatement | SourceStatement): Map<string, Expression> {
  const values = new Map<string, Expression>();
  for (const inner of statement.body.statements) {
    if (inner.kind === 'attribute') values.set(inner.name, inner.value);
  }
  return values;
}

function readType(statement: ActionStatement | SourceStatement): TypeRef | undefined {
  for (const inner of statement.body.statements) {
    if (inner.kind === 'type-attribute') return inner.type;
  }
  return undefined;
}

function literalString(expr: Expression | undefined): string | undefined {
  if (expr === undefined || expr.kind !== 'literal' || expr.literalKind !== 'string') return undefined;
  return expr.value ?? '';
}

function literalNumber(expr: Expression | undefined): number | undefined {
  if (expr === undefined || expr.kind !== 'literal') return undefined;
  if (expr.literalKind !== 'integer' && expr.literalKind !== 'number') return undefined;
  const parsed = Number(expr.raw);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function cachePolicyOf(expr: Expression | undefined): CachePolicy | undefined {
  if (expr === undefined) return undefined;
  if (expr.kind === 'literal') {
    if (expr.literalKind === 'duration') return { duration: expr.raw };
    if (expr.literalKind !== 'string') return undefined;
    const text = expr.value ?? '';
    if (text === 'none' || text === '5m' || text === '1h' || text === '24h' || text === '7d') {
      return text;
    }
    return parseDuration(text) === undefined ? undefined : { duration: text };
  }
  return undefined;
}

/** Reads the properties of an `action` block (§8.7, §11.1). */
export function readActionProperties(statement: ActionStatement): ActionProperties {
  const attributes = readAttributes(statement);
  const method = literalString(attributes.get('method'));
  const conflict = literalString(attributes.get('conflict'));
  const retry = literalNumber(attributes.get('retry'));

  return {
    name: statement.name,
    method: isHttpMethod(method) ? method : DEFAULT_ACTION_METHOD,
    url: attributes.get('url'),
    body: attributes.get('body'),
    when: attributes.get('when'),
    timeout: literalNumber(attributes.get('timeout')),
    retry: retry === undefined || retry < 0 ? 0 : retry,
    conflict: isConflictPolicy(conflict) ? conflict : DEFAULT_CONFLICT_POLICY,
    conflictDeclared: attributes.has('conflict'),
  };
}

/** Reads the properties of a `source` block (§8.7, §11.2). */
export function readSourceProperties(statement: SourceStatement): SourceProperties {
  const attributes = readAttributes(statement);
  const method = literalString(attributes.get('method'));
  const cache = cachePolicyOf(attributes.get('cache'));

  return {
    name: statement.name,
    method: isHttpMethod(method) ? method : DEFAULT_SOURCE_METHOD,
    url: attributes.get('url'),
    params: attributes.get('params'),
    when: attributes.get('when'),
    timeout: literalNumber(attributes.get('timeout')),
    cache: cache ?? DEFAULT_CACHE_POLICY,
    type: readType(statement),
  };
}

/** Builds the runtime declaration of an action from its properties (§11.1). */
export function resolveAction(
  properties: ActionProperties,
  resolution: ActionResolution,
): ActionDeclaration {
  return {
    kind: 'action',
    name: properties.name,
    method: properties.method,
    url: resolution.url,
    params: resolution.params ?? {},
    headers: resolution.headers ?? {},
    body: resolution.body,
    when: resolution.when,
    timeout: properties.timeout,
    retry: properties.retry,
    conflict: properties.conflict,
    conflictDeclared: properties.conflictDeclared,
  };
}

/** Builds the runtime declaration of a source from its properties (§11.2). */
export function resolveSource(
  properties: SourceProperties,
  resolution: SourceResolution,
): SourceDeclaration {
  return {
    kind: 'source',
    name: properties.name,
    method: properties.method,
    url: resolution.url,
    params: resolution.params ?? {},
    headers: resolution.headers ?? {},
    body: resolution.body,
    when: resolution.when,
    timeout: properties.timeout,
    cache: properties.cache,
  };
}
