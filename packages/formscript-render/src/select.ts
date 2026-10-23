import type { RenderDeclaration, RenderType } from './declaration.js';
import type {
  RenderChoiceIntent,
  RenderIntent,
  RenderIntentCommon,
  RenderIntentKind,
  RenderMultiSelectIntent,
  RenderOption,
} from './intents.js';

/** Why a declaration produced no intent. */
export type RenderSkipReason =
  /** The entity is inapplicable and therefore not rendered (Spec-8.3). */
  | 'inapplicable'
  /** The field declares no `type`, which Spec-7.6 makes required. */
  | 'missing-type'
  /** `options` require a `string` or `enum` type (Spec-4.24). */
  | 'options-type-conflict';

interface Selection {
  readonly intent?: RenderIntent;
  readonly skip?: RenderSkipReason;
}

/** `options` and `optionsFrom` both make a field a constrained selection. */
function hasChoiceSource(declaration: RenderDeclaration): boolean {
  if (declaration.optionsFrom !== undefined) return true;
  if (declaration.optionsSource === 'declared') return true;
  return declaration.options !== undefined && declaration.optionsSource !== 'enum-type';
}

/** The only types a choice set may constrain (Spec-4.24, Spec-4.27). */
function isChoiceType(type: RenderType): boolean {
  return type.kind === 'enum' || (type.kind === 'scalar' && type.name === 'string');
}

function common(declaration: RenderDeclaration, intent: RenderIntentKind): RenderIntentCommon {
  const readOnly = declaration.readOnly;
  return {
    intent,
    id: declaration.id,
    name: declaration.name,
    label: declaration.label,
    hint: declaration.hint,
    help: declaration.help,
    required: declaration.required,
    readOnly,
    editable: !readOnly && (!declaration.derived || declaration.overridable),
  };
}

function choiceOptions(declaration: RenderDeclaration): readonly RenderOption[] {
  if (declaration.options !== undefined) return declaration.options;
  const type = declaration.type;
  if (type !== undefined && type.kind === 'enum') return type.options;
  return [];
}

function multiSelectOptions(declaration: RenderDeclaration): readonly RenderOption[] {
  if (declaration.options !== undefined) return declaration.options;
  const type = declaration.type;
  if (type !== undefined && type.kind === 'array' && type.element.kind === 'enum') {
    return type.element.options;
  }
  return [];
}

/** The intent a type selects, or `undefined` when the type selects none. */
function intentForType(type: RenderType): RenderIntentKind | undefined {
  switch (type.kind) {
    case 'scalar':
      switch (type.name) {
        case 'string':
          return 'RenderTextInput';
        case 'number':
        case 'integer':
          return 'RenderNumberInput';
        case 'boolean':
          return 'RenderToggle';
        case 'signature':
          return 'RenderSignature';
        case 'location':
          return 'RenderLocation';
        default:
          return undefined;
      }
    case 'date':
      return type.name === 'duration' ? 'RenderTextInput' : 'RenderDate';
    case 'enum':
      return 'RenderChoice';
    case 'file':
      return 'RenderFile';
    case 'geo':
      return 'RenderLocation';
    case 'object':
      return 'RenderGroup';
    case 'array':
      return 'RenderMultiSelect';
    case 'any':
      return 'RenderTextInput';
    default:
      return undefined;
  }
}

function buildIntent(declaration: RenderDeclaration, kind: RenderIntentKind): RenderIntent {
  const type = declaration.type;
  switch (kind) {
    case 'RenderTextInput':
      return {
        ...common(declaration, kind),
        intent: kind,
        placeholder: declaration.placeholder,
        unit: declaration.unit,
      };
    case 'RenderNumberInput':
      return {
        ...common(declaration, kind),
        intent: kind,
        placeholder: declaration.placeholder,
        unit: declaration.unit,
        format: declaration.format,
      };
    case 'RenderChoice': {
      const intent: RenderChoiceIntent = {
        ...common(declaration, kind),
        intent: kind,
        options: choiceOptions(declaration),
        optionsFrom: declaration.optionsFrom,
        inline: declaration.inline,
      };
      return intent;
    }
    case 'RenderMultiSelect': {
      const intent: RenderMultiSelectIntent = {
        ...common(declaration, kind),
        intent: kind,
        options: multiSelectOptions(declaration),
        optionsFrom: declaration.optionsFrom,
      };
      return intent;
    }
    case 'RenderDate':
      return {
        ...common(declaration, kind),
        intent: kind,
        format: declaration.format ?? (type?.kind === 'date' ? type.format : undefined),
      };
    case 'RenderToggle':
      return { ...common(declaration, kind), intent: kind };
    case 'RenderFile':
      return {
        ...common(declaration, kind),
        intent: kind,
        mime: type?.kind === 'file' ? type.mime : undefined,
        maxSize: type?.kind === 'file' ? type.maxSize : undefined,
      };
    case 'RenderSignature':
      return { ...common(declaration, kind), intent: kind };
    case 'RenderLocation':
      return { ...common(declaration, kind), intent: kind };
    case 'RenderGroup':
      return { ...common(declaration, kind), intent: kind };
    case 'RenderRepeat':
      return {
        ...common(declaration, kind),
        intent: kind,
        addLabel: declaration.addLabel,
        removeLabel: declaration.removeLabel,
        min: declaration.min,
        max: declaration.max,
      };
    case 'RenderProgress':
      return {
        ...common(declaration, kind),
        intent: kind,
        index: declaration.index,
        total: declaration.total,
      };
    case 'RenderErrorSummary':
      return { ...common(declaration, kind), intent: kind, errors: [] };
    case 'RenderMessage':
      return { ...common(declaration, kind), intent: kind, message: '', level: 'info' };
    default:
      return { ...common(declaration, kind), intent: kind };
  }
}

function selectWidget(declaration: RenderDeclaration): Selection {
  const kind = declaration.kind;
  if (kind === 'group' || kind === 'section') {
    return { intent: buildIntent(declaration, 'RenderGroup') };
  }
  if (kind === 'repeat') return { intent: buildIntent(declaration, 'RenderRepeat') };
  if (kind === 'page') return { intent: buildIntent(declaration, 'RenderProgress') };

  const type = declaration.type;
  if (type === undefined) return { skip: 'missing-type' };
  if (hasChoiceSource(declaration) && !isChoiceType(type)) {
    return { skip: 'options-type-conflict' };
  }
  if (kind === 'choice') return { intent: buildIntent(declaration, 'RenderChoice') };
  if (hasChoiceSource(declaration)) return { intent: buildIntent(declaration, 'RenderChoice') };
  if (type.kind === 'enum') return { intent: buildIntent(declaration, 'RenderChoice') };

  const selected = intentForType(type);
  if (selected === undefined) return { skip: 'missing-type' };
  return { intent: buildIntent(declaration, selected) };
}

/** The intent a declaration selects, whatever its applicability (Spec-8.3). */
export function selectRenderIntent(declaration: RenderDeclaration): RenderIntent | undefined {
  return selectWidget(declaration).intent;
}

/** The reason a declaration produced no intent, if it produced none. */
export function renderSkipReason(declaration: RenderDeclaration): RenderSkipReason | undefined {
  if (declaration.applicable === false) return 'inapplicable';
  return selectWidget(declaration).skip;
}

/** The intent to present; an inapplicable entity is not rendered (Spec-8.3). */
export function computeRenderIntent(declaration: RenderDeclaration): RenderIntent | undefined {
  if (declaration.applicable === false) return undefined;
  return selectWidget(declaration).intent;
}

/** The intents of a set of declarations, in order, skipping the unrendered ones. */
export function computeRenderIntents(
  declarations: readonly RenderDeclaration[],
): readonly RenderIntent[] {
  const intents: RenderIntent[] = [];
  for (const declaration of declarations) {
    const intent = computeRenderIntent(declaration);
    if (intent !== undefined) intents.push(intent);
  }
  return intents;
}
