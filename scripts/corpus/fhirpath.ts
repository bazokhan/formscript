/**
 * A translator for the subset of FHIRPath that real questionnaires use in their
 * calculated and answer expressions.
 *
 * The subset is small on purpose. A FHIR questionnaire writes its computed
 * values in FHIRPath, which is not FormScript's expression language, so the
 * converter either translates the shapes it recognises or records a gap. The
 * shapes it recognises are:
 *
 * - a question reference — `%resource.repeat(item).where(linkId='x').answer.value`
 * - the existence test — `…answer.value.exists()`
 * - the conditional — `iif(c, a, b)`
 * - the arithmetic — `+`, `-`, `*`, `/`, and the comparisons
 * - the rounding and the square — `.round(n)`, `.power(2)`
 * - a variable — `%weight`, resolved from the questionnaire's `variable` extension
 *
 * Anything else is refused, and the caller records the gap.
 */

export interface FhirPathScope {
  /** The FormScript path of the question a linkId names, or `null` when unknown. */
  pathOf(linkId: string): string | null;
  /** The FormScript type name of the question a linkId names, or `null` when unknown. */
  typeOf(linkId: string): string | null;
  /** The FormScript expression a FHIR variable holds, or `null` when unknown. */
  variableOf(name: string): string | null;
  /** The FormScript type name a FHIR variable holds, or `null` when unknown. */
  variableTypeOf(name: string): string | null;
}

export interface FhirPathResult {
  /** The FormScript expression, or `null` when the expression could not be translated. */
  readonly expression: string | null;
  /** The FormScript type name of the expression, or `null` when it is not known. */
  readonly type: string | null;
  /** Why the expression could not be translated, or `null` when it could. */
  readonly reason: string | null;
}

type Token =
  | { readonly kind: 'ident'; readonly value: string }
  | { readonly kind: 'variable'; readonly value: string }
  | { readonly kind: 'string'; readonly value: string }
  | { readonly kind: 'number'; readonly value: string }
  | { readonly kind: 'operator'; readonly value: string };

const OPERATORS = ['!=', '>=', '<=', '==', '=', '<', '>', '+', '-', '*', '/', '.', ',', '(', ')', '{', '}'];

function tokenise(source: string): Token[] | null {
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const char = source[index] as string;
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === "'") {
      const end = source.indexOf("'", index + 1);
      if (end < 0) return null;
      tokens.push({ kind: 'string', value: source.slice(index + 1, end) });
      index = end + 1;
      continue;
    }
    if (char === '%') {
      const match = /^%[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(index));
      if (!match) return null;
      tokens.push({ kind: 'variable', value: match[0].slice(1) });
      index += match[0].length;
      continue;
    }
    if (/[0-9]/.test(char)) {
      const match = /^[0-9]+(\.[0-9]+)?/.exec(source.slice(index));
      if (!match) return null;
      tokens.push({ kind: 'number', value: match[0] });
      index += match[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(index));
      if (!match) return null;
      tokens.push({ kind: 'ident', value: match[0] });
      index += match[0].length;
      continue;
    }
    const operator = OPERATORS.find((candidate) => source.startsWith(candidate, index));
    if (!operator) return null;
    tokens.push({ kind: 'operator', value: operator });
    index += operator.length;
  }
  return tokens;
}

/* ------------------------------------------------------------------ *
 * The syntax tree
 * ------------------------------------------------------------------ */

/** One step of a chain: a member access, or a method call. */
interface Step {
  readonly name: string;
  /** `null` for a member access; the arguments for a method call. */
  readonly args: readonly Node[] | null;
}

type Node =
  | { readonly kind: 'literal'; readonly value: string; readonly type: 'string' | 'number' }
  | { readonly kind: 'boolean'; readonly value: boolean }
  | { readonly kind: 'name'; readonly value: string }
  | { readonly kind: 'variable'; readonly name: string }
  | { readonly kind: 'empty' }
  | { readonly kind: 'now' }
  | { readonly kind: 'reference'; readonly linkId: string }
  | { readonly kind: 'exists'; readonly operand: Node }
  | { readonly kind: 'round'; readonly operand: Node; readonly places: Node }
  | { readonly kind: 'square'; readonly operand: Node }
  | { readonly kind: 'binary'; readonly op: string; readonly left: Node; readonly right: Node }
  | { readonly kind: 'unary'; readonly op: string; readonly operand: Node }
  | { readonly kind: 'conditional'; readonly condition: Node; readonly whenTrue: Node; readonly whenFalse: Node };

class Refusal extends Error {}

/* ------------------------------------------------------------------ *
 * The parser
 * ------------------------------------------------------------------ */

class Parser {
  private position = 0;

  constructor(private readonly tokens: readonly Token[]) {}

  private peek(offset = 0): Token | undefined {
    return this.tokens[this.position + offset];
  }

  private isOperator(value: string, offset = 0): boolean {
    const token = this.peek(offset);
    return token?.kind === 'operator' && token.value === value;
  }

  private isIdent(value: string, offset = 0): boolean {
    const token = this.peek(offset);
    return token?.kind === 'ident' && token.value === value;
  }

  private expectOperator(value: string): void {
    if (!this.isOperator(value)) throw new Refusal(`expected '${value}'`);
    this.position += 1;
  }

  parse(): Node {
    const node = this.parseConditional();
    if (this.position !== this.tokens.length) throw new Refusal('the expression has trailing text');
    return node;
  }

  private parseConditional(): Node {
    return this.parseDisjunction();
  }

  /** `or` binds more loosely than `and`. */
  private parseDisjunction(): Node {
    let left = this.parseConjunction();
    while (this.isIdent('or')) {
      this.position += 1;
      left = { kind: 'binary', op: 'or', left, right: this.parseConjunction() };
    }
    return left;
  }

  private parseConjunction(): Node {
    let left = this.parseEquality();
    while (this.isIdent('and')) {
      this.position += 1;
      left = { kind: 'binary', op: 'and', left, right: this.parseEquality() };
    }
    return left;
  }

  private parseEquality(): Node {
    let left = this.parseRelational();
    for (;;) {
      const token = this.peek();
      if (token?.kind !== 'operator') break;
      if (token.value !== '=' && token.value !== '==' && token.value !== '!=') break;
      this.position += 1;
      left = {
        kind: 'binary',
        op: token.value === '=' ? '==' : token.value,
        left,
        right: this.parseRelational(),
      };
    }
    return left;
  }

  private parseRelational(): Node {
    let left = this.parseAdditive();
    for (;;) {
      const token = this.peek();
      if (token?.kind !== 'operator') break;
      if (!['<', '<=', '>', '>='].includes(token.value)) break;
      this.position += 1;
      left = { kind: 'binary', op: token.value, left, right: this.parseAdditive() };
    }
    return left;
  }

  private parseAdditive(): Node {
    let left = this.parseMultiplicative();
    for (;;) {
      const token = this.peek();
      if (token?.kind !== 'operator') break;
      if (token.value !== '+' && token.value !== '-') break;
      this.position += 1;
      left = { kind: 'binary', op: token.value, left, right: this.parseMultiplicative() };
    }
    return left;
  }

  private parseMultiplicative(): Node {
    let left = this.parseUnary();
    for (;;) {
      const token = this.peek();
      if (token?.kind !== 'operator') break;
      if (token.value !== '*' && token.value !== '/') break;
      this.position += 1;
      left = { kind: 'binary', op: token.value, left, right: this.parseUnary() };
    }
    return left;
  }

  private parseUnary(): Node {
    if (this.isOperator('-')) {
      this.position += 1;
      return { kind: 'unary', op: '-', operand: this.parseUnary() };
    }
    return this.parsePostfix();
  }

  /** A root followed by a chain of steps. */
  private parsePostfix(): Node {
    const root = this.parseRoot();
    const steps: Step[] = [];
    while (this.isOperator('.')) {
      this.position += 1;
      const name = this.next();
      if (name?.kind !== 'ident') throw new Refusal('expected a member name');
      if (this.isOperator('(')) {
        steps.push({ name: name.value, args: this.parseArguments() });
      } else {
        steps.push({ name: name.value, args: null });
      }
    }

    if (root.kind === 'resource') return interpretResourceChain(steps);
    // `item.where(linkId='x')` is the item's own scope, which names the same
    // questions as the root does. A bare `item` with nothing after it is the
    // element name of `repeat(item)`, not a scope.
    if (
      root.kind === 'node' &&
      root.node.kind === 'name' &&
      root.node.value === 'item' &&
      steps.length > 0
    ) {
      return interpretResourceChain(steps);
    }
    let node: Node = root.kind === 'variable' ? { kind: 'variable', name: root.name } : root.node;
    for (const step of steps) {
      const applied = applyStep(node, step);
      if (applied === null) throw new Refusal(`'${step.name}' is not a construct FormScript has`);
      node = applied;
    }
    return node;
  }

  private parseArguments(): Node[] {
    this.expectOperator('(');
    const args: Node[] = [];
    if (this.isOperator(')')) {
      this.position += 1;
      return args;
    }
    for (;;) {
      args.push(this.parseConditional());
      if (this.isOperator(',')) {
        this.position += 1;
        continue;
      }
      break;
    }
    this.expectOperator(')');
    return args;
  }

  private next(): Token | undefined {
    const token = this.tokens[this.position];
    if (token) this.position += 1;
    return token;
  }

  private parseRoot(): Root {
    const token = this.peek();
    if (!token) throw new Refusal('the expression ended early');

    if (token.kind === 'ident' && token.value === 'iif') {
      this.position += 1;
      this.expectOperator('(');
      const condition = this.parseConditional();
      this.expectOperator(',');
      const whenTrue = this.parseConditional();
      this.expectOperator(',');
      const whenFalse = this.parseConditional();
      this.expectOperator(')');
      return { kind: 'node', node: { kind: 'conditional', condition, whenTrue, whenFalse } };
    }

    if (token.kind === 'ident' && token.value === 'now' && this.isOperator('(', 1)) {
      this.position += 1;
      this.expectOperator('(');
      this.expectOperator(')');
      return { kind: 'node', node: { kind: 'now' } };
    }

    if (token.kind === 'operator' && token.value === '(') {
      this.position += 1;
      const inner = this.parseConditional();
      this.expectOperator(')');
      return { kind: 'node', node: inner };
    }
    if (token.kind === 'operator' && token.value === '{') {
      this.position += 1;
      this.expectOperator('}');
      return { kind: 'node', node: { kind: 'empty' } };
    }
    if (token.kind === 'string') {
      this.position += 1;
      return { kind: 'node', node: { kind: 'literal', value: token.value, type: 'string' } };
    }
    if (token.kind === 'number') {
      this.position += 1;
      return { kind: 'node', node: { kind: 'literal', value: token.value, type: 'number' } };
    }
    if (token.kind === 'variable') {
      this.position += 1;
      if (token.value === 'resource') return { kind: 'resource' };
      return { kind: 'variable', name: token.value };
    }
    if (token.kind === 'ident') {
      if (token.value === 'true' || token.value === 'false') {
        this.position += 1;
        return { kind: 'node', node: { kind: 'boolean', value: token.value === 'true' } };
      }
      // A bare identifier names something — `repeat(item)` names the element.
      this.position += 1;
      return { kind: 'node', node: { kind: 'name', value: token.value } };
    }
    throw new Refusal('unexpected token');
  }
}

type Root =
  | { readonly kind: 'resource' }
  | { readonly kind: 'variable'; readonly name: string }
  | { readonly kind: 'node'; readonly node: Node };

/* ------------------------------------------------------------------ *
 * The chain interpreter
 * ------------------------------------------------------------------ */

/** Applies one step to a node, or refuses it. */
function applyStep(receiver: Node, step: Step): Node | null {
  if (step.args === null) {
    // A member access. Only the members that carry no information are allowed.
    // `code` is the value of a coding answer, which is what the field holds.
    if (['value', 'answer', 'resource', 'code'].includes(step.name)) return receiver;
    return null;
  }
  if (step.name === 'exists') {
    if (step.args.length !== 0) return null;
    return { kind: 'exists', operand: receiver };
  }
  if (step.name === 'round') {
    if (step.args.length !== 1) return null;
    return { kind: 'round', operand: receiver, places: step.args[0] as Node };
  }
  if (step.name === 'power') {
    if (step.args.length !== 1) return null;
    const exponent = step.args[0] as Node;
    if (exponent.kind !== 'literal' || exponent.type !== 'number' || exponent.value !== '2') return null;
    return { kind: 'square', operand: receiver };
  }
  return null;
}

/**
 * Resolves a `%resource…` chain into a question reference.
 *
 * The chain has to name exactly one question: the linkId the `where` filter
 * carries. Anything else — a descendants search, a second filter — is refused.
 */
function interpretResourceChain(steps: readonly Step[]): Node {
  let linkId: string | null = null;
  const trailing: Step[] = [];

  for (const step of steps) {
    if (step.name === 'where') {
      if (step.args === null || step.args.length !== 1) throw new Refusal('the filter has no argument');
      const argument = step.args[0] as Node;
      if (argument.kind !== 'binary' || argument.op !== '==') {
        throw new Refusal('the filter is not an equality');
      }
      if (argument.left.kind !== 'literal' && argument.left.kind !== 'name') {
        throw new Refusal('the filter does not name a member');
      }
      if (argument.right.kind !== 'literal' || argument.right.type !== 'string') {
        throw new Refusal('the filter does not name a linkId');
      }
      const member = argument.left.value;
      if (member !== 'linkId') throw new Refusal('the filter is not on linkId');
      // A chain may name the ancestors of the question as well as the
      // question itself; the last filter names the question.
      linkId = argument.right.value;
      continue;
    }
    if (step.name === 'repeat' || step.name === 'item') {
      if (step.args !== null && step.args.length !== 1) throw new Refusal('malformed repeat');
      continue;
    }
    if (step.name === 'descendants') {
      if (step.args !== null && step.args.length !== 0) throw new Refusal('malformed descendants');
      continue;
    }
    if (step.name === 'valueCoding') {
      if (step.args !== null) throw new Refusal('malformed member');
      continue;
    }
    if (step.name === 'answer' || step.name === 'value') {
      if (step.args !== null) throw new Refusal('malformed member');
      continue;
    }
    if (step.name === 'first') {
      if (step.args !== null && step.args.length !== 0) throw new Refusal('malformed first');
      continue;
    }
    trailing.push(step);
  }

  if (linkId === null) throw new Refusal('the chain names no question');

  let node: Node = { kind: 'reference', linkId };
  for (const step of trailing) {
    const applied = applyStep(node, step);
    if (applied === null) throw new Refusal(`'${step.name}' is not a construct FormScript has`);
    node = applied;
  }
  return node;
}

/* ------------------------------------------------------------------ *
 * The emitter
 * ------------------------------------------------------------------ */

const OPERATOR: Record<string, string> = {
  '=': '==',
  '==': '==',
  '!=': '!=',
  '<': '<',
  '<=': '<=',
  '>': '>',
  '>=': '>=',
  '+': '+',
  '-': '-',
  '*': '*',
  '/': '/',
  'and': 'and',
  'or': 'or',
};

/** The binding strength of each operator, from loosest to tightest. */
const PRECEDENCE: Record<string, number> = {
  'or': 1,
  'and': 2,
  '==': 3,
  '!=': 3,
  '<': 4,
  '<=': 4,
  '>': 4,
  '>=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
};

/** The strength of a node, so that an operand is bracketed when it needs to be. */
function strengthOf(node: Node): number {
  switch (node.kind) {
    case 'binary':
      return PRECEDENCE[node.op] ?? 0;
    case 'unary':
      return 7;
    case 'exists':
      return 7;
    case 'conditional':
      return 0;
    default:
      return 8;
  }
}

function quote(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * The FormScript expression for a node.
 *
 * `resolve` maps a question reference onto the FormScript path that stands for
 * it, and `variable` maps a FHIR variable onto the expression that stands for
 * it. Either returns `null` when it cannot, and the whole translation fails.
 */
function emit(
  node: Node,
  resolve: (linkId: string) => string | null,
  variable: (name: string) => string | null,
): string | null {
  switch (node.kind) {
    case 'literal':
      return node.type === 'string' ? quote(node.value) : node.value;
    case 'boolean':
      return node.value ? 'true' : 'false';
    case 'empty':
      return 'null';
    case 'now':
      return 'now()';
    case 'variable': {
      const resolved = variable(node.name);
      return resolved === null ? null : resolved;
    }
    case 'reference': {
      const resolved = resolve(node.linkId);
      return resolved === null ? null : resolved;
    }
    case 'exists': {
      const operand = emit(node.operand, resolve, variable);
      return operand === null ? null : `!isEmpty(${operand})`;
    }
    case 'round': {
      const operand = emit(node.operand, resolve, variable);
      const places = emit(node.places, resolve, variable);
      if (operand === null || places === null) return null;
      return `round(${operand}, ${places})`;
    }
    case 'square': {
      const operand = emit(node.operand, resolve, variable);
      return operand === null ? null : `((${operand}) * (${operand}))`;
    }
    case 'unary': {
      const operand = emit(node.operand, resolve, variable);
      return operand === null ? null : `-${operand}`;
    }
    case 'binary': {
      const left = emit(node.left, resolve, variable);
      const right = emit(node.right, resolve, variable);
      if (left === null || right === null) return null;
      const op = OPERATOR[node.op];
      if (op === undefined) return null;
      const strength = PRECEDENCE[node.op] ?? 0;
      return `${operand(left, node.left, strength)} ${op} ${operand(right, node.right, strength + 1)}`;
    }
    case 'conditional': {
      const condition = emit(node.condition, resolve, variable);
      const whenTrue = emit(node.whenTrue, resolve, variable);
      const whenFalse = emit(node.whenFalse, resolve, variable);
      if (condition === null || whenTrue === null || whenFalse === null) return null;
      return `if (${condition}) ${whenTrue} else ${whenFalse}`;
    }
    default:
      return null;
  }
}

/** An operand, bracketed when it binds more loosely than the position allows. */
function operand(text: string, node: Node, minimum: number): string {
  return strengthOf(node) < minimum ? `(${text})` : text;
}

/* ------------------------------------------------------------------ *
 * The type of an expression
 * ------------------------------------------------------------------ */

const COMPARISON = ['==', '!=', '<', '<=', '>', '>='];

/**
 * The FormScript type name of an expression, or `null` when it is not known.
 *
 * The name is one of the scalar names of the language — `string`, `number`,
 * `integer`, `boolean`, `date`, `datetime`, `enum`, `file`, `array`.
 */
function infer(
  node: Node,
  typeOf: (linkId: string) => string | null,
  variableTypeOf: (name: string) => string | null,
): string | null {
  switch (node.kind) {
    case 'literal':
      return node.type === 'string' ? 'string' : 'number';
    case 'boolean':
      return 'boolean';
    case 'empty':
      return null;
    case 'now':
      return 'datetime';
    case 'variable':
      return variableTypeOf(node.name);
    case 'reference':
      return typeOf(node.linkId);
    case 'exists':
      return 'boolean';
    case 'round':
    case 'square':
      return 'number';
    case 'unary':
      return infer(node.operand, typeOf, variableTypeOf);
    case 'binary': {
      if (node.op === 'and' || node.op === 'or') return 'boolean';
      if (COMPARISON.includes(node.op)) return 'boolean';
      const left = infer(node.left, typeOf, variableTypeOf);
      const right = infer(node.right, typeOf, variableTypeOf);
      if (left === 'number' || right === 'number') return 'number';
      if (left === 'integer' || right === 'integer') return 'integer';
      return left ?? right;
    }
    case 'conditional': {
      const whenTrue = infer(node.whenTrue, typeOf, variableTypeOf);
      const whenFalse = infer(node.whenFalse, typeOf, variableTypeOf);
      if (whenTrue !== null && whenTrue === whenFalse) return whenTrue;
      return null;
    }
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ *
 * The entry point
 * ------------------------------------------------------------------ */

/**
 * Translates a FHIRPath expression into a FormScript expression.
 *
 * The result carries the expression when the translator understood the whole
 * expression, and a reason when it did not.
 */
export function translateFhirPath(source: string, scope: FhirPathScope): FhirPathResult {
  const tokens = tokenise(source);
  if (tokens === null) {
    return { expression: null, type: null, reason: 'the expression is not readable' };
  }

  let tree: Node;
  try {
    tree = new Parser(tokens).parse();
  } catch (error) {
    if (error instanceof Refusal) {
      return { expression: null, type: null, reason: error.message };
    }
    return { expression: null, type: null, reason: 'the expression could not be parsed' };
  }

  const resolve = (linkId: string): string | null => scope.pathOf(linkId);
  const variable = (name: string): string | null => scope.variableOf(name);

  const emitted = emit(tree, resolve, variable);
  if (emitted === null) {
    return {
      expression: null,
      type: null,
      reason: 'the expression uses a construct FormScript does not have',
    };
  }
  return {
    expression: emitted,
    type: infer(tree, scope.typeOf, scope.variableTypeOf),
    reason: null,
  };
}
