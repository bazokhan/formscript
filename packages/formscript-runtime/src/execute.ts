import { diagnostic, type Diagnostic } from '@formscript/errors';
import type { ActionDeclaration, ParameterMap } from './declaration.js';
import { buildActionRequest, submissionId as mintSubmissionId, type RequestDescription } from './request.js';
import type { ActionStatus } from './status.js';
import {
  isClientErrorStatus,
  isSuccessStatus,
  TransportTimeoutError,
  type Clock,
  type Transport,
  type TransportResponse,
} from './transport.js';

/** The first delay of the exponential backoff of Spec-11.3. */
export const RETRY_BASE_DELAY_MS = 1000;

export interface ActionExecutionOptions {
  readonly transport: Transport;
  readonly clock: Clock;
  /** `$form.output`, the projected output document (Spec-11.4). */
  readonly formOutput?: unknown;
  readonly params?: ParameterMap;
  /** The resolved `when` guard (Spec-8.2). */
  readonly when?: boolean;
  /** The source of the jitter of the backoff; the host owns it. */
  readonly random?: () => number;
  /**
   * The identity of this submission (Spec-11.12). Supply it when the host
   * already minted one, for example to keep it across a restart; the runtime
   * mints one when it is absent and reuses it on every attempt.
   */
  readonly submissionId?: string;
}

/**
 * The fallback source of submission identities: one counter for the process.
 *
 * A host that needs identities to survive a restart supplies its own, because
 * a counter that restarts with the process can repeat one.
 */
let fallbackSequence = 0;

function nextSubmissionId(clock: Clock): string {
  fallbackSequence += 1;
  return mintSubmissionId(clock.now(), fallbackSequence);
}

export interface ActionExecution {
  readonly status: ActionStatus;
  /** The number of requests the runtime sent. */
  readonly attempts: number;
  readonly response?: TransportResponse;
  readonly diagnostics: readonly Diagnostic[];
  readonly request?: RequestDescription;
}

/** The delay before the next attempt: exponential backoff with jitter (Spec-11.3). */
export function retryDelayMs(attempt: number, random: () => number = Math.random): number {
  const exponential = RETRY_BASE_DELAY_MS * 2 ** Math.max(0, attempt - 1);
  return Math.floor(exponential * (0.5 + 0.5 * random()));
}

/** Whether the action may be tried again; a 4xx response is never retried (Spec-11.3). */
export function canRetry(
  action: ActionDeclaration,
  attempts: number,
  response?: TransportResponse,
): boolean {
  if (attempts > action.retry) return false;
  if (response !== undefined && isClientErrorStatus(response.status)) return false;
  return true;
}

function toTransportRequest(request: RequestDescription): {
  method: RequestDescription['method'];
  url: string;
  headers: Readonly<Record<string, string>>;
  body?: string;
  timeout?: number;
} {
  return {
    method: request.method,
    url: request.url,
    headers: request.headers,
    body: request.body,
    timeout: request.timeout,
  };
}

/** Runs an action; the status moves `idle` → `pending` → `success` or `error` (Spec-11.2). */
export async function executeAction(
  action: ActionDeclaration,
  options: ActionExecutionOptions,
): Promise<ActionExecution> {
  const identity = options.submissionId ?? nextSubmissionId(options.clock);
  const built = buildActionRequest(action, {
    params: options.params,
    when: options.when,
    formOutput: options.formOutput,
    submissionId: identity,
  });

  if (!built.ok) {
    if (built.reason === 'guard') {
      return { status: 'idle', attempts: 0, diagnostics: [] };
    }
    return {
      status: 'error',
      attempts: 0,
      diagnostics: [diagnostic('E-EVAL-07', { message: built.message })],
    };
  }

  const diagnostics: Diagnostic[] = [];
  let attempts = 0;

  for (;;) {
    attempts += 1;
    let response: TransportResponse;
    try {
      response = await options.transport.send(toTransportRequest(built.request));
    } catch (error) {
      if (error instanceof TransportTimeoutError) {
        diagnostics.push(
          diagnostic('E-IO-03', { message: `the action '${action.name}' timed out` }),
        );
        return { status: 'error', attempts, diagnostics, request: built.request };
      }
      diagnostics.push(
        diagnostic('E-IO-02', { message: `the action '${action.name}' could not be sent` }),
      );
      if (!canRetry(action, attempts)) {
        return { status: 'error', attempts, diagnostics, request: built.request };
      }
      await options.clock.sleep(retryDelayMs(attempts, options.random));
      continue;
    }

    if (isSuccessStatus(response.status)) {
      return { status: 'success', attempts, response, diagnostics, request: built.request };
    }

    diagnostics.push(
      diagnostic('E-IO-02', {
        message: `the action '${action.name}' failed`,
        context: { status: response.status },
      }),
    );
    if (!canRetry(action, attempts, response)) {
      return { status: 'error', attempts, response, diagnostics, request: built.request };
    }
    await options.clock.sleep(retryDelayMs(attempts, options.random));
  }
}
