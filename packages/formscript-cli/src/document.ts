import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Document } from '@formscript/ast';
import type { Diagnostic } from '@formscript/errors';
import { resolveIncludes } from '@formscript/loader';
import { nodeResolver } from '@formscript/loader/node';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';

export type LoadedDocument =
  | { readonly kind: 'ok'; readonly document: Document }
  | { readonly kind: 'unreadable' }
  | {
      readonly kind: 'failed';
      readonly diagnostics: readonly Diagnostic[];
      /** The reason the document could not be used, when it has no diagnostic. */
      readonly note?: string;
    };

/**
 * Reads a document and merges every document it includes (Spec-4.15).
 *
 * The stages are the ones of §2.1, with the resolution of the includes
 * between the parse and the analysis: a document that names a file which
 * cannot be read has not parsed into anything that can be analysed.
 */
export function loadDocument(path: string): LoadedDocument {
  let source: string;
  try {
    source = readFileSync(path, 'utf8');
  } catch {
    return { kind: 'unreadable' };
  }

  const lexed = tokenize(source, { file: path });
  if (lexed.diagnostics.length > 0) return { kind: 'failed', diagnostics: lexed.diagnostics };

  const parsed = parse(lexed.tokens, { file: path });
  if (parsed.diagnostics.length > 0) return { kind: 'failed', diagnostics: parsed.diagnostics };
  if (parsed.document === null) {
    return { kind: 'failed', diagnostics: [], note: `${path} did not parse into a document` };
  }

  const resolved = resolveIncludes(parsed.document, {
    path: resolve(path),
    resolver: nodeResolver,
  });
  if (resolved.diagnostics.length > 0) {
    return { kind: 'failed', diagnostics: resolved.diagnostics };
  }

  return { kind: 'ok', document: resolved.document };
}
