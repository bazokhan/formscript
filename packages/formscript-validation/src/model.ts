import type { Block, Constraint, Expression, SourceSpan } from '@formscript/ast';

/** When a field's constraints are evaluated (§10.1). */
export type ValidateOn = 'blur' | 'change' | 'submit' | 'blur+submit';

export const VALIDATE_ON_VALUES: readonly ValidateOn[] = ['blur', 'change', 'submit', 'blur+submit'];

export const DEFAULT_VALIDATE_ON: ValidateOn = 'blur';

/** A constraint together with the severity of its message (Spec-10.18). */
export interface ConstraintSpec {
  readonly severity: 'error' | 'warning';
  readonly constraint: Constraint;
  readonly span: SourceSpan;
}

function attributeValue(block: Block, name: string): Expression | null {
  for (const statement of block.statements) {
    if (statement.kind === 'attribute' && statement.name === name) return statement.value;
  }
  return null;
}

/** The `required` property is sugar for a `required` constraint (Spec-8.29); `required = false` never binds. */
function requiredSugar(expression: Expression): ConstraintSpec {
  const binds =
    expression.kind === 'literal' &&
    expression.literalKind === 'boolean' &&
    expression.raw === 'true';
  return {
    severity: 'error',
    constraint: {
      kind: 'required',
      ...(binds ? {} : { when: expression }),
      span: expression.span,
    },
    span: expression.span,
  };
}

/** Every constraint declared on a block, in document order (Spec-10.5). */
export function collectConstraints(block: Block): readonly ConstraintSpec[] {
  const specs: ConstraintSpec[] = [];

  for (const statement of block.statements) {
    if (statement.kind === 'validate') {
      for (const validation of statement.validations) {
        specs.push({
          severity: validation.severity,
          constraint: validation.constraint,
          span: validation.span,
        });
      }
      continue;
    }
    if (statement.kind === 'attribute' && statement.name === 'required') {
      specs.push(requiredSugar(statement.value));
    }
  }

  return specs;
}

/** The block's `validateOn` property; `blur` when it is absent (Spec-10.1). */
export function validateOnOf(block: Block): ValidateOn {
  const value = attributeValue(block, 'validateOn');
  if (!value || value.kind !== 'literal' || value.literalKind !== 'string') return DEFAULT_VALIDATE_ON;
  const text = value.value ?? '';
  return (VALIDATE_ON_VALUES as readonly string[]).includes(text) ? (text as ValidateOn) : DEFAULT_VALIDATE_ON;
}

/** The events that can trigger validation. */
export type ValidationEvent = 'blur' | 'change' | 'submit';

/** Whether the field validates on the given event (Spec-10.1, Spec-10.2, Spec-10.3). */
export function validatesOn(validateOn: ValidateOn, event: ValidationEvent): boolean {
  switch (validateOn) {
    case 'blur':
      return event === 'blur';
    case 'change':
      return event === 'change';
    case 'submit':
      return event === 'submit';
    case 'blur+submit':
      return event === 'blur' || event === 'submit';
    default:
      return false;
  }
}

/** Whether a constraint's guard is absent or the literal `true` (Spec-10.25). */
export function isUnguarded(constraint: Constraint): boolean {
  const guard = (constraint as { when?: Expression }).when;
  if (guard === undefined) return true;
  return guard.kind === 'literal' && guard.literalKind === 'boolean' && guard.raw === 'true';
}
