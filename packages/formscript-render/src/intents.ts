/** The fourteen render intents of §15.2; a renderer maps them to platform widgets. */
export const RENDER_INTENT_KINDS = [
  'RenderTextInput',
  'RenderNumberInput',
  'RenderChoice',
  'RenderMultiSelect',
  'RenderDate',
  'RenderToggle',
  'RenderFile',
  'RenderSignature',
  'RenderLocation',
  'RenderGroup',
  'RenderRepeat',
  'RenderProgress',
  'RenderErrorSummary',
  'RenderMessage',
] as const;

export type RenderIntentKind = (typeof RENDER_INTENT_KINDS)[number];

/** A choice option: the stored value and the label a person reads (Spec-4.25). */
export interface RenderOption {
  readonly value: string;
  readonly label?: string;
  /** `true` when the label is computed by an expression rather than written down. */
  readonly computed: boolean;
}

export type RenderMessageLevel = 'info' | 'warning' | 'error';

/** One failing field in the error summary of §13.4. */
export interface RenderErrorEntry {
  readonly id: string;
  readonly code: string;
  readonly message: string;
}

/** What every intent carries, whatever its widget. */
export interface RenderIntentCommon {
  readonly intent: RenderIntentKind;
  /** The stable identity a renderer preserves across re-renders (Spec-15.4). */
  readonly id: string;
  readonly name: string;
  readonly label?: string;
  readonly hint?: string;
  readonly help?: string;
  readonly required: boolean;
  readonly readOnly: boolean;
  /** `false` for a derived field that is not overridable (Spec-7.4). */
  readonly editable: boolean;
}

export interface RenderTextInputIntent extends RenderIntentCommon {
  readonly intent: 'RenderTextInput';
  readonly placeholder?: string;
  readonly unit?: string;
}

export interface RenderNumberInputIntent extends RenderIntentCommon {
  readonly intent: 'RenderNumberInput';
  readonly placeholder?: string;
  readonly unit?: string;
  readonly format?: string;
}

export interface RenderChoiceIntent extends RenderIntentCommon {
  readonly intent: 'RenderChoice';
  readonly options: readonly RenderOption[];
  /** The `source` the choice set comes from, when there is one (Spec-4.26). */
  readonly optionsFrom?: string;
  /** The `choice` entity's inline flag (§8.1). */
  readonly inline?: boolean;
}

export interface RenderMultiSelectIntent extends RenderIntentCommon {
  readonly intent: 'RenderMultiSelect';
  readonly options: readonly RenderOption[];
  readonly optionsFrom?: string;
}

export interface RenderDateIntent extends RenderIntentCommon {
  readonly intent: 'RenderDate';
  readonly format?: string;
}

export interface RenderToggleIntent extends RenderIntentCommon {
  readonly intent: 'RenderToggle';
}

export interface RenderFileIntent extends RenderIntentCommon {
  readonly intent: 'RenderFile';
  readonly mime?: string;
  readonly maxSize?: number;
}

export interface RenderSignatureIntent extends RenderIntentCommon {
  readonly intent: 'RenderSignature';
}

export interface RenderLocationIntent extends RenderIntentCommon {
  readonly intent: 'RenderLocation';
}

export interface RenderGroupIntent extends RenderIntentCommon {
  readonly intent: 'RenderGroup';
}

export interface RenderRepeatIntent extends RenderIntentCommon {
  readonly intent: 'RenderRepeat';
  readonly addLabel?: string;
  readonly removeLabel?: string;
  readonly min?: number;
  readonly max?: number;
}

export interface RenderProgressIntent extends RenderIntentCommon {
  readonly intent: 'RenderProgress';
  /** The zero-based index of the page being shown. */
  readonly index?: number;
  /** The number of pages in the form. */
  readonly total?: number;
}

export interface RenderErrorSummaryIntent extends RenderIntentCommon {
  readonly intent: 'RenderErrorSummary';
  readonly errors: readonly RenderErrorEntry[];
}

export interface RenderMessageIntent extends RenderIntentCommon {
  readonly intent: 'RenderMessage';
  readonly message: string;
  readonly level: RenderMessageLevel;
}

export type RenderIntent =
  | RenderTextInputIntent
  | RenderNumberInputIntent
  | RenderChoiceIntent
  | RenderMultiSelectIntent
  | RenderDateIntent
  | RenderToggleIntent
  | RenderFileIntent
  | RenderSignatureIntent
  | RenderLocationIntent
  | RenderGroupIntent
  | RenderRepeatIntent
  | RenderProgressIntent
  | RenderErrorSummaryIntent
  | RenderMessageIntent;
