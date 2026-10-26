import type { SourceSpan } from './span.js';

/** Every node carries the source range it was parsed from. */
export interface Node {
  readonly span: SourceSpan;
}

/* ------------------------------------------------------------------ *
 * Expressions (§4.6)
 * ------------------------------------------------------------------ */

export type LiteralKind =
  | 'integer'
  | 'number'
  | 'string'
  | 'boolean'
  | 'null'
  | 'inapplicable'
  | 'duration'
  | 'date'
  | 'datetime';

export interface LiteralExpression extends Node {
  readonly kind: 'literal';
  readonly literalKind: LiteralKind;
  /** The literal's lexical form, before any type-specific interpretation. */
  readonly raw: string;
  /** The decoded value for string literals; `null` for every other kind. */
  readonly value: string | null;
}

export interface IdentifierExpression extends Node {
  readonly kind: 'identifier';
  readonly name: string;
}

/** `self` — the field currently being computed (§6.3). */
export interface SelfExpression extends Node {
  readonly kind: 'self';
}

/** `$now` — the transaction's fixed evaluation timestamp (§6.4). */
export interface NowExpression extends Node {
  readonly kind: 'now';
}

/** `$env.foo.bar` — a runtime-resolved path (§2.4). */
export interface NamespaceExpression extends Node {
  readonly kind: 'namespace';
  readonly namespace: string;
  readonly path: readonly string[];
}

export type BinaryOperator =
  | '+'
  | '-'
  | '*'
  | '/'
  | '%'
  | '=='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | 'and'
  | 'or'
  | 'in';

export interface BinaryExpression extends Node {
  readonly kind: 'binary';
  readonly operator: BinaryOperator;
  readonly left: Expression;
  readonly right: Expression;
}

export type UnaryOperator = '!' | 'not' | '-';

export interface UnaryExpression extends Node {
  readonly kind: 'unary';
  readonly operator: UnaryOperator;
  readonly operand: Expression;
}

export interface TernaryExpression extends Node {
  readonly kind: 'ternary';
  readonly condition: Expression;
  readonly whenTrue: Expression;
  readonly whenFalse: Expression;
}

/** `left ?? right` — coalescing (§6.11). */
export interface CoalesceExpression extends Node {
  readonly kind: 'coalesce';
  readonly left: Expression;
  readonly right: Expression;
}

export type AbsenceTest = 'known' | 'unknown' | 'absent' | 'empty' | 'inapplicable';

/** `x is known` and friends (§6.9). */
export interface IsExpression extends Node {
  readonly kind: 'is';
  readonly operand: Expression;
  readonly test: AbsenceTest;
}

/** `x is between a and b` (§6.13). */
export interface BetweenExpression extends Node {
  readonly kind: 'between';
  readonly operand: Expression;
  readonly lower: Expression;
  readonly upper: Expression;
}

/** `x matches "regex"` — the RE2 subset (§6.46). */
export interface MatchesExpression extends Node {
  readonly kind: 'matches';
  readonly operand: Expression;
  readonly pattern: string;
}

export interface CallExpression extends Node {
  readonly kind: 'call';
  readonly callee: Expression;
  readonly args: readonly Expression[];
}

/** `target[index]` */
export interface IndexExpression extends Node {
  readonly kind: 'index';
  readonly target: Expression;
  readonly index: Expression;
}

/** `target.property` */
export interface SelectorExpression extends Node {
  readonly kind: 'selector';
  readonly target: Expression;
  readonly property: string;
}

export interface ArrayLiteralExpression extends Node {
  readonly kind: 'array-literal';
  readonly elements: readonly Expression[];
}

export interface ObjectLiteralEntry {
  readonly key: string;
  readonly value: Expression;
  readonly span: SourceSpan;
}

export interface ObjectLiteralExpression extends Node {
  readonly kind: 'object-literal';
  readonly entries: readonly ObjectLiteralEntry[];
}

export type ComprehensionFunction =
  | 'map'
  | 'filter'
  | 'count'
  | 'sum'
  | 'any'
  | 'all'
  | 'reduce';

/** `map(i in items, i * 2)` (§6.5). */
export interface ComprehensionExpression extends Node {
  readonly kind: 'comprehension';
  readonly function: ComprehensionFunction;
  readonly binding: string;
  readonly source: Expression;
  readonly body: Expression;
  /** `reduce`'s initial accumulator. */
  readonly initial?: Expression;
}

/** `list.*` — the wildcard projection (§6.3). */
export interface WildcardExpression extends Node {
  readonly kind: 'wildcard';
  readonly target: Expression;
}

export type Expression =
  | LiteralExpression
  | IdentifierExpression
  | SelfExpression
  | NowExpression
  | NamespaceExpression
  | BinaryExpression
  | UnaryExpression
  | TernaryExpression
  | CoalesceExpression
  | IsExpression
  | BetweenExpression
  | MatchesExpression
  | CallExpression
  | IndexExpression
  | SelectorExpression
  | ArrayLiteralExpression
  | ObjectLiteralExpression
  | ComprehensionExpression
  | WildcardExpression;

/* ------------------------------------------------------------------ *
 * Types (§4.4)
 * ------------------------------------------------------------------ */

export interface Bound {
  readonly min?: number;
  readonly max?: number;
  readonly span: SourceSpan;
}

export interface AnyTypeRef extends Node {
  readonly kind: 'any';
}

export interface ScalarTypeRef extends Node {
  readonly kind: 'scalar';
  readonly name: 'string' | 'number' | 'integer' | 'boolean' | 'signature' | 'location';
  readonly bound?: Bound;
}

export interface DateLikeTypeRef extends Node {
  readonly kind: 'date-like';
  readonly name: 'date' | 'datetime' | 'duration';
  readonly format?: string;
}

export interface EnumTypeRef extends Node {
  readonly kind: 'enum';
  readonly options: readonly EnumOption[];
}

export interface EnumOption {
  readonly key: string;
  readonly label?: string;
  readonly span: SourceSpan;
}

export interface FileTypeRef extends Node {
  readonly kind: 'file';
  readonly mime: string;
  readonly maxSize?: number;
}

export interface GeoTypeRef extends Node {
  readonly kind: 'geo';
  readonly bound?: Bound;
}

export interface ObjectTypeRef extends Node {
  readonly kind: 'object';
  readonly members: readonly ObjectTypeMember[];
}

export interface ObjectTypeMember {
  readonly name: string;
  readonly type: TypeRef;
  readonly span: SourceSpan;
}

export interface ArrayTypeRef extends Node {
  readonly kind: 'array';
  readonly element: TypeRef;
  readonly bound?: Bound;
}

export type TypeRef =
  | AnyTypeRef
  | ScalarTypeRef
  | DateLikeTypeRef
  | EnumTypeRef
  | FileTypeRef
  | GeoTypeRef
  | ObjectTypeRef
  | ArrayTypeRef;

/* ------------------------------------------------------------------ *
 * Validation (§4.8)
 * ------------------------------------------------------------------ */

export type PathRef = readonly string[];

export interface Validation {
  readonly severity: 'error' | 'warning';
  readonly constraint: Constraint;
  readonly span: SourceSpan;
}

export type Constraint =
  | RequiredConstraint
  | AcceptedConstraint
  | NumericConstraint
  | LengthConstraint
  | PatternConstraint
  | FormatConstraint
  | UniqueConstraint
  | MembershipConstraint
  | MultipleOfConstraint
  | EqualityConstraint
  | CrossConstraint
  | CustomConstraint;

export interface RequiredConstraint extends Node {
  readonly kind: 'required';
  readonly when?: Expression;
}

export interface AcceptedConstraint extends Node {
  readonly kind: 'accepted';
  readonly when?: Expression;
}

export interface NumericConstraint extends Node {
  readonly kind: 'numeric';
  readonly name: 'min' | 'max';
  readonly value: Expression;
  readonly when?: Expression;
}

export interface LengthConstraint extends Node {
  readonly kind: 'length';
  readonly name: 'minLength' | 'maxLength';
  readonly value: Expression;
  readonly when?: Expression;
}

export interface PatternConstraint extends Node {
  readonly kind: 'pattern';
  readonly value: Expression;
  readonly when?: Expression;
}

export interface FormatConstraint extends Node {
  readonly kind: 'format';
  readonly name: 'email' | 'phone' | 'url';
  readonly when?: Expression;
}

export interface UniqueConstraint extends Node {
  readonly kind: 'unique';
  readonly path: PathRef;
  readonly when?: Expression;
}

export interface MembershipConstraint extends Node {
  readonly kind: 'membership';
  readonly name: 'in' | 'notIn';
  readonly values: readonly Expression[];
  readonly when?: Expression;
}

export interface MultipleOfConstraint extends Node {
  readonly kind: 'multipleOf';
  readonly value: Expression;
  readonly when?: Expression;
}

export interface EqualityConstraint extends Node {
  readonly kind: 'equality';
  readonly name: 'equal' | 'notEqual';
  readonly path: PathRef;
  readonly when?: Expression;
}

export interface CrossConstraint extends Node {
  readonly kind: 'cross';
  readonly path: PathRef;
  readonly code: string;
  readonly when?: Expression;
}

export interface CustomConstraint extends Node {
  readonly kind: 'custom';
  readonly value: Expression;
}

/* ------------------------------------------------------------------ *
 * Statements and blocks (§4.2)
 * ------------------------------------------------------------------ */

export interface Block extends Node {
  readonly statements: readonly Statement[];
}

export interface AttributeStatement extends Node {
  readonly kind: 'attribute';
  readonly name: string;
  readonly value: Expression;
}

export interface TypeStatement extends Node {
  readonly kind: 'type-attribute';
  readonly type: TypeRef;
}

export interface OptionsStatement extends Node {
  readonly kind: 'options-attribute';
  readonly options: readonly OptionEntry[];
}

export interface OptionEntry {
  readonly key: string;
  /** A static label, when the option is written `key = "label"`. */
  readonly label?: string;
  /** A computed label, when the option is written `key -> expression`. */
  readonly computed?: Expression;
  readonly span: SourceSpan;
}

export type BlockKind = 'field' | 'group' | 'repeat' | 'section' | 'choice' | 'state' | 'page';

export interface BlockStatement extends Node {
  readonly kind: 'block';
  readonly blockKind: BlockKind;
  readonly name: string;
  readonly body: Block;
}

export interface MatchStatement extends Node {
  readonly kind: 'match';
  readonly subject: Expression;
  readonly arms: readonly MatchArm[];
}

export interface MatchArm {
  readonly pattern?: MatchPattern;
  readonly body: Statement | Block;
  readonly span: SourceSpan;
}

export type MatchPattern =
  | { readonly kind: 'literal'; readonly value: LiteralExpression }
  | { readonly kind: 'is'; readonly operand: Expression; readonly value: LiteralExpression }
  | { readonly kind: 'matches'; readonly operand: Expression; readonly pattern: string }
  | { readonly kind: 'default' };

export interface ValidateStatement extends Node {
  readonly kind: 'validate';
  readonly validations: readonly Validation[];
}

export interface TextStatement extends Node {
  readonly kind: 'text';
  readonly entries: readonly TextEntry[];
}

export interface TextEntry {
  readonly key: string;
  /** A single value, or one per locale. */
  readonly value: string | Readonly<Record<string, string>>;
  readonly span: SourceSpan;
}

export interface OutputStatement extends Node {
  readonly kind: 'output';
  readonly entries: readonly OutputEntry[];
}

export interface OutputEntry {
  readonly path: PathRef;
  readonly type: TypeRef;
  readonly span: SourceSpan;
}

export interface ActionStatement extends Node {
  readonly kind: 'action';
  readonly name: string;
  readonly body: Block;
}

export interface SourceStatement extends Node {
  readonly kind: 'source';
  readonly name: string;
  readonly body: Block;
}

export interface RelationStatement extends Node {
  readonly kind: 'relation';
  readonly name: string;
  readonly hold: PathRef;
  readonly equations: readonly RelationEquation[];
}

export interface RelationEquation {
  readonly path: PathRef;
  readonly value: Expression;
  readonly span: SourceSpan;
}

export interface IncludeStatement extends Node {
  readonly kind: 'include';
  readonly path: string;
  readonly alias?: string;
  /** The values supplied to the module's parameters (Spec-4.56). */
  readonly arguments?: readonly ArgumentEntry[];
}

/** One value supplied to a module's parameter (Spec-4.56). */
export interface ArgumentEntry {
  readonly name: string;
  readonly value: Expression;
  readonly span: SourceSpan;
}

/** A parameter of the document that declares it (Spec-4.54). */
export interface ParamStatement extends Node {
  readonly kind: 'param';
  readonly name: string;
  /** The declared value; absent when the including form must supply one. */
  readonly value?: Expression;
}

export interface ImportStatement extends Node {
  readonly kind: 'import';
  readonly path: string;
  readonly alias: string;
}

export type Statement =
  | AttributeStatement
  | TypeStatement
  | OptionsStatement
  | BlockStatement
  | MatchStatement
  | ValidateStatement
  | TextStatement
  | OutputStatement
  | ActionStatement
  | SourceStatement
  | RelationStatement
  | IncludeStatement
  | ImportStatement
  | ParamStatement;

/* ------------------------------------------------------------------ *
 * Document (§4.1)
 * ------------------------------------------------------------------ */

export interface FormMeta {
  readonly version: string;
  readonly title?: string;
  readonly locale?: string;
  readonly profile?: string;
  readonly span: SourceSpan;
}

export interface FormDefinition extends Node {
  readonly kind: 'form';
  readonly name: string;
  readonly meta: FormMeta;
  readonly body: Block;
}

export interface NamespaceDefinition extends Node {
  readonly kind: 'namespace';
  readonly name: string;
  readonly body: Block;
}

export interface Document extends Node {
  readonly kind: 'document';
  readonly namespaces: readonly NamespaceDefinition[];
  readonly directives: readonly (IncludeStatement | ImportStatement)[];
  readonly form: FormDefinition;
}
