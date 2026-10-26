import type { Constraint, Expression, SourceSpan } from '@formscript/ast';
import { Decimal } from '@formscript/decimal';
import { catalogueMessage } from '@formscript/errors';
import { isError, matchesPattern, strictEquals } from '@formscript/evaluator';
import { EMPTY_SPAN } from '@formscript/ast';
import {
  ANY,
  DEFERRED,
  FAILED,
  INAPPLICABLE,
  PASSED,
  UNKNOWN,
  deriveValidity,
  mayShowViolation,
  satisfiesRequired,
  type ConstraintOutcome,
  type FieldState,
  type TypeDescriptor,
  type Validity,
} from '@formscript/types';
import { FORMAT_PATTERNS, hasE164DigitCount } from './formats.js';
import type { ConstraintSpec } from './model.js';

export type ViolationCode =
  | 'E-VAL-01'
  | 'E-VAL-02'
  | 'E-VAL-03'
  | 'E-VAL-04'
  | 'E-VAL-05'
  /** The type finding of Spec-5.6: the value does not fit the declared type. */
  | 'E-EVAL-05';

/** A message that failed a constraint (Spec-10.5), or a type finding (Spec-5.6). */
export interface Violation {
  readonly code: ViolationCode;
  readonly severity: 'error' | 'warning';
  readonly message: string;
  /** A catalogue key, so the message can be localised (Spec-10.10, Spec-12.7). */
  readonly messageKey: string;
  readonly kind: Constraint['kind'] | 'type';
  readonly path: readonly string[];
  readonly span: SourceSpan;
}

/** The context a constraint is evaluated in. */
export interface ConstraintContext {
  readonly path: readonly string[];
  /** The field's own value; `self` denotes it (Spec-10.7). */
  readonly value: unknown;
}

/** What a runtime supplies to the validator. */
export interface ValidationEnvironment {
  /** Evaluates an expression; `self` is bound to the context's value. */
  evaluate(expression: Expression, context: ConstraintContext): unknown;
  /** Reads another field's value (Spec-10.12). */
  read(path: readonly string[]): unknown;
  /** The values of the other fields at a path, for `unique`. */
  peers(path: readonly string[]): readonly unknown[];
}

export interface FieldValidationInput {
  readonly path: readonly string[];
  readonly type: TypeDescriptor | null;
  readonly state: FieldState;
  /** The value the field holds, as an expression sees it. */
  readonly value: unknown;
  readonly constraints: readonly ConstraintSpec[];
  /** The field's own declaration, so a finding points at it. */
  readonly span?: SourceSpan;
  /** The keys the field's choice set permits (Spec-10.30); empty when it has none. */
  readonly choiceSet?: readonly string[];
}

export interface FieldValidationResult {
  readonly validity: Validity;
  /** Every binding constraint that failed, not just the first (Spec-10.5). */
  readonly violations: readonly Violation[];
  /** Constraints whose guard was undetermined (Spec-5.12). */
  readonly deferred: readonly Violation[];
  /** Whether a violation may be shown yet (Spec-10.4). */
  readonly mayShow: boolean;
  /** An error value reached a constraint; the transaction must abort (Spec-6.3). */
  readonly error: boolean;
}

interface GuardOutcome {
  readonly kind: 'binds' | 'skipped' | 'deferred' | 'error';
}

interface CheckOutcome {
  readonly kind: 'pass' | 'fail' | 'deferred' | 'error';
  readonly message?: string;
  readonly messageKey?: string;
  readonly code?: ViolationCode;
}

export function guardOf(constraint: Constraint): Expression | undefined {
  return 'when' in constraint ? constraint.when : undefined;
}

function isAbsent(value: unknown): boolean {
  return value === UNKNOWN || value === INAPPLICABLE;
}

/** The number of Unicode scalar values of the NFC form (Spec-5.35). */
export function scalarLength(text: string): number {
  return [...text.normalize('NFC')].length;
}

function asDecimal(value: unknown): Decimal | null {
  if (value instanceof Decimal) return value;
  if (typeof value === 'number') {
    try {
      return Decimal.fromNumber(value);
    } catch {
      return null;
    }
  }
  return null;
}

/** An ordered comparison over the data plane's comparable value pairs. */
export function compareDataPlane(left: unknown, right: unknown): number | null {
  const leftDecimal = asDecimal(left);
  const rightDecimal = asDecimal(right);
  if (leftDecimal && rightDecimal) return leftDecimal.compare(rightDecimal);
  if (left instanceof Date && right instanceof Date) {
    const leftTime = left.getTime();
    const rightTime = right.getTime();
    return leftTime < rightTime ? -1 : leftTime > rightTime ? 1 : 0;
  }
  return null;
}

function violation(
  spec: ConstraintSpec,
  path: readonly string[],
  code: ViolationCode,
  message: string,
  messageKey: string,
): Violation {
  return {
    code,
    severity: spec.severity,
    message,
    messageKey,
    kind: spec.constraint.kind,
    path,
    span: spec.span,
  };
}

/** The type finding of Spec-5.6: the value does not fit the field's declared type. */
function typeFinding(input: FieldValidationInput): Violation {
  return {
    code: 'E-EVAL-05',
    severity: 'error',
    message: 'the value does not fit the declared type',
    messageKey: 'validation.type',
    kind: 'type',
    path: input.path,
    span: input.span ?? EMPTY_SPAN,
  };
}

/** The choice set of Spec-10.30: the value is not among the field's options. */
function choiceSetFinding(input: FieldValidationInput): Violation {
  return {
    code: 'E-VAL-02',
    severity: 'error',
    message: 'the value is not one of the options',
    messageKey: 'validation.choice',
    kind: 'membership',
    path: input.path,
    span: input.span ?? EMPTY_SPAN,
  };
}

/** Judges one field's constraints; every binding failure is reported (Spec-10.5). */
export function evaluateField(
  input: FieldValidationInput,
  environment: ValidationEnvironment,
): FieldValidationResult {
  if (input.state.applicability === 'inapplicable') {
    return {
      validity: 'not_applicable',
      violations: [],
      deferred: [],
      mayShow: false,
      error: false,
    };
  }

  // Spec-5.6: a field whose content is `unparsed` or `failed` holds no answer.
  // There is nothing for a constraint to test, and the field is invalid by type
  // finding — the finding is what is reported against it.
  if (input.state.content === 'unparsed' || input.state.content === 'failed') {
    return {
      validity: 'invalid',
      violations: [typeFinding(input)],
      deferred: [],
      mayShow: mayShowViolation(input.state),
      error: false,
    };
  }

  const context: ConstraintContext = { path: input.path, value: input.value };
  const outcomes: ConstraintOutcome[] = [];
  const violations: Violation[] = [];
  const deferred: Violation[] = [];
  let error = false;

  // Spec-10.30: the choice set constrains the value. Spec-10.32: it is
  // vacuous over a field that holds nothing.
  if (input.choiceSet !== undefined && input.choiceSet.length > 0 && !isVacuous(input)) {
    const permitted =
      typeof input.value === 'string' && input.choiceSet.includes(input.value);
    if (permitted) {
      outcomes.push(PASSED);
    } else {
      outcomes.push(FAILED);
      violations.push(choiceSetFinding(input));
    }
  }

  for (const spec of input.constraints) {
    const guard = guardOf(spec.constraint);
    let guardOutcome: GuardOutcome;

    if (guard === undefined) {
      guardOutcome = { kind: 'binds' };
    } else {
      const guardValue = environment.evaluate(guard, context);
      if (isError(guardValue)) {
        guardOutcome = { kind: 'error' };
      } else if (guardValue === true) {
        guardOutcome = { kind: 'binds' };
      } else if (guardValue === false) {
        guardOutcome = { kind: 'skipped' };
      } else {
        guardOutcome = { kind: 'deferred' };
      }
    }

    if (guardOutcome.kind === 'skipped') continue;

    if (guardOutcome.kind === 'deferred') {
      outcomes.push({ ...DEFERRED, severity: spec.severity });
      deferred.push(
        violation(
          spec,
          input.path,
          'E-VAL-05',
          catalogueMessage('E-VAL-05'),
          'validation.constraint.deferred',
        ),
      );
      continue;
    }

    if (guardOutcome.kind === 'error') {
      error = true;
      outcomes.push({ ...FAILED, severity: spec.severity });
      continue;
    }

    const outcome = checkConstraint(spec, input, context, environment);
    if (outcome.kind === 'error') {
      error = true;
      outcomes.push({ ...FAILED, severity: spec.severity });
      continue;
    }
    if (outcome.kind === 'deferred') {
      outcomes.push({ ...DEFERRED, severity: spec.severity });
      deferred.push(
        violation(
          spec,
          input.path,
          'E-VAL-05',
          catalogueMessage('E-VAL-05'),
          'validation.constraint.deferred',
        ),
      );
      continue;
    }
    if (outcome.kind === 'fail') {
      outcomes.push({ ...FAILED, severity: spec.severity });
      violations.push(
        violation(
          spec,
          input.path,
          outcome.code ?? 'E-VAL-02',
          outcome.message ?? catalogueMessage('E-VAL-02'),
          outcome.messageKey ?? `validation.constraint.${spec.constraint.kind}`,
        ),
      );
      continue;
    }

    outcomes.push({ ...PASSED, severity: spec.severity });
  }

  return {
    validity: deriveValidity(input.state, outcomes),
    violations,
    deferred,
    mayShow: mayShowViolation(input.state),
    error,
  };
}

function checkConstraint(
  spec: ConstraintSpec,
  input: FieldValidationInput,
  context: ConstraintContext,
  environment: ValidationEnvironment,
): CheckOutcome {
  const constraint = spec.constraint;

  switch (constraint.kind) {
    case 'required':
      return satisfiesRequired(input.state, input.type ?? ANY)
        ? { kind: 'pass' }
        : {
            kind: 'fail',
            code: 'E-VAL-01',
            message: catalogueMessage('E-VAL-01'),
            messageKey: 'validation.required',
          };

    case 'accepted':
      return checkAccepted(input);

    case 'numeric':
      return checkNumeric(spec, constraint.value, constraint.name, input, context, environment);

    case 'length':
      return checkLength(spec, constraint.value, constraint.name, input, context, environment);

    case 'pattern':
      return checkPattern(spec, constraint.value, input, context, environment);

    case 'format':
      return checkFormat(spec, constraint.name, input);

    case 'unique':
      return checkUnique(spec, constraint.path, input, context, environment);

    case 'membership':
      return checkMembership(spec, constraint.name, constraint.values, input, context, environment);

    case 'multipleOf':
      return checkMultipleOf(spec, constraint.value, input, context, environment);

    case 'equality':
      return checkEquality(spec, constraint.name, constraint.path, input, context, environment);

    case 'cross':
      return checkCross(spec, constraint.path, constraint.code, input, context, environment);

    case 'custom':
      return checkCustom(spec, constraint.value, input, context, environment);

    default:
      return { kind: 'pass' };
  }
}

/** `accepted` fails unless the content is exactly the boolean `true` (Spec-10.9). */
function checkAccepted(input: FieldValidationInput): CheckOutcome {
  if (input.state.content === 'value' && input.value === true) return { kind: 'pass' };

  const notAnswered = input.state.content === 'empty';
  return {
    kind: 'fail',
    code: 'E-VAL-04',
    message: notAnswered
      ? 'the question was not answered'
      : 'the question was not agreed to',
    messageKey: notAnswered ? 'validation.accepted.notAnswered' : 'validation.accepted.notAgreed',
  };
}

/** A value-based constraint is vacuous when the field holds nothing. */
function isVacuous(input: FieldValidationInput): boolean {
  return input.state.content === 'empty';
}

function checkNumeric(
  spec: ConstraintSpec,
  boundExpression: Expression,
  name: 'min' | 'max',
  input: FieldValidationInput,
  context: ConstraintContext,
  environment: ValidationEnvironment,
): CheckOutcome {
  if (isVacuous(input)) return { kind: 'pass' };
  const bound = environment.evaluate(boundExpression, context);
  if (isError(bound)) return { kind: 'error' };
  if (isAbsent(bound)) return { kind: 'deferred' };

  const comparison = compareDataPlane(input.value, bound);
  if (comparison === null) return { kind: 'pass' };

  const failed = name === 'min' ? comparison < 0 : comparison > 0;
  if (!failed) return { kind: 'pass' };
  return {
    kind: 'fail',
    code: 'E-VAL-02',
    message: `the value is ${name === 'min' ? 'below' : 'above'} the permitted bound`,
    messageKey: `validation.${name}`,
  };
}

function checkLength(
  spec: ConstraintSpec,
  boundExpression: Expression,
  name: 'minLength' | 'maxLength',
  input: FieldValidationInput,
  context: ConstraintContext,
  environment: ValidationEnvironment,
): CheckOutcome {
  if (isVacuous(input)) return { kind: 'pass' };
  const value = input.value;
  if (typeof value !== 'string') return { kind: 'pass' };

  const bound = environment.evaluate(boundExpression, context);
  if (isError(bound)) return { kind: 'error' };
  if (isAbsent(bound)) return { kind: 'deferred' };

  const limit = asDecimal(bound);
  if (limit === null || !limit.isInteger()) return { kind: 'pass' };
  const length = BigInt(scalarLength(value));
  const comparison = limit.toBigInt();

  const failed = name === 'minLength' ? length < comparison : length > comparison;
  if (!failed) return { kind: 'pass' };
  return {
    kind: 'fail',
    code: 'E-VAL-02',
    message: `the value's length is ${name === 'minLength' ? 'shorter' : 'longer'} than permitted`,
    messageKey: `validation.${name}`,
  };
}

function checkPattern(
  spec: ConstraintSpec,
  patternExpression: Expression,
  input: FieldValidationInput,
  context: ConstraintContext,
  environment: ValidationEnvironment,
): CheckOutcome {
  if (isVacuous(input)) return { kind: 'pass' };
  const value = input.value;
  if (typeof value !== 'string') return { kind: 'pass' };

  const pattern = environment.evaluate(patternExpression, context);
  if (isError(pattern)) return { kind: 'error' };
  if (isAbsent(pattern) || typeof pattern !== 'string') return { kind: 'deferred' };

  if (matchesPattern(value, pattern)) return { kind: 'pass' };
  return {
    kind: 'fail',
    code: 'E-VAL-02',
    message: 'the value does not match the required pattern',
    messageKey: 'validation.pattern',
  };
}

function checkFormat(
  spec: ConstraintSpec,
  name: 'email' | 'phone' | 'url',
  input: FieldValidationInput,
): CheckOutcome {
  if (isVacuous(input)) return { kind: 'pass' };
  const value = input.value;
  if (typeof value !== 'string') return { kind: 'pass' };

  if (FORMAT_PATTERNS[name].test(value)) return { kind: 'pass' };
  if (name === 'phone' && !hasE164DigitCount(value)) {
    return {
      kind: 'fail',
      code: 'E-VAL-02',
      message: 'the value is not a valid phone',
      messageKey: 'validation.format.phone',
    };
  }
  return {
    kind: 'fail',
    code: 'E-VAL-02',
    message: `the value is not a valid ${name}`,
    messageKey: `validation.format.${name}`,
  };
}

function checkUnique(
  spec: ConstraintSpec,
  path: readonly string[],
  input: FieldValidationInput,
  context: ConstraintContext,
  environment: ValidationEnvironment,
): CheckOutcome {
  if (isVacuous(input)) return { kind: 'pass' };
  for (const peer of environment.peers(path)) {
    if (strictEquals(input.value, peer)) {
      return {
        kind: 'fail',
        code: 'E-VAL-02',
        message: 'the value is not unique',
        messageKey: 'validation.unique',
      };
    }
  }
  return { kind: 'pass' };
}

function checkMembership(
  spec: ConstraintSpec,
  name: 'in' | 'notIn',
  values: readonly Expression[],
  input: FieldValidationInput,
  context: ConstraintContext,
  environment: ValidationEnvironment,
): CheckOutcome {
  if (isVacuous(input)) return { kind: 'pass' };

  const listed: unknown[] = [];
  for (const expression of values) {
    const value = environment.evaluate(expression, context);
    if (isError(value)) return { kind: 'error' };
    if (isAbsent(value)) return { kind: 'deferred' };
    listed.push(value);
  }

  const present = listed.some((value) => strictEquals(value, input.value));
  const failed = name === 'in' ? !present : present;
  if (!failed) return { kind: 'pass' };
  return {
    kind: 'fail',
    code: 'E-VAL-02',
    message: `the value is not among the permitted values`,
    messageKey: `validation.${name}`,
  };
}

function checkMultipleOf(
  spec: ConstraintSpec,
  divisorExpression: Expression,
  input: FieldValidationInput,
  context: ConstraintContext,
  environment: ValidationEnvironment,
): CheckOutcome {
  if (isVacuous(input)) return { kind: 'pass' };
  const value = asDecimal(input.value);
  if (value === null) return { kind: 'pass' };

  const divisor = environment.evaluate(divisorExpression, context);
  if (isError(divisor)) return { kind: 'error' };
  if (isAbsent(divisor)) return { kind: 'deferred' };
  const step = asDecimal(divisor);
  if (step === null || step.isZero()) return { kind: 'pass' };

  if (value.modTrunc(step).isZero()) return { kind: 'pass' };
  return {
    kind: 'fail',
    code: 'E-VAL-02',
    message: 'the value is not a multiple of the required step',
    messageKey: 'validation.multipleOf',
  };
}

function checkEquality(
  spec: ConstraintSpec,
  name: 'equal' | 'notEqual',
  path: readonly string[],
  input: FieldValidationInput,
  context: ConstraintContext,
  environment: ValidationEnvironment,
): CheckOutcome {
  const other = environment.read(path);
  if (isError(other)) return { kind: 'error' };
  // Spec-10.33: a comparison with an absent value is absent, and cannot be judged.
  if (isAbsent(input.value) || isAbsent(other)) return { kind: 'deferred' };

  const equal = strictEquals(input.value, other);
  const failed = name === 'equal' ? !equal : equal;
  if (!failed) return { kind: 'pass' };
  return {
    kind: 'fail',
    code: 'E-VAL-03',
    message: `the value does not match '${path.join('.')}'`,
    messageKey: `validation.${name}`,
  };
}

function checkCross(
  spec: ConstraintSpec,
  path: readonly string[],
  code: string,
  input: FieldValidationInput,
  context: ConstraintContext,
  environment: ValidationEnvironment,
): CheckOutcome {
  const other = environment.read(path);
  if (isError(other)) return { kind: 'error' };
  // Spec-10.33: a comparison with an absent value is absent, and cannot be judged.
  if (isAbsent(input.value) || isAbsent(other)) return { kind: 'deferred' };

  if (strictEquals(input.value, other)) return { kind: 'pass' };
  return {
    kind: 'fail',
    code: 'E-VAL-03',
    message: code.length > 0 ? code : catalogueMessage('E-VAL-03'),
    messageKey: 'validation.cross',
  };
}

/** `custom` returns `true` (valid), a string (an error message) or `null` (valid) (Spec-10.6). */
function checkCustom(
  spec: ConstraintSpec,
  expression: Expression,
  input: FieldValidationInput,
  context: ConstraintContext,
  environment: ValidationEnvironment,
): CheckOutcome {
  const result = environment.evaluate(expression, context);
  if (isError(result)) return { kind: 'error' };
  if (result === true || result === UNKNOWN) return { kind: 'pass' };
  if (typeof result === 'string') {
    return { kind: 'fail', code: 'E-VAL-02', message: result, messageKey: 'validation.custom' };
  }
  return {
    kind: 'fail',
    code: 'E-VAL-02',
    message: catalogueMessage('E-VAL-02'),
    messageKey: 'validation.custom',
  };
}
