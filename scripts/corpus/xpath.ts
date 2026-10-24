/**
 * XPath 1.0 → FormScript.
 *
 * XForms addresses its data with XPath 1.0 and expresses its behaviour with
 * XPath 1.0. FormScript expresses behaviour with its own expression language.
 * This module is the bridge: it parses the XPath the source wrote and renders
 * the FormScript that means the same thing.
 *
 * Where the two languages do not mean the same thing, the module says so
 * rather than producing something that merely looks right. XPath compares
 * node-sets ("does any value of this equal that"); FormScript compares values.
 * That difference is real, and the converter has to know about it.
 */

export class XPathError extends Error {
  constructor(message: string, readonly offset: number) {
    super(`${message} at offset ${offset}`);
    this.name = 'XPathError';
  }
}

/* ------------------------------------------------------------------ *
 * The syntax tree
 * ------------------------------------------------------------------ */

export type XPathNode =
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'string'; readonly value: string }
  | { readonly kind: 'boolean'; readonly value: boolean }
  | { readonly kind: 'path'; readonly absolute: boolean; readonly steps: readonly PathStep[] }
  | { readonly kind: 'call'; readonly name: string; readonly args: readonly XPathNode[] }
  | { readonly kind: 'binary'; readonly op: string; readonly left: XPathNode; readonly right: XPathNode }
  | { readonly kind: 'unary'; readonly op: string; readonly operand: XPathNode };

export interface PathStep {
  readonly name: string;
  readonly predicate: XPathNode | null;
}

/* ------------------------------------------------------------------ *
 * Lexing
 * ------------------------------------------------------------------ */

type TokenType = 'name' | 'number' | 'string' | 'operator';

interface Token {
  readonly type: TokenType;
  readonly value: string;
  readonly offset: number;
}

const OPERATORS = [
  '!=',
  '<=',
  '>=',
  '//',
  '..',
  '=',
  '<',
  '>',
  '+',
  '-',
  '*',
  '|',
  '(',
  ')',
  '[',
  ']',
  '@',
  ',',
  '/',
  '.',
];

const NAME_START = /[A-Za-z_]/;
const NAME_CHAR = /[-A-Za-z0-9._:]/;

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let offset = 0;

  while (offset < source.length) {
    const char = source[offset] as string;

    if (/\s/.test(char)) {
      offset += 1;
      continue;
    }

    if (char === "'" || char === '"') {
      const start = offset;
      offset += 1;
      let value = '';
      while (offset < source.length && source[offset] !== char) {
        value += source[offset];
        offset += 1;
      }
      if (offset >= source.length) throw new XPathError('a string was not closed', start);
      offset += 1;
      tokens.push({ type: 'string', value, offset: start });
      continue;
    }

    if (/[0-9]/.test(char) || (char === '.' && /[0-9]/.test(source[offset + 1] ?? ''))) {
      const start = offset;
      while (offset < source.length && /[0-9]/.test(source[offset] as string)) offset += 1;
      if (source[offset] === '.') {
        offset += 1;
        while (offset < source.length && /[0-9]/.test(source[offset] as string)) offset += 1;
      }
      tokens.push({ type: 'number', value: source.slice(start, offset), offset: start });
      continue;
    }

    if (NAME_START.test(char)) {
      const start = offset;
      offset += 1;
      while (offset < source.length) {
        const next = source[offset] as string;
        if (!NAME_CHAR.test(next)) break;
        // A `.` belongs to the name only when a name character follows it.
        if (next === '.' && !NAME_CHAR.test(source[offset + 1] ?? '')) break;
        // A `-` belongs to the name only when a name character follows it, so
        // that `a - b` is a subtraction and `a-b` is a name.
        if (next === '-' && !NAME_CHAR.test(source[offset + 1] ?? '')) break;
        offset += 1;
      }
      tokens.push({ type: 'name', value: source.slice(start, offset), offset: start });
      continue;
    }

    const operator = OPERATORS.find((candidate) => source.startsWith(candidate, offset));
    if (operator === undefined) {
      throw new XPathError(`the character '${char}' is not part of XPath`, offset);
    }
    tokens.push({ type: 'operator', value: operator, offset });
    offset += operator.length;
  }

  return tokens;
}

/* ------------------------------------------------------------------ *
 * Parsing
 * ------------------------------------------------------------------ */

class Parser {
  private position = 0;

  constructor(private readonly tokens: readonly Token[]) {}

  private peek(): Token | undefined {
    return this.tokens[this.position];
  }

  private take(): Token {
    const token = this.tokens[this.position];
    if (token === undefined) throw new XPathError('the expression ended early', 0);
    this.position += 1;
    return token;
  }

  private at(value: string): boolean {
    const token = this.peek();
    return token !== undefined && token.value === value;
  }

  parse(): XPathNode {
    const node = this.parseOr();
    if (this.position !== this.tokens.length) {
      throw new XPathError('the expression has something left over', (this.peek() as Token).offset);
    }
    return node;
  }

  private parseOr(): XPathNode {
    let left = this.parseAnd();
    while (this.at('or')) {
      this.take();
      left = { kind: 'binary', op: 'or', left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): XPathNode {
    let left = this.parseEquality();
    while (this.at('and')) {
      this.take();
      left = { kind: 'binary', op: 'and', left, right: this.parseEquality() };
    }
    return left;
  }

  private parseEquality(): XPathNode {
    let left = this.parseRelational();
    for (;;) {
      if (this.at('=')) {
        this.take();
        left = { kind: 'binary', op: '==', left, right: this.parseRelational() };
        continue;
      }
      if (this.at('!=')) {
        this.take();
        left = { kind: 'binary', op: '!=', left, right: this.parseRelational() };
        continue;
      }
      return left;
    }
  }

  private parseRelational(): XPathNode {
    let left = this.parseAdditive();
    for (;;) {
      const token = this.peek();
      if (token === undefined) return left;
      if (token.value !== '<' && token.value !== '<=' && token.value !== '>' && token.value !== '>=') {
        return left;
      }
      this.take();
      left = { kind: 'binary', op: token.value, left, right: this.parseAdditive() };
    }
  }

  private parseAdditive(): XPathNode {
    let left = this.parseMultiplicative();
    for (;;) {
      const token = this.peek();
      if (token === undefined) return left;
      if (token.value !== '+' && token.value !== '-') return left;
      this.take();
      left = { kind: 'binary', op: token.value, left, right: this.parseMultiplicative() };
    }
  }

  private parseMultiplicative(): XPathNode {
    let left = this.parseUnary();
    for (;;) {
      const token = this.peek();
      if (token === undefined) return left;
      if (token.type === 'operator' && token.value === '*') {
        this.take();
        left = { kind: 'binary', op: '*', left, right: this.parseUnary() };
        continue;
      }
      if (token.type !== 'name') return left;
      if (token.value !== 'div' && token.value !== 'mod') return left;
      this.take();
      left = {
        kind: 'binary',
        op: token.value === 'div' ? '/' : '%',
        left,
        right: this.parseUnary(),
      };
    }
  }

  private parseUnary(): XPathNode {
    if (this.at('-')) {
      this.take();
      return { kind: 'unary', op: '-', operand: this.parseUnary() };
    }
    return this.parseUnion();
  }

  private parseUnion(): XPathNode {
    let left = this.parsePath();
    while (this.at('|')) {
      this.take();
      left = { kind: 'binary', op: '|', left, right: this.parsePath() };
    }
    return left;
  }

  private parsePath(): XPathNode {
    const token = this.peek();
    if (token === undefined) throw new XPathError('the expression ended early', 0);

    if (token.type === 'operator' && token.value === '/') {
      this.take();
      if (this.at('*')) throw new XPathError('a wildcard is not read', token.offset);
      const steps = this.parseSteps();
      return { kind: 'path', absolute: true, steps };
    }

    if (token.type === 'operator' && token.value === '(') {
      this.take();
      const inner = this.parseOr();
      if (!this.at(')')) throw new XPathError('a parenthesis was not closed', token.offset);
      this.take();
      return inner;
    }

    if (token.type === 'number') {
      this.take();
      return { kind: 'number', value: Number(token.value) };
    }

    if (token.type === 'string') {
      this.take();
      return { kind: 'string', value: token.value };
    }

    if (token.type === 'operator' && (token.value === '.' || token.value === '..')) {
      return this.parseRelativeSteps();
    }

    if (token.type === 'name') {
      // A function call is a name followed by an opening parenthesis.
      const after = this.tokens[this.position + 1];
      if (after !== undefined && after.type === 'operator' && after.value === '(') {
        const name = this.take().value;
        this.take();
        const args: XPathNode[] = [];
        if (!this.at(')')) {
          for (;;) {
            args.push(this.parseOr());
            if (this.at(',')) {
              this.take();
              continue;
            }
            break;
          }
        }
        if (!this.at(')')) throw new XPathError('a function call was not closed', token.offset);
        this.take();
        return { kind: 'call', name, args };
      }

      if (token.value === 'true' || token.value === 'false') {
        this.take();
        return { kind: 'boolean', value: token.value === 'true' };
      }

      return this.parseRelativeSteps();
    }

    throw new XPathError(`'${token.value}' cannot start an expression`, token.offset);
  }

  private parseRelativeSteps(): XPathNode {
    const steps = this.parseSteps();
    return { kind: 'path', absolute: false, steps };
  }

  private parseSteps(): PathStep[] {
    const steps: PathStep[] = [];

    for (;;) {
      const token = this.peek();
      if (token === undefined) break;

      if (token.type === 'operator' && token.value === '.') {
        this.take();
        steps.push({ name: '.', predicate: null });
      } else if (token.type === 'operator' && token.value === '..') {
        this.take();
        steps.push({ name: '..', predicate: null });
      } else if (token.type === 'name') {
        this.take();
        steps.push({ name: token.value, predicate: this.parsePredicate() });
      } else {
        break;
      }

      if (this.at('/')) {
        this.take();
        continue;
      }
      if (this.at('//')) {
        throw new XPathError('a descendant step is not read', (this.peek() as Token).offset);
      }
      break;
    }

    if (steps.length === 0) throw new XPathError('the path has no steps', 0);
    return steps;
  }

  private parsePredicate(): XPathNode | null {
    if (!this.at('[')) return null;
    throw new XPathError('a predicate is not read', (this.peek() as Token).offset);
  }
}

/** Parse an XPath 1.0 expression. */
export function parseXPath(source: string): XPathNode {
  const tokens = tokenize(source);
  if (tokens.length === 0) throw new XPathError('the expression is empty', 0);
  return new Parser(tokens).parse();
}

/**
 * Whether an expression calls `uuid()`.
 *
 * `uuid()` in an XForms calculation means "mint an identity", and an identity
 * belongs to the runtime that sends the submission, not to the document
 * (Spec-11.12). The converter has to know which calculations mint one.
 */
export function callsUuid(source: string): boolean {
  let node: XPathNode;
  try {
    node = parseXPath(source);
  } catch {
    return false;
  }
  const walk = (current: XPathNode): boolean => {
    switch (current.kind) {
      case 'call':
        return current.name === 'uuid' || current.args.some(walk);
      case 'binary':
        return walk(current.left) || walk(current.right);
      case 'unary':
        return walk(current.operand);
      default:
        return false;
    }
  };
  return walk(node);
}

/* ------------------------------------------------------------------ *
 * Rendering
 * ------------------------------------------------------------------ */

/**
 * How the converter names the things an expression reads.
 *
 * The resolver answers two questions: what reference writes this instance
 * node, and what kind of value it holds. The second matters because XPath
 * compares node-sets and FormScript compares values.
 */
export interface PathResolver {
  /** The FormScript reference for an instance path, or null when it has none. */
  readonly referenceFor: (path: readonly string[]) => string | null;
  /** Whether the node holds several values. */
  readonly multiValuedAt: (path: readonly string[]) => boolean;
  /** The kind of value the node holds. */
  readonly typeAt: (path: readonly string[]) => XPathType;
  /** The parent of an instance path, or null at the root. */
  readonly parentOf: (path: readonly string[]) => readonly string[] | null;
  /** The name of the instance root element, which an absolute path starts at. */
  readonly rootName: string;
}

/**
 * The kind of value an expression produces.
 *
 * XForms types its binds as a hint for the user interface, not as a promise
 * about what the value will be: a bind may declare a node a string and
 * calculate a number into it. FormScript's types are static, so the converter
 * has to know what an expression actually produces.
 */
export type XPathType =
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'file'
  | 'unknown';

/** The kind of value a FormScript type name holds. */
export function xpathTypeOf(typeName: string | undefined): XPathType {
  if (typeName === undefined) return 'unknown';
  if (typeName === 'integer') return 'integer';
  if (typeName === 'number') return 'number';
  if (typeName === 'string') return 'string';
  if (typeName === 'boolean') return 'boolean';
  if (typeName === 'date') return 'date';
  if (typeName === 'datetime') return 'datetime';
  if (typeName.startsWith('enum(')) return 'string';
  if (typeName.startsWith('file(')) return 'file';
  return 'unknown';
}

/** A note about an expression that was carried over, but not exactly. */
export interface XPathNote {
  /** The corpus code for the note. */
  readonly code: string;
  /** What was done. */
  readonly detail: string;
}

export interface XPathRender {
  /** The FormScript expression, or null when it cannot be carried over. */
  readonly expression: string | null;
  /** Why it cannot be carried over. */
  readonly reason: string | null;
  /** The kind of value the expression produces. */
  readonly type: XPathType;
  /** The instance paths the expression read. */
  readonly paths: readonly (readonly string[])[];
  /** The instance paths the expression could not name. */
  readonly unresolved: readonly (readonly string[])[];
  /** What the expression was carried over as, when it was carried over differently. */
  readonly notes: readonly XPathNote[];
  /** The function with no FormScript counterpart, when that is why it could not be carried. */
  readonly unsupportedFunction: string | null;
}

interface RenderState {
  readonly paths: string[][];
  readonly unresolved: string[][];
  readonly notes: XPathNote[];
  reason: string | null;
  unsupportedFunction: string | null;
}

function fail(state: RenderState, reason: string): null {
  if (state.reason === null) state.reason = reason;
  return null;
}

function quote(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

/** The functions FormScript has under a different name, or the same. */
const DIRECT_FUNCTIONS: Readonly<Record<string, { readonly name: string; readonly min: number; readonly max: number }>> = {
  count: { name: 'count', min: 1, max: 1 },
  sum: { name: 'sum', min: 1, max: 1 },
  substring: { name: 'substring', min: 2, max: 3 },
  contains: { name: 'contains', min: 2, max: 2 },
  'starts-with': { name: 'startsWith', min: 2, max: 2 },
  floor: { name: 'floor', min: 1, max: 1 },
  ceiling: { name: 'ceil', min: 1, max: 1 },
  round: { name: 'round', min: 1, max: 1 },
  abs: { name: 'abs', min: 1, max: 1 },
  today: { name: 'today', min: 0, max: 0 },
  now: { name: 'now', min: 0, max: 0 },
  matches: { name: 'matches', min: 2, max: 2 },
  regex: { name: 'matches', min: 2, max: 2 },
  boolean: { name: 'toBoolean', min: 1, max: 1 },
  number: { name: 'toNumber', min: 1, max: 1 },
  string: { name: 'toString', min: 1, max: 1 },
  'string-length': { name: 'len', min: 1, max: 1 },
  'normalize-space': { name: 'trim', min: 1, max: 1 },
  'year-from-date': { name: 'year', min: 1, max: 1 },
  'month-from-date': { name: 'month', min: 1, max: 1 },
  'day-from-date': { name: 'day', min: 1, max: 1 },
  date: { name: 'toDate', min: 1, max: 1 },
};

/** What each function FormScript has under a different name produces. */
const FUNCTION_TYPES: Readonly<Record<string, XPathType>> = {
  count: 'integer',
  sum: 'number',
  substring: 'string',
  contains: 'boolean',
  startsWith: 'boolean',
  floor: 'number',
  ceil: 'number',
  round: 'number',
  abs: 'number',
  today: 'date',
  now: 'datetime',
  matches: 'boolean',
  toBoolean: 'boolean',
  toNumber: 'number',
  toString: 'string',
  len: 'integer',
  trim: 'string',
  year: 'integer',
  month: 'integer',
  day: 'integer',
  toDate: 'date',
} as const;

/** The functions XPath has that FormScript cannot name at all. */
const UNSUPPORTED_FUNCTIONS: Readonly<Record<string, string>> = {
  current: 'it reads the node the expression was written against',
  instance: 'it reads a secondary instance',
  last: 'it reads the position of a node',
  'node-name': 'it reads the name of a node',
  'local-name': 'it reads the name of a node',
  'namespace-uri': 'it reads the namespace of a node',
  'generate-id': 'it reads an identity the runtime does not mint',
  'string-join': 'FormScript joins with `join`',
  'substring-before': 'FormScript has no such function',
  'substring-after': 'FormScript has no such function',
  translate: 'FormScript has no such function',
  'format-number': 'FormScript formats with `formatMoney` or `formatDate`',
  exists: 'FormScript tests with `isKnown`',
  'index-of': 'FormScript has no such function',
};

/**
 * Resolve an XPath path against the node it is written against.
 *
 * An absolute XPath starts at the instance root element, which is not a data
 * node in its own right, so the first segment is dropped when it names the
 * root. A relative path is resolved against the node it is written against.
 */
function resolvePath(
  absolute: boolean,
  steps: readonly PathStep[],
  basePath: readonly string[],
  resolver: PathResolver,
): readonly string[] | null {
  let path: readonly string[] = absolute ? [] : [...basePath];
  let first = true;

  for (const step of steps) {
    if (step.predicate !== null) return null;
    if (step.name === '.') {
      first = false;
      continue;
    }
    if (step.name === '..') {
      const parent = resolver.parentOf(path);
      if (parent === null) return null;
      path = parent;
      first = false;
      continue;
    }
    if (absolute && first && step.name === resolver.rootName) {
      first = false;
      continue;
    }
    first = false;
    path = [...path, step.name];
  }

  return path;
}

function renderPath(
  node: Extract<XPathNode, { kind: 'path' }>,
  basePath: readonly string[],
  resolver: PathResolver,
  state: RenderState,
): string | null {
  const path = resolvePath(node.absolute, node.steps, basePath, resolver);
  if (path === null) {
    return fail(state, 'the path could not be resolved');
  }

  const reference = resolver.referenceFor(path);
  if (reference === null) {
    state.unresolved.push([...path]);
    return fail(state, `the node '${path.join('/')}' has no counterpart in the converted form`);
  }

  state.paths.push([...path]);
  return reference;
}

/** What an operand turned out to be, for the node-set comparison rule. */
interface Operand {
  readonly text: string;
  readonly path: readonly string[] | null;
  readonly kind: 'string' | 'number' | 'boolean' | 'reference';
  /** The literal's value, when the operand is a literal. */
  readonly raw: string | null;
  readonly type: XPathType;
}

function render(
  node: XPathNode,
  basePath: readonly string[],
  resolver: PathResolver,
  state: RenderState,
): Operand | null {
  switch (node.kind) {
    case 'number':
      return {
        text: String(node.value),
        path: null,
        kind: 'number',
        raw: String(node.value),
        type: Number.isInteger(node.value) ? 'integer' : 'number',
      };

    case 'string':
      return { text: quote(node.value), path: null, kind: 'string', raw: node.value, type: 'string' };

    case 'boolean':
      return {
        text: node.value ? 'true' : 'false',
        path: null,
        kind: 'boolean',
        raw: String(node.value),
        type: 'boolean',
      };

    case 'path': {
      const text = renderPath(node, basePath, resolver, state);
      if (text === null) return null;
      const path = resolvePath(node.absolute, node.steps, basePath, resolver);
      return {
        text,
        path,
        kind: 'reference',
        raw: null,
        type: path === null ? 'unknown' : resolver.typeAt(path),
      };
    }

    case 'unary': {
      const operand = render(node.operand, basePath, resolver, state);
      if (operand === null) return null;
      if (node.op === '-') {
        if (operand.path !== null) {
          return fail(state, 'a node cannot be negated');
        }
        return { text: `-${operand.text}`, path: null, kind: 'number', raw: null, type: 'number' };
      }
      return {
        text: `!${operand.text}`,
        path: null,
        kind: 'reference',
        raw: null,
        type: 'boolean',
      };
    }

    case 'call':
      return renderCall(node, basePath, resolver, state);

    case 'binary':
      return renderBinary(node, basePath, resolver, state);
  }
}

function renderCall(
  node: Extract<XPathNode, { kind: 'call' }>,
  basePath: readonly string[],
  resolver: PathResolver,
  state: RenderState,
): Operand | null {
  const name = node.name;

  const unsupported = UNSUPPORTED_FUNCTIONS[name];
  if (unsupported !== undefined) {
    state.unsupportedFunction = name;
    return fail(state, `the XPath function '${name}' has no FormScript counterpart: ${unsupported}`);
  }

  if (name === 'position') {
    // `position()` and `position(..)` both ask which element of the repeat the
    // expression is evaluated for, which is what FormScript's `position()`
    // answers (Spec-6.54).
    if (node.args.length > 1) return fail(state, `'position' takes at most one argument`);
    const argument = node.args[0];
    if (argument !== undefined && !isParentStep(argument)) {
      return fail(state, `the XPath function 'position' was called with an argument FormScript cannot answer`);
    }
    return {
      text: 'position()',
      path: null,
      kind: 'reference',
      raw: null,
      type: 'integer',
    };
  }

  const args: Operand[] = [];
  for (const argument of node.args) {
    const rendered = render(argument, basePath, resolver, state);
    if (rendered === null) return null;
    args.push(rendered);
  }

  if (name === 'not') {
    if (args.length !== 1) return fail(state, `'not' takes one argument`);
    return {
      text: `!(${args[0]?.text ?? ''})`,
      path: null,
      kind: 'reference',
      raw: null,
      type: 'boolean',
    };
  }

  if (name === 'concat') {
    if (args.length === 0) return fail(state, `'concat' takes at least one argument`);
    const parts = args.map((arg) => `toString(${arg.text})`);
    return {
      text: parts.join(' + '),
      path: null,
      kind: 'reference',
      raw: null,
      type: 'string',
    };
  }

  if (name === 'if') {
    if (args.length !== 3) return fail(state, `'if' takes three arguments`);
    const then = args[1];
    const otherwise = args[2];
    const branch = then !== undefined && otherwise !== undefined ? then.type : 'unknown';
    return {
      text: `(${args[0]?.text ?? ''}) ? (${then?.text ?? ''}) : (${otherwise?.text ?? ''})`,
      path: null,
      kind: 'reference',
      raw: null,
      type: branch,
    };
  }

  if (name === 'selected') {
    if (args.length !== 2) return fail(state, `'selected' takes two arguments`);
    const set = args[0];
    const value = args[1];
    if (set === undefined || value === undefined) return fail(state, `'selected' is malformed`);
    // `selected` asks whether a node-set holds the value. When the node holds
    // one value, that is an ordinary comparison.
    const single =
      set.path !== null && !resolver.multiValuedAt(set.path) && resolver.typeAt(set.path) !== 'unknown';
    return {
      text: single
        ? `${set.text} == ${value.text}`
        : `any(answer in ${set.text}, answer == ${value.text})`,
      path: null,
      kind: 'reference',
      raw: null,
      type: 'boolean',
    };
  }

  if (name === 'date') {
    if (args.length !== 1) return fail(state, `'date' takes one argument`);
    const argument = args[0];
    if (argument === undefined) return fail(state, `'date' is malformed`);
    // A date is already a date; converting it again is not what the source meant.
    if (argument.type === 'date') {
      return { text: argument.text, path: null, kind: 'reference', raw: null, type: 'date' };
    }
    const text = argument.type === 'string' ? argument.text : `toString(${argument.text})`;
    return {
      text: `toDate(${text})`,
      path: null,
      kind: 'reference',
      raw: null,
      type: 'date',
    };
  }

  if (name === 'int') {
    if (args.length !== 1) return fail(state, `'int' takes one argument`);
    const argument = args[0];
    if (argument === undefined) return fail(state, `'int' is malformed`);
    // ODK's `int` truncates towards zero and FormScript's `floor` rounds
    // down. The two agree for every value that is not negative, and the
    // source does not say that the value cannot be negative.
    state.notes.push({
      code: 'XFORM-INT-TRUNCATION',
      detail:
        "ODK's 'int' truncates towards zero and FormScript's 'floor' rounds down, so the two agree only for a value that is not negative",
    });
    return {
      text: `floor(toNumber(${argument.text}))`,
      path: null,
      kind: 'reference',
      raw: null,
      type: 'number',
    };
  }

  if (name === 'count-selected') {
    if (args.length < 1 || args.length > 2) return fail(state, `'count-selected' takes one or two arguments`);
    const set = args[0];
    if (set === undefined) return fail(state, `'count-selected' is malformed`);
    const multiValued = set.path === null || resolver.multiValuedAt(set.path);
    if (!multiValued) {
      return fail(state, `'count-selected' counts the selected values of a node that holds several values`);
    }
    const value = args[1];
    return {
      text:
        value === undefined
          ? `count(${set.text})`
          : `count(filter(answer in ${set.text}, answer == ${value.text}))`,
      path: null,
      kind: 'reference',
      raw: null,
      type: 'integer',
    };
  }

  const direct = DIRECT_FUNCTIONS[name];
  if (direct === undefined) {
    state.unsupportedFunction = name;
    return fail(state, `the XPath function '${name}' has no FormScript counterpart`);
  }
  if (args.length < direct.min || args.length > direct.max) {
    return fail(state, `the XPath function '${name}' was called with ${args.length} arguments`);
  }

  const coerced = args.map((arg, index) => {
    if (!STRING_ARGUMENTS[direct.name]?.includes(index)) return arg;
    if (arg.type === 'string' || arg.type === 'unknown') return arg;
    return { ...arg, text: `toString(${arg.text})` };
  });

  return {
    text: `${direct.name}(${coerced.map((arg) => arg.text).join(', ')})`,
    path: null,
    kind: 'reference',
    raw: null,
    type: FUNCTION_TYPES[direct.name] ?? 'unknown',
  };
}

/**
 * Which arguments of a function have to be strings.
 *
 * XPath converts a node to its string value when a function wants text.
 * FormScript's functions are typed, so the conversion is written out.
 */
const STRING_ARGUMENTS: Readonly<Record<string, readonly number[]>> = {
  len: [0],
  substring: [0],
  contains: [0, 1],
  startsWith: [0, 1],
  trim: [0],
  matches: [0],
};

/** Whether a node is the parent step, `..`. */
function isParentStep(node: XPathNode): boolean {
  return (
    node.kind === 'path' &&
    !node.absolute &&
    node.steps.length === 1 &&
    node.steps[0]?.name === '..' &&
    node.steps[0]?.predicate === null
  );
}

function renderBinary(
  node: Extract<XPathNode, { kind: 'binary' }>,
  basePath: readonly string[],
  resolver: PathResolver,
  state: RenderState,
): Operand | null {
  let left = render(node.left, basePath, resolver, state);
  if (left === null) return null;
  let right = render(node.right, basePath, resolver, state);
  if (right === null) return null;

  if (node.op === '|') {
    return fail(state, 'a union of node-sets has no FormScript counterpart');
  }

  if (node.op === '==') {
    const set = left.path !== null && resolver.multiValuedAt(left.path) ? left : null;
    const other = right.path !== null && resolver.multiValuedAt(right.path) ? right : null;

    if (set !== null && other !== null) {
      return fail(state, 'both sides of the comparison hold several values');
    }

    const multi = set ?? other;
    if (multi !== null) {
      const scalar = set === null ? left : right;
      // XPath compares node-sets: the comparison holds when any value of the
      // set is equal to the other side. FormScript compares values, so the
      // membership has to be written out.
      const membership = `any(answer in ${multi.text}, answer == ${scalar.text})`;
      return {
        text: node.op === '==' ? membership : `!${membership}`,
        path: null,
        kind: 'reference',
        raw: null,
        type: 'boolean',
      };
    }
  }

  const isComparison =
    node.op === '==' ||
    node.op === '!=' ||
    node.op === '<' ||
    node.op === '<=' ||
    node.op === '>' ||
    node.op === '>=';

  // XPath converts a node to the type of the other side before comparing, so
  // a string node compared with a number is a numeric comparison. FormScript's
  // operators are typed, so the conversion has to be written out.
  const coerced = coerceOperands(left, right, node.op);
  if (coerced === null) {
    return fail(state, `the operands of '${node.op}' have kinds that cannot be compared`);
  }
  left = coerced.left;
  right = coerced.right;

  if (isComparison) {
    return {
      text: `${left.text} ${node.op} ${right.text}`,
      path: null,
      kind: 'reference',
      raw: null,
      type: 'boolean',
    };
  }

  if (node.op === 'and' || node.op === 'or') {
    return {
      text: `${left.text} ${node.op} ${right.text}`,
      path: null,
      kind: 'reference',
      raw: null,
      type: 'boolean',
    };
  }

  const arithmetic = left.type === 'integer' && right.type === 'integer' ? 'integer' : 'number';
  return {
    text: `${left.text} ${node.op} ${right.text}`,
    path: null,
    kind: 'reference',
    raw: null,
    type: arithmetic,
  };
}

/**
 * Make two operands work together.
 *
 * A string beside a number is the case XPath lets through and FormScript
 * does not: XPath converts the string, FormScript's operators are typed. The
 * conversion is written out with `orDefault`, so a value that is not a number
 * makes the comparison false rather than failing the whole form.
 */
function coerceOperands(
  left: Operand,
  right: Operand,
  op: string,
): { left: Operand; right: Operand } | null {
  const numeric = (type: XPathType): boolean => type === 'integer' || type === 'number';

  // `and` and `or` combine truths, not values. XPath treats any value as a
  // truth; FormScript wants a boolean, so the conversion is written out.
  if (op === 'and' || op === 'or') {
    return { left: asBoolean(left), right: asBoolean(right) };
  }

  // XPath's arithmetic operators convert their operands to numbers. FormScript's
  // are typed, and a choice set is not a number, so the conversion is written
  // out. `+` joins two strings in FormScript, but in XPath it adds two
  // numbers, so it is converted as well: a source that meant to join text says
  // so with `concat`.
  const asNumber = (operand: Operand): Operand => {
    if (operand.kind === 'string' && operand.raw !== null) {
      const value = Number(operand.raw);
      if (Number.isFinite(value)) {
        return { ...operand, text: String(value), type: 'number' };
      }
    }
    return { ...operand, text: `orDefault(toNumber(${operand.text}), 0)`, type: 'number' };
  };

  if (op === '+' || op === '-' || op === '*' || op === '/' || op === '%') {
    return {
      left: left.type === 'string' ? asNumber(left) : left,
      right: right.type === 'string' ? asNumber(right) : right,
    };
  }

  if (numeric(left.type) && right.type === 'string') {
    return { left, right: asNumber(right) };
  }
  if (numeric(right.type) && left.type === 'string') {
    return { left: asNumber(left), right };
  }

  // Two values of the same kind compare without help.
  if (left.type === right.type) return { left, right };
  // An integer and a number are the same kind of thing.
  if (numeric(left.type) && numeric(right.type)) return { left, right };
  if (left.type === 'unknown' || right.type === 'unknown') return { left, right };

  return null;
}

/** An operand used as a truth. */
function asBoolean(operand: Operand): Operand {
  if (operand.type === 'boolean' || operand.type === 'unknown') return operand;
  return { ...operand, text: `toBoolean(${operand.text})`, type: 'boolean' };
}

/**
 * Render an XPath expression as FormScript.
 *
 * The result is null when the expression cannot be carried over, and the
 * reason says why.
 */
export function renderXPath(
  source: string,
  basePath: readonly string[],
  resolver: PathResolver,
): XPathRender {
  let node: XPathNode;
  try {
    node = parseXPath(source);
  } catch (error) {
    return {
      expression: null,
      reason: error instanceof XPathError ? error.message : String(error),
      type: 'unknown' as XPathType,
      paths: [],
      unresolved: [],
      notes: [],
      unsupportedFunction: null,
    };
  }

  const state: RenderState = {
    paths: [],
    unresolved: [],
    notes: [],
    reason: null,
    unsupportedFunction: null,
  };
  const rendered = render(node, basePath, resolver, state);

  if (rendered === null) {
    return {
      expression: null,
      reason: state.reason ?? 'the expression could not be carried over',
      type: 'unknown' as XPathType,
      paths: state.paths,
      unresolved: state.unresolved,
      notes: state.notes,
      unsupportedFunction: state.unsupportedFunction,
    };
  }

  return {
    expression: rendered.text,
    reason: null,
    type: rendered.type,
    paths: state.paths,
    unresolved: state.unresolved,
    notes: state.notes,
    unsupportedFunction: state.unsupportedFunction,
  };
}
