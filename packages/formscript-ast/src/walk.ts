import type {
  Block,
  Constraint,
  Document,
  Expression,
  Statement,
  TypeRef,
} from './nodes.js';

export type ExpressionVisitor = (expression: Expression) => void;

/** Every expression directly contained in a statement, in source order. */
export function expressionsOf(statement: Statement): Expression[] {
  const found: Expression[] = [];

  const walk = (expression: Expression): void => {
    found.push(expression);
    for (const child of childExpressions(expression)) walk(child);
  };

  switch (statement.kind) {
    case 'attribute':
      walk(statement.value);
      break;
    case 'type-attribute':
      walkTypeRef(statement.type);
      break;
    case 'options-attribute':
      for (const option of statement.options) {
        if (option.computed) walk(option.computed);
      }
      break;
    case 'block':
      for (const inner of statement.body.statements) {
        for (const expression of expressionsOf(inner)) found.push(expression);
      }
      break;
    case 'match':
      walk(statement.subject);
      for (const arm of statement.arms) {
        if (arm.pattern && 'operand' in arm.pattern) walk(arm.pattern.operand);
        if (arm.pattern && arm.pattern.kind === 'literal') walk(arm.pattern.value);
        if (arm.pattern && arm.pattern.kind === 'is') walk(arm.pattern.value);
        const body = arm.body;
        if ('statements' in body) {
          for (const inner of body.statements) {
            for (const expression of expressionsOf(inner)) found.push(expression);
          }
        } else {
          for (const expression of expressionsOf(body)) found.push(expression);
        }
      }
      break;
    case 'validate':
      for (const validation of statement.validations) {
        walkConstraint(validation.constraint, walk);
      }
      break;
    case 'text':
    case 'output':
      if (statement.kind === 'output') {
        for (const entry of statement.entries) walkTypeRef(entry.type);
      }
      break;
    case 'action':
    case 'source':
      for (const inner of statement.body.statements) {
        for (const expression of expressionsOf(inner)) found.push(expression);
      }
      break;
    case 'relation':
      for (const equation of statement.equations) walk(equation.value);
      break;
    case 'include':
      for (const argument of statement.arguments ?? []) walk(argument.value);
      break;
    case 'import':
      break;
    case 'param':
      if (statement.value) walk(statement.value);
      break;
    default:
      break;
  }

  return found;
}

function walkConstraint(
  constraint: Constraint,
  walk: (expression: Expression) => void,
): void {
  switch (constraint.kind) {
    case 'required':
    case 'accepted':
    case 'format':
      if (constraint.when) walk(constraint.when);
      break;
    case 'numeric':
    case 'length':
    case 'pattern':
    case 'multipleOf':
      walk(constraint.value);
      if (constraint.when) walk(constraint.when);
      break;
    case 'custom':
      walk(constraint.value);
      break;
    case 'unique':
    case 'equality':
      if (constraint.when) walk(constraint.when);
      break;
    case 'cross':
      if (constraint.when) walk(constraint.when);
      break;
    case 'membership':
      for (const value of constraint.values) walk(value);
      if (constraint.when) walk(constraint.when);
      break;
    default:
      break;
  }
}

function walkTypeRef(type: TypeRef): void {
  switch (type.kind) {
    case 'object':
      for (const member of type.members) walkTypeRef(member.type);
      break;
    case 'array':
      walkTypeRef(type.element);
      break;
    default:
      break;
  }
}

/** The expressions that are direct children of an expression. */
export function childExpressions(expression: Expression): Expression[] {
  switch (expression.kind) {
    case 'literal':
    case 'identifier':
    case 'self':
    case 'now':
    case 'namespace':
      return [];
    case 'binary':
      return [expression.left, expression.right];
    case 'unary':
      return [expression.operand];
    case 'ternary':
      return [expression.condition, expression.whenTrue, expression.whenFalse];
    case 'coalesce':
      return [expression.left, expression.right];
    case 'is':
      return [expression.operand];
    case 'between':
      return [expression.operand, expression.lower, expression.upper];
    case 'matches':
      return [expression.operand];
    case 'call':
      return [expression.callee, ...expression.args];
    case 'index':
      return [expression.target, expression.index];
    case 'selector':
      return [expression.target];
    case 'array-literal':
      return [...expression.elements];
    case 'object-literal':
      return expression.entries.map((entry) => entry.value);
    case 'comprehension':
      return expression.initial
        ? [expression.source, expression.initial, expression.body]
        : [expression.source, expression.body];
    case 'wildcard':
      return [expression.target];
    default:
      return [];
  }
}

/**
 * The path of a reference expression, or `null` when it is not a plain path.
 *
 * A path is a name, or a name followed by property names: `a`, `a.b`, `a.b.c`.
 */
export function referencePath(expression: Expression): string[] | null {
  switch (expression.kind) {
    case 'identifier':
      return [expression.name];
    case 'selector': {
      const base = referencePath(expression.target);
      return base ? [...base, expression.property] : null;
    }
    default:
      return null;
  }
}

/** Every expression in a document, in source order, each node once. */export function allExpressions(document: Document): Expression[] {
  const found: Expression[] = [];

  const visitBlock = (block: Block): void => {
    for (const statement of block.statements) {
      for (const expression of expressionsOf(statement)) found.push(expression);
    }
  };

  for (const namespace of document.namespaces) visitBlock(namespace.body);
  visitBlock(document.form.body);

  return found;
}

/** Every statement in a document, in source order. */
export function allStatements(document: Document): Statement[] {
  const found: Statement[] = [];

  const visitBlock = (block: Block): void => {
    for (const statement of block.statements) {
      found.push(statement);
      if (statement.kind === 'block') visitBlock(statement.body);
      if (statement.kind === 'action' || statement.kind === 'source') visitBlock(statement.body);
      if (statement.kind === 'match') {
        for (const arm of statement.arms) {
          if ('statements' in arm.body) visitBlock(arm.body);
        }
      }
    }
  };

  for (const namespace of document.namespaces) visitBlock(namespace.body);
  visitBlock(document.form.body);

  return found;
}
