import type {
  RenderErrorEntry,
  RenderErrorSummaryIntent,
  RenderMessageIntent,
  RenderMessageLevel,
} from './intents.js';

export interface RenderIntentIdentity {
  readonly id: string;
  readonly name?: string;
}

export interface ErrorSummaryOptions extends RenderIntentIdentity {
  readonly hint?: string;
  readonly help?: string;
}

/** The error summary of §13.4; every entry names the field it links to. */
export function errorSummaryIntent(
  errors: readonly RenderErrorEntry[],
  options: ErrorSummaryOptions,
): RenderErrorSummaryIntent {
  return {
    intent: 'RenderErrorSummary',
    id: options.id,
    name: options.name ?? options.id,
    label: options.name,
    hint: options.hint,
    help: options.help,
    required: false,
    readOnly: true,
    editable: false,
    errors,
  };
}

export interface MessageOptions extends RenderIntentIdentity {
  readonly level?: RenderMessageLevel;
  readonly hint?: string;
  readonly help?: string;
}

/** An inline message, announced to assistive technology (§15.2). */
export function messageIntent(message: string, options: MessageOptions): RenderMessageIntent {
  return {
    intent: 'RenderMessage',
    id: options.id,
    name: options.name ?? options.id,
    label: options.name,
    hint: options.hint,
    help: options.help,
    required: false,
    readOnly: true,
    editable: false,
    message,
    level: options.level ?? 'info',
  };
}
