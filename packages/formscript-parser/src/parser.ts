import type {
  AcceptedConstraint,
  ArgumentEntry,
  AttributeStatement,
  Block,
  BlockKind,
  BlockStatement,
  Constraint,
  CrossConstraint,
  CustomConstraint,
  Document,
  EnumOption,
  EqualityConstraint,
  Expression,
  FormatConstraint,
  FormDefinition,
  FormMeta,
  ImportStatement,
  IncludeStatement,
  LengthConstraint,
  LiteralExpression,
  MatchArm,
  MatchPattern,
  MembershipConstraint,
  MultipleOfConstraint,
  NamespaceDefinition,
  NumericConstraint,
  OptionEntry,
  OutputEntry,
  PathRef,
  ParamStatement,
  PatternConstraint,
  RelationEquation,
  RequiredConstraint,
  Statement,
  TextEntry,
  TypeRef,
  UniqueConstraint,
  Validation,
} from '@formscript/ast';
import { EMPTY_SPAN, type SourceSpan } from '@formscript/ast';
import { diagnostic, type Diagnostic } from '@formscript/errors';
import type { Token } from '@formscript/lexer';

export interface ParseOptions {
  readonly file?: string;
}

export interface ParseResult {
  readonly document: Document | null;
  readonly diagnostics: readonly Diagnostic[];
}

/** Spec-4.64: the boolean properties a block header may set as a bare flag. */
const BOOLEAN_FLAGS: ReadonlySet<string> = new Set([
  'required',
  'hidden',
  'readonly',
  'overridable',
  'inline',
]);

const BLOCK_KINDS: readonly BlockKind[] = [
  'field',
  'group',
  'repeat',
  'section',
  'choice',
  'state',
  'page',
];

const COMPREHENSION_FUNCTIONS = new Set([
  'map',
  'filter',
  'count',
  'sum',
  'any',
  'all',
  'reduce',
]);

const ABSENCE_TESTS = new Set(['known', 'unknown', 'absent', 'empty', 'inapplicable']);

const SCALAR_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'signature', 'location']);
const DATE_LIKE_TYPES = new Set(['date', 'datetime', 'duration']);

class Parser {
  private readonly tokens: readonly Token[];
  private index = 0;
  /** Data-bearing ancestor names, for the inline-label text keys (§4.17). */
  private readonly dataPath: string[] = [];
  /** Text entries synthesised from inline labels, joined into the form (§4.17). */
  private readonly synthesizedText: TextEntry[] = [];
  readonly diagnostics: Diagnostic[] = [];
  private readonly file: string | undefined;

  constructor(tokens: readonly Token[], file?: string) {
    this.tokens = tokens;
    this.file = file;
  }

  /* ---------------- token helpers ---------------- */

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.index + offset, this.tokens.length - 1)] ?? {
      kind: 'eof',
      text: '',
      span: EMPTY_SPAN,
    };
  }

  private get current(): Token {
    return this.peek(0);
  }

  private get atEnd(): boolean {
    return this.current.kind === 'eof';
  }

  private advance(): Token {
    const token = this.current;
    if (!this.atEnd) this.index += 1;
    return token;
  }

  private isPunctuation(text: string, offset = 0): boolean {
    const token = this.peek(offset);
    return token.kind === 'punctuation' && token.text === text;
  }

  private isKeyword(text: string, offset = 0): boolean {
    const token = this.peek(offset);
    return token.kind === 'keyword' && token.text === text;
  }

  private isIdentifier(text: string, offset = 0): boolean {
    const token = this.peek(offset);
    return token.kind === 'identifier' && token.text === text;
  }

  private isSoftKeyword(text: string, offset = 0): boolean {
    const token = this.peek(offset);
    return token.kind === 'identifier' && token.text === text;
  }

  private atEofDiagnostic(code: 'E-SYN-01' | 'E-SYN-02', expected: string): void {
    this.report(
      code,
      this.atEnd
        ? `unexpected end of input; expected ${expected}`
        : `unexpected token '${this.current.text}'; expected ${expected}`,
    );
  }

  private report(code: Parameters<typeof diagnostic>[0], message: string, span?: SourceSpan): void {
    const location = span ?? this.current.span;
    this.diagnostics.push(
      diagnostic(code, {
        message,
        location: { line: location.start.line, column: location.start.column, ...(this.file ? { file: this.file } : {}) },
      }),
    );
  }

  private expectPunctuation(text: string): boolean {
    if (this.isPunctuation(text)) {
      this.advance();
      return true;
    }
    this.atEofDiagnostic(this.atEnd ? 'E-SYN-02' : 'E-SYN-01', `'${text}'`);
    return false;
  }

  private expectKeyword(text: string): boolean {
    if (this.isKeyword(text)) {
      this.advance();
      return true;
    }
    this.atEofDiagnostic('E-SYN-01', `'${text}'`);
    return false;
  }

  private expectIdentifier(what: string): string | null {
    const token = this.current;
    if (token.kind === 'identifier') {
      this.advance();
      return token.text;
    }
    this.atEofDiagnostic('E-SYN-01', what);
    return null;
  }

  private expectString(what: string): string | null {
    const token = this.current;
    if (token.kind === 'string') {
      this.advance();
      return token.value;
    }
    this.atEofDiagnostic('E-SYN-01', what);
    return null;
  }

  private spanFrom(start: SourceSpan, end: SourceSpan = this.current.span): SourceSpan {
    return { start: start.start, end: end.end };
  }

  /* ---------------- document ---------------- */

  parseDocument(): Document | null {
    const start = this.current.span;
    const namespaces: NamespaceDefinition[] = [];
    const directives: (Document['directives'][number])[] = [];

    while (!this.atEnd) {
      if (this.isSoftKeyword('namespace')) {
        const ns = this.parseNamespace();
        if (ns) namespaces.push(ns);
        continue;
      }
      if (this.isSoftKeyword('include') || this.isSoftKeyword('import')) {
        const directive = this.parseDirective();
        if (directive) directives.push(directive);
        continue;
      }
      break;
    }

    if (!this.isSoftKeyword('form')) {
      this.atEofDiagnostic('E-SYN-01', "'form'");
      return null;
    }

    const form = this.parseForm();
    if (!form) return null;

    return { kind: 'document', span: this.spanFrom(start), namespaces, directives, form };
  }

  private parseNamespace(): NamespaceDefinition | null {
    const start = this.current.span;
    this.advance();
    const name = this.expectString('a namespace name');
    if (name === null) return null;
    const body = this.parseBlock();
    return { kind: 'namespace', span: this.spanFrom(start), name, body };
  }

  private parseDirective(): IncludeStatement | ImportStatement | null {
    const start = this.current.span;
    const isInclude = this.isSoftKeyword('include');
    this.advance();
    const path = this.expectString('a path string');
    if (path === null) return null;

    if (isInclude) {
      let alias: string | undefined;
      if (this.isKeyword('as')) {
        this.advance();
        alias = this.expectIdentifier('an alias') ?? undefined;
        if (alias === undefined) return null;
      }
      const args = this.parseIncludeArguments();
      return {
        kind: 'include',
        span: this.spanFrom(start),
        path,
        ...(alias !== undefined ? { alias } : {}),
        ...(args.length > 0 ? { arguments: args } : {}),
      };
    }

    if (!this.isKeyword('as')) {
      this.atEofDiagnostic('E-SYN-01', "'as'");
      return null;
    }
    this.advance();
    const alias = this.expectIdentifier('an alias');
    if (alias === null) return null;
    return { kind: 'import', span: this.spanFrom(start), path, alias };
  }

  private parseForm(): FormDefinition | null {
    const start = this.current.span;
    this.advance();
    const name = this.expectIdentifier('a form name');
    if (name === null) return null;

    const meta = this.parseFormMeta();
    if (!meta) return null;

    const body = this.parseBlock(true);

    // Spec-4.65: the text entries the inline labels synthesised join the
    // document's catalogue as one text block at the top of the form body.
    const firstEntry = this.synthesizedText[0];
    if (firstEntry !== undefined) {
      // Spec-4.65 meets Spec-4.38: a synthesised key colliding with a written
      // text entry — anywhere in the document — is a duplicate text key.
      const writtenKeys = new Set<string>();
      const collectKeys = (block: Block): void => {
        for (const statement of block.statements) {
          if (statement.kind === 'text') {
            for (const entry of statement.entries) writtenKeys.add(entry.key);
          } else if (statement.kind === 'block') {
            collectKeys(statement.body);
          }
        }
      };
      collectKeys(body);
      const seenSynthesized = new Set<string>();
      for (const entry of this.synthesizedText) {
        if (writtenKeys.has(entry.key) || seenSynthesized.has(entry.key)) {
          this.report('E-SYN-08', `duplicate text key '${entry.key}'`, entry.span);
        }
        seenSynthesized.add(entry.key);
      }
    }
    const statements: readonly Statement[] =
      firstEntry !== undefined
        ? [
            {
              kind: 'text',
              span: firstEntry.span,
              entries: this.synthesizedText,
            },
            ...body.statements,
          ]
        : body.statements;
    return {
      kind: 'form',
      span: this.spanFrom(start),
      name,
      meta,
      body: { span: body.span, statements },
    };
  }

  private parseFormMeta(): FormMeta | null {
    const start = this.current.span;
    if (!this.isSoftKeyword('version')) {
      this.atEofDiagnostic('E-SYN-01', "'version'");
      return null;
    }
    this.advance();
    if (!this.expectPunctuation('=')) return null;
    const version = this.expectString('a version string');
    if (version === null) return null;

    let title: string | undefined;
    let locale: string | undefined;
    let profile: string | undefined;

    while (this.isPunctuation(',')) {
      this.advance();
      const key = this.current.text;
      if (key !== 'title' && key !== 'locale' && key !== 'profile') {
        this.report('E-SYN-01', `unknown form metadata '${key}'`);
        return null;
      }
      this.advance();
      if (!this.expectPunctuation('=')) return null;
      const value = this.expectString(`a ${key} string`);
      if (value === null) return null;
      if (key === 'title') title = value;
      else if (key === 'locale') locale = value;
      else profile = value;
    }

    return {
      version,
      ...(title !== undefined ? { title } : {}),
      ...(locale !== undefined ? { locale } : {}),
      ...(profile !== undefined ? { profile } : {}),
      span: this.spanFrom(start),
    };
  }

  /* ---------------- blocks and statements ---------------- */

  private parseBlock(allowParameters = false): Block {
    const start = this.current.span;
    const statements: Statement[] = [];

    if (!this.expectPunctuation('{')) {
      return { span: this.spanFrom(start), statements };
    }

    let lastWasSeparator = false;
    while (!this.atEnd && !this.isPunctuation('}')) {
      if (this.isPunctuation(',') || this.isPunctuation(';')) {
        if (lastWasSeparator) {
          this.report('E-SYN-03', 'repeated separator');
        }
        this.advance();
        lastWasSeparator = true;
        continue;
      }

      const before = this.index;
      const statement = this.parseStatement(allowParameters);
      if (statement) statements.push(statement);
      lastWasSeparator = false;

      if (this.index === before) {
        this.advance();
      }
    }

    this.expectPunctuation('}');
    return { span: this.spanFrom(start), statements };
  }

  private parseStatement(allowParameters = false): Statement | null {
    const token = this.current;

    if (token.kind === 'boolean' || token.kind === 'null' || token.kind === 'inapplicable') {
      this.report('E-SYN-01', `'${token.text}' is a literal and cannot start a statement`);
      this.advance();
      return null;
    }

    if (token.kind === 'keyword') {
      if (token.text === 'match') {
        return this.parseMatchStatement();
      }
      switch (token.text) {
        case 'if':
        case 'else':
        case 'and':
        case 'or':
        case 'not':
        case 'is':
        case 'between':
        case 'in':
        case 'self':
        case 'this':
        case 'null':
        case 'true':
        case 'false':
        case 'inapplicable':
        case 'any':
        case 'of':
        case 'as':
          this.report('E-SYN-01', `'${token.text}' is a reserved word and cannot start a statement`);
          this.advance();
          return null;
        default:
          break;
      }
    }

    if (token.kind === 'identifier') {
      const blockKind = BLOCK_KINDS.find((kind) => kind === token.text);
      if (blockKind && this.looksLikeBlockHeader()) {
        return this.parseBlockStatement(blockKind);
      }

      switch (token.text) {
        case 'type':
          if (this.isPunctuation('=', 1)) return this.parseTypeStatement();
          break;
        case 'options':
          if (this.isPunctuation('=', 1)) return this.parseOptionsStatement();
          break;
        case 'match':
          return this.parseMatchStatement();
        case 'validate':
          return this.parseValidateStatement();
        case 'text':
          return this.parseTextStatement();
        case 'output':
          return this.parseOutputStatement();
        case 'action':
          return this.parseActionStatement();
        case 'source':
          return this.parseSourceStatement();
        case 'relation':
          return this.parseRelationStatement();
        case 'include':
        case 'import':
          return this.parseDirective();
        case 'param':
          if (this.peek(1).kind === 'identifier') {
            if (!allowParameters) {
              this.report(
                'E-SYN-09',
                'a parameter declaration must be at the top level of the form body',
                this.current.span,
              );
            }
            return this.parseParamStatement();
          }
          break;
        default:
          break;
      }
    }

    if (token.kind === 'identifier' && this.isPunctuation('=', 1)) {
      return this.parseAttributeStatement();
    }

    this.report('E-SYN-01', `unexpected token '${token.text}'`);
    this.advance();
    return null;
  }

  /**
   * A block header is `kind name {`, or — with the §4.17 shorthand header —
   * `kind name : type … {`, `kind name flag … {`, or `kind name "label" … {`.
   */
  private looksLikeBlockHeader(): boolean {
    const next = this.peek(1);
    if (next.kind !== 'identifier' && next.kind !== 'string') return false;
    if (this.isPunctuation('{', 2)) return true;
    const after = this.peek(2);
    if (after.kind === 'punctuation' && after.text === ':') return true;
    return after.kind === 'identifier' || after.kind === 'string';
  }

  private parseBlockStatement(blockKind: BlockKind): BlockStatement {
    const start = this.current.span;
    this.advance();
    const nameToken = this.advance();
    const name = nameToken.kind === 'string' ? nameToken.value : nameToken.text;

    if (blockKind !== 'page' && nameToken.kind === 'string') {
      this.report('E-SYN-01', `a '${blockKind}' block must be named with an identifier`, start);
    }

    // §4.17 shorthand header: a positional `: type_ref`, boolean flags, and
    // at most one inline label, each expanded to ordinary body statements.
    const expanded: Statement[] = [];

    if (this.isPunctuation(':')) {
      const typeStart = this.current.span;
      if (blockKind !== 'field' && blockKind !== 'choice') {
        this.report(
          'E-SYN-10',
          `a '${blockKind}' block cannot declare a header type`,
          this.current.span,
        );
      }
      this.advance();
      const type = this.parseTypeRef();
      expanded.push({ kind: 'type-attribute', span: this.spanFrom(typeStart), type });
    }

    // Header items are greedy over the flag words and one string literal;
    // the header ends at the first token that is neither (Spec-4.64).
    let inlineLabel: { readonly value: string; readonly span: SourceSpan } | null = null;
    while (!this.atEnd && !this.isPunctuation('{')) {
      const token = this.current;
      if (token.kind === 'identifier' && BOOLEAN_FLAGS.has(token.text)) {
        this.advance();
        expanded.push({
          kind: 'attribute',
          span: token.span,
          name: token.text,
          value: { kind: 'literal', literalKind: 'boolean', raw: 'true', value: null, span: token.span },
        });
        continue;
      }
      if (token.kind === 'string') {
        this.advance();
        if (inlineLabel) {
          this.report('E-SYN-11', 'a block header carries at most one inline label', token.span);
          continue;
        }
        inlineLabel = { value: token.value ?? '', span: token.span };
        continue;
      }
      break;
    }

    // Spec-4.65: the inline label's text key is the entity's own data path.
    const dataBearing = blockKind !== 'section' && blockKind !== 'page' && blockKind !== 'state';
    if (inlineLabel) {
      const key = [...this.dataPath, name].join('.');
      expanded.push({
        kind: 'attribute',
        span: inlineLabel.span,
        name: 'label',
        value: {
          kind: 'call',
          span: inlineLabel.span,
          callee: { kind: 'identifier', name: 't', span: inlineLabel.span },
          args: [
            {
              kind: 'literal',
              literalKind: 'string',
              raw: `"${key}"`,
              value: key,
              span: inlineLabel.span,
            },
          ],
        },
      });
      this.synthesizedText.push({ key, value: inlineLabel.value, span: inlineLabel.span });
    }

    // A block with a non-empty header MAY omit the braces; its body is then
    // empty (§4.17). A block with no header keeps the old grammar: the braces
    // are required.
    const hasHeader = expanded.length > 0;
    const emptyBody = (): Block => ({ span: this.current.span, statements: [] });
    if (dataBearing) this.dataPath.push(name);
    // Only a non-empty header may omit the braces (Spec-4.64). A block whose
    // header is empty and which is not followed by '{' used to keep an empty
    // body silently, so the statements the author wrote inside it were parsed
    // as siblings of the block: a repeat whose body vanished, and a field that
    // escaped the repeat it was written in.
    if (!hasHeader && !this.isPunctuation('{')) {
      this.report('E-SYN-01', `expected '{' after the '${blockKind}' block name`, this.current.span);
    }
    const body = hasHeader && !this.isPunctuation('{') ? emptyBody() : this.parseBlock();
    if (dataBearing) this.dataPath.pop();

    // A body statement that repeats a header declaration is a conflict
    // (Spec-4.63 - Spec-4.65).
    for (const statement of expanded) {
      const duplicate = body.statements.find((inner) =>
        statement.kind === 'type-attribute'
          ? inner.kind === 'type-attribute'
          : inner.kind === 'attribute' &&
            (inner as AttributeStatement).name === (statement as AttributeStatement).name,
      );
      if (duplicate) {
        this.report(
          statement.kind === 'type-attribute' ? 'E-CONFLICT-07' : 'E-CONFLICT-08',
          statement.kind === 'type-attribute'
            ? 'the header and the body both declare a type'
            : `the header and the body both declare '${(statement as AttributeStatement).name}'`,
          statement.span,
        );
      }
    }

    return {
      kind: 'block',
      span: this.spanFrom(start),
      blockKind,
      name,
      body: { span: body.span, statements: [...expanded, ...body.statements] },
    };
  }

  private parseAttributeStatement(): AttributeStatement {
    const start = this.current.span;
    const name = this.advance().text;
    this.expectPunctuation('=');
    const value = this.parseExpression();
    return { kind: 'attribute', span: this.spanFrom(start), name, value };
  }

  /** A parameter of the document that declares it (Spec-4.54). */
  private parseParamStatement(): ParamStatement | null {
    const start = this.current.span;
    this.advance();
    const name = this.expectIdentifier('a parameter name');
    if (name === null) return null;
    if (!this.isPunctuation('=')) {
      return { kind: 'param', span: this.spanFrom(start), name };
    }
    this.advance();
    const value = this.parseExpression();
    return { kind: 'param', span: this.spanFrom(start), name, value };
  }

  /** The values an include supplies to the module's parameters (Spec-4.56). */
  private parseIncludeArguments(): ArgumentEntry[] {
    if (!this.isSoftKeyword('with') || !this.isPunctuation('{', 1)) return [];
    this.advance();

    const entries: ArgumentEntry[] = [];
    if (!this.expectPunctuation('{')) return entries;

    while (!this.atEnd && !this.isPunctuation('}')) {
      if (this.isPunctuation(',') || this.isPunctuation(';')) {
        this.advance();
        continue;
      }
      const start = this.current.span;
      const name = this.expectIdentifier('a parameter name');
      if (name === null) break;
      this.expectPunctuation('=');
      const value = this.parseExpression();
      entries.push({ name, value, span: this.spanFrom(start, value.span) });
    }

    this.expectPunctuation('}');
    return entries;
  }

  private parseTypeStatement(): Statement {
    const start = this.current.span;
    this.advance();
    this.expectPunctuation('=');
    const type = this.parseTypeRef();
    return { kind: 'type-attribute', span: this.spanFrom(start), type };
  }

  private parseOptionsStatement(): Statement {
    const start = this.current.span;
    this.advance();
    this.expectPunctuation('=');
    const options = this.parseOptionsDef();
    return { kind: 'options-attribute', span: this.spanFrom(start), options };
  }

  private parseOptionsDef(): OptionEntry[] {
    const entries: OptionEntry[] = [];
    if (!this.expectPunctuation('[')) return entries;

    while (!this.atEnd && !this.isPunctuation(']')) {
      const entryStart = this.current.span;
      const key = this.expectString('an option key');
      if (key === null) break;

      if (this.isPunctuation('=')) {
        this.advance();
        const label = this.expectString('an option label');
        if (label === null) break;
        entries.push({ key, label, span: this.spanFrom(entryStart) });
      } else if (this.isPunctuation('->')) {
        this.advance();
        const computed = this.parseExpression();
        entries.push({ key, computed, span: this.spanFrom(entryStart) });
      } else {
        this.report('E-SYN-01', "expected '=' or '->' in an option entry");
        break;
      }

      if (this.isPunctuation(',')) this.advance();
    }

    this.expectPunctuation(']');
    return entries;
  }

  private parseMatchStatement(): Statement {
    const start = this.current.span;
    this.advance();
    const subject = this.parseExpression();
    const arms: MatchArm[] = [];

    if (!this.expectPunctuation('{')) {
      return { kind: 'match', span: this.spanFrom(start), subject, arms };
    }

    while (!this.atEnd && !this.isPunctuation('}')) {
      if (this.isPunctuation(',') || this.isPunctuation(';')) {
        this.advance();
        continue;
      }
      const arm = this.parseMatchArm();
      if (arm) arms.push(arm);
    }

    this.expectPunctuation('}');
    return { kind: 'match', span: this.spanFrom(start), subject, arms };
  }

  private parseMatchArm(): MatchArm | null {
    const start = this.current.span;
    let pattern: MatchPattern | undefined;

    if (this.isSoftKeyword('default') && this.isPunctuation('->', 1)) {
      this.advance();
      pattern = { kind: 'default' };
    } else {
      const candidate = this.tryParseMatchPattern();
      if (candidate) pattern = candidate.pattern;
    }

    if (pattern && !this.isPunctuation('->')) {
      this.report('E-SYN-05', "expected '->' after a match pattern");
      this.advance();
      return null;
    }
    if (pattern) this.advance();

    let body: Statement | Block;
    if (this.isPunctuation('{')) {
      body = this.parseBlock();
    } else {
      const statement = this.parseStatement();
      if (!statement) return null;
      body = statement;
    }

    return { pattern, body, span: this.spanFrom(start) };
  }

  private tryParseMatchPattern(): { pattern: MatchPattern } | null {
    const start = this.current.span;

    if (this.current.kind === 'string' || this.current.kind === 'integer' || this.current.kind === 'number') {
      const literal = this.parseLiteral();
      return { pattern: { kind: 'literal', value: literal } };
    }

    if (this.isSoftKeyword('matches') && this.isPunctuation('(', 1)) {
      this.advance();
      this.advance();
      const operand = this.parseExpression();
      if (!this.expectPunctuation(',')) return null;
      const pattern = this.expectString('a regular expression');
      if (pattern === null) return null;
      this.expectPunctuation(')');
      return { pattern: { kind: 'matches', operand, pattern } };
    }

    if (this.isPunctuation('(')) {
      this.advance();
      const operand = this.parseExpression();
      if (!this.expectPunctuation(')')) return null;
      if (!this.isKeyword('is')) return null;
      this.advance();
      const value = this.parseLiteral();
      return { pattern: { kind: 'is', operand, value } };
    }

    if (this.current.kind === 'identifier' || this.current.kind === 'keyword') {
      const saved = this.index;
      const operand = this.parseExpression();
      if (this.isKeyword('is') && !this.isSoftKeyword('between', 1)) {
        this.advance();
        const value = this.parseLiteral();
        return { pattern: { kind: 'is', operand, value } };
      }
      this.index = saved;
      void start;
    }

    return null;
  }

  private parseValidateStatement(): Statement {
    const start = this.current.span;
    this.advance();
    const validations: Validation[] = [];

    if (!this.expectPunctuation('{')) {
      return { kind: 'validate', span: this.spanFrom(start), validations };
    }

    while (!this.atEnd && !this.isPunctuation('}')) {
      if (this.isPunctuation(',') || this.isPunctuation(';')) {
        this.advance();
        continue;
      }
      const validation = this.parseValidation();
      if (validation) validations.push(validation);
    }

    this.expectPunctuation('}');
    return { kind: 'validate', span: this.spanFrom(start), validations };
  }

  private parseValidation(): Validation | null {
    const start = this.current.span;
    const severity = this.isKeyword('warn') ? 'warning' : 'error';
    if (severity === 'warning') this.advance();

    const constraint = this.parseConstraint();
    if (!constraint) return null;

    return { severity, constraint, span: this.spanFrom(start) };
  }

  private parseConstraint(): Constraint | null {
    const start = this.current.span;
    const name = this.current.text;
    const token = this.current;

    if (token.kind !== 'identifier' && token.kind !== 'keyword') {
      this.report('E-SYN-01', `expected a constraint name`);
      this.advance();
      return null;
    }
    this.advance();

    const withGuard = (base: Constraint, when: Expression | undefined): Constraint =>
      when === undefined ? base : ({ ...base, when } as Constraint);

    switch (name) {
      case 'required':
        return withGuard(
          { kind: 'required', span: this.spanFrom(start) } satisfies RequiredConstraint,
          this.parseGuard(),
        );
      case 'accepted':
        return withGuard(
          { kind: 'accepted', span: this.spanFrom(start) } satisfies AcceptedConstraint,
          this.parseGuard(),
        );
      case 'email':
      case 'phone':
      case 'url':
        return withGuard(
          { kind: 'format', name, span: this.spanFrom(start) } satisfies FormatConstraint,
          this.parseGuard(),
        );
      case 'min':
      case 'max':
        return withGuard(
          {
            kind: 'numeric',
            name,
            value: this.parseConstraintValue(),
            span: this.spanFrom(start),
          } satisfies NumericConstraint,
          this.parseGuard(),
        );
      case 'minLength':
      case 'maxLength':
        return withGuard(
          {
            kind: 'length',
            name,
            value: this.parseConstraintValue(),
            span: this.spanFrom(start),
          } satisfies LengthConstraint,
          this.parseGuard(),
        );
      case 'multipleOf':
        return withGuard(
          {
            kind: 'multipleOf',
            value: this.parseConstraintValue(),
            span: this.spanFrom(start),
          } satisfies MultipleOfConstraint,
          this.parseGuard(),
        );
      case 'pattern':
        return withGuard(
          {
            kind: 'pattern',
            value: this.parseConstraintValue(),
            span: this.spanFrom(start),
          } satisfies PatternConstraint,
          this.parseGuard(),
        );
      case 'custom':
        return {
          kind: 'custom',
          value: this.parseConstraintValue(),
          span: this.spanFrom(start),
        } satisfies CustomConstraint;
      case 'unique': {
        this.expectPunctuation('=');
        const path = this.parsePathRef();
        return withGuard({ kind: 'unique', path, span: this.spanFrom(start) } satisfies UniqueConstraint, this.parseGuard());
      }
      case 'equal':
      case 'notEqual': {
        this.expectPunctuation('=');
        const path = this.parsePathRef();
        return withGuard(
          { kind: 'equality', name, path, span: this.spanFrom(start) } satisfies EqualityConstraint,
          this.parseGuard(),
        );
      }
      case 'cross': {
        this.expectPunctuation('=');
        const path = this.parsePathRef();
        let code = '';
        if (this.isPunctuation(',')) {
          this.advance();
          code = this.expectString('a cross-field code') ?? '';
        }
        return withGuard(
          { kind: 'cross', path, code, span: this.spanFrom(start) } satisfies CrossConstraint,
          this.parseGuard(),
        );
      }
      case 'in':
      case 'notIn': {
        this.expectPunctuation('=');
        const values = this.parseExpressionList();
        return withGuard(
          { kind: 'membership', name, values, span: this.spanFrom(start) } satisfies MembershipConstraint,
          this.parseGuard(),
        );
      }
      default:
        this.report('E-SYN-01', `unknown constraint '${name}'`, start);
        this.advance();
        return null;
    }
  }

  private parseConstraintValue(): Expression {
    if (!this.expectPunctuation('=')) {
      return this.parseExpression();
    }
    return this.parseExpression();
  }

  private parseGuard(): Expression | undefined {
    if (!this.isSoftKeyword('when')) return undefined;
    this.advance();
    return this.parseExpression();
  }

  private parseExpressionList(): Expression[] {
    const values: Expression[] = [];
    if (!this.expectPunctuation('[')) return values;
    while (!this.atEnd && !this.isPunctuation(']')) {
      values.push(this.parseExpression());
      if (this.isPunctuation(',')) this.advance();
    }
    this.expectPunctuation(']');
    return values;
  }

  private parsePathRef(): PathRef {
    const parts: string[] = [];
    const first = this.expectIdentifier('a field path');
    if (first === null) return parts;
    parts.push(first);

    while (this.isPunctuation('.')) {
      this.advance();
      const next = this.expectIdentifier('a field path segment');
      if (next === null) break;
      parts.push(next);
    }

    return parts;
  }

  private parseTextStatement(): Statement {
    const start = this.current.span;
    this.advance();
    const entries: TextEntry[] = [];

    if (!this.expectPunctuation('{')) {
      return { kind: 'text', span: this.spanFrom(start), entries };
    }

    while (!this.atEnd && !this.isPunctuation('}')) {
      if (this.isPunctuation(',') || this.isPunctuation(';')) {
        this.advance();
        continue;
      }
      const entry = this.parseTextEntry();
      if (entry) entries.push(entry);
    }

    this.expectPunctuation('}');
    return { kind: 'text', span: this.spanFrom(start), entries };
  }

  private parseTextEntry(): TextEntry | null {
    const start = this.current.span;
    const key = this.expectString('a text key');
    if (key === null) return null;
    if (!this.expectPunctuation(':')) return null;

    if (this.current.kind === 'string') {
      const value = this.current.value;
      this.advance();
      return { key, value, span: this.spanFrom(start) };
    }

    if (this.isPunctuation('{')) {
      this.advance();
      const locales: Record<string, string> = {};
      while (!this.atEnd && !this.isPunctuation('}')) {
        if (this.isPunctuation(',') || this.isPunctuation(';')) {
          this.advance();
          continue;
        }
        const locale = this.expectString('a locale tag');
        if (locale === null) break;
        if (!this.expectPunctuation(':')) break;
        const value = this.expectString('a localised string');
        if (value === null) break;
        locales[locale] = value;
      }
      this.expectPunctuation('}');
      return { key, value: locales, span: this.spanFrom(start) };
    }

    this.report('E-SYN-01', "expected a text value");
    return null;
  }

  private parseOutputStatement(): Statement {
    const start = this.current.span;
    this.advance();
    const entries: OutputEntry[] = [];

    if (!this.expectPunctuation('{')) {
      return { kind: 'output', span: this.spanFrom(start), entries };
    }

    while (!this.atEnd && !this.isPunctuation('}')) {
      if (this.isPunctuation(',') || this.isPunctuation(';')) {
        this.advance();
        continue;
      }
      const entry = this.parseOutputEntry();
      if (entry) entries.push(entry);
    }

    this.expectPunctuation('}');
    return { kind: 'output', span: this.spanFrom(start), entries };
  }

  private parseOutputEntry(): OutputEntry | null {
    const start = this.current.span;
    const path = this.parsePathRef();
    if (path.length === 0) return null;
    if (!this.expectPunctuation(':')) return null;
    const type = this.parseTypeRef();
    return { path, type, span: this.spanFrom(start) };
  }

  private parseActionStatement(): Statement {
    const start = this.current.span;
    this.advance();
    const name = this.expectIdentifier('an action name');
    if (name === null) return { kind: 'action', span: this.spanFrom(start), name: '', body: { span: start, statements: [] } };
    const body = this.parseBlock();
    return { kind: 'action', span: this.spanFrom(start), name, body };
  }

  private parseSourceStatement(): Statement {
    const start = this.current.span;
    this.advance();
    const name = this.expectIdentifier('a source name');
    if (name === null) return { kind: 'source', span: this.spanFrom(start), name: '', body: { span: start, statements: [] } };
    const body = this.parseBlock();
    return { kind: 'source', span: this.spanFrom(start), name, body };
  }

  private parseRelationStatement(): Statement {
    const start = this.current.span;
    this.advance();
    const name = this.expectIdentifier('a relation name');
    if (name === null) return { kind: 'relation', span: this.spanFrom(start), name: '', hold: [], equations: [] };

    const equations: RelationEquation[] = [];
    let hold: PathRef = [];

    if (!this.expectPunctuation('{')) {
      return { kind: 'relation', span: this.spanFrom(start), name, hold, equations };
    }

    let first = true;
    while (!this.atEnd && !this.isPunctuation('}')) {
      if (this.isPunctuation(',') || this.isPunctuation(';')) {
        this.advance();
        continue;
      }
      if (first) {
        first = false;
        if (!this.isSoftKeyword('hold')) {
          this.report('E-SYN-01', "a relation block must begin with a 'hold' clause");
          this.advance();
          continue;
        }
        this.advance();
        hold = this.parsePathRef();
        continue;
      }
      const equation = this.parseRelationEquation();
      if (equation) equations.push(equation);
    }

    this.expectPunctuation('}');
    return { kind: 'relation', span: this.spanFrom(start), name, hold, equations };
  }

  private parseRelationEquation(): RelationEquation | null {
    const start = this.current.span;
    const path = this.parsePathRef();
    if (path.length === 0) return null;
    if (!this.expectPunctuation('=')) return null;
    const value = this.parseExpression();
    return { path, value, span: this.spanFrom(start) };
  }

  /* ---------------- types (§4.4) ---------------- */

  private parseTypeRef(): TypeRef {
    const start = this.current.span;
    const token = this.current;

    if (token.kind !== 'identifier' && token.kind !== 'keyword') {
      this.report('E-SYN-04', 'expected a type reference');
      this.advance();
      return { kind: 'any', span: this.spanFrom(start) };
    }

    const name = token.text;
    this.advance();

    if (name === 'any') {
      return { kind: 'any', span: this.spanFrom(start) };
    }
    if (SCALAR_TYPES.has(name)) {
      const bound = this.parseBoundIfPresent();
      return {
        kind: 'scalar',
        name: name as 'string' | 'number' | 'integer' | 'boolean' | 'signature' | 'location',
        ...(bound ? { bound } : {}),
        span: this.spanFrom(start),
      };
    }
    if (DATE_LIKE_TYPES.has(name)) {
      let format: string | undefined;
      if (this.isPunctuation('(')) {
        this.advance();
        format = this.expectString('a format string') ?? undefined;
        this.expectPunctuation(')');
      }
      return {
        kind: 'date-like',
        name: name as 'date' | 'datetime' | 'duration',
        ...(format !== undefined ? { format } : {}),
        span: this.spanFrom(start),
      };
    }
    if (name === 'geo') {
      const bound = this.parseBoundIfPresent();
      return { kind: 'geo', ...(bound ? { bound } : {}), span: this.spanFrom(start) };
    }
    if (name === 'enum') {
      const options: EnumOption[] = [];
      if (this.isPunctuation('(')) {
        this.advance();
        while (!this.atEnd && !this.isPunctuation(')')) {
          const optionStart = this.current.span;
          // Spec-4.66: a bare identifier expands to "key" = "key".
          if (this.current.kind === 'identifier') {
            const key = this.current.text;
            this.advance();
            options.push({ key, label: key, span: this.spanFrom(optionStart) });
            if (this.isPunctuation(',')) this.advance();
            continue;
          }
          const key = this.expectString('an enum option key');
          if (key === null) break;
          let label: string | undefined;
          if (this.isPunctuation('=')) {
            this.advance();
            label = this.expectString('an enum option label') ?? undefined;
          }
          options.push({ key, ...(label !== undefined ? { label } : {}), span: this.spanFrom(optionStart) });
          if (this.isPunctuation(',')) this.advance();
        }
        this.expectPunctuation(')');
      }
      return { kind: 'enum', options, span: this.spanFrom(start) };
    }
    if (name === 'file') {
      let mime = '';
      let maxSize: number | undefined;
      if (this.isPunctuation('(')) {
        this.advance();
        mime = this.expectString('a MIME type') ?? '';
        if (this.isPunctuation(',')) {
          this.advance();
          const size = this.current;
          if (size.kind === 'number' || size.kind === 'integer') {
            this.advance();
            maxSize = Number(size.digits);
            const unit = this.current;
            if (unit.kind === 'identifier' && ['B', 'KB', 'MB', 'GB'].includes(unit.text)) {
              this.advance();
            }
          } else {
            this.report('E-SYN-04', 'expected a file size bound');
          }
        }
        this.expectPunctuation(')');
      }
      return { kind: 'file', mime, ...(maxSize !== undefined ? { maxSize } : {}), span: this.spanFrom(start) };
    }
    if (name === 'object') {
      const members: { name: string; type: TypeRef; span: SourceSpan }[] = [];
      if (this.isPunctuation('{')) {
        this.advance();
        while (!this.atEnd && !this.isPunctuation('}')) {
          if (this.isPunctuation(',') || this.isPunctuation(';')) {
            this.advance();
            continue;
          }
          const memberStart = this.current.span;
          const memberName = this.expectIdentifier('an object member name');
          if (memberName === null) break;
          if (!this.expectPunctuation(':')) break;
          const memberType = this.parseTypeRef();
          members.push({ name: memberName, type: memberType, span: this.spanFrom(memberStart) });
        }
        this.expectPunctuation('}');
      }
      return { kind: 'object', members, span: this.spanFrom(start) };
    }
    if (name === 'array') {
      const bound = this.parseBoundIfPresent();
      let element: TypeRef = { kind: 'any', span: this.spanFrom(start) };
      if (this.isKeyword('of')) {
        this.advance();
        element = this.parseTypeRef();
      }
      return { kind: 'array', element, ...(bound ? { bound } : {}), span: this.spanFrom(start) };
    }

    this.report('E-SYN-04', `unknown type '${name}'`, start);
    return { kind: 'any', span: this.spanFrom(start) };
  }

  private parseBoundIfPresent(): { min?: number; max?: number; span: SourceSpan } | undefined {
    if (!this.isPunctuation('(')) return undefined;
    const start = this.current.span;
    this.advance();

    let min: number | undefined;
    let max: number | undefined;

    if (this.current.kind === 'integer') {
      min = Number(this.current.digits);
      this.advance();
    }
    if (this.isPunctuation('..')) {
      this.advance();
      if (this.current.kind === 'integer') {
        max = Number(this.current.digits);
        this.advance();
      }
    } else {
      this.report('E-SYN-04', "expected '..' in a type bound");
    }

    this.expectPunctuation(')');
    return {
      ...(min !== undefined ? { min } : {}),
      ...(max !== undefined ? { max } : {}),
      span: this.spanFrom(start),
    };
  }

  /* ---------------- expressions (§4.6) ---------------- */

  parseExpression(): Expression {
    return this.parseTernary();
  }

  private parseTernary(): Expression {
    const start = this.current.span;
    const condition = this.parseCoalesce();

    if (this.isPunctuation('?')) {
      this.advance();
      const whenTrue = this.parseExpression();
      if (!this.expectPunctuation(':')) {
        return { kind: 'ternary', span: this.spanFrom(start), condition, whenTrue, whenFalse: condition };
      }
      const whenFalse = this.parseExpression();
      return { kind: 'ternary', span: this.spanFrom(start), condition, whenTrue, whenFalse };
    }

    return condition;
  }

  private parseCoalesce(): Expression {
    const start = this.current.span;
    let left = this.parseLogicalOr();
    while (this.isPunctuation('??')) {
      this.advance();
      const right = this.parseLogicalOr();
      left = { kind: 'coalesce', span: this.spanFrom(start), left, right };
    }
    return left;
  }

  private parseLogicalOr(): Expression {
    const start = this.current.span;
    let left = this.parseLogicalAnd();
    while (this.isKeyword('or')) {
      this.advance();
      const right = this.parseLogicalAnd();
      left = { kind: 'binary', operator: 'or', span: this.spanFrom(start), left, right };
    }
    return left;
  }

  private parseLogicalAnd(): Expression {
    const start = this.current.span;
    let left = this.parseEquality();
    while (this.isKeyword('and')) {
      this.advance();
      const right = this.parseEquality();
      left = { kind: 'binary', operator: 'and', span: this.spanFrom(start), left, right };
    }
    return left;
  }

  private parseEquality(): Expression {
    const start = this.current.span;
    let left = this.parseRelational();
    while (this.isPunctuation('==') || this.isPunctuation('!=')) {
      const operator = this.advance().text as '==' | '!=';
      const right = this.parseRelational();
      left = { kind: 'binary', operator, span: this.spanFrom(start), left, right };
    }
    return left;
  }

  private parseRelational(): Expression {
    const start = this.current.span;
    let left = this.parseAdditive();

    for (;;) {
      if (
        this.isPunctuation('<') ||
        this.isPunctuation('<=') ||
        this.isPunctuation('>') ||
        this.isPunctuation('>=')
      ) {
        const operator = this.advance().text as '<' | '<=' | '>' | '>=';
        const right = this.parseAdditive();
        left = { kind: 'binary', operator, span: this.spanFrom(start), left, right };
        continue;
      }

      if (this.isKeyword('in')) {
        this.advance();
        const right = this.parseAdditive();
        left = { kind: 'binary', operator: 'in', span: this.spanFrom(start), left, right };
        continue;
      }

      if (this.isSoftKeyword('matches') && this.peek(1).kind === 'string') {
        this.advance();
        const pattern = this.expectString('a regular expression');
        if (pattern === null) return left;
        left = { kind: 'matches', operand: left, pattern, span: this.spanFrom(start) };
        continue;
      }

      if (this.isKeyword('is')) {
        this.advance();
        if (this.isKeyword('between')) {
          this.advance();
          const lower = this.parseAdditive();
          if (!this.expectKeyword('and')) {
            return { kind: 'between', span: this.spanFrom(start), operand: left, lower, upper: lower };
          }
          const upper = this.parseAdditive();
          left = { kind: 'between', span: this.spanFrom(start), operand: left, lower, upper };
          continue;
        }
        const test = this.parseAbsenceTest();
        if (!test) {
          return left;
        }
        left = { kind: 'is', span: this.spanFrom(start), operand: left, test };
        continue;
      }

      return left;
    }
  }

  private parseAbsenceTest(): 'known' | 'unknown' | 'absent' | 'empty' | 'inapplicable' | null {
    const token = this.current;
    // `inapplicable` is lexed as the literal, and after `is` it is the absence test (Spec-6.15, §4.14).
    if ((token.kind === 'identifier' || token.kind === 'keyword' || token.kind === 'inapplicable') && ABSENCE_TESTS.has(token.text)) {
      this.advance();
      return token.text as 'known' | 'unknown' | 'absent' | 'empty' | 'inapplicable';
    }
    this.report('E-SYN-01', "expected an absence test ('known', 'unknown', 'absent', 'empty' or 'inapplicable')");
    return null;
  }

  private parseAdditive(): Expression {
    const start = this.current.span;
    let left = this.parseMultiplicative();
    while (this.isPunctuation('+') || this.isPunctuation('-')) {
      const operator = this.advance().text as '+' | '-';
      const right = this.parseMultiplicative();
      left = { kind: 'binary', operator, span: this.spanFrom(start), left, right };
    }
    return left;
  }

  private parseMultiplicative(): Expression {
    const start = this.current.span;
    let left = this.parseUnary();
    while (this.isPunctuation('*') || this.isPunctuation('/') || this.isPunctuation('%')) {
      const operator = this.advance().text as '*' | '/' | '%';
      const right = this.parseUnary();
      left = { kind: 'binary', operator, span: this.spanFrom(start), left, right };
    }
    return left;
  }

  private parseUnary(): Expression {
    const start = this.current.span;
    if (this.isPunctuation('!') || this.isKeyword('not') || this.isPunctuation('-')) {
      const token = this.advance();
      const operator = token.text as '!' | 'not' | '-';
      const operand = this.parseUnary();
      return { kind: 'unary', operator, span: this.spanFrom(start), operand };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expression {
    const start = this.current.span;
    let expression = this.parsePrimary();

    for (;;) {
      if (this.isPunctuation('.')) {
        this.advance();
        if (this.isPunctuation('*')) {
          this.advance();
          expression = { kind: 'wildcard', span: this.spanFrom(start), target: expression };
          continue;
        }
        const property = this.expectIdentifier('a property name');
        if (property === null) return expression;
        expression = { kind: 'selector', span: this.spanFrom(start), target: expression, property };
        continue;
      }

      if (this.isPunctuation('(')) {
        this.advance();
        const args: Expression[] = [];
        while (!this.atEnd && !this.isPunctuation(')')) {
          args.push(this.parseExpression());
          if (this.isPunctuation(',')) this.advance();
        }
        this.expectPunctuation(')');
        expression = { kind: 'call', span: this.spanFrom(start), callee: expression, args };
        continue;
      }

      if (this.isPunctuation('[')) {
        this.advance();
        const index = this.parseExpression();
        this.expectPunctuation(']');
        expression = { kind: 'index', span: this.spanFrom(start), target: expression, index };
        continue;
      }

      return expression;
    }
  }

  private parsePrimary(): Expression {
    const start = this.current.span;
    const token = this.current;

    if (token.kind === 'boolean') {
      this.advance();
      return {
        kind: 'literal',
        literalKind: 'boolean',
        raw: token.text,
        value: null,
        span: this.spanFrom(start),
      };
    }

    if (token.kind === 'null') {
      this.advance();
      return { kind: 'literal', literalKind: 'null', raw: 'null', value: null, span: this.spanFrom(start) };
    }

    if (token.kind === 'inapplicable') {
      this.advance();
      return {
        kind: 'literal',
        literalKind: 'inapplicable',
        raw: 'inapplicable',
        value: null,
        span: this.spanFrom(start),
      };
    }

    if (token.kind === 'keyword') {
      if (token.text === 'true' || token.text === 'false') {
        this.advance();
        return {
          kind: 'literal',
          literalKind: 'boolean',
          raw: token.text,
          value: null,
          span: this.spanFrom(start),
        };
      }
      if (token.text === 'null') {
        this.advance();
        return { kind: 'literal', literalKind: 'null', raw: 'null', value: null, span: this.spanFrom(start) };
      }
      if (token.text === 'inapplicable') {
        this.advance();
        return {
          kind: 'literal',
          literalKind: 'inapplicable',
          raw: 'inapplicable',
          value: null,
          span: this.spanFrom(start),
        };
      }
      if (token.text === 'self') {
        this.advance();
        return { kind: 'self', span: this.spanFrom(start) };
      }
      if (token.text === 'if') {
        return this.parseConditionalExpression();
      }
    }

    if (token.kind === 'string' || token.kind === 'integer' || token.kind === 'number' ||
        token.kind === 'duration' || token.kind === 'date' || token.kind === 'datetime') {
      return this.parseLiteral();
    }

    if (this.isPunctuation('$')) {
      this.advance();
      const nameToken = this.current;
      if (nameToken.kind === 'identifier' || nameToken.kind === 'keyword') {
        this.advance();
        if (nameToken.text === 'this') {
          return { kind: 'identifier', name: '$this', span: this.spanFrom(start) };
        }
        const path: string[] = [];
        while (this.isPunctuation('.')) {
          this.advance();
          const segment = this.expectIdentifier('a namespace path segment');
          if (segment === null) break;
          path.push(segment);
        }
        return {
          kind: 'namespace',
          namespace: nameToken.text,
          path,
          span: this.spanFrom(start),
        };
      }
      this.report('E-SYN-01', "expected a namespace name after '$'");
      return { kind: 'namespace', namespace: '', path: [], span: this.spanFrom(start) };
    }

    if (this.isPunctuation('(')) {
      this.advance();
      const inner = this.parseExpression();
      this.expectPunctuation(')');
      return inner;
    }

    if (this.isPunctuation('[')) {
      this.advance();
      const elements: Expression[] = [];
      while (!this.atEnd && !this.isPunctuation(']')) {
        elements.push(this.parseExpression());
        if (this.isPunctuation(',')) this.advance();
      }
      this.expectPunctuation(']');
      return { kind: 'array-literal', span: this.spanFrom(start), elements };
    }

    if (this.isPunctuation('{')) {
      this.advance();
      const entries: { key: string; value: Expression; span: SourceSpan }[] = [];
      while (!this.atEnd && !this.isPunctuation('}')) {
        const entryStart = this.current.span;
        const keyToken = this.current;
        let key: string;
        if (keyToken.kind === 'identifier') {
          key = keyToken.text;
          this.advance();
        } else if (keyToken.kind === 'string') {
          key = keyToken.value;
          this.advance();
        } else {
          this.report('E-SYN-01', 'expected an object key');
          this.advance();
          continue;
        }
        if (!this.expectPunctuation(':')) continue;
        const value = this.parseExpression();
        entries.push({ key, value, span: this.spanFrom(entryStart) });
        if (this.isPunctuation(',')) this.advance();
      }
      this.expectPunctuation('}');
      return { kind: 'object-literal', span: this.spanFrom(start), entries };
    }

    if (token.kind === 'identifier') {
      if (COMPREHENSION_FUNCTIONS.has(token.text) && this.looksLikeComprehension()) {
        return this.parseComprehension();
      }
      this.advance();
      return { kind: 'identifier', name: token.text, span: this.spanFrom(start) };
    }

    // `any` is a hard keyword but also a comprehension function (Spec-4.6).
    if (token.kind === 'keyword' && COMPREHENSION_FUNCTIONS.has(token.text) && this.looksLikeComprehension()) {
      return this.parseComprehension();
    }

    this.report('E-SYN-01', `unexpected token '${token.text}' in an expression`);
    this.advance();
    return { kind: 'identifier', name: '', span: this.spanFrom(start) };
  }

  /** A comprehension head is `fn ( ident in`. */
  private looksLikeComprehension(): boolean {
    if (!this.isPunctuation('(', 1)) return false;
    const third = this.peek(2);
    if (third.kind !== 'identifier') return false;
    return this.isKeyword('in', 3);
  }

  private parseComprehension(): Expression {
    const start = this.current.span;
    const name = this.advance().text as
      | 'map'
      | 'filter'
      | 'count'
      | 'sum'
      | 'any'
      | 'all'
      | 'reduce';
    this.advance();

    const binding = this.expectIdentifier('a binding name');
    if (binding === null) {
      return { kind: 'comprehension', function: name, binding: '', source: this.parseExpression(), body: this.parseExpression(), span: this.spanFrom(start) };
    }
    if (!this.expectKeyword('in')) {
      return { kind: 'comprehension', function: name, binding, source: this.parseExpression(), body: this.parseExpression(), span: this.spanFrom(start) };
    }

    const source = this.parseExpression();
    if (!this.expectPunctuation(',')) {
      return { kind: 'comprehension', function: name, binding, source, body: source, span: this.spanFrom(start) };
    }

    let initial: Expression | undefined;
    let body: Expression;
    if (name === 'reduce') {
      initial = this.parseExpression();
      if (!this.expectPunctuation(',')) {
        return { kind: 'comprehension', function: name, binding, source, body: initial, initial, span: this.spanFrom(start) };
      }
      body = this.parseExpression();
    } else {
      body = this.parseExpression();
    }

    this.expectPunctuation(')');

    return {
      kind: 'comprehension',
      function: name,
      binding,
      source,
      body,
      ...(initial ? { initial } : {}),
      span: this.spanFrom(start),
    };
  }

  private parseConditionalExpression(): Expression {
    const start = this.current.span;
    this.advance();
    if (!this.expectPunctuation('(')) {
      return { kind: 'identifier', name: '', span: this.spanFrom(start) };
    }
    const condition = this.parseExpression();
    this.expectPunctuation(')');
    const whenTrue = this.parseExpression();
    if (!this.expectKeyword('else')) {
      return { kind: 'ternary', span: this.spanFrom(start), condition, whenTrue, whenFalse: whenTrue };
    }
    const whenFalse = this.parseExpression();
    return { kind: 'ternary', span: this.spanFrom(start), condition, whenTrue, whenFalse };
  }

  private parseLiteral(): LiteralExpression {
    const start = this.current.span;
    const token = this.current;

    switch (token.kind) {
      case 'string':
        this.advance();
        return {
          kind: 'literal',
          literalKind: 'string',
          raw: token.text,
          value: token.value,
          span: this.spanFrom(start),
        };
      case 'integer':
        this.advance();
        return { kind: 'literal', literalKind: 'integer', raw: token.text, value: null, span: this.spanFrom(start) };
      case 'number':
        this.advance();
        return { kind: 'literal', literalKind: 'number', raw: token.text, value: null, span: this.spanFrom(start) };
      case 'duration':
        this.advance();
        return { kind: 'literal', literalKind: 'duration', raw: token.text, value: token.value, span: this.spanFrom(start) };
      case 'date':
        this.advance();
        return { kind: 'literal', literalKind: 'date', raw: token.text, value: token.value, span: this.spanFrom(start) };
      case 'datetime':
        this.advance();
        return { kind: 'literal', literalKind: 'datetime', raw: token.text, value: token.value, span: this.spanFrom(start) };
      case 'keyword':
        if (token.text === 'true' || token.text === 'false') {
          this.advance();
          return { kind: 'literal', literalKind: 'boolean', raw: token.text, value: null, span: this.spanFrom(start) };
        }
        if (token.text === 'null') {
          this.advance();
          return { kind: 'literal', literalKind: 'null', raw: 'null', value: null, span: this.spanFrom(start) };
        }
        if (token.text === 'inapplicable') {
          this.advance();
          return {
            kind: 'literal',
            literalKind: 'inapplicable',
            raw: 'inapplicable',
            value: null,
            span: this.spanFrom(start),
          };
        }
        break;
      default:
        break;
    }

    this.report('E-SYN-01', 'expected a literal');
    this.advance();
    return { kind: 'literal', literalKind: 'null', raw: 'null', value: null, span: this.spanFrom(start) };
  }
}

/** Parses a token stream into a document. */
export function parse(tokens: readonly Token[], options: ParseOptions = {}): ParseResult {
  const parser = new Parser(tokens, options.file);
  const document = parser.parseDocument();
  return { document, diagnostics: parser.diagnostics };
}
