import type { Block, BlockKind, Document, Expression, SourceSpan } from '@formscript/ast';
import { Decimal } from '@formscript/decimal';
import { diagnostic, type Diagnostic } from '@formscript/errors';
import { strictEquals } from '@formscript/evaluator';
import { typeRefToDescriptor, type TypeDescriptor } from '@formscript/types';
import {
  intersectDomains,
  isEmptyDomain,
  patternSource,
  typeDomain,
  UNRESTRICTED,
  type Domain,
} from './domains.js';
import { collectConstraints, isUnguarded, type ConstraintSpec } from './model.js';

export type SatisfiabilityCode =
  | 'E-BOUND-01'
  | 'E-BOUND-02'
  | 'E-BOUND-03'
  | 'E-SAT-01'
  | 'E-SAT-02'
  | 'E-SAT-03'
  | 'W-SAT-01';

export interface SatisfiabilityFinding {
  readonly code: SatisfiabilityCode;
  readonly path: readonly string[];
  readonly message: string;
  readonly span?: SourceSpan;
}

export interface SatisfiabilityOptions {
  /** Which tiers to run; `A2` requires `A1` (Spec-10.19). */
  readonly tier?: 'A1' | 'A1+A2';
}

export interface SatisfiabilityReport {
  readonly tierA1: readonly SatisfiabilityFinding[];
  readonly tierA2: readonly SatisfiabilityFinding[];
  /** Every finding, tier A1 first. */
  readonly findings: readonly SatisfiabilityFinding[];
  /** The fields tier A1 or tier A2 proved unsatisfiable. */
  readonly unsatisfiable: readonly (readonly string[])[];
}

interface EntityInfo {
  readonly path: readonly string[];
  readonly name: string;
  readonly kind: BlockKind;
  readonly type: TypeDescriptor | null;
  readonly constraints: readonly ConstraintSpec[];
  readonly when: Expression | null;
  readonly span: SourceSpan;
  /** Whether an enclosing entity's `when` is the literal `false`. */
  readonly deadByAncestor: boolean;
}

function attributeExpression(block: Block, name: string): Expression | null {
  for (const statement of block.statements) {
    if (statement.kind === 'attribute' && statement.name === name) return statement.value;
  }
  return null;
}

function isLiteralFalse(expression: Expression | null): boolean {
  return (
    expression !== null &&
    expression.kind === 'literal' &&
    expression.literalKind === 'boolean' &&
    expression.raw === 'false'
  );
}

function collectEntities(
  block: Block,
  prefix: readonly string[],
  deadByAncestor: boolean,
  out: EntityInfo[],
): void {
  for (const statement of block.statements) {
    if (statement.kind !== 'block') continue;
    if (statement.blockKind === 'state') continue;

    const path = [...prefix, statement.name];
    const when = attributeExpression(statement.body, 'when');
    const dead = deadByAncestor || isLiteralFalse(when);

    out.push({
      path,
      name: statement.name,
      kind: statement.blockKind,
      type: declaredType(statement.body),
      constraints: collectConstraints(statement.body),
      when,
      span: statement.span,
      deadByAncestor: dead,
    });

    collectEntities(statement.body, path, dead, out);
  }
}

function declaredType(block: Block): TypeDescriptor | null {
  for (const statement of block.statements) {
    if (statement.kind === 'type-attribute') return typeRefToDescriptor(statement.type);
  }
  return null;
}

/** The value of a literal expression, or `undefined` when it is not one. */
function literalValue(expression: Expression): unknown | undefined {
  if (expression.kind !== 'literal') return undefined;
  switch (expression.literalKind) {
    case 'string':
      return expression.value ?? '';
    case 'boolean':
      return expression.raw === 'true';
    case 'integer':
    case 'number':
      try {
        return Decimal.fromString(expression.raw.replace(/_/g, ''));
      } catch {
        return undefined;
      }
    case 'date':
    case 'datetime':
    case 'duration':
      return expression.value ?? expression.raw;
    default:
      return undefined;
  }
}

function decimalOf(value: unknown): Decimal | null {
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

/** The domain a constraint contributes, or `null` when tier A1 cannot express it (Spec-10.24). */
function constraintDomain(spec: ConstraintSpec, entity: EntityInfo): Domain | null {
  const constraint = spec.constraint;

  switch (constraint.kind) {
    case 'required':
      return { ...UNRESTRICTED, nonEmpty: true };

    case 'accepted': {
      const typeName = entity.type?.name;
      if (typeName === undefined || typeName === 'any') {
        return { ...UNRESTRICTED, finite: [true] };
      }
      if (typeName === 'boolean') {
        return { ...UNRESTRICTED, finite: [true] };
      }
      return { ...UNRESTRICTED, finite: [] };
    }

    case 'numeric': {
      const value = literalValue(constraint.value);
      const bound = decimalOf(value);
      if (bound === null) return null;
      return constraint.name === 'min'
        ? { ...UNRESTRICTED, numeric: { min: bound, max: null } }
        : { ...UNRESTRICTED, numeric: { min: null, max: bound } };
    }

    case 'length': {
      const value = literalValue(constraint.value);
      const bound = decimalOf(value);
      if (bound === null || !bound.isInteger()) return null;
      const length = Number(bound.toBigInt());
      return constraint.name === 'minLength'
        ? { ...UNRESTRICTED, length: { min: length, max: null } }
        : { ...UNRESTRICTED, length: { min: 0, max: length } };
    }

    case 'pattern': {
      const value = literalValue(constraint.value);
      if (typeof value !== 'string') return null;
      const pattern = patternSource(value);
      if (pattern === null) return null;
      return { ...UNRESTRICTED, patterns: [pattern] };
    }

    case 'membership': {
      const values: unknown[] = [];
      for (const expression of constraint.values) {
        const value = literalValue(expression);
        if (value === undefined) return null;
        values.push(value);
      }
      return constraint.name === 'in'
        ? { ...UNRESTRICTED, finite: values }
        : { ...UNRESTRICTED, excluded: values };
    }

    case 'multipleOf': {
      const value = literalValue(constraint.value);
      const step = decimalOf(value);
      if (step === null) return null;
      return { ...UNRESTRICTED, multipleOf: [step] };
    }

    default:
      return null;
  }
}

/** The constraints that bind, and so restrict the domain (Spec-10.25). */
function bindingConstraints(entity: EntityInfo): readonly ConstraintSpec[] {
  return entity.constraints.filter((spec) => isUnguarded(spec.constraint));
}

function entityDomain(entity: EntityInfo): { domain: Domain; binding: readonly ConstraintSpec[] } {
  const binding = bindingConstraints(entity);
  let domain = entity.type ? typeDomain(entity.type) : UNRESTRICTED;

  for (const spec of binding) {
    const contribution = constraintDomain(spec, entity);
    if (contribution === null) continue;
    domain = intersectDomains(domain, contribution);
  }

  return { domain, binding };
}

/**
 * The `E-BOUND-*` finding of Spec-10.22, which takes precedence over `E-SAT-01`.
 *
 * These are the codes a form author sees when one bound contradicts another or
 * contradicts the type's own bound: they say which constraint is at fault, where
 * `E-SAT-01` can only say that the field has no satisfiable value. The rule is
 * decided here, in the same place as the emptiness it takes precedence over, so
 * there is one implementation of it rather than one here and one in the analyzer.
 */
function boundFinding(entity: EntityInfo): SatisfiabilityFinding | null {
  const type = entity.type;
  const lower = type?.bound?.min;
  const upper = type?.bound?.max;

  let min: Decimal | null = null;
  let max: Decimal | null = null;
  for (const spec of bindingConstraints(entity)) {
    const constraint = spec.constraint;
    if (constraint.kind !== 'numeric') continue;
    const bound = decimalOf(literalValue(constraint.value));
    if (bound === null) continue;

    if (upper !== undefined && bound.compare(Decimal.fromNumber(upper)) > 0) {
      const isMin = constraint.name === 'min';
      return {
        code: isMin ? 'E-BOUND-03' : 'E-BOUND-02',
        path: entity.path,
        message: isMin
          ? `min ${bound.toString()} is above the type's upper bound of ${upper}`
          : `max ${bound.toString()} is above the type's upper bound of ${upper}`,
        span: spec.constraint.span,
      };
    }
    if (constraint.name === 'min') {
      min = min === null ? bound : min.compare(bound) >= 0 ? min : bound;
    } else {
      max = max === null ? bound : max.compare(bound) <= 0 ? max : bound;
    }
  }

  if (lower !== undefined && upper !== undefined && lower > upper) {
    return {
      code: 'E-BOUND-01',
      path: entity.path,
      message: `the type's lower bound of ${lower} is above its upper bound of ${upper}`,
      span: entity.span,
    };
  }
  if (min !== null && max !== null && min.compare(max) > 0) {
    return {
      code: 'E-BOUND-01',
      path: entity.path,
      message: `min ${min.toString()} is greater than max ${max.toString()}`,
      span: entity.span,
    };
  }

  let minLength: number | null = null;
  let maxLength: number | null = null;
  for (const spec of bindingConstraints(entity)) {
    const constraint = spec.constraint;
    if (constraint.kind !== 'length') continue;
    const bound = decimalOf(literalValue(constraint.value));
    if (bound === null || !bound.isInteger()) continue;
    const length = Number(bound.toBigInt());
    if (constraint.name === 'minLength') {
      minLength = minLength === null ? length : Math.max(minLength, length);
    } else {
      maxLength = maxLength === null ? length : Math.min(maxLength, length);
    }
  }
  if (minLength !== null && maxLength !== null && minLength > maxLength) {
    return {
      code: 'E-BOUND-01',
      path: entity.path,
      message: `minLength ${minLength} is greater than maxLength ${maxLength}`,
      span: entity.span,
    };
  }

  return null;
}

function findEntity(entities: readonly EntityInfo[], path: readonly string[]): EntityInfo | null {
  for (const entity of entities) {
    if (entity.path.length !== path.length) continue;
    if (entity.path.every((segment, index) => segment === path[index])) return entity;
  }
  return null;
}

interface EqualityLink {
  readonly from: readonly string[];
  readonly to: readonly string[];
  readonly negative: boolean;
}

function linkKey(path: readonly string[]): string {
  return path.join('.');
}

function collectLinks(entity: EntityInfo, links: EqualityLink[]): void {
  for (const spec of bindingConstraints(entity)) {
    const constraint = spec.constraint;
    if (constraint.kind !== 'equality') continue;
    links.push({
      from: entity.path,
      to: constraint.path,
      negative: constraint.name === 'notEqual',
    });
  }
}

/** The components of the equality links among the form's fields. */
function equalityComponents(links: readonly EqualityLink[]): {
  rootOf: (key: string) => string;
  membersOf: (root: string) => readonly string[];
} {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    let current = key;
    while (parent.get(current) !== undefined && parent.get(current) !== current) {
      current = parent.get(current) as string;
    }
    return current;
  };
  const union = (left: string, right: string): void => {
    const leftRoot = find(left);
    const rightRoot = find(right);
    if (leftRoot !== rightRoot) parent.set(leftRoot, rightRoot);
  };

  for (const link of links) {
    if (link.negative) continue;
    const from = linkKey(link.from);
    const to = linkKey(link.to);
    if (!parent.has(from)) parent.set(from, from);
    if (!parent.has(to)) parent.set(to, to);
    union(from, to);
  }

  const components = new Map<string, string[]>();
  for (const key of parent.keys()) {
    const root = find(key);
    const members = components.get(root) ?? [];
    members.push(key);
    components.set(root, members);
  }

  return {
    rootOf: find,
    membersOf: (root: string) => components.get(root) ?? [],
  };
}

/** Tier A1 and tier A2 satisfiability analysis (Spec-10.19 to Spec-10.29); no solver, no search, no enumeration (Spec-10.20). */
export function analyzeSatisfiability(
  document: Document,
  options: SatisfiabilityOptions = {},
): SatisfiabilityReport {
  const tierA2Enabled = options.tier !== 'A1';

  const entities: EntityInfo[] = [];
  collectEntities(document.form.body, [], false, entities);

  const typed = entities.filter(
    (entity) =>
      entity.type !== null &&
      (entity.kind === 'field' || entity.kind === 'choice' || entity.kind === 'group'),
  );

  const tierA1: SatisfiabilityFinding[] = [];
  const tierA2: SatisfiabilityFinding[] = [];

  const domains = new Map<string, Domain>();
  const bindings = new Map<string, readonly ConstraintSpec[]>();

  for (const entity of typed) {
    const result = entityDomain(entity);
    const key = linkKey(entity.path);
    domains.set(key, result.domain);
    bindings.set(key, result.binding);
  }

  // Tier A1: the intersection of the field's binding constraints is empty.
  const tierA1Unsatisfiable = new Set<string>();
  for (const entity of typed) {
    const key = linkKey(entity.path);
    const domain = domains.get(key);
    if (domain === undefined) continue;
    // Spec-10.22: the more specific code wins, and it is decided with the
    // emptiness rather than beside it.
    const bound = boundFinding(entity);
    if (bound !== null) {
      tierA1.push(bound);
      continue;
    }
    if (!isEmptyDomain(domain)) continue;
    tierA1Unsatisfiable.add(key);
    tierA1.push({
      code: 'E-SAT-01',
      path: entity.path,
      message: `'${entity.path.join('.')}' has no satisfiable value`,
      span: entity.span,
    });
  }

  if (!tierA2Enabled) {
    return {
      tierA1,
      tierA2,
      findings: [...tierA1],
      unsatisfiable: [...tierA1Unsatisfiable].map((key) => key.split('.')),
    };
  }

  // Tier A2: two constraints of one field with provably disjoint domains.
  const tierA2Unsatisfiable = new Set<string>();
  for (const entity of typed) {
    const key = linkKey(entity.path);
    const binding = bindings.get(key) ?? [];
    if (binding.length < 2) continue;
    if (boundFinding(entity) !== null) continue;

    let reported = false;
    for (let left = 0; left < binding.length && !reported; left += 1) {
      for (let right = left + 1; right < binding.length && !reported; right += 1) {
        const leftSpec = binding[left];
        const rightSpec = binding[right];
        if (!leftSpec || !rightSpec) continue;
        const leftDomain = constraintDomain(leftSpec, entity);
        const rightDomain = constraintDomain(rightSpec, entity);
        if (leftDomain === null || rightDomain === null) continue;
        if (isEmptyDomain(leftDomain) || isEmptyDomain(rightDomain)) continue;
        if (!isEmptyDomain(intersectDomains(leftDomain, rightDomain))) continue;

        reported = true;
        tierA2Unsatisfiable.add(key);
        tierA2.push({
          code: 'E-SAT-02',
          path: entity.path,
          message: `'${entity.path.join('.')}' has two constraints with disjoint domains`,
          span: entity.span,
        });
      }
    }
  }

  // Tier A2: a contradiction that spans two fields.
  const links: EqualityLink[] = [];
  for (const entity of typed) collectLinks(entity, links);

  const components = equalityComponents(links);
  for (const link of links) {
    if (!link.negative) continue;
    const from = linkKey(link.from);
    const to = linkKey(link.to);
    const fromRoot = components.rootOf(from);
    const toRoot = components.rootOf(to);
    if (fromRoot !== toRoot) continue;
    if (components.membersOf(fromRoot).length < 2) continue;
    if (tierA2Unsatisfiable.has(from)) continue;

    tierA2Unsatisfiable.add(from);
    tierA2.push({
      code: 'E-SAT-03',
      path: link.from,
      message: `'${link.from.join('.')}' and '${link.to.join('.')}' cannot both hold`,
    });
  }

  for (const link of links) {
    if (link.negative) continue;
    const from = linkKey(link.from);
    const to = linkKey(link.to);
    const fromDomain = domains.get(from);
    const toDomain = domains.get(to);
    if (!fromDomain || !toDomain) continue;
    if (fromDomain.finite === null || toDomain.finite === null) continue;
    const shared = fromDomain.finite.some((value) =>
      toDomain.finite?.some((other) => strictEquals(value, other)),
    );
    if (shared) continue;
    if (tierA2Unsatisfiable.has(from)) continue;

    tierA2Unsatisfiable.add(from);
    tierA2.push({
      code: 'E-SAT-03',
      path: link.from,
      message: `'${link.from.join('.')}' and '${link.to.join('.')}' cannot both hold`,
    });
  }

  // Tier A2: a field that is provably never applicable.
  for (const entity of entities) {
    if (entity.kind !== 'field' && entity.kind !== 'choice' && entity.kind !== 'group') continue;
    const ownDead = isLiteralFalse(entity.when);
    if (!ownDead && !entity.deadByAncestor) continue;
    tierA2.push({
      code: 'W-SAT-01',
      path: entity.path,
      message: ownDead
        ? `'${entity.path.join('.')}' is never applicable`
        : `'${entity.path.join('.')}' is inside an entity that is never applicable`,
      span: entity.span,
    });
  }

  const allUnsatisfiable = new Set<string>([...tierA1Unsatisfiable, ...tierA2Unsatisfiable]);

  return {
    tierA1,
    tierA2,
    findings: [...tierA1, ...tierA2],
    unsatisfiable: [...allUnsatisfiable].map((key) => key.split('.')),
  };
}

/** The findings as diagnostics of the error catalogue. */
export function findingsToDiagnostics(findings: readonly SatisfiabilityFinding[]): Diagnostic[] {
  return findings.map((finding) =>
    diagnostic(finding.code, {
      message: finding.message,
      severity: finding.code === 'W-SAT-01' ? 'warning' : 'error',
      path: finding.path.join('.'),
      ...(finding.span
        ? {
            location: {
              line: finding.span.start.line,
              column: finding.span.start.column,
            },
          }
        : {}),
    }),
  );
}

/** The entity a path names, or `null`. */
export function entityAt(entities: readonly EntityInfo[], path: readonly string[]): EntityInfo | null {
  return findEntity(entities, path);
}
