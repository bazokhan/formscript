import type {
  ArgumentEntry,
  Constraint,
  Document,
  Expression,
  FormDefinition,
  SourceSpan,
  Statement,
} from '@formscript/ast';
import { childExpressions, expressionsOf } from '@formscript/ast';

/** A parameter of the document that declares it (Spec-4.54). */
export interface ParameterDeclaration {
  readonly name: string;
  /** The declared value; absent when the including form must supply one. */
  readonly value?: Expression;
  readonly span: SourceSpan;
}

export interface CollectedParameters {
  /** The parameters, by name, in the order the document declares them. */
  readonly parameters: ReadonlyMap<string, ParameterDeclaration>;
  /** The declarations that repeat a name already declared. */
  readonly duplicates: readonly ParameterDeclaration[];
}

/** The parameters a document declares, and the ones that repeat a name. */
export function collectParameters(form: FormDefinition): CollectedParameters {
  const parameters = new Map<string, ParameterDeclaration>();
  const duplicates: ParameterDeclaration[] = [];

  for (const statement of form.body.statements) {
    if (statement.kind !== 'param') continue;
    const declaration: ParameterDeclaration = {
      name: statement.name,
      ...(statement.value !== undefined ? { value: statement.value } : {}),
      span: statement.span,
    };
    if (parameters.has(statement.name)) {
      duplicates.push(declaration);
      continue;
    }
    parameters.set(statement.name, declaration);
  }

  return { parameters, duplicates };
}

/**
 * Every name the document uses for a declaration or a binding.
 *
 * The names of the parameters are not among them: a parameter is checked
 * against them, not with them (Spec-4.61).
 */
export function collectNames(document: Document): Set<string> {
  const names = new Set<string>();

  const visitStatement = (statement: Statement): void => {
    switch (statement.kind) {
      case 'block':
        names.add(statement.name);
        if (statement.blockKind === 'state') {
          for (const member of statement.body.statements) {
            if (member.kind === 'attribute') names.add(member.name);
          }
        }
        for (const inner of statement.body.statements) visitStatement(inner);
        break;
      case 'action':
      case 'source':
        names.add(statement.name);
        for (const inner of statement.body.statements) visitStatement(inner);
        break;
      case 'relation':
        names.add(statement.name);
        break;
      case 'match':
        for (const arm of statement.arms) {
          if ('statements' in arm.body) {
            for (const inner of arm.body.statements) visitStatement(inner);
          } else {
            visitStatement(arm.body);
          }
        }
        break;
      default:
        break;
    }
  };

  const visitBinding = (expression: Expression): void => {
    if (expression.kind === 'comprehension') names.add(expression.binding);
    for (const child of childExpressions(expression)) visitBinding(child);
  };

  for (const statement of document.form.body.statements) {
    visitStatement(statement);
    for (const expression of expressionsOf(statement)) visitBinding(expression);
  }

  return names;
}

/** Whether a value may be the value of a parameter (Spec-4.57). */
export function isParameterValue(expression: Expression): boolean {
  return expression.kind === 'literal';
}

/**
 * Replaces every reference to a parameter with the parameter's value, and
 * drops the parameter declarations (Spec-4.59).
 */
export function substituteParameters(
  statements: readonly Statement[],
  values: ReadonlyMap<string, Expression>,
): Statement[] {
  const substituted: Statement[] = [];
  for (const statement of statements) {
    if (statement.kind === 'param') continue;
    const rewritten = substituteStatement(statement, values);
    if (rewritten) substituted.push(rewritten);
  }
  return substituted;
}

/** Rewrites one statement, or drops it when it is a parameter declaration. */
export function substituteStatement(
  statement: Statement,
  values: ReadonlyMap<string, Expression>,
): Statement | null {
  switch (statement.kind) {
    case 'param':
      return null;
    case 'attribute':
      return { ...statement, value: substituteExpression(statement.value, values) };
    case 'options-attribute':
      return {
        ...statement,
        options: statement.options.map((option) =>
          option.computed ? { ...option, computed: substituteExpression(option.computed, values) } : option,
        ),
      };
    case 'block':
      return {
        ...statement,
        body: { ...statement.body, statements: substituteParameters(statement.body.statements, values) },
      };
    case 'match':
      return {
        ...statement,
        subject: substituteExpression(statement.subject, values),
        arms: statement.arms.map((arm) => ({
          ...arm,
          body:
            'statements' in arm.body
              ? { ...arm.body, statements: substituteParameters(arm.body.statements, values) }
              : (substituteStatement(arm.body, values) ?? arm.body),
        })),
      };
    case 'validate':
      return {
        ...statement,
        validations: statement.validations.map((validation) => ({
          ...validation,
          constraint: substituteConstraint(validation.constraint, values),
        })),
      };
    case 'relation':
      return {
        ...statement,
        equations: statement.equations.map((equation) => ({
          ...equation,
          value: substituteExpression(equation.value, values),
        })),
      };
    case 'include':
      return {
        ...statement,
        ...(statement.arguments
          ? {
              arguments: statement.arguments.map((argument: ArgumentEntry) => ({
                ...argument,
                value: substituteExpression(argument.value, values),
              })),
            }
          : {}),
      };
    case 'action':
    case 'source':
      return {
        ...statement,
        body: { ...statement.body, statements: substituteParameters(statement.body.statements, values) },
      };
    case 'type-attribute':
    case 'text':
    case 'output':
    case 'import':
      return statement;
    default: {
      const never: never = statement;
      return never;
    }
  }
}

/** Rewrites the expressions of a constraint. */
export function substituteConstraint(
  constraint: Constraint,
  values: ReadonlyMap<string, Expression>,
): Constraint {
  switch (constraint.kind) {
    case 'required':
    case 'accepted':
    case 'format':
      return constraint.when
        ? { ...constraint, when: substituteExpression(constraint.when, values) }
        : constraint;
    case 'numeric':
    case 'length':
    case 'pattern':
    case 'multipleOf':
      return {
        ...constraint,
        value: substituteExpression(constraint.value, values),
        ...(constraint.when ? { when: substituteExpression(constraint.when, values) } : {}),
      };
    case 'custom':
      return { ...constraint, value: substituteExpression(constraint.value, values) };
    case 'unique':
    case 'equality':
    case 'cross':
      return constraint.when
        ? { ...constraint, when: substituteExpression(constraint.when, values) }
        : constraint;
    case 'membership':
      return {
        ...constraint,
        values: constraint.values.map((value) => substituteExpression(value, values)),
        ...(constraint.when ? { when: substituteExpression(constraint.when, values) } : {}),
      };
    default: {
      const never: never = constraint;
      return never;
    }
  }
}

/** Rewrites the expressions of an expression. */
export function substituteExpression(
  expression: Expression,
  values: ReadonlyMap<string, Expression>,
): Expression {
  switch (expression.kind) {
    case 'identifier': {
      const value = values.get(expression.name);
      return value ?? expression;
    }
    case 'binary':
      return {
        ...expression,
        left: substituteExpression(expression.left, values),
        right: substituteExpression(expression.right, values),
      };
    case 'unary':
      return { ...expression, operand: substituteExpression(expression.operand, values) };
    case 'ternary':
      return {
        ...expression,
        condition: substituteExpression(expression.condition, values),
        whenTrue: substituteExpression(expression.whenTrue, values),
        whenFalse: substituteExpression(expression.whenFalse, values),
      };
    case 'coalesce':
      return {
        ...expression,
        left: substituteExpression(expression.left, values),
        right: substituteExpression(expression.right, values),
      };
    case 'is':
      return { ...expression, operand: substituteExpression(expression.operand, values) };
    case 'between':
      return {
        ...expression,
        operand: substituteExpression(expression.operand, values),
        lower: substituteExpression(expression.lower, values),
        upper: substituteExpression(expression.upper, values),
      };
    case 'matches':
      return { ...expression, operand: substituteExpression(expression.operand, values) };
    case 'call':
      return {
        ...expression,
        callee: substituteExpression(expression.callee, values),
        args: expression.args.map((argument) => substituteExpression(argument, values)),
      };
    case 'index':
      return {
        ...expression,
        target: substituteExpression(expression.target, values),
        index: substituteExpression(expression.index, values),
      };
    case 'selector':
      return { ...expression, target: substituteExpression(expression.target, values) };
    case 'array-literal':
      return {
        ...expression,
        elements: expression.elements.map((element) => substituteExpression(element, values)),
      };
    case 'object-literal':
      return {
        ...expression,
        entries: expression.entries.map((entry) => ({
          ...entry,
          value: substituteExpression(entry.value, values),
        })),
      };
    case 'comprehension':
      return {
        ...expression,
        source: substituteExpression(expression.source, values),
        body: substituteExpression(expression.body, values),
        ...(expression.initial ? { initial: substituteExpression(expression.initial, values) } : {}),
      };
    case 'wildcard':
      return { ...expression, target: substituteExpression(expression.target, values) };
    case 'literal':
    case 'self':
    case 'now':
    case 'namespace':
      return expression;
    default: {
      const never: never = expression;
      return never;
    }
  }
}
