import { referencePath, type Expression, type SourceSpan } from '@formscript/ast';
import { Decimal } from '@formscript/decimal';
import { diagnostic, type Diagnostic } from '@formscript/errors';
import { INAPPLICABLE, isEmpty, UNKNOWN } from '@formscript/types';
import { and, dominantAbsence, negate, or } from './logic.js';
import { ABSENCE_AWARE_BUILTINS, builtinsFor } from './builtins.js';
import {
  ERROR,
  compareValues,
  decimalOperation,
  normalizeValue,
  numberLiteral,
  strictEquals,
  truthOf,
  valueOfTruth,
} from './value.js';

export interface EvaluationEnvironment {
  /** Resolves a field reference by its path segments. */
  resolve(path: readonly string[]): unknown;
  /**
   * Resolves a whole reference path, such as `group.member`.
   *
   * Returns `undefined` when no such path exists, which tells a member access
   * to read the member of the value it names instead.
   */
  resolvePath?(path: readonly string[]): unknown;
  /** Resolves a `$`-namespace path; unresolvable paths yield `null`. */
  resolveNamespace(namespace: string, path: readonly string[]): unknown;
  /** The transaction timestamp, fixed for the transaction. */
  now(): Date;
  /** The subject value of the current context. */
  subject(): unknown;
  /** The current locale, for `t()`. */
  locale(): string;
  /** Formats a catalogue key; returns `null` when there is no catalogue. */
  text?(key: string, args: readonly unknown[]): string | null;
  /** The paths of all active fields whose content is not empty. */
  filledFields?(): readonly string[];
  isActive?(path: readonly string[]): boolean;
  shadow?(path: readonly string[]): unknown;
  isOverridden?(path: readonly string[]): boolean;
  /** The form's own identifier, for `$form.id`. */
  formId?(): string;
  /** The 1-based position of the current element within its repeat, for `position()`. */
  position?(): number | null;
}

const ABSENCE_TESTS = new Set(['known', 'unknown', 'absent', 'empty', 'inapplicable']);

export class Evaluator {
  readonly diagnostics: Diagnostic[] = [];
  private readonly env: EvaluationEnvironment;
  private readonly builtins: Record<string, (args: readonly unknown[]) => unknown>;
  private locals = new Map<string, unknown>();

  constructor(env: EvaluationEnvironment) {
    this.env = env;
    this.builtins = builtinsFor(env);
  }

  evaluate(expression: Expression): unknown {
    switch (expression.kind) {
      case 'literal':
        return this.evaluateLiteral(expression);
      case 'identifier':
        return this.evaluateIdentifier(expression.name);
      case 'self':
        return normalizeValue(this.env.subject());
      case 'now':
        return this.env.now();
      case 'namespace':
        return normalizeValue(this.env.resolveNamespace(expression.namespace, expression.path));
      case 'binary':
        return this.evaluateBinary(expression);
      case 'unary':
        return this.evaluateUnary(expression);
      case 'ternary':
        return this.evaluateTernary(expression);
      case 'coalesce':
        return this.evaluateCoalesce(expression);
      case 'is':
        return this.evaluateIs(expression);
      case 'between':
        return this.evaluateBetween(expression);
      case 'matches':
        return this.evaluateMatches(expression);
      case 'call':
        return this.evaluateCall(expression);
      case 'index':
        return this.evaluateIndex(expression);
      case 'selector':
        return this.evaluateSelector(expression);
      case 'array-literal':
        return expression.elements.map((element) => this.evaluate(element));
      case 'object-literal': {
        const result: Record<string, unknown> = {};
        for (const entry of expression.entries) {
          result[entry.key] = this.evaluate(entry.value);
        }
        return result;
      }
      case 'comprehension':
        return this.evaluateComprehension(expression);
      case 'wildcard':
        return this.evaluateWildcard(expression);
      default:
        return ERROR;
    }
  }

  private evaluateLiteral(expression: Extract<Expression, { kind: 'literal' }>): unknown {
    switch (expression.literalKind) {
      case 'string':
        // Spec-5.34: a literal enters the data plane in NFC.
        return (expression.value ?? '').normalize('NFC');
      case 'boolean':
        return expression.raw === 'true';
      case 'null':
        return UNKNOWN;
      case 'inapplicable':
        return INAPPLICABLE;
      case 'integer':
      case 'number':
        return numberLiteral(expression.raw);
      case 'duration':
      case 'date':
      case 'datetime':
        return expression.value ?? expression.raw;
      default:
        return UNKNOWN;
    }
  }

  private evaluateIdentifier(name: string): unknown {
    if (name === '$this') {
      const bound = this.locals.get('$this');
      return bound === undefined ? UNKNOWN : bound;
    }
    const local = this.locals.get(name);
    if (local !== undefined) return local;
    return normalizeValue(this.env.resolve([name]));
  }

  /** The strict-operation rule (Spec-6.8). */
  private strict(left: unknown, right: unknown): 'error' | 'absent' | 'ok' {
    if (left === ERROR || right === ERROR) return 'error';
    if (left === UNKNOWN || left === INAPPLICABLE || right === UNKNOWN || right === INAPPLICABLE) {
      return 'absent';
    }
    return 'ok';
  }

  private evaluateBinary(expression: Extract<Expression, { kind: 'binary' }>): unknown {
    const { operator } = expression;

    if (operator === 'and' || operator === 'or') {
      const left = this.evaluate(expression.left);
      const right = this.evaluate(expression.right);
      const outcome = operator === 'and' ? and(left, right) : or(left, right);
      if (outcome.absorbed) {
        this.diagnostics.push(
          diagnostic('W-EVAL-01', {
            message: 'an error value was absorbed by a dominant operand',
            severity: 'warning',
            location: {
              line: expression.span.start.line,
              column: expression.span.start.column,
            },
          }),
        );
      }
      return valueOfTruth(outcome.truth);
    }

    const left = this.evaluate(expression.left);
    const right = this.evaluate(expression.right);
    const state = this.strict(left, right);
    if (state === 'error') return ERROR;
    if (state === 'absent') return dominantAbsence(left, right);

    switch (operator) {
      case '+': {
        if (typeof left === 'string' && typeof right === 'string') return left + right;
        if (left instanceof Decimal && right instanceof Decimal) {
          return decimalOperation(() => left.add(right));
        }
        return ERROR;
      }
      case '-':
        if (left instanceof Decimal && right instanceof Decimal) {
          return decimalOperation(() => left.sub(right));
        }
        return ERROR;
      case '*':
        if (left instanceof Decimal && right instanceof Decimal) {
          return decimalOperation(() => left.mul(right));
        }
        return ERROR;
      case '/':
        if (left instanceof Decimal && right instanceof Decimal) {
          return decimalOperation(() => left.div(right));
        }
        return ERROR;
      case '%':
        if (left instanceof Decimal && right instanceof Decimal) {
          return decimalOperation(() => left.modTrunc(right));
        }
        return ERROR;
      case '==':
        return strictEquals(left, right);
      case '!=':
        return !strictEquals(left, right);
      case '<':
      case '<=':
      case '>':
      case '>=': {
        const comparison = compareValues(left, right);
        if (comparison === null) return ERROR;
        if (operator === '<') return comparison < 0;
        if (operator === '<=') return comparison <= 0;
        if (operator === '>') return comparison > 0;
        return comparison >= 0;
      }
      case 'in': {
        if (!Array.isArray(right)) return ERROR;
        if (right.length === 0) return false;
        let result: unknown = false;
        for (const element of right) {
          const outcome = or(result, strictEquals(left, element));
          result = valueOfTruth(outcome.truth);
          if (result === true) return true;
        }
        return result;
      }
      default:
        return ERROR;
    }
  }

  private evaluateUnary(expression: Extract<Expression, { kind: 'unary' }>): unknown {
    const operand = this.evaluate(expression.operand);
    // §6.2 gives `!` and `not` the same row: three-valued negation (Spec-6.12).
    if (expression.operator === '!' || expression.operator === 'not') {
      const truth = negate(operand);
      return truth === 'E' ? ERROR : valueOfTruth(truth);
    }
    if (operand === ERROR) return ERROR;
    if (operand === UNKNOWN || operand === INAPPLICABLE) return operand;
    if (expression.operator === '-') {
      return operand instanceof Decimal ? operand.neg() : ERROR;
    }
    return ERROR;
  }

  private evaluateTernary(expression: Extract<Expression, { kind: 'ternary' }>): unknown {
    const condition = this.evaluate(expression.condition);
    const truth = truthOf(condition);
    if (truth === 'T') return this.evaluate(expression.whenTrue);
    if (truth === 'F') return this.evaluate(expression.whenFalse);
    if (truth === 'E') return ERROR;
    return condition;
  }

  private evaluateCoalesce(expression: Extract<Expression, { kind: 'coalesce' }>): unknown {
    const left = this.evaluate(expression.left);
    if (left === ERROR) return ERROR;
    if (left === UNKNOWN || left === INAPPLICABLE || isEmpty(left)) {
      return this.evaluate(expression.right);
    }
    return left;
  }

  private evaluateIs(expression: Extract<Expression, { kind: 'is' }>): unknown {
    const operand = this.evaluate(expression.operand);
    if (operand === ERROR) return ERROR;

    switch (expression.test) {
      case 'known':
        return operand !== UNKNOWN && operand !== INAPPLICABLE;
      case 'unknown':
        return operand === UNKNOWN;
      case 'absent':
        return operand === UNKNOWN || operand === INAPPLICABLE;
      case 'inapplicable':
        return operand === INAPPLICABLE;
      case 'empty':
        return isEmpty(operand);
      default:
        return ERROR;
    }
  }

  private evaluateBetween(expression: Extract<Expression, { kind: 'between' }>): unknown {
    const operand = this.evaluate(expression.operand);
    const lower = this.evaluate(expression.lower);
    const upper = this.evaluate(expression.upper);

    // `x is between a and b` is `x >= a and x <= b` (Spec-6.13): the lower
    // bound is compared upwards and the upper bound downwards.
    const lowerOk = this.compareWith(operand, lower, '>=');
    const upperOk = this.compareWith(operand, upper, '<=');

    if (lowerOk === ERROR || upperOk === ERROR) return ERROR;
    if (lowerOk === false || upperOk === false) return false;

    const combined = and(lowerOk, upperOk);
    return valueOfTruth(combined.truth);
  }

  private compareWith(left: unknown, right: unknown, direction: '>=' | '<='): unknown {
    if (left === ERROR || right === ERROR) return ERROR;
    if (left === UNKNOWN || left === INAPPLICABLE || right === UNKNOWN || right === INAPPLICABLE) {
      return dominantAbsence(left, right);
    }
    const comparison = compareValues(left, right);
    if (comparison === null) return ERROR;
    return direction === '>=' ? comparison >= 0 : comparison <= 0;
  }

  private evaluateMatches(expression: Extract<Expression, { kind: 'matches' }>): unknown {
    const operand = this.evaluate(expression.operand);
    const state = this.strict(operand, expression.pattern);
    if (state === 'error') return ERROR;
    if (state === 'absent') return dominantAbsence(operand, expression.pattern);
    if (typeof operand !== 'string') return ERROR;
    return matchesPattern(operand, expression.pattern);
  }

  private evaluateCall(expression: Extract<Expression, { kind: 'call' }>): unknown {
    if (expression.callee.kind !== 'identifier') {
      for (const arg of expression.args) this.evaluate(arg);
      return ERROR;
    }
    const name = expression.callee.name;
    const args = expression.args.map((arg) => this.evaluate(arg));
    return this.callBuiltin(name, args, expression.span);
  }

  private evaluateIndex(expression: Extract<Expression, { kind: 'index' }>): unknown {
    const target = this.evaluate(expression.target);
    const index = this.evaluate(expression.index);
    if (target === ERROR || index === ERROR) return ERROR;
    if (target === UNKNOWN || target === INAPPLICABLE) return target;
    if (index === UNKNOWN || index === INAPPLICABLE) return index;
    if (!Array.isArray(target)) return ERROR;
    if (!(index instanceof Decimal) || !index.isInteger()) return ERROR;
    const position = index.toBigInt();
    const offset = position < 0n ? BigInt(target.length) + position : position;
    if (offset < 0n || offset >= BigInt(target.length)) return UNKNOWN;
    return target[Number(offset)] ?? UNKNOWN;
  }

  private evaluateSelector(expression: Extract<Expression, { kind: 'selector' }>): unknown {
    // A dotted path names a field when such a field exists (Spec-6.20): `group.member`
    // is the member of the group, not a member of the group's value.
    const path = referencePath(expression);
    if (path !== null && this.env.resolvePath) {
      const resolved = this.env.resolvePath(path);
      if (resolved !== undefined) return normalizeValue(resolved);
    }
    const target = this.evaluate(expression.target);
    if (target === ERROR) return ERROR;
    if (target === UNKNOWN || target === INAPPLICABLE) return target;
    if (typeof target !== 'object' || target === null) return ERROR;
    const record = target as Record<string, unknown>;
    if (!(expression.property in record)) return UNKNOWN;
    return record[expression.property] ?? UNKNOWN;
  }

  private evaluateWildcard(expression: Extract<Expression, { kind: 'wildcard' }>): unknown {
    const target = this.evaluate(expression.target);
    if (target === ERROR) return ERROR;
    if (target === UNKNOWN || target === INAPPLICABLE) return target;
    if (!Array.isArray(target)) return ERROR;
    return target.map((item) =>
      item instanceof Decimal || typeof item !== 'object' || item === null
        ? item
        : { ...(item as Record<string, unknown>) },
    );
  }

  private evaluateComprehension(expression: Extract<Expression, { kind: 'comprehension' }>): unknown {
    const source = this.evaluate(expression.source);
    if (source === ERROR) return ERROR;
    if (source === INAPPLICABLE) return INAPPLICABLE;
    if (source === UNKNOWN) return UNKNOWN;
    if (!Array.isArray(source)) return ERROR;

    const previousBinding = this.locals.get(expression.binding);
    const previousThis = this.locals.get('$this');

    const bodies: unknown[] = [];
    let result: unknown;

    try {
      for (const element of source) {
        this.locals.set(expression.binding, element);
        this.locals.set('$this', element);
        const body = this.evaluate(expression.body);
        bodies.push(body);

        if (expression.function === 'filter' && body === true) result = true;
        if (expression.function === 'any' && body === true) result = true;
        if (expression.function === 'all' && body === false) result = false;
      }

      switch (expression.function) {
        case 'map':
          return bodies;
        case 'filter':
          return source.filter((_, index) => bodies[index] === true);
        case 'count':
          return Decimal.fromInt(BigInt(bodies.filter((body) => body === true).length));
        case 'any': {
          // Spec-6.44: `any` folds the bodies with three-valued `or`, so false or absent is absent.
          if (result === true) return true;
          let combined: unknown = false;
          for (const body of bodies) {
            const outcome = or(combined, body);
            combined = valueOfTruth(outcome.truth);
          }
          return combined;
        }
        case 'all': {
          if (result === false) return false;
          let combined: unknown = true;
          for (const body of bodies) {
            const outcome = and(combined, body);
            combined = valueOfTruth(outcome.truth);
          }
          return combined;
        }
        case 'sum': {
          let total = Decimal.ZERO;
          try {
            for (const body of bodies) {
              if (body === UNKNOWN || body === INAPPLICABLE) return dominantAbsence(body, body);
              if (body === ERROR) return ERROR;
              if (!(body instanceof Decimal)) return ERROR;
              total = total.add(body);
            }
          } catch {
            return ERROR;
          }
          return total;
        }
        case 'reduce': {
          let accumulator: unknown = expression.initial ? this.evaluate(expression.initial) : UNKNOWN;
          try {
            for (const body of bodies) {
              if (accumulator === UNKNOWN || accumulator === INAPPLICABLE) {
                return dominantAbsence(accumulator, accumulator);
              }
              if (accumulator === ERROR || body === ERROR) return ERROR;
              if (body === UNKNOWN || body === INAPPLICABLE) return dominantAbsence(body, body);
              if (!(accumulator instanceof Decimal) || !(body instanceof Decimal)) return ERROR;
              accumulator = accumulator.add(body);
            }
          } catch {
            return ERROR;
          }
          return accumulator;
        }
        default:
          return ERROR;
      }
    } finally {
      if (previousBinding === undefined) this.locals.delete(expression.binding);
      else this.locals.set(expression.binding, previousBinding);
      if (previousThis === undefined) this.locals.delete('$this');
      else this.locals.set('$this', previousThis);
    }
  }

  private callBuiltin(name: string, args: unknown[], span: SourceSpan): unknown {
    const builtin = this.builtins[name];
    if (!builtin) {
      this.diagnostics.push(
        diagnostic('E-TYPE-06', {
          message: `unknown builtin function '${name}'`,
          location: { line: span.start.line, column: span.start.column },
        }),
      );
      return ERROR;
    }
    if (!ABSENCE_AWARE_BUILTINS.has(name)) {
      // The strict-operation rule (Spec-6.8): an error operand wins, and an
      // absent operand yields absence rather than an error.
      let absent: unknown = null;
      for (const arg of args) {
        if (arg === ERROR) return ERROR;
        if (arg === UNKNOWN || arg === INAPPLICABLE) absent = dominantAbsence(absent, arg);
      }
      if (absent !== null) return absent;
    }
    return builtin(args);
  }
}

/** A regular expression compiled under the RE2 subset (Spec-6.40). */
export function matchesPattern(subject: string, pattern: string): boolean {
  try {
    return compilePattern(pattern).test(subject.normalize('NFC'));
  } catch {
    return false;
  }
}

/**
 * Compiles a pattern of the dialect (Spec-6.40).
 *
 * The property escapes are spelled RE2's way: a bare name is a Script. The engine of
 * the host spells a Script `Script=…`, so the spelling is rewritten where the host
 * does not take the bare one.
 */
function compilePattern(pattern: string): RegExp {
  try {
    return new RegExp(pattern, 'u');
  } catch {
    return new RegExp(rewriteProperties(pattern), 'u');
  }
}

/** Rewrites the property escapes the host spells differently. */
function rewriteProperties(pattern: string): string {
  return pattern.replace(/\\p\{([^}]*)\}/g, (whole, name: string) => {
    try {
      new RegExp(`\\p{${name}}`, 'u');
      return whole;
    } catch {
      /* the host does not take the bare name */
    }
    try {
      new RegExp(`\\p{Script=${name}}`, 'u');
      return `\\p{Script=${name}}`;
    } catch {
      return whole;
    }
  });
}

export { ABSENCE_TESTS };
