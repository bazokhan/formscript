import type { Document } from '@formscript/ast';
import {
  buildCatalogue,
  collectEntities,
  flattenEntities,
  flattenRenderable,
  readOptions,
  resolveText,
} from './entities.js';
import { buildErrorSummary, type FieldError } from './summary.js';
import { buildAccessibleTree, findAccessibleNode } from './tree.js';

export type A11yRequirementId = string;

export interface A11yRequirement {
  readonly id: A11yRequirementId;
  readonly description: string;
  readonly appliesTo: readonly string[];
}

export interface A11yViolation {
  readonly requirement: A11yRequirementId;
  readonly message: string;
  readonly path?: string;
  readonly severity: 'error' | 'warning';
}

export const A11Y_REQUIREMENTS: readonly A11yRequirement[] = [
  {
    id: 'A11Y-LABEL-ASSOCIATED',
    description:
      'Every input has a programmatically associated label (§13.1, table row 1 — WCAG 3.3.2). §13.2 makes the label the accessible name.',
    appliesTo: ['field', 'choice'],
  },
  {
    id: 'A11Y-LABEL-RENDERABLE',
    description:
      'A runtime MUST render `label` (§13.3, Spec-13.3); a label that resolves to empty text leaves the control without an accessible name.',
    appliesTo: ['field', 'choice', 'group', 'repeat', 'section', 'page'],
  },
  {
    id: 'A11Y-NO-PLACEHOLDER-ONLY',
    description:
      'A `placeholder` MUST NOT be the only user-facing text for a field (§13.2, Spec-13.2; §13.1, table row 8 — WCAG 3.3.2).',
    appliesTo: ['field', 'choice'],
  },
  {
    id: 'A11Y-ERROR-TEXT',
    description:
      'Errors are identified in text, not by colour alone (§13.1, table row 2 — WCAG 1.4.1).',
    appliesTo: ['field', 'choice'],
  },
  {
    id: 'A11Y-ERROR-SUGGESTION',
    description:
      'Errors are described with a suggestion for correction (§13.1, table row 3 — WCAG 3.3.3).',
    appliesTo: ['field', 'choice'],
  },
  {
    id: 'A11Y-ERROR-SUMMARY',
    description:
      'An error summary on submit, focus moved to it (§13.1, table row 4 — WCAG 3.3.1). §13.3 (Spec-13.4) requires the summary to list every failing field.',
    appliesTo: ['field', 'choice'],
  },
  {
    id: 'A11Y-ERROR-SUMMARY-FOCUS',
    description:
      'Keyboard focus moves to the error summary (§13.3, Spec-13.4 item 2) and returns to it when a submission fails again (§13.3, Spec-13.5).',
    appliesTo: ['field', 'choice'],
  },
  {
    id: 'A11Y-ERROR-SUMMARY-LINKS',
    description:
      'Each error summary entry is rendered as a link to its field (§13.3, Spec-13.4 item 4).',
    appliesTo: ['field', 'choice'],
  },
  {
    id: 'A11Y-INLINE-DESCRIBEDBY',
    description:
      'Inline errors are linked to their control via `aria-describedby` (§13.1, table row 5 — WCAG 1.3.1), and the same message is rendered inline at the field (§13.3, Spec-13.4 item 5).',
    appliesTo: ['field', 'choice'],
  },
  {
    id: 'A11Y-FOCUS-VISIBLE',
    description:
      'Focus is visible at 2px minimum contrast (§13.1, table row 6 — WCAG 2.4.11). A renderer obligation; not decidable from the document.',
    appliesTo: ['field', 'choice', 'group', 'repeat', 'section', 'page'],
  },
  {
    id: 'A11Y-TARGET-SIZE',
    description:
      'Target size is at least 24×24 CSS px (§13.1, table row 7 — WCAG 2.5.8). A renderer obligation; not decidable from the document.',
    appliesTo: ['field', 'choice', 'group', 'repeat', 'section', 'page'],
  },
  {
    id: 'A11Y-CHANGE-OF-CONTEXT',
    description:
      'A change of context is announced (§13.1, table row 9 — WCAG 3.2.2). A conditional `page` changes the context when it is skipped (§7.15).',
    appliesTo: ['page'],
  },
  {
    id: 'A11Y-GROUP-REGION',
    description:
      '`group` and `repeat` MUST be exposed to assistive technology as labelled regions, `<fieldset>`/`<legend>` or equivalent (§13.4, Spec-13.6).',
    appliesTo: ['group', 'repeat'],
  },
  {
    id: 'A11Y-REPEAT-COUNT',
    description:
      'A repeated block MUST expose its item count to the user (§13.4, Spec-13.6). The count is runtime state.',
    appliesTo: ['repeat'],
  },
  {
    id: 'A11Y-OPTION-LABEL',
    description:
      'Every input has a programmatically associated label (§13.1, table row 1 — WCAG 3.3.2); the options of a choice need an accessible name of their own.',
    appliesTo: ['field', 'choice'],
  },
];

const SEVERITY: Readonly<Record<string, 'error' | 'warning'>> = {
  'A11Y-LABEL-ASSOCIATED': 'error',
  'A11Y-LABEL-RENDERABLE': 'error',
  'A11Y-NO-PLACEHOLDER-ONLY': 'error',
  'A11Y-ERROR-TEXT': 'error',
  'A11Y-ERROR-SUGGESTION': 'warning',
  'A11Y-ERROR-SUMMARY': 'error',
  'A11Y-ERROR-SUMMARY-FOCUS': 'error',
  'A11Y-ERROR-SUMMARY-LINKS': 'error',
  'A11Y-INLINE-DESCRIBEDBY': 'error',
  'A11Y-FOCUS-VISIBLE': 'warning',
  'A11Y-TARGET-SIZE': 'warning',
  'A11Y-CHANGE-OF-CONTEXT': 'warning',
  'A11Y-GROUP-REGION': 'error',
  'A11Y-REPEAT-COUNT': 'warning',
  'A11Y-OPTION-LABEL': 'warning',
};

const GENERIC_MESSAGES: ReadonlySet<string> = new Set([
  'invalid',
  'error',
  'not valid',
  'invalid value',
  'bad value',
  'failed',
  'failure',
]);

export interface A11yCheckOptions {
  readonly locale?: string;
  readonly errors?: readonly FieldError[];
  readonly repeatCounts?: Readonly<Record<string, number>>;
}

function isGenericMessage(message: string): boolean {
  const normalized = message.trim().toLowerCase().replace(/[.!]+$/, '');
  return GENERIC_MESSAGES.has(normalized);
}

/** Reports the §13 requirements a document does not meet. */
export function checkA11y(document: Document, options?: A11yCheckOptions): A11yViolation[] {
  const locale = options?.locale ?? document.form.meta.locale ?? 'default';
  const catalogue = buildCatalogue(document);
  const violations: A11yViolation[] = [];
  const push = (
    requirement: A11yRequirementId,
    message: string,
    path: string | undefined,
    severity?: 'error' | 'warning',
  ): void => {
    violations.push({
      requirement,
      message,
      path,
      severity: severity ?? SEVERITY[requirement] ?? 'error',
    });
  };

  for (const entity of flattenRenderable(collectEntities(document))) {
    const labelExpression = entity.attributes.get('label');
    const labelText = resolveText(labelExpression, catalogue, locale);
    const isInput = entity.kind === 'field' || entity.kind === 'choice';

    if (isInput && labelExpression === undefined) {
      push(
        'A11Y-LABEL-ASSOCIATED',
        `'${entity.path}' has no label, so it has no accessible name.`,
        entity.path,
      );
    }
    if (labelText !== undefined && labelText.trim() === '') {
      push(
        'A11Y-LABEL-RENDERABLE',
        `The label of '${entity.path}' resolves to empty text.`,
        entity.path,
      );
    }
    if (isInput && entity.attributes.has('placeholder') && labelExpression === undefined) {
      push(
        'A11Y-NO-PLACEHOLDER-ONLY',
        `'${entity.path}' has a placeholder but no label; a placeholder must not replace a label.`,
        entity.path,
      );
    }
    if ((entity.kind === 'group' || entity.kind === 'repeat') && labelExpression === undefined) {
      push(
        'A11Y-GROUP-REGION',
        `'${entity.path}' has no label to use as its legend, so it is not a labelled region.`,
        entity.path,
      );
    }
    if (entity.kind === 'page' && entity.attributes.has('when')) {
      push(
        'A11Y-CHANGE-OF-CONTEXT',
        `Page '${entity.path}' is conditional; the change of context must be announced.`,
        entity.path,
      );
    }
    for (const option of readOptions(entity)) {
      if (option.label === undefined && !option.computed) {
        push(
          'A11Y-OPTION-LABEL',
          `Option '${option.value}' of '${entity.path}' has no label; its accessible name falls back to the key.`,
          entity.path,
        );
      }
    }
    if (
      entity.kind === 'repeat' &&
      options?.repeatCounts !== undefined &&
      options.repeatCounts[entity.path] === undefined
    ) {
      push(
        'A11Y-REPEAT-COUNT',
        `Repeat '${entity.path}' does not expose an item count.`,
        entity.path,
      );
    }
  }

  const errors = options?.errors;
  if (errors !== undefined) {
    const summary = buildErrorSummary(errors, { document });
    const tree = buildAccessibleTree(document, { locale, errors });
    const declared = new Set<string>();
    for (const entity of flattenEntities(collectEntities(document))) {
      declared.add(entity.path);
      const id = resolveText(entity.attributes.get('id'), catalogue, locale);
      if (id !== undefined) declared.add(id);
    }
    for (const error of errors) {
      if (error.message.trim() === '') {
        push(
          'A11Y-ERROR-TEXT',
          `The error '${error.code}' on '${error.fieldId}' carries no text.`,
          error.fieldId,
        );
      } else if (isGenericMessage(error.message)) {
        push(
          'A11Y-ERROR-SUGGESTION',
          `The error '${error.code}' on '${error.fieldId}' suggests no correction.`,
          error.fieldId,
        );
      }
      const node = findAccessibleNode(tree, error.fieldId);
      if (node === undefined) {
        if (declared.has(error.fieldId)) {
          push(
            'A11Y-ERROR-SUMMARY-LINKS',
            `The summary entry for '${error.fieldId}' has no control to link to.`,
            error.fieldId,
          );
        } else {
          push(
            'A11Y-ERROR-SUMMARY',
            `The failing field '${error.fieldId}' is not declared in the document, so the summary cannot list it.`,
            error.fieldId,
          );
        }
      } else if (!node.describedBy.includes(`${node.id}-error`)) {
        push(
          'A11Y-INLINE-DESCRIBEDBY',
          `'${error.fieldId}' is not linked to its error message by aria-describedby.`,
          error.fieldId,
        );
      }
    }
    if (summary.focusTarget.trim() === '') {
      push('A11Y-ERROR-SUMMARY-FOCUS', 'The error summary has no focus target.', undefined);
    }
  }

  return violations;
}
