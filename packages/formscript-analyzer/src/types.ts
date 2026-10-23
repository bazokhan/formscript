import type { Expression } from '@formscript/ast';
import {
  ANY,
  arrayOf,
  isSubtype,
  join,
  typeOfLiteral,
  type TypeDescriptor,
} from '@formscript/types';
import { builtinSignature } from './builtins.js';

export interface TypeContext {
  /** Types bound by an enclosing comprehension. */
  readonly bindings: ReadonlyMap<string, TypeDescriptor>;
  /** Resolves an identifier's type, or `null` when the name is not in scope. */
  readonly resolve: (name: string) => TypeDescriptor | null;
}

export function isNumeric(type: TypeDescriptor): boolean {
  return type.name === 'number' || type.name === 'integer';
}

export function isTextual(type: TypeDescriptor): boolean {
  return type.name === 'string' || type.name === 'display';
}

export function isDisplay(type: TypeDescriptor): boolean {
  return type.name === 'display';
}

export function isTemporal(type: TypeDescriptor): boolean {
  return type.name === 'date' || type.name === 'datetime' || type.name === 'duration';
}

function arithmeticResult(left: TypeDescriptor, right: TypeDescriptor): TypeDescriptor {
  return left.name === 'integer' && right.name === 'integer' ? left : { name: 'number' };
}

function elementTypeOf(type: TypeDescriptor): TypeDescriptor {
  if (type.name === 'array') return type.element ?? ANY;
  return ANY;
}

/** The static type of an expression (Spec-5.19). */
export function inferType(expression: Expression, context: TypeContext): TypeDescriptor {
  switch (expression.kind) {
    case 'literal':
      return typeOfLiteral(expression.literalKind);

    case 'identifier': {
      const bound = context.bindings.get(expression.name);
      if (bound) return bound;
      return context.resolve(expression.name) ?? ANY;
    }

    case 'self':
      return ANY;

    case 'now':
      return { name: 'datetime' };

    case 'namespace':
      return ANY;

    case 'binary':
      return inferBinaryType(expression, context);

    case 'unary':
      if (expression.operator === '-') {
        const operand = inferType(expression.operand, context);
        return isNumeric(operand) ? arithmeticResult(operand, operand) : ANY;
      }
      return { name: 'boolean' };

    case 'ternary':
      return join(inferType(expression.whenTrue, context), inferType(expression.whenFalse, context));

    case 'coalesce':
      return join(inferType(expression.left, context), inferType(expression.right, context));

    case 'is':
    case 'between':
    case 'matches':
      return { name: 'boolean' };

    case 'call': {
      if (expression.callee.kind !== 'identifier') return ANY;
      const signature = builtinSignature(expression.callee.name);
      return signature?.returns ?? ANY;
    }

    case 'index':
      return elementTypeOf(inferType(expression.target, context));

    case 'selector': {
      const target = inferType(expression.target, context);
      if (target.name === 'object') return target.members?.[expression.property] ?? ANY;
      return ANY;
    }

    case 'array-literal': {
      let element: TypeDescriptor = ANY;
      for (const entry of expression.elements) {
        element = join(element, inferType(entry, context));
      }
      return arrayOf(element);
    }

    case 'object-literal': {
      const members: Record<string, TypeDescriptor> = {};
      for (const entry of expression.entries) {
        members[entry.key] = inferType(entry.value, context);
      }
      return { name: 'object', members };
    }

    case 'comprehension':
      return inferComprehensionType(expression, context);

    case 'wildcard':
      return arrayOf(ANY);

    default:
      return ANY;
  }
}

function inferBinaryType(
  expression: Extract<Expression, { kind: 'binary' }>,
  context: TypeContext,
): TypeDescriptor {
  const left = inferType(expression.left, context);
  const right = inferType(expression.right, context);

  switch (expression.operator) {
    case '+': {
      if (isNumeric(left) && isNumeric(right)) return arithmeticResult(left, right);
      if (isTextual(left) && isTextual(right)) {
        return isDisplay(left) || isDisplay(right) ? { name: 'display' } : left;
      }
      return ANY;
    }
    case '-':
    case '*':
      if (isNumeric(left) && isNumeric(right)) return arithmeticResult(left, right);
      return ANY;
    case '/':
      if (isNumeric(left) && isNumeric(right)) return { name: 'number' };
      return ANY;
    case '%':
      if (isNumeric(left) && isNumeric(right)) return arithmeticResult(left, right);
      return ANY;
    case '==':
    case '!=':
      return { name: 'boolean' };
    case '<':
    case '<=':
    case '>':
    case '>=':
      return { name: 'boolean' };
    case 'and':
    case 'or':
      return { name: 'boolean' };
    case 'in':
      return { name: 'boolean' };
    default:
      return ANY;
  }
}

function inferComprehensionType(
  expression: Extract<Expression, { kind: 'comprehension' }>,
  context: TypeContext,
): TypeDescriptor {
  const source = inferType(expression.source, context);
  const element = elementTypeOf(source);
  const inner: TypeContext = {
    bindings: new Map([...context.bindings, [expression.binding, element]]),
    resolve: context.resolve,
  };
  const body = inferType(expression.body, inner);

  switch (expression.function) {
    case 'map':
      return arrayOf(body);
    case 'filter':
      return arrayOf(element);
    case 'count':
      return { name: 'integer' };
    case 'sum':
      return { name: 'number' };
    case 'any':
    case 'all':
      return { name: 'boolean' };
    case 'reduce':
      return expression.initial ? inferType(expression.initial, inner) : body;
    default:
      return ANY;
  }
}

/** Whether a value of `from` may be used where `to` is expected (Spec-5.1). */
export function compatible(from: TypeDescriptor, to: TypeDescriptor): boolean {
  if (from.name === to.name) return true;
  if (to.name === 'any' || from.name === 'any') return true;
  return isSubtype(from, to);
}
