import type {
  BlockStatement,
  Document,
  IncludeStatement,
  SourceSpan,
  Statement,
} from '@formscript/ast';
import { diagnostic, type Diagnostic } from '@formscript/errors';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';

/** The entity blocks an included document may contribute (Spec-4.51). */
const ENTITY_KINDS = new Set(['field', 'group', 'repeat', 'section', 'choice', 'page']);

/** Reads the documents an `include` names. */
export interface SourceResolver {
  /**
   * The canonical path of the file `target` names, as the document at `from`
   * sees it. The same file must always produce the same canonical path: a
   * cycle is detected on the canonical path, not on the text of the include.
   */
  resolve(from: string, target: string): string;
  /** The source at a canonical path, or undefined when it cannot be read. */
  read(path: string): string | undefined;
}

export interface ResolveOptions {
  /** The canonical path of the document being resolved. */
  readonly path: string;
  readonly resolver: SourceResolver;
}

export interface ResolveResult {
  /** The document with every included document merged into it. */
  readonly document: Document;
  /** Every diagnostic the resolution produced. */
  readonly diagnostics: readonly Diagnostic[];
  /** Every file that was read, the document's own path first. */
  readonly files: readonly string[];
}

interface Context {
  readonly resolver: SourceResolver;
  readonly diagnostics: Diagnostic[];
  readonly files: string[];
  /** The canonical paths of the documents being resolved, outermost first. */
  readonly stack: string[];
}

function location(span: SourceSpan, file: string): { file: string; line: number; column: number } {
  return { file, line: span.start.line, column: span.start.column };
}

function isInclude(statement: Statement): statement is IncludeStatement {
  return statement.kind === 'include';
}

/** Stamps every span of a tree with the file it came from. */
function stampFile<T>(value: T, file: string): T {
  if (Array.isArray(value)) {
    return value.map((entry) => stampFile(entry, file)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const stamped: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(source)) {
      stamped[key] = key === 'span' && isSpan(entry) ? { ...entry, file } : stampFile(entry, file);
    }
    return stamped as unknown as T;
  }
  return value;
}

function isSpan(value: unknown): value is SourceSpan {
  if (value === null || typeof value !== 'object') return false;
  const candidate = value as { start?: unknown; end?: unknown };
  return typeof candidate.start === 'object' && typeof candidate.end === 'object';
}

/** The block form of a statement, for the message of `E-BLOCK-01`. */
function describe(statement: Statement): string {
  if (statement.kind === 'block') return statement.blockKind;
  return statement.kind;
}

/**
 * Merges every included document into the document that names it (Spec-4.47
 * to Spec-4.52).
 *
 * The merge is a transformation of the tree, not of the text: the statements
 * of an included document become statements of the including form, and an
 * alias becomes a `group` around them (Spec-4.50).
 */
export function resolveIncludes(document: Document, options: ResolveOptions): ResolveResult {
  const context: Context = {
    resolver: options.resolver,
    diagnostics: [],
    files: [options.path],
    stack: [options.path],
  };
  return {
    document: expandDocument(document, options.path, context),
    diagnostics: context.diagnostics,
    files: context.files,
  };
}

function expandDocument(document: Document, path: string, context: Context): Document {
  const leading = document.directives
    .filter((directive) => directive.kind === 'include')
    .flatMap((directive) => expandInclude(directive, path, context));

  const rest = document.form.body.statements.flatMap((statement) =>
    isInclude(statement) ? expandInclude(statement, path, context) : [statement],
  );

  return {
    ...document,
    directives: document.directives.filter((directive) => directive.kind === 'import'),
    form: {
      ...document.form,
      body: { ...document.form.body, statements: [...leading, ...rest] },
    },
  };
}

function expandInclude(directive: IncludeStatement, from: string, context: Context): Statement[] {
  const target = context.resolver.resolve(from, directive.path);

  if (context.stack.includes(target)) {
    const cycle = [...context.stack.slice(context.stack.indexOf(target)), target];
    context.diagnostics.push(
      diagnostic('E-REF-04', {
        message: `include cycle: ${cycle.join(' → ')}`,
        location: location(directive.span, from),
        path: cycle.join(' → '),
      }),
    );
    return [];
  }

  const source = context.resolver.read(target);
  if (source === undefined) {
    context.diagnostics.push(
      diagnostic('E-REF-03', {
        message: `include target not found: ${directive.path}`,
        location: location(directive.span, from),
        path: directive.path,
      }),
    );
    return [];
  }

  const lexed = tokenize(source, { file: target });
  if (lexed.diagnostics.length > 0) {
    context.diagnostics.push(...lexed.diagnostics);
    return [];
  }

  const parsed = parse(lexed.tokens, { file: target });
  if (parsed.diagnostics.length > 0) {
    context.diagnostics.push(...parsed.diagnostics);
    return [];
  }
  if (parsed.document === null) {
    context.diagnostics.push(
      diagnostic('E-SYN-01', {
        message: `include target did not parse into a document: ${directive.path}`,
        location: location(directive.span, from),
        path: directive.path,
      }),
    );
    return [];
  }

  context.files.push(target);
  context.stack.push(target);
  const included = expandDocument(stampFile(parsed.document, target), target, context);
  context.stack.pop();

  const ordered: Statement[] = [];
  const entities: Statement[] = [];
  const texts: Statement[] = [];
  for (const statement of included.form.body.statements) {
    if (statement.kind === 'text') {
      ordered.push(statement);
      texts.push(statement);
      continue;
    }
    if (statement.kind === 'block' && ENTITY_KINDS.has(statement.blockKind)) {
      ordered.push(statement);
      entities.push(statement);
      continue;
    }
    context.diagnostics.push(
      diagnostic('E-BLOCK-01', {
        message: `a '${describe(statement)}' block cannot be merged from an included document`,
        location: location(statement.span, target),
      }),
    );
  }

  if (directive.alias === undefined) {
    return ordered;
  }

  const group: BlockStatement = {
    kind: 'block',
    blockKind: 'group',
    name: directive.alias,
    body: { ...included.form.body, statements: entities },
    span: directive.span,
  };
  return [group, ...texts];
}
