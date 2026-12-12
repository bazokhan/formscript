import type { HttpMethod } from './declaration.js';

/** The request the runtime hands to the host's transport. */
export interface TransportRequest {
  readonly method: HttpMethod;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly timeout?: number;
}

/** What the host's transport reports back. */
export interface TransportResponse {
  readonly status: number;
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}

/** The transport the host must supply; the runtime owns the request, never the network (Spec-11.1). */
export interface Transport {
  send(request: TransportRequest): Promise<TransportResponse>;
}

/** The clock the host must supply. */
export interface Clock {
  /** The current time in epoch milliseconds. */
  now(): number;
  /** Waits for the given number of milliseconds. */
  sleep(ms: number): Promise<void>;
}

/** Thrown by a transport when the request did not complete in time. */
export class TransportTimeoutError extends Error {
  constructor(message = 'the request timed out') {
    super(message);
    this.name = 'TransportTimeoutError';
  }
}

/** Whether a response status is a success. */
export function isSuccessStatus(status: number): boolean {
  return status >= 200 && status < 300;
}

/** Whether a response status is a client error, which is never retried (Spec-11.3). */
export function isClientErrorStatus(status: number): boolean {
  return status >= 400 && status < 500;
}

/**
 * Whether a response means the write was refused because the record changed
 * since it was read (409 Conflict or 412 Precondition Failed). A conflict is
 * never retried: re-sending the same write would be refused again.
 */
export function isPreconditionFailure(status: number): boolean {
  return status === 409 || status === 412;
}
