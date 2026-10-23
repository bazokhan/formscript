import { durationMs } from './duration.js';

/** The HTTP methods a request may use (§8.7). */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD';

export const HTTP_METHODS: readonly HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
];

/** The replay conflict policies of §11.3. */
export type ConflictPolicy = 'retry' | 'skip' | 'fail';

export const CONFLICT_POLICIES: readonly ConflictPolicy[] = ['retry', 'skip', 'fail'];

/** The cache lifetimes of §11.6: the five named values, or an explicit duration. */
export type CachePolicy = 'none' | '5m' | '1h' | '24h' | '7d' | { readonly duration: string };

export const NAMED_CACHE_POLICIES = ['none', '5m', '1h', '24h', '7d'] as const;

/** The default method of an action (§8.7). */
export const DEFAULT_ACTION_METHOD: HttpMethod = 'POST';

/** The default method of a source (§8.7). */
export const DEFAULT_SOURCE_METHOD: HttpMethod = 'GET';

/** The default replay conflict policy of an action (Spec-11.10). */
export const DEFAULT_CONFLICT_POLICY: ConflictPolicy = 'skip';

/** The default cache lifetime of a source (§8.7). */
export const DEFAULT_CACHE_POLICY: CachePolicy = 'none';

/** The evaluated values of the parameters of a request (§8.7). */
export type ParameterMap = Readonly<Record<string, unknown>>;
/** A resolved `action` declaration; the runtime owns transport, auth and serialisation (Spec-11.1). */
export interface ActionDeclaration {
  readonly kind: 'action';
  readonly name: string;
  readonly method: HttpMethod;
  readonly url: string;
  /** The query parameters the action sends. */
  readonly params: ParameterMap;
  /** The headers the host owns; the runtime owns auth (Spec-11.1). */
  readonly headers: Readonly<Record<string, string>>;
  /** The request body; `$form.output` when the action declares none (Spec-11.4). */
  readonly body?: unknown;
  /** The resolved `when` guard; the entity applies only when it is exactly `true` (Spec-8.2). */
  readonly when?: boolean;
  readonly timeout?: number;
  /** The number of retries the action may make (Spec-11.3). */
  readonly retry: number;
  /** The replay conflict policy (Spec-11.10). */
  readonly conflict: ConflictPolicy;
  /** Whether the document declared `conflict` rather than taking the default. */
  readonly conflictDeclared: boolean;
}

/** A resolved `source` declaration (§11.2). */
export interface SourceDeclaration {
  readonly kind: 'source';
  readonly name: string;
  readonly method: HttpMethod;
  readonly url: string;
  /** The query parameters the source sends (§8.7). */
  readonly params: ParameterMap;
  /** The headers the host owns; the runtime owns auth (Spec-11.1). */
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: unknown;
  /** The resolved `when` guard (Spec-8.2). */
  readonly when?: boolean;
  readonly timeout?: number;
  /** How long a fetched value stays cached (Spec-11.6). */
  readonly cache: CachePolicy;
}

export function isHttpMethod(value: unknown): value is HttpMethod {
  return typeof value === 'string' && (HTTP_METHODS as readonly string[]).includes(value);
}

export function isConflictPolicy(value: unknown): value is ConflictPolicy {
  return typeof value === 'string' && (CONFLICT_POLICIES as readonly string[]).includes(value);
}

export function isCachePolicy(value: unknown): value is CachePolicy {
  if (typeof value === 'string') {
    return (NAMED_CACHE_POLICIES as readonly string[]).includes(value);
  }
  if (typeof value === 'object' && value !== null && 'duration' in value) {
    const duration = (value as { duration: unknown }).duration;
    return typeof duration === 'string' && duration.length > 0;
  }
  return false;
}

/** The lifetime of a cache policy in milliseconds; an explicit duration is calendar-relative (Spec-3.12). */
export function cacheDurationMs(policy: CachePolicy, now: number): number {
  if (typeof policy === 'object') return durationMs(policy.duration, now);
  switch (policy) {
    case 'none':
      return 0;
    case '5m':
      return 5 * 60 * 1000;
    case '1h':
      return 60 * 60 * 1000;
    case '24h':
      return 24 * 60 * 60 * 1000;
    case '7d':
      return 7 * 24 * 60 * 60 * 1000;
    default:
      return 0;
  }
}
