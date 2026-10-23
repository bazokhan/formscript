import type { Diagnostic } from '@formscript/errors';
import type { TransportResponse } from './transport.js';

/** The status of an action (Spec-11.2); a normal derived value a form can branch on. */
export type ActionStatus = 'idle' | 'pending' | 'success' | 'error';

export const ACTION_STATUSES: readonly ActionStatus[] = ['idle', 'pending', 'success', 'error'];

/** The status of a source; the vocabulary mirrors the action status of Spec-11.2. */
export type SourceStatus = 'idle' | 'pending' | 'success' | 'error';

export const SOURCE_STATUSES: readonly SourceStatus[] = ['idle', 'pending', 'success', 'error'];

export interface ActionState {
  readonly name: string;
  readonly status: ActionStatus;
  readonly response?: TransportResponse;
  readonly diagnostic?: Diagnostic;
}

export interface SourceState {
  readonly name: string;
  readonly status: SourceStatus;
  readonly value?: unknown;
  readonly diagnostic?: Diagnostic;
}

export function isActionStatus(value: unknown): value is ActionStatus {
  return typeof value === 'string' && (ACTION_STATUSES as readonly string[]).includes(value);
}

export function isSourceStatus(value: unknown): value is SourceStatus {
  return typeof value === 'string' && (SOURCE_STATUSES as readonly string[]).includes(value);
}

/** Holds the status of every action, so `$submit_application.status` reads a derived value. */
export class ActionStatusStore {
  private readonly states = new Map<string, ActionState>();

  status(name: string): ActionStatus {
    return this.states.get(name)?.status ?? 'idle';
  }

  state(name: string): ActionState | undefined {
    return this.states.get(name);
  }

  set(
    name: string,
    status: ActionStatus,
    extra: { response?: TransportResponse; diagnostic?: Diagnostic } = {},
  ): void {
    this.states.set(name, { name, status, ...extra });
  }
}
