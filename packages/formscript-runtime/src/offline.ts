import { diagnostic, type Diagnostic } from '@formscript/errors';
import { submittableRefusal } from './execute.js';
import type { ActionDeclaration, ConflictPolicy } from './declaration.js';
import {
  submissionId as mintSubmissionId,
  withSubmissionIdentity,
  type RequestDescription,
} from './request.js';
import { isPreconditionFailure, isSuccessStatus, type Clock, type Transport } from './transport.js';

/** A submission that has not reached the server yet. */
export interface QueuedSubmission {
  readonly id: string;
  readonly action: string;
  readonly request: RequestDescription;
  /** The conflict policy the action declared when it was queued (Spec-11.10). */
  readonly conflict: ConflictPolicy;
  readonly enqueuedAt: number;
}

/** The durable storage of the queue; a runtime operating offline must preserve submissions (Spec-11.9). */
export interface OfflineStore {
  /** Appends a submission; throws `QueueFullError` when the queue is full. */
  append(entry: QueuedSubmission): Promise<void>;
  /** The queued submissions, in submission order. */
  list(): Promise<readonly QueuedSubmission[]>;
  remove(id: string): Promise<void>;
}

/** Thrown by a store when the queue cannot take another submission. */
export class QueueFullError extends Error {
  constructor(message = 'the offline queue is full') {
    super(message);
    this.name = 'QueueFullError';
  }
}

export type EnqueueResult =
  | { readonly ok: true; readonly entry: QueuedSubmission }
  | { readonly ok: false; readonly diagnostic: Diagnostic };

export type ReplayOutcomeKind = 'replayed' | 'skipped' | 'failed' | 'conflicted';

export interface ReplayOutcome {
  readonly id: string;
  readonly action: string;
  readonly outcome: ReplayOutcomeKind;
  readonly status?: number;
  readonly diagnostic?: Diagnostic;
}

/** The durable queue of unsent submissions; replay happens in submission order (Spec-11.9). */
export class OfflineQueue {
  private counter = 0;

  constructor(
    private readonly store: OfflineStore,
    private readonly clock: Clock,
  ) {}

  /**
   * Queues a submission, keeping the conflict policy of its action (Spec-11.10).
   *
   * The queue mints the identity of the submission and puts it on the request
   * it stores, so the identity survives the queue: a replay sends the same one
   * a first attempt would have sent (Spec-11.12).
   */
  async enqueue(
    action: ActionDeclaration,
    request: RequestDescription,
    options: { readonly submittable?: boolean; readonly allowUnsubmittable?: boolean } = {},
  ): Promise<EnqueueResult> {
    const refusal = submittableRefusal(action.name, options.submittable, options.allowUnsubmittable);
    if (refusal !== null) return { ok: false, diagnostic: refusal };
    this.counter += 1;
    const now = this.clock.now();
    const identity = mintSubmissionId(now, this.counter);
    const entry: QueuedSubmission = {
      id: identity,
      action: action.name,
      request: withSubmissionIdentity(request, identity),
      conflict: action.conflict,
      enqueuedAt: now,
    };
    try {
      await this.store.append(entry);
    } catch (error) {
      if (error instanceof QueueFullError) {
        return {
          ok: false,
          diagnostic: diagnostic('E-IO-04', { message: 'the offline queue is full' }),
        };
      }
      throw error;
    }
    return { ok: true, entry };
  }

  /** The queued submissions, in submission order. */
  async list(): Promise<readonly QueuedSubmission[]> {
    return this.store.list();
  }

  /** Replays the queue in submission order, each entry following its conflict policy (Spec-11.10). */
  async replay(transport: Transport): Promise<readonly ReplayOutcome[]> {
    const entries = await this.store.list();
    const outcomes: ReplayOutcome[] = [];

    for (const entry of entries) {
      if (entry.conflict === 'skip') {
        await this.store.remove(entry.id);
        outcomes.push({ id: entry.id, action: entry.action, outcome: 'skipped' });
        continue;
      }

      if (entry.conflict === 'fail') {
        outcomes.push({
          id: entry.id,
          action: entry.action,
          outcome: 'failed',
          diagnostic: diagnostic('E-IO-02', {
            message: `the submission '${entry.id}' conflicts with the server and was not replayed`,
          }),
        });
        break;
      }

      let status: number | undefined;
      try {
        const response = await transport.send({
          method: entry.request.method,
          url: entry.request.url,
          headers: entry.request.headers,
          body: entry.request.body,
          timeout: entry.request.timeout,
        });
        status = response.status;
        if (isPreconditionFailure(response.status)) {
          // The record moved on while the submission waited in the queue. It is
          // kept, not dropped and not re-sent: the host has to read the record
          // again and decide what the queued submission means now.
          outcomes.push({
            id: entry.id,
            action: entry.action,
            outcome: 'conflicted',
            status: response.status,
            diagnostic: diagnostic('E-IO-02', {
              message: `the submission '${entry.id}' was refused: the record changed since it was read`,
              context: { status: response.status },
            }),
          });
          break;
        }
        if (!isSuccessStatus(response.status)) {
          outcomes.push({
            id: entry.id,
            action: entry.action,
            outcome: 'failed',
            status: response.status,
            diagnostic: diagnostic('E-IO-02', {
              message: `the submission '${entry.id}' failed`,
              context: { status: response.status },
            }),
          });
          break;
        }
      } catch {
        outcomes.push({
          id: entry.id,
          action: entry.action,
          outcome: 'failed',
          diagnostic: diagnostic('E-IO-02', {
            message: `the submission '${entry.id}' could not be sent`,
          }),
        });
        break;
      }

      await this.store.remove(entry.id);
      outcomes.push({ id: entry.id, action: entry.action, outcome: 'replayed', status });
    }

    return outcomes;
  }
}
