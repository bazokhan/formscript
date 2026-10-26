import type {
  Block,
  BlockStatement,
  Document,
  Expression,
  IncludeStatement,
  SourceSpan,
  Statement,
} from '@formscript/ast';
import { diagnostic, type Diagnostic } from '@formscript/errors';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';

import {
  collectNames,
  collectParameters,
  isParameterValue,
  substituteParameters,
  substituteStatement,
} from './parameters.js';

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
  /** Every include that was resolved, in the order it was resolved. */
  readonly edges: readonly IncludeEdge[];
}

/** One include: the document that names the other, and the other. */
export interface IncludeEdge {
  /** The canonical path of the document that names the other. */
  readonly from: string;
  /** The canonical path of the document that is named. */
  readonly to: string;
  /** The data path of the scope the include was written in (Spec-4.50). */
  readonly prefix: readonly string[];
  /** The alias, when the include had one. */
  readonly alias?: string;
  /** The names the include supplies to the module's parameters (Spec-4.56). */
  readonly arguments?: readonly string[];
}

interface Context {
  readonly resolver: SourceResolver;
  readonly diagnostics: Diagnostic[];
  readonly files: string[];
  readonly edges: IncludeEdge[];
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
 * to Spec-4.53).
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
    edges: [],
    stack: [options.path],
  };
  return {
    document: expandDocument(document, options.path, context, new Map()),
    diagnostics: context.diagnostics,
    files: context.files,
    edges: context.edges,
  };
}

/**
 * Resolves the document's parameters, then expands the includes it writes.
 *
 * The parameters are resolved first (Spec-4.58), so a value supplied to an
 * included document is a literal by the time that document reads it.
 */
function expandDocument(
  document: Document,
  path: string,
  context: Context,
  supplied: ReadonlyMap<string, Expression>,
): Document {
  const { parameters, duplicates } = collectParameters(document.form);

  for (const duplicate of duplicates) {
    context.diagnostics.push(
      diagnostic('E-REF-02', {
        message: `'${duplicate.name}' is declared more than once in the same scope`,
        location: location(duplicate.span, path),
        path: duplicate.name,
      }),
    );
  }

  const names = collectNames(document);
  const values = new Map<string, Expression>();

  for (const parameter of parameters.values()) {
    const suppliedValue = supplied.get(parameter.name);

    if (suppliedValue === undefined) {
      if (parameter.value === undefined) {
        context.diagnostics.push(
          diagnostic('E-REF-06', {
            message: `the parameter '${parameter.name}' has no value`,
            location: location(parameter.span, path),
            path: parameter.name,
          }),
        );
        continue;
      }
      if (!isParameterValue(parameter.value)) {
        context.diagnostics.push(
          diagnostic('E-REF-08', {
            message: `the value of the parameter '${parameter.name}' is not a literal`,
            location: location(parameter.span, path),
            path: parameter.name,
          }),
        );
        continue;
      }
    }

    if (names.has(parameter.name)) {
      context.diagnostics.push(
        diagnostic('E-REF-07', {
          message: `'${parameter.name}' is the name of a parameter and of another declaration`,
          location: location(parameter.span, path),
          path: parameter.name,
        }),
      );
      continue;
    }

    values.set(parameter.name, suppliedValue ?? parameter.value!);
  }

  const leading = document.directives
    .filter((directive) => directive.kind === 'include')
    .map((directive) => substituteStatement(directive, values))
    .filter((directive): directive is IncludeStatement => directive !== null)
    .flatMap((directive) => expandInclude(directive, path, context, []));

  const body = expandBlock(
    { ...document.form.body, statements: substituteParameters(document.form.body.statements, values) },
    path,
    context,
    [],
  );

  return {
    ...document,
    directives: document.directives.filter((directive) => directive.kind === 'import'),
    form: {
      ...document.form,
      body: { ...document.form.body, statements: [...leading, ...body.statements] },
    },
  };
}

/**
 * Expands the includes written inside a block, at any depth.
 *
 * The prefix is the data path of the scope the block sits in. An include
 * merges its module at the level of the statement that names it (Spec-4.50),
 * so the module's own paths keep their names under that prefix.
 */
function expandBlock(
  block: Block,
  path: string,
  context: Context,
  prefix: readonly string[],
): Block {
  return { ...block, statements: expandStatements(block.statements, path, context, prefix) };
}

function expandStatements(
  statements: readonly Statement[],
  path: string,
  context: Context,
  prefix: readonly string[],
): Statement[] {
  const expanded: Statement[] = [];

  for (const statement of statements) {
    if (isInclude(statement)) {
      expanded.push(...expandInclude(statement, path, context, prefix));
      continue;
    }
    if (statement.kind === 'block') {
      expanded.push({
        ...statement,
        body: expandBlock(statement.body, path, context, childPrefix(statement, prefix)),
      });
      continue;
    }
    if (statement.kind === 'action' || statement.kind === 'source') {
      expanded.push({
        ...statement,
        body: expandBlock(statement.body, path, context, [...prefix, statement.name]),
      });
      continue;
    }
    if (statement.kind === 'match') {
      expanded.push({
        ...statement,
        arms: statement.arms.map((arm) => ({
          ...arm,
          body:
            'statements' in arm.body
              ? { ...arm.body, statements: expandStatements(arm.body.statements, path, context, prefix) }
              : arm.body,
        })),
      });
      continue;
    }
    expanded.push(statement);
  }

  return expanded;
}

/**
 * The data path a block's body sits at.
 *
 * A `section` and a `page` introduce no data level (Spec-7.14), so their
 * contents keep the path of the scope around them.
 */
function childPrefix(statement: BlockStatement, prefix: readonly string[]): readonly string[] {
  if (statement.blockKind === 'section' || statement.blockKind === 'page') return prefix;
  if (statement.blockKind === 'state') return [statement.name];
  return [...prefix, statement.name];
}

function expandInclude(
  directive: IncludeStatement,
  from: string,
  context: Context,
  prefix: readonly string[],
): Statement[] {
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

  const { parameters } = collectParameters(parsed.document.form);
  const supplied = new Map<string, Expression>();

  for (const argument of directive.arguments ?? []) {
    if (!parameters.has(argument.name)) {
      context.diagnostics.push(
        diagnostic('E-REF-05', {
          message: `the module declares no parameter named '${argument.name}'`,
          location: location(argument.span, from),
          path: argument.name,
        }),
      );
      continue;
    }
    if (!isParameterValue(argument.value)) {
      context.diagnostics.push(
        diagnostic('E-REF-08', {
          message: `the value of the parameter '${argument.name}' is not a literal`,
          location: location(argument.span, from),
          path: argument.name,
        }),
      );
      continue;
    }
    supplied.set(argument.name, argument.value);
  }

  context.files.push(target);
  context.edges.push({
    from,
    to: target,
    prefix: [...prefix],
    ...(directive.alias !== undefined ? { alias: directive.alias } : {}),
    ...(directive.arguments && directive.arguments.length > 0
      ? { arguments: directive.arguments.map((argument) => argument.name) }
      : {}),
  });
  context.stack.push(target);
  const included = expandDocument(stampFile(parsed.document, target), target, context, supplied);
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
