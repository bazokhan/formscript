import { Decimal } from '@formscript/decimal';
import { isError } from '@formscript/evaluator';
import { INAPPLICABLE, UNKNOWN } from '@formscript/types';
import type {
  ActionDeclaration,
  HttpMethod,
  ParameterMap,
  SourceDeclaration,
} from './declaration.js';

/** What happened to one parameter of a request. */
export type ParameterState = 'bound' | 'omitted' | 'failed';

/** Why a parameter was omitted or failed. */
export type ParameterReason = 'unknown' | 'inapplicable' | 'error';

export interface MappedParameter {
  readonly name: string;
  readonly state: ParameterState;
  /** The serialised values; empty when the parameter was omitted or failed. */
  readonly values: readonly string[];
  readonly reason?: ParameterReason;
}

/** A request the runtime is about to send. The transport is the host's. */
export interface RequestDescription {
  readonly method: HttpMethod;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly timeout?: number;
  /**
   * The identity of the submission this request belongs to (Spec-11.12).
   * It travels in `Idempotency-Key` unless the host names another header, and
   * it is the same on every attempt, so a receiver can recognise a retry.
   */
  readonly submissionId?: string;
  /**
   * The version of the record this request was built from. It travels in
   * `If-Match` unless the host names another header, and a server that has
   * moved on refuses the write instead of letting it overwrite the change.
   */
  readonly precondition?: string;
}

export type RequestBuildResult =
  | {
      readonly ok: true;
      readonly request: RequestDescription;
      readonly parameters: readonly MappedParameter[];
    }
  | {
      readonly ok: false;
      readonly reason: 'guard';
      readonly message: string;
      readonly parameters: readonly MappedParameter[];
    }
  | {
      readonly ok: false;
      readonly reason: 'error-value';
      readonly code: 'E-EVAL-07';
      readonly message: string;
      readonly parameters: readonly MappedParameter[];
    };

/** The values a host supplies when it asks for a request. */
export interface RequestOptions {
  /** The evaluated parameters; they replace the declaration's own. */
  readonly params?: ParameterMap;
  /** The resolved `when` guard (Spec-8.2). */
  readonly when?: boolean;
  /** `$form.output`, the projected output document (Spec-11.4). */
  readonly formOutput?: unknown;
  /** Headers the host owns; the runtime owns auth (Spec-11.1). */
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * The identity of this submission (Spec-11.12). The runtime mints one when
   * the host does not supply it, and reuses it on every retry.
   */
  readonly submissionId?: string;
  /** The header the identity travels in. Defaults to `Idempotency-Key`. */
  readonly submissionHeader?: string;
  /** The version of the record this request is based on, sent as `If-Match`. */
  readonly precondition?: string;
  /** The header the version travels in. Defaults to `If-Match`. */
  readonly preconditionHeader?: string;
}

/** The header a version precondition travels in unless the host names another. */
export const DEFAULT_PRECONDITION_HEADER = 'If-Match';

/** The header a submission identity travels in unless the host names another. */
export const DEFAULT_SUBMISSION_HEADER = 'Idempotency-Key';

/**
 * The identity of a submission: distinct per submission, stable across its
 * retries (Spec-11.12). The runtime that sends the submission assigns it; a
 * document may not compute it.
 */
export function submissionId(now: number, sequence: number): string {
  return `${now}-${sequence}`;
}

/**
 * Puts a version precondition on a request, unless the host already set that
 * header itself. A write that carries the version it was based on cannot
 * silently overwrite a change that landed in between: the server refuses it.
 */
export function withVersionPrecondition(
  request: RequestDescription,
  version: string,
  header: string = DEFAULT_PRECONDITION_HEADER,
): RequestDescription {
  const headers = hasHeader(request.headers, header)
    ? { ...request.headers }
    : { ...request.headers, [header]: version };
  return { ...request, headers, precondition: version };
}

/**
 * Puts a submission identity on a request, unless the host already set that
 * header itself. This is the one place that decides how the identity travels.
 */
export function withSubmissionIdentity(
  request: RequestDescription,
  identity: string,
  header: string = DEFAULT_SUBMISSION_HEADER,
): RequestDescription {
  const headers = hasHeader(request.headers, header)
    ? { ...request.headers }
    : { ...request.headers, [header]: identity };
  return { ...request, headers, submissionId: identity };
}

const OMIT = Symbol('formscript.omit');

type JsonResult = { readonly ok: true; readonly value: unknown } | { readonly ok: false };

function toJsonValue(value: unknown): JsonResult {
  if (value === UNKNOWN) return { ok: true, value: null };
  if (value === INAPPLICABLE) return { ok: true, value: OMIT };
  if (isError(value)) return { ok: false };
  if (value instanceof Decimal) return { ok: true, value: value.toString() };
  if (value instanceof Date) return { ok: true, value: value.toISOString() };
  if (Array.isArray(value)) {
    const items: unknown[] = [];
    for (const item of value) {
      const converted = toJsonValue(item);
      if (!converted.ok) return converted;
      if (converted.value !== OMIT) items.push(converted.value);
    }
    return { ok: true, value: items };
  }
  if (typeof value === 'object' && value !== null) {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      const converted = toJsonValue(item);
      if (!converted.ok) return converted;
      if (converted.value !== OMIT) result[key] = converted.value;
    }
    return { ok: true, value: result };
  }
  return { ok: true, value };
}

/** The JSON text of a request body, or `undefined` when there is no body. */
export function serializeBody(value: unknown): { ok: true; body?: string } | { ok: false } {
  if (value === undefined) return { ok: true };
  const converted = toJsonValue(value);
  if (!converted.ok) return { ok: false };
  if (converted.value === OMIT) return { ok: true };
  return { ok: true, body: JSON.stringify(converted.value) };
}

function parameterText(value: unknown): string {
  if (value === UNKNOWN || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value instanceof Decimal) return value.toString();
  if (typeof value === 'number') return String(value);
  if (value instanceof Date) return value.toISOString();
  const converted = toJsonValue(value);
  if (!converted.ok) return '';
  return JSON.stringify(converted.value) ?? '';
}

/** The parameter mapping rules: absent is empty (Spec-4.35), inapplicable is omitted (Spec-8.3). */
export function mapParameter(name: string, value: unknown): MappedParameter {
  if (isError(value)) return { name, state: 'failed', values: [], reason: 'error' };
  if (value === INAPPLICABLE) return { name, state: 'omitted', values: [], reason: 'inapplicable' };
  if (value === UNKNOWN || value === null || value === undefined) {
    return { name, state: 'bound', values: [''], reason: 'unknown' };
  }
  if (Array.isArray(value)) {
    const values: string[] = [];
    for (const item of value) {
      if (isError(item)) return { name, state: 'failed', values: [], reason: 'error' };
      if (item === INAPPLICABLE) continue;
      values.push(parameterText(item));
    }
    return { name, state: 'bound', values };
  }
  return { name, state: 'bound', values: [parameterText(value)] };
}

/** Maps every parameter of a request, in the order the map declares them. */
export function mapParameters(params: ParameterMap): readonly MappedParameter[] {
  return Object.entries(params).map(([name, value]) => mapParameter(name, value));
}

function buildUrl(url: string, parameters: readonly MappedParameter[]): string {
  const pairs: string[] = [];
  for (const parameter of parameters) {
    if (parameter.state !== 'bound') continue;
    for (const value of parameter.values) {
      pairs.push(`${encodeURIComponent(parameter.name)}=${encodeURIComponent(value)}`);
    }
  }
  if (pairs.length === 0) return url;
  return `${url}${url.includes('?') ? '&' : '?'}${pairs.join('&')}`;
}

function hasHeader(headers: Readonly<Record<string, string>>, name: string): boolean {
  const wanted = name.toLowerCase();
  return Object.keys(headers).some((key) => key.toLowerCase() === wanted);
}

/** Builds the request of a declaration. The function is pure. */
export function buildRequest(
  declaration: ActionDeclaration | SourceDeclaration,
  options: RequestOptions = {},
): RequestBuildResult {
  const guard = options.when ?? declaration.when ?? true;
  if (guard !== true) {
    return {
      ok: false,
      reason: 'guard',
      message: `the ${declaration.kind} '${declaration.name}' does not apply`,
      parameters: [],
    };
  }

  const parameters = mapParameters(options.params ?? declaration.params);
  const failed = parameters.find((parameter) => parameter.state === 'failed');
  if (failed !== undefined) {
    return {
      ok: false,
      reason: 'error-value',
      code: 'E-EVAL-07',
      message: `the parameter '${failed.name}' carries the error value`,
      parameters,
    };
  }

  const bodyValue =
    declaration.kind === 'action'
      ? declaration.body !== undefined
        ? declaration.body
        : options.formOutput
      : declaration.body;
  const serialized = serializeBody(bodyValue);
  if (!serialized.ok) {
    return {
      ok: false,
      reason: 'error-value',
      code: 'E-EVAL-07',
      message: `the ${declaration.kind} '${declaration.name}' carries the error value`,
      parameters,
    };
  }

  const headers: Record<string, string> = { ...declaration.headers, ...options.headers };
  if (serialized.body !== undefined && !hasHeader(headers, 'content-type')) {
    headers['content-type'] = 'application/json';
  }

  const request: RequestDescription = {
    method: declaration.method,
    url: buildUrl(declaration.url, parameters),
    headers,
    body: serialized.body,
    timeout: declaration.timeout,
  };

  let built = request;
  if (options.submissionId !== undefined) {
    built = withSubmissionIdentity(built, options.submissionId, options.submissionHeader);
  }
  if (options.precondition !== undefined) {
    built = withVersionPrecondition(built, options.precondition, options.preconditionHeader);
  }

  return { ok: true, request: built, parameters };
}

/** Builds the request of a source (§11.2). */
export function buildSourceRequest(
  source: SourceDeclaration,
  options: RequestOptions = {},
): RequestBuildResult {
  return buildRequest(source, options);
}

/** Builds the request of an action; its body is `$form.output` unless it declares one (Spec-11.4). */
export function buildActionRequest(
  action: ActionDeclaration,
  options: RequestOptions = {},
): RequestBuildResult {
  return buildRequest(action, options);
}
