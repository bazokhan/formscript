import {
  childExpressions,
  type Block,
  type BlockStatement,
  type Constraint,
  type Document,
  type Expression,
  type OutputEntry,
  type RelationStatement,
  type SourceSpan,
  type Statement,
  type TextEntry,
  type Validation,
} from '@formscript/ast';
import {
  diagnostic,
  nearMisses,
  suggest,
  type Diagnostic,
  type DiagnosticContext,
  type ErrorCode,
  type Severity,
} from '@formscript/errors';
import { buildScopes, isDataBearing, scopeChain, type Declaration, type Scope } from '@formscript/scope';
import { CORE_2026_1_BUDGET, costOf, type CostBudget } from '@formscript/cost';
import {
  describeType,
  isAssignable,
  type TypeDescriptor,
  type TypeName,
} from '@formscript/types';
import { BUILTINS, builtinSignature } from './builtins.js';
import { findCycle, iterationResolver, readPaths, referencePath, resolvePath, type Graph } from './graph.js';
import { checkPattern } from './regex.js';
import {
  ALL_PROPERTY_NAMES,
  isPropertyKnown,
  propertiesFor,
  requiredPropertiesFor,
  type EntityKind,
} from './properties.js';
import { inferType, isDisplay, isNumeric, isTemporal, isTextual, type TypeContext } from './types.js';

export interface AnalysisOptions {
  readonly file?: string;
  /** The profiles this runtime supports; the default is `core-2026.1`. */
  readonly profiles?: readonly string[];
  readonly budget?: CostBudget;
}

const DEFAULT_PROFILES: readonly string[] = ['core-2026.1'];

/** The presentation builtins are the only source of a `display` value (Spec-12.9). */
const PRESENTATION_BUILTINS: ReadonlySet<string> = new Set(['t', 'formatDate', 'formatMoney']);

type Position = 'data' | 'presentation' | 'guard';

const DATA_PROPERTIES: ReadonlySet<string> = new Set(['value', 'default']);
const PRESENTATION_PROPERTIES: ReadonlySet<string> = new Set([
  'label',
  'hint',
  'help',
  'placeholder',
  'unit',
  'addLabel',
  'removeLabel',
]);

const ABSENCE_LITERAL_KINDS: ReadonlySet<string> = new Set(['null', 'inapplicable']);

function positionOf(property: string): Position {
  if (DATA_PROPERTIES.has(property)) return 'data';
  if (PRESENTATION_PROPERTIES.has(property)) return 'presentation';
  return 'guard';
}

function staticNumber(expression: Expression | undefined): number | null {
  if (!expression) return null;
  if (expression.kind !== 'literal') return null;
  if (expression.literalKind !== 'integer' && expression.literalKind !== 'number') return null;
  const value = Number(expression.raw.replace(/_/g, ''));
  return Number.isFinite(value) ? value : null;
}

function isAbsenceLiteral(expression: Expression): boolean {
  return expression.kind === 'literal' && ABSENCE_LITERAL_KINDS.has(expression.literalKind);
}

function describeArity(min: number, max: number): string {
  if (min === max) return `${min} argument${min === 1 ? '' : 's'}`;
  if (max === Number.POSITIVE_INFINITY) return `at least ${min} argument${min === 1 ? '' : 's'}`;
  return `${min} to ${max} arguments`;
}

interface PropertyOccurrence {
  readonly name: string;
  readonly span: SourceSpan;
}

export class Analyzer {
  readonly diagnostics: Diagnostic[] = [];
  readonly declarations: readonly Declaration[];
  private readonly options: AnalysisOptions;
  private readonly budget: CostBudget;
  private readonly profiles: readonly string[];
  private readonly root: Scope;
  private readonly blockByDeclaration = new Map<Declaration, BlockStatement>();
  private readonly relationMembers = new Map<string, string[]>();
  private readonly relationOfMember = new Map<string, string>();
  private readonly derivedNodes = new Map<string, readonly string[]>();
  private readonly relationNodes = new Map<string, readonly string[]>();
  private documentCost = 0;

  constructor(document: Document, options: AnalysisOptions = {}) {
    this.options = options;
    this.budget = options.budget ?? CORE_2026_1_BUDGET;
    this.profiles = options.profiles ?? DEFAULT_PROFILES;

    const scopes = buildScopes(document);
    this.root = scopes.root;
    this.declarations = scopes.declarations;

    for (const duplicate of scopes.duplicates) {
      this.report(
        'E-REF-02',
        duplicate.span,
        `'${duplicate.name}' is declared more than once in the same scope`,
        { path: duplicate.path.join('.') },
      );
    }

    const profile = document.form.meta.profile;
    if (profile !== undefined && !this.profiles.includes(profile)) {
      this.report(
        'E-PROF-01',
        document.form.meta.span,
        `profile '${profile}' is not supported by this runtime`,
        { context: { suggestions: [...this.profiles] } },
      );
    }

    this.indexBlocks(document);
    this.visitBlock(document.form.body, this.root, 'form', []);
    this.checkCycles();
    this.checkDocumentBudget();
  }

  /** Maps every declaration to the block statement that declared it. */
  private indexBlocks(document: Document): void {
    const visit = (block: Block, scope: Scope): void => {
      for (const statement of block.statements) {
        if (statement.kind === 'block') {
          const declaration = this.declarationOf(statement, scope);
          if (declaration) this.blockByDeclaration.set(declaration, statement);
          visit(statement.body, declaration?.scope ?? scope);
          continue;
        }
        if (statement.kind === 'action' || statement.kind === 'source') {
          const declaration = scope.declarations.get(statement.name);
          visit(statement.body, declaration?.scope ?? scope);
          continue;
        }
        if (statement.kind === 'match') {
          for (const arm of statement.arms) {
            if ('statements' in arm.body) visit(arm.body, scope);
          }
        }
      }
    };
    visit(document.form.body, this.root);
  }

  /* ---------------------------------------------------------------- *
   * Reporting
   * ---------------------------------------------------------------- */

  private report(
    code: ErrorCode,
    span: SourceSpan,
    message: string,
    extra: { readonly path?: string; readonly context?: DiagnosticContext; readonly severity?: Severity } = {},
  ): void {
    const file = span.file ?? this.options.file;
    this.diagnostics.push(
      diagnostic(code, {
        message,
        severity: extra.severity ?? 'error',
        location: {
          line: span.start.line,
          column: span.start.column,
          ...(file ? { file } : {}),
        },
        ...(extra.path !== undefined ? { path: extra.path } : {}),
        ...(extra.context !== undefined ? { context: extra.context } : {}),
      }),
    );
  }

  /** The declaration a block statement made; a `state` is declared in the root scope (Spec-8.7). */
  private declarationOf(statement: BlockStatement, scope: Scope): Declaration | undefined {
    if (statement.blockKind === 'state') return this.root.declarations.get(statement.name);
    return scope.declarations.get(statement.name);
  }

  /* ---------------------------------------------------------------- *
   * Walk
   * ---------------------------------------------------------------- */

  private visitBlock(block: Block, scope: Scope, kind: EntityKind, path: readonly string[]): void {
    this.checkProperties(this.collectProperties(block), kind, path, block.span);

    for (const statement of block.statements) {
      this.visitStatement(statement, scope, kind, path);
    }
  }

  private visitStatement(
    statement: Statement,
    scope: Scope,
    kind: EntityKind,
    path: readonly string[],
  ): void {
    switch (statement.kind) {
      case 'attribute': {
        const position = positionOf(statement.name);
        this.checkExpressionTree(statement.value, scope, position);
        if (
          kind !== 'state' &&
          position === 'presentation' &&
          statement.value.kind === 'literal' &&
          statement.value.literalKind === 'string'
        ) {
          this.report(
            'W-TEXT-01',
            statement.span,
            `user-facing text for '${statement.name}' is inlined; move it into a text block`,
            { severity: 'warning' },
          );
        }
        break;
      }

      case 'type-attribute':
        break;

      case 'options-attribute': {
        const seen = new Set<string>();
        for (const option of statement.options) {
          if (seen.has(option.key)) {
            this.report(
              'E-CONFLICT-02',
              option.span,
              `duplicate option '${option.key}'`,
            );
          }
          seen.add(option.key);
          if (option.computed) this.checkExpressionTree(option.computed, scope, 'presentation');
        }
        break;
      }

      case 'block': {
        const childKind = statement.blockKind;
        const declaration = this.declarationOf(statement, scope);
        const childScope = declaration?.scope ?? scope;
        // Spec-7.14: a section and a page introduce no data level, so the path does not grow.
        const childPath = isDataBearing(childKind) ? [...path, statement.name] : path;
        if (declaration) this.blockByDeclaration.set(declaration, statement);
        this.checkBlockStatement(statement, scope, childKind, childPath);
        this.visitBlock(statement.body, childScope, childKind, childPath);
        break;
      }

      case 'match': {
        this.checkExpressionTree(statement.subject, scope, 'guard');
        for (const arm of statement.arms) {
          if (arm.pattern && 'operand' in arm.pattern) {
            this.checkExpressionTree(arm.pattern.operand, scope, 'guard');
          }
          if (arm.pattern && (arm.pattern.kind === 'literal' || arm.pattern.kind === 'is')) {
            this.checkExpressionTree(arm.pattern.value, scope, 'guard');
          }
          if ('statements' in arm.body) {
            this.visitBlock(arm.body, scope, kind, path);
          } else {
            this.visitStatement(arm.body, scope, kind, path);
          }
        }
        break;
      }

      case 'validate': {
        for (const validation of statement.validations) {
          this.checkValidation(validation, scope, path);
        }
        break;
      }

      case 'text':
        this.checkTextBlock(statement.entries);
        break;

      case 'output':
        if (kind !== 'form') {
          this.report(
            'E-BLOCK-01',
            statement.span,
            `an 'output' block is not valid inside a '${kind}'`,
          );
        }
        this.checkOutputBlock(statement.entries, scope);
        break;

      case 'action':
      case 'source': {
        const declaration = scope.declarations.get(statement.name);
        const childScope = declaration?.scope ?? scope;
        this.checkProperties(
          this.collectProperties(statement.body),
          statement.kind,
          [...path, statement.name],
          statement.body.span,
        );
        this.visitBlock(statement.body, childScope, statement.kind, [...path, statement.name]);
        break;
      }

      case 'relation':
        this.checkRelation(statement, scope, path);
        break;

      case 'param':
        this.report(
          'E-REF-09',
          statement.span,
          'this document declares parameters and has not been composed',
        );
        break;

      case 'include':
      case 'import':
        break;

      default:
        break;
    }
  }

  /* ---------------------------------------------------------------- *
   * Properties
   * ---------------------------------------------------------------- */

  private collectProperties(block: Block): Map<string, PropertyOccurrence> {
    const properties = new Map<string, PropertyOccurrence>();
    for (const statement of block.statements) {
      if (statement.kind === 'attribute') {
        properties.set(statement.name, { name: statement.name, span: statement.span });
      } else if (statement.kind === 'type-attribute') {
        properties.set('type', { name: 'type', span: statement.span });
      } else if (statement.kind === 'options-attribute') {
        properties.set('options', { name: 'options', span: statement.span });
      }
    }
    return properties;
  }

  private checkProperties(
    properties: Map<string, PropertyOccurrence>,
    kind: EntityKind,
    path: readonly string[],
    span: SourceSpan,
  ): void {
    // A `state` block accepts any member name: the names are the state it
    // declares (§8.1).
    if (kind === 'state') return;

    for (const property of properties.values()) {
      if (!ALL_PROPERTY_NAMES.includes(property.name)) {
        this.report(
          'E-PROP-01',
          property.span,
          `unknown property '${property.name}'`,
          {
            path: path.join('.') || undefined,
            context: { near_misses: nearMisses(property.name, ALL_PROPERTY_NAMES) },
          },
        );
        continue;
      }
      if (!isPropertyKnown(kind, property.name)) {
        this.report(
          'E-PROP-02',
          property.span,
          `'${property.name}' is not valid on a '${kind}'`,
          {
            path: path.join('.') || undefined,
            context: {
              suggestions: propertiesFor(kind)
                .map((entry) => entry.name)
                .filter((name) => name !== property.name),
            },
          },
        );
      }
    }

    for (const required of requiredPropertiesFor(kind)) {
      if (!properties.has(required)) {
        this.report(
          'E-PROP-07',
          span,
          `a '${kind}' requires the '${required}' property`,
          { path: path.join('.') || undefined },
        );
      }
    }
  }

  private checkBlockStatement(
    statement: BlockStatement,
    scope: Scope,
    kind: EntityKind,
    path: readonly string[],
  ): void {
    const properties = this.collectProperties(statement.body);
    const has = (name: string): boolean => properties.has(name);
    const name = path.join('.');

    // `hidden` is read statically (Spec-8.32), so its value must be a literal.
    const hidden = this.attributeValue(statement.body, 'hidden');
    if (hidden && (hidden.kind !== 'literal' || hidden.literalKind !== 'boolean')) {
      this.report(
        'E-PROP-08',
        statement.span,
        `'${name}' declares 'hidden', whose value must be a boolean literal`,
        { path: name },
      );
    }

    if (kind === 'field' || kind === 'choice') {
      if (has('value') && has('default')) {
        this.report('E-CONFLICT-01', statement.span, `'${name}' declares both 'value' and 'default'`, {
          path: name,
        });
      }
      if (has('overridable') && !has('value')) {
        this.report(
          'E-CONFLICT-04',
          statement.span,
          `'${name}' is 'overridable' but declares no 'value'`,
          { path: name },
        );
      }
      if (has('options') && has('optionsFrom')) {
        this.report(
          'E-CONFLICT-06',
          statement.span,
          `'${name}' declares both 'options' and 'optionsFrom'`,
          { path: name },
        );
      }
    }

    if (kind === 'repeat') {
      const min = staticNumber(this.attributeValue(statement.body, 'min'));
      const max = staticNumber(this.attributeValue(statement.body, 'max'));
      if (min !== null && max !== null && min > max) {
        this.report(
          'E-BOUND-05',
          statement.span,
          `repeat '${name}' has min ${min} greater than max ${max}`,
          { path: name },
        );
      }
    }

    this.checkChoiceSet(statement, scope, kind, name);
    this.checkChoiceType(statement, scope, kind, name);
    this.checkFieldType(statement, scope, kind, name);

    const declaration = scope.declarations.get(statement.name);
    if (declaration && (kind === 'field' || kind === 'choice')) {
      const validate = statement.body.statements.find((inner) => inner.kind === 'validate');
      if (validate?.kind === 'validate') {
        if (
          properties.has('required') &&
          validate.validations.some((validation) => validation.constraint.kind === 'required')
        ) {
          this.report(
            'E-CONFLICT-05',
            statement.span,
            `'${name}' declares 'required' as a property and as a constraint`,
            { path: name },
          );
        }
        this.checkSatisfiability(
          declaration,
          validate.validations.map((validation) => validation.constraint),
        );
      }
    }
  }

  private checkChoiceSet(
    statement: BlockStatement,
    scope: Scope,
    kind: EntityKind,
    name: string,
  ): void {
    if (kind !== 'field') return;
    const declaration = scope.declarations.get(statement.name);
    const type = declaration?.type ?? null;
    if (!type) return;

    const properties = this.collectProperties(statement.body);
    const optionsFrom = this.attributeValue(statement.body, 'optionsFrom');

    if (properties.has('options') && type.name !== 'string' && type.name !== 'enum') {
      this.report(
        'E-TYPE-02',
        statement.span,
        `'${name}' declares 'options' but its type is '${describeType(type)}'`,
        { path: name },
      );
    }

    if (!optionsFrom) return;
    if (type.name !== 'string' && type.name !== 'enum') {
      this.report(
        'E-TYPE-02',
        statement.span,
        `'${name}' declares 'optionsFrom' but its type is '${describeType(type)}'`,
        { path: name },
      );
    }
    if (optionsFrom.kind !== 'identifier') return;
    const source = scope.declarations.get(optionsFrom.name);
    if (!source) return;
    const sourceType = source.type;
    // A source without a declared type has type `any` (Spec-5.21).
    if (!sourceType || sourceType.name === 'any') return;
    const valid =
      sourceType?.name === 'array' &&
      sourceType.element?.name === 'object' &&
      sourceType.element.members?.['value']?.name === 'string' &&
      sourceType.element.members?.['label']?.name === 'string';
    if (!valid) {
      this.report(
        'E-TYPE-02',
        statement.span,
        `'optionsFrom' names source '${optionsFrom.name}', whose declared type is not an array of { value: string, label: string }`,
        { path: name },
      );
    }
  }

  /** A `choice`'s type is an `enum` (Spec-7.13). */
  private checkChoiceType(
    statement: BlockStatement,
    scope: Scope,
    kind: EntityKind,
    name: string,
  ): void {
    if (kind !== 'choice') return;
    const type = scope.declarations.get(statement.name)?.type ?? null;
    if (!type || type.name === 'enum') return;
    this.report(
      'E-TYPE-02',
      statement.span,
      `'${name}' is a 'choice' and its type is '${describeType(type)}', not an 'enum'`,
      { path: name },
    );
  }

  private checkFieldType(
    statement: BlockStatement,
    scope: Scope,
    kind: EntityKind,
    name: string,
  ): void {
    if (kind !== 'field' && kind !== 'choice') return;
    const declaration = scope.declarations.get(statement.name);
    const declared = declaration?.type ?? null;
    if (!declared) return;

    for (const property of ['value', 'default']) {
      const value = this.attributeValue(statement.body, property);
      if (!value) continue;
      const inferred = inferType(value, this.typeContext(scope));
      if (inferred.name === 'any') continue;
      const verdict = this.assignability(inferred, declared, value);
      if (verdict === 'ok') continue;
      this.report(
        'E-TYPE-02',
        value.span,
        `'${name}' is declared '${describeType(declared)}' but its '${property}' expression is '${describeType(inferred)}'`,
        { path: name },
      );
    }
  }

  /** Whether the table of Spec-5.16 permits a conversion between two types. */
  private hasCoercionPath(from: TypeDescriptor, to: TypeDescriptor): boolean {
    if (from.name === 'string' && to.name === 'number') return true;
    if (from.name === 'string' && (to.name === 'date' || to.name === 'datetime')) return true;
    if (from.name === 'number' && to.name === 'integer') return true;
    return false;
  }

  /**
   * Whether a value of type `from` may stand where `to` is expected.
   *
   * A subtype relation always fits. The four conversions of Spec-5.16 fit only
   * where the rule of the conversion is satisfied — statically, when the source
   * is a literal.
   */
  private assignability(
    from: TypeDescriptor,
    to: TypeDescriptor,
    expression: Expression,
  ): 'ok' | 'mismatch' | 'no-conversion' {
    if (isAssignable(from, to)) return 'ok';

    if (to.name === 'enum' && from.name === 'string') {
      const text = expression.kind === 'literal' ? expression.value : null;
      if (text !== null && to.options?.includes(text)) return 'ok';
      return 'mismatch';
    }
    if (from.name === 'string' && to.name === 'number') {
      return this.stringIsNumber(expression) ? 'ok' : 'mismatch';
    }
    if (from.name === 'string' && (to.name === 'date' || to.name === 'datetime')) {
      return 'ok';
    }
    if (from.name === 'number' && to.name === 'integer') {
      return this.isIntegral(expression) ? 'ok' : 'mismatch';
    }
    return 'no-conversion';
  }

  private stringIsNumber(expression: Expression): boolean {
    if (expression.kind !== 'literal' || expression.literalKind !== 'string') return true;
    const text = expression.value;
    if (text === null) return true;
    return /^-?\d+(\.\d+)?$/.test(text);
  }

  private isIntegral(expression: Expression): boolean {
    if (expression.kind !== 'literal') return true;
    if (expression.literalKind === 'integer') return true;
    if (expression.literalKind !== 'number') return true;
    return Number.isInteger(Number(expression.raw.replace(/_/g, '')));
  }

  private attributeValue(block: Block, name: string): Expression | undefined {
    for (const statement of block.statements) {
      if (statement.kind === 'attribute' && statement.name === name) return statement.value;
    }
    return undefined;
  }

  /* ---------------------------------------------------------------- *
   * Expressions
   * ---------------------------------------------------------------- */

  private typeContext(scope: Scope): TypeContext {
    return {
      bindings: new Map(),
      resolve: (name: string): TypeDescriptor | null => {
        const declaration = resolvePath(scope, [name]);
        return declaration?.type ?? null;
      },
    };
  }

  private checkExpressionTree(expression: Expression, scope: Scope, position: Position): void {
    const leaks = position !== 'presentation' && this.dependsOnPresentation(expression, scope);
    if (leaks) {
      this.report(
        'E-TYPE-08',
        expression.span,
        'a presentation-plane value reaches a data-plane result',
      );
    }
    this.checkExpressionNode(expression, scope, leaks, new Map());
    this.accountCost(expression, scope);
  }

  /**
   * The children of an expression, with the bindings visible in each.
   *
   * A comprehension's binding is in scope in its body but not in its source,
   * and a call's callee is a function name rather than a reference.
   */
  private childrenOf(
    expression: Expression,
    scope: Scope,
    bindings: ReadonlyMap<string, Scope | null>,
  ): { child: Expression; bindings: ReadonlyMap<string, Scope | null> }[] {
    if (expression.kind === 'comprehension') {
      const inner = new Map(bindings);
      inner.set(expression.binding, this.elementScopeOf(expression.source, scope));
      const children: { child: Expression; bindings: ReadonlyMap<string, Scope | null> }[] = [
        { child: expression.source, bindings },
      ];
      if (expression.initial) children.push({ child: expression.initial, bindings: inner });
      children.push({ child: expression.body, bindings: inner });
      return children;
    }

    if (expression.kind === 'call') {
      const children: { child: Expression; bindings: ReadonlyMap<string, Scope | null> }[] =
        expression.callee.kind === 'identifier' ? [] : [{ child: expression.callee, bindings }];
      for (const argument of expression.args) children.push({ child: argument, bindings });
      return children;
    }

    return childExpressions(expression).map((child) => ({ child, bindings }));
  }

  /** The scope of the elements a comprehension iterates, when it is known. */
  private elementScopeOf(source: Expression, scope: Scope): Scope | null {
    const path = referencePath(source);
    if (!path) return null;
    const declaration = resolvePath(scope, path);
    return declaration ? declaration.scope : null;
  }

  /** Whether an expression's value can depend on the presentation plane (Spec-12.9). */
  private dependsOnPresentation(expression: Expression, scope: Scope): boolean {
    if (expression.kind === 'call' && expression.callee.kind === 'identifier') {
      if (PRESENTATION_BUILTINS.has(expression.callee.name)) return true;
    }
    if (isDisplay(inferType(expression, this.typeContext(scope)))) return true;
    for (const operand of this.consumedOperands(expression)) {
      if (this.dependsOnPresentation(operand, scope)) return true;
    }
    return false;
  }

  /**
   * The children a computation consumes.
   *
   * A ternary's branches and a coalesce's operands are alternatives rather
   * than operands: a display value in one of them is the expression's own
   * result, which a `custom` constraint may carry as a message (Spec-12.9).
   */
  private consumedOperands(expression: Expression): readonly Expression[] {
    switch (expression.kind) {
      case 'ternary':
        return [expression.condition];
      case 'coalesce':
        return [];
      case 'binary':
      case 'unary':
        return childExpressions(expression);
      case 'call':
        return expression.args;
      case 'index':
        return [expression.target, expression.index];
      case 'selector':
        return [expression.target];
      default:
        return childExpressions(expression);
    }
  }

  private checkExpressionNode(
    expression: Expression,
    scope: Scope,
    leaks: boolean,
    bindings: ReadonlyMap<string, Scope | null>,
  ): void {
    this.checkReference(expression, scope, bindings);
    this.checkOperatorTypes(expression, scope, leaks);
    for (const { child, bindings: childBindings } of this.childrenOf(expression, scope, bindings)) {
      this.checkExpressionNode(child, scope, leaks, childBindings);
    }
  }

  private checkReference(
    expression: Expression,
    scope: Scope,
    bindings: ReadonlyMap<string, Scope | null>,
  ): void {
    const path = referencePath(expression);
    if (path) {
      const head = path[0];
      if (head !== undefined && bindings.has(head)) {
        if (path.length === 1) return;
        const elementScope = bindings.get(head) ?? null;
        if (elementScope && resolvePath(elementScope, path.slice(1))) return;
      } else if (!resolvePath(scope, path)) {
        const candidates = scopeChain(scope).flatMap((entry) => [...entry.declarations.keys()]);
        this.report(
          'E-REF-01',
          expression.span,
          `unknown reference '${path.join('.')}'`,
          { path: path.join('.'), context: { suggestions: suggest(path.join('.'), candidates) } },
        );
      }
      return;
    }

    if (expression.kind === 'call' && expression.callee.kind === 'identifier') {
      const name = expression.callee.name;
      if (!builtinSignature(name) && !resolvePath(scope, [name])) {
        this.report(
          'E-TYPE-06',
          expression.span,
          `unknown function '${name}'`,
          { context: { suggestions: suggest(name, [...BUILTINS.keys()]) } },
        );
      }
    }
  }

  private checkOperatorTypes(expression: Expression, scope: Scope, leaks: boolean): void {
    const context = this.typeContext(scope);

    if (expression.kind === 'binary') {
      const left = inferType(expression.left, context);
      const right = inferType(expression.right, context);
      const displayOperand = isDisplay(left) || isDisplay(right);

      if (expression.operator === '==' || expression.operator === '!=') {
        if (isAbsenceLiteral(expression.left) || isAbsenceLiteral(expression.right)) {
          this.report(
            'E-TYPE-07',
            expression.span,
            `an absence cannot be compared with '${expression.operator}'; use 'is known' or 'is unknown'`,
          );
        }
        return;
      }

      if (!this.known(left) || !this.known(right)) return;
      if (displayOperand && leaks) return;

      switch (expression.operator) {
        case '<':
        case '<=':
        case '>':
        case '>=': {
          const comparable =
            (isNumeric(left) && isNumeric(right)) ||
            (isTextual(left) && isTextual(right)) ||
            (left.name === right.name && isTemporal(left));
          if (!comparable) {
            this.report(
              'E-TYPE-01',
              expression.span,
              `'${expression.operator}' is not defined for '${describeType(left)}' and '${describeType(right)}'`,
            );
          }
          return;
        }
        case '+': {
          const numeric = isNumeric(left) && isNumeric(right);
          const textual = isTextual(left) && isTextual(right);
          if (!numeric && !textual) {
            this.report(
              'E-TYPE-01',
              expression.span,
              `'+' is not defined for '${describeType(left)}' and '${describeType(right)}'`,
            );
          }
          return;
        }
        case '-':
        case '*':
        case '/':
        case '%': {
          if (!isNumeric(left) || !isNumeric(right)) {
            this.report(
              'E-TYPE-01',
              expression.span,
              `'${expression.operator}' is not defined for '${describeType(left)}' and '${describeType(right)}'`,
            );
          }
          return;
        }
        case 'and':
        case 'or': {
          const boolean = { name: 'boolean' } as const;
          if (!isAssignable(left, boolean) || !isAssignable(right, boolean)) {
            this.report(
              'E-TYPE-01',
              expression.span,
              `'${expression.operator}' is not defined for '${describeType(left)}' and '${describeType(right)}'`,
            );
          }
          return;
        }
        case 'in': {
          if (right.name !== 'array') {
            this.report(
              'E-TYPE-01',
              expression.span,
              `'in' requires an array on the right, but this is '${describeType(right)}'`,
            );
          }
          return;
        }
        default:
          return;
      }
    }

    if (expression.kind === 'unary') {
      const operand = inferType(expression.operand, context);
      if (!this.known(operand)) return;
      if (expression.operator === '-') {
        if (!isNumeric(operand)) {
          this.report(
            'E-TYPE-01',
            expression.span,
            `'-' is not defined for '${describeType(operand)}'`,
          );
        }
        return;
      }
      if (!isAssignable(operand, { name: 'boolean' })) {
        this.report(
          'E-TYPE-01',
          expression.span,
          `'${expression.operator}' is not defined for '${describeType(operand)}'`,
        );
      }
      return;
    }

    if (expression.kind === 'call') {
      if (expression.callee.kind !== 'identifier') return;
      const signature = builtinSignature(expression.callee.name);
      if (!signature) return;
      const count = expression.args.length;
      if (count < signature.minArgs || count > signature.maxArgs) {
        this.report(
          'E-TYPE-05',
          expression.span,
          `'${signature.name}' takes ${describeArity(signature.minArgs, signature.maxArgs)}, but ${count} were given`,
        );
        return;
      }
      if (signature.deprecated) {
        this.report(
          'W-BUILTIN-01',
          expression.span,
          `'${signature.name}' is deprecated`,
          { severity: 'warning' },
        );
      }
      expression.args.forEach((argument, index) => {
        const parameter = signature.params[index];
        if (!parameter) return;
        const argumentType = inferType(argument, context);
        if (!this.known(argumentType)) return;
        const acceptable = parameter.types.some((candidate) => isAssignable(argumentType, candidate));
        if (!acceptable) {
          const convertible = parameter.types.some((candidate) =>
            this.hasCoercionPath(argumentType, candidate),
          );
          this.report(
            convertible ? 'E-TYPE-01' : 'E-TYPE-03',
            argument.span,
            `'${signature.name}' expects ${parameter.types.map(describeType).join(' or ')}, but this is '${describeType(argumentType)}'`,
          );
        }
      });
    }
  }

  private known(type: TypeDescriptor): boolean {
    return type.name !== 'any';
  }

  /* ---------------------------------------------------------------- *
   * Constraints, text, output, relations
   * ---------------------------------------------------------------- */

  private checkValidation(validation: Validation, scope: Scope, path: readonly string[]): void {
    const constraint = validation.constraint;

    if (constraint.kind === 'required' || constraint.kind === 'accepted') {
      if (constraint.when) this.checkExpressionTree(constraint.when, scope, 'guard');
      if (constraint.kind === 'required') {
        const declaration = path.length > 0 ? this.declarations.find((entry) => entry.path.join('.') === path.join('.')) : undefined;
        if (declaration?.type?.name === 'boolean') {
          this.report(
            'W-VAL-01',
            validation.span,
            `'required' on a boolean field; use 'accepted'`,
            { path: path.join('.'), severity: 'warning' },
          );
        }
      }
      return;
    }

    if (
      constraint.kind === 'numeric' ||
      constraint.kind === 'length' ||
      constraint.kind === 'pattern' ||
      constraint.kind === 'multipleOf'
    ) {
      this.checkExpressionTree(constraint.value, scope, 'guard');
      if (constraint.when) this.checkExpressionTree(constraint.when, scope, 'guard');
      if (constraint.kind === 'pattern') this.checkPatternConstraint(constraint);
      return;
    }

    if (constraint.kind === 'membership') {
      for (const value of constraint.values) this.checkExpressionTree(value, scope, 'guard');
      if (constraint.when) this.checkExpressionTree(constraint.when, scope, 'guard');
      return;
    }

    if (constraint.kind === 'custom') {
      this.checkExpressionTree(constraint.value, scope, 'guard');
      return;
    }

    if (constraint.kind === 'equality' || constraint.kind === 'unique' || constraint.kind === 'cross') {
      if (constraint.when) this.checkExpressionTree(constraint.when, scope, 'guard');
      return;
    }

    if (constraint.kind === 'format' && constraint.when) {
      this.checkExpressionTree(constraint.when, scope, 'guard');
    }
  }

  private checkPatternConstraint(
    constraint: Extract<Constraint, { kind: 'pattern' }>,
  ): void {
    const value = constraint.value;
    if (value.kind !== 'literal' || value.literalKind !== 'string') return;
    const text = value.value;
    if (text === null) return;
    const verdict = checkPattern(text);
    if (verdict.ok) return;
    this.report(
      'E-BOUND-04',
      value.span,
      `the pattern is not a valid regular expression: ${verdict.reason}`,
    );
  }

  private checkTextBlock(entries: readonly TextEntry[]): void {
    const seen = new Set<string>();
    for (const entry of entries) {
      if (seen.has(entry.key)) {
        this.report('E-SYN-08', entry.span, `duplicate text key '${entry.key}'`);
      }
      seen.add(entry.key);
    }
  }

  private checkOutputBlock(entries: readonly OutputEntry[], scope: Scope): void {
    const seen = new Set<string>();
    for (const entry of entries) {
      const key = entry.path.join('.');
      if (seen.has(key)) {
        this.report('E-CONFLICT-03', entry.span, `output path '${key}' appears more than once`, {
          path: key,
        });
      }
      seen.add(key);

      const declaration = resolvePath(scope, entry.path);
      if (
        !declaration ||
        (declaration.kind !== 'field' && declaration.kind !== 'choice' && declaration.kind !== 'repeat')
      ) {
        this.report(
          'E-OUT-01',
          entry.span,
          `output path '${key}' does not resolve to a declared field`,
          { path: key },
        );
        continue;
      }

      const declared = declaration.type;
      if (!declared) continue;
      const outputType = this.typeRefToName(entry.type);
      if (outputType && outputType !== declared.name && !isAssignable(declared, { name: outputType })) {
        this.report(
          'E-TYPE-02',
          entry.span,
          `output path '${key}' is declared '${outputType}' but the field is '${describeType(declared)}'`,
          { path: key },
        );
      }
    }
  }

  private typeRefToName(type: OutputEntry['type']): TypeName | null {
    switch (type.kind) {
      case 'scalar':
        return type.name;
      case 'date-like':
        return type.name;
      case 'enum':
        return 'enum';
      case 'file':
        return 'file';
      case 'geo':
        return 'geo';
      case 'object':
        return 'object';
      case 'array':
        return 'array';
      case 'any':
        return null;
      default:
        return null;
    }
  }

  private checkRelation(statement: RelationStatement, scope: Scope, path: readonly string[]): void {
    const members = statement.equations.map((equation) => equation.path.join('.'));
    this.relationMembers.set(statement.name, members);

    const hold = statement.hold.join('.');
    if (!members.includes(hold)) {
      this.report(
        'E-REL-03',
        statement.span,
        `relation '${statement.name}' holds '${hold}', which is not one of its members`,
        { path: path.join('.') },
      );
    }

    const seen = new Set<string>();
    for (const equation of statement.equations) {
      const key = equation.path.join('.');
      if (seen.has(key)) {
        this.report(
          'E-REL-03',
          equation.span,
          `relation '${statement.name}' has more than one equation for '${key}'`,
          { path: key },
        );
      }
      seen.add(key);

      const existing = this.relationOfMember.get(key);
      if (existing !== undefined && existing !== statement.name) {
        this.report(
          'E-REL-03',
          equation.span,
          `'${key}' belongs to more than one relation`,
          { path: key },
        );
      }
      this.relationOfMember.set(key, statement.name);

      const declaration = resolvePath(scope, equation.path);
      if (!declaration) {
        this.report(
          'E-REL-03',
          equation.span,
          `relation '${statement.name}' has an equation for unknown field '${key}'`,
          { path: key },
        );
        continue;
      }
      if (declaration.kind !== 'field') {
        this.report(
          'E-REL-03',
          equation.span,
          `relation '${statement.name}' member '${key}' is not a field`,
          { path: key },
        );
        continue;
      }

      const properties = this.blockByDeclaration.get(declaration);
      const names = properties ? this.collectProperties(properties.body) : new Map();
      if (names.has('value') || names.has('overridable')) {
        this.report(
          'E-REL-03',
          equation.span,
          `relation '${statement.name}' member '${key}' must be an input field`,
          { path: key },
        );
      }

      this.checkExpressionTree(equation.value, scope, 'data');
      this.relationNodes.set(`${statement.name}::${key}`, readPaths(equation.value, scope));
    }
  }

  /* ---------------------------------------------------------------- *
   * Cycles, cost, satisfiability
   * ---------------------------------------------------------------- */

  private checkCycles(): void {
    for (const declaration of this.declarations) {
      if (declaration.kind !== 'field' && declaration.kind !== 'choice') continue;
      const statement = this.blockByDeclaration.get(declaration);
      if (!statement) continue;
      const value = this.attributeValue(statement.body, 'value');
      if (!value) continue;
      const scope = declaration.scope.parent ?? this.root;
      this.derivedNodes.set(
        `${declaration.path.join('.')}.value`,
        readPaths(value, scope).map((read) => `${read}.value`),
      );
    }

    const cycle = findCycle(this.derivedNodes);
    if (cycle) {
      this.report(
        'E-CYCLE-01',
        this.root.span,
        `computed cycle: ${cycle.join(' → ')}`,
        { context: { cycle } },
      );
    }

    this.checkRelationCausality();
  }

  /** The causality proof of Spec-8.13. */
  private checkRelationCausality(): void {
    for (const [relation, members] of this.relationMembers) {
      for (const held of members) {
        const graph: Graph = new Map();
        for (const [node, dependencies] of this.derivedNodes) {
          graph.set(node, dependencies);
        }
        for (const [node, dependencies] of this.relationNodes) {
          const [owner, member] = node.split('::');
          if (owner === relation && member === held) continue;
          if (owner !== relation) continue;
          graph.set(node, dependencies);
        }
        const cycle = findCycle(graph);
        if (cycle) {
          this.report(
            'E-REL-01',
            this.root.span,
            `relation '${relation}' has no acyclic causality assignment when '${held}' is held: ${cycle.join(' → ')}`,
            { context: { cycle } },
          );
          break;
        }
      }
    }
  }

  private accountCost(expression: Expression, scope: Scope): void {
    const breakdown = costOf(expression, iterationResolver(scope));
    if (breakdown.kind === 'unbounded') {
      this.report(
        'E-COST-01',
        expression.span,
        `the expression iterates an unbounded collection: ${breakdown.reason}`,
      );
      return;
    }
    if (breakdown.cost > this.budget.maxExprCost) {
      this.report(
        'E-COST-01',
        expression.span,
        `the expression costs ${breakdown.cost}, over the budget of ${this.budget.maxExprCost}`,
      );
      return;
    }
    this.documentCost += breakdown.cost;
  }

  private checkDocumentBudget(): void {
    if (this.documentCost > this.budget.maxDocCost) {
      this.report(
        'E-COST-01',
        this.root.span,
        `the document costs ${this.documentCost}, over the budget of ${this.budget.maxDocCost}`,
      );
    }
  }

  /* ---------------------------------------------------------------- *
   * Tier A1 satisfiability (§10.6.1)
   * ---------------------------------------------------------------- */

  private checkSatisfiability(declaration: Declaration, constraints: readonly Constraint[]): void {
    const type = declaration.type;
    if (!type) return;

    const unguarded = constraints.filter((constraint) => !('when' in constraint && constraint.when));
    const numeric = unguarded.filter(
      (constraint): constraint is Extract<Constraint, { kind: 'numeric' }> => constraint.kind === 'numeric',
    );
    const lengths = unguarded.filter(
      (constraint): constraint is Extract<Constraint, { kind: 'length' }> => constraint.kind === 'length',
    );

    const bound = type.bound;
    let lower = bound?.min;
    let upper = bound?.max;

    for (const constraint of numeric) {
      const value = staticNumber(constraint.value);
      if (value === null) continue;
      if (constraint.name === 'min') {
        if (upper !== undefined && value > upper) {
          this.report(
            'E-BOUND-03',
            constraint.span,
            `min ${value} is above the type's upper bound of ${upper}`,
            { path: declaration.path.join('.') },
          );
          return;
        }
        lower = lower === undefined ? value : Math.max(lower, value);
      } else {
        if (upper !== undefined && value > upper) {
          this.report(
            'E-BOUND-02',
            constraint.span,
            `max ${value} is above the type's upper bound of ${upper}`,
            { path: declaration.path.join('.') },
          );
          return;
        }
        upper = upper === undefined ? value : Math.min(upper, value);
      }
    }

    if (lower !== undefined && upper !== undefined && lower > upper) {
      this.report(
        'E-BOUND-01',
        declaration.span,
        `min ${lower} is greater than max ${upper}`,
        { path: declaration.path.join('.') },
      );
      return;
    }

    if (type.name === 'string') {
      let minLength = bound?.min;
      let maxLength = bound?.max;
      for (const constraint of lengths) {
        const value = staticNumber(constraint.value);
        if (value === null) continue;
        if (constraint.name === 'minLength') {
          minLength = minLength === undefined ? value : Math.max(minLength, value);
        } else {
          maxLength = maxLength === undefined ? value : Math.min(maxLength, value);
        }
      }
      if (minLength !== undefined && maxLength !== undefined && minLength > maxLength) {
        this.report(
          'E-BOUND-01',
          declaration.span,
          `minLength ${minLength} is greater than maxLength ${maxLength}`,
          { path: declaration.path.join('.') },
        );
        return;
      }
    }

    if (type.name === 'enum' && type.options && type.options.length > 0) {
      const keys = new Set(type.options);
      const options = this.optionKeysOf(declaration);
      if (options && options.length > 0 && options.every((key) => !keys.has(key))) {
        this.report(
          'E-SAT-01',
          declaration.span,
          `'${declaration.path.join('.')}' declares options that are not among its enum's keys`,
          { path: declaration.path.join('.') },
        );
      }
    }
  }

  private optionKeysOf(declaration: Declaration): string[] | null {
    const statement = this.blockByDeclaration.get(declaration);
    if (!statement) return null;
    for (const inner of statement.body.statements) {
      if (inner.kind === 'options-attribute') return inner.options.map((option) => option.key);
    }
    return null;
  }
}
