import type { RenderIntent, RenderIntentKind } from './intents.js';

/** A renderer obligation that a set of intents does not satisfy. */
export interface RenderObligation {
  readonly id: string;
  readonly spec: string;
  readonly message: string;
  readonly path?: string;
  readonly severity: 'error' | 'warning';
}

/** The intents that stand for a control a person fills in, or a labelled region. */
const NEEDS_LABEL: ReadonlySet<RenderIntentKind> = new Set<RenderIntentKind>([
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
]);

/** The statically checkable part of §15.3: a label, an identity, no placeholder alone. */
export function checkRenderObligations(intents: readonly RenderIntent[]): readonly RenderObligation[] {
  const obligations: RenderObligation[] = [];

  for (const intent of intents) {
    if (intent.id.trim() === '') {
      obligations.push({
        id: 'RENDER-IDENTITY-STABLE',
        spec: 'Spec-15.4',
        message: `the intent '${intent.intent}' has no stable identity`,
        path: intent.name,
        severity: 'error',
      });
    }

    if (!NEEDS_LABEL.has(intent.intent)) continue;

    const hasLabel = intent.label !== undefined && intent.label.trim() !== '';
    if (hasLabel) continue;

    const hasPlaceholder =
      'placeholder' in intent &&
      intent.placeholder !== undefined &&
      intent.placeholder.trim() !== '';
    obligations.push({
      id: hasPlaceholder ? 'RENDER-PLACEHOLDER-NOT-SOLE' : 'RENDER-LABEL-PRESENT',
      spec: hasPlaceholder ? 'Spec-13.2' : 'Spec-15.4',
      message: hasPlaceholder
        ? `'${intent.name}' has a placeholder but no label; a placeholder must not be the only user-facing text`
        : `'${intent.name}' renders a control with no label`,
      path: intent.name,
      severity: 'error',
    });
  }

  return obligations;
}

/** The coverage rule of Spec-15.2: an unmapped intent is surfaced as a warning. */
export function checkIntentCoverage(
  intents: readonly RenderIntent[],
  mapped: readonly RenderIntentKind[],
): readonly RenderObligation[] {
  const known = new Set<RenderIntentKind>(mapped);
  const reported = new Set<RenderIntentKind>();
  const obligations: RenderObligation[] = [];

  for (const intent of intents) {
    if (known.has(intent.intent) || reported.has(intent.intent)) continue;
    reported.add(intent.intent);
    obligations.push({
      id: 'RENDER-INTENT-UNMAPPED',
      spec: 'Spec-15.2',
      message: `the renderer does not map the intent '${intent.intent}'`,
      severity: 'warning',
    });
  }

  return obligations;
}
