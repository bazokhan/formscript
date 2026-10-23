/** The status of an action (Spec-6.3, Spec-11.2). */
export type ActionStatus = 'idle' | 'pending' | 'success' | 'error';

export const ACTION_STATUSES: readonly ActionStatus[] = ['idle', 'pending', 'success', 'error'];

/** The status of a source (Spec-6.3, Spec-11.7). */
export type SourceStatus = 'idle' | 'pending' | 'ready' | 'error';

export const SOURCE_STATUSES: readonly SourceStatus[] = ['idle', 'pending', 'ready', 'error'];

export function isActionStatus(value: unknown): value is ActionStatus {
  return typeof value === 'string' && (ACTION_STATUSES as readonly string[]).includes(value);
}

export function isSourceStatus(value: unknown): value is SourceStatus {
  return typeof value === 'string' && (SOURCE_STATUSES as readonly string[]).includes(value);
}
