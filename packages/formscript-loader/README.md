# `@formscript/loader`

Include resolution for [§4.15](../FormScript-Language-Specification.md) of the
specification.

A document may name another document and merge it into itself. This package
does that merge: it reads the documents an `include` names, splices their
statements into the form that names them, and reports what it could not do.

The merge is a transformation of the tree, not of the text. Everything
downstream — the scope, the dependency graph, the output projection, the
render intents — reads the tree, so a module that is merged is a module the
engine understands like any other part of the form.

## Usage

```ts
import { resolveIncludes } from '@formscript/loader';
import { nodeResolver } from '@formscript/loader/node';

const { document, diagnostics, files, edges } = resolveIncludes(parsed, {
  path: '/forms/loan.forms',
  resolver: nodeResolver,
});
```

`resolveIncludes` takes a parsed document and returns a new one. The original
is not modified.

## What it does

| Rule | What happens |
|---|---|
| Spec-4.47 | the path is resolved relative to the directory of the document that names it |
| Spec-4.48 | the named file's form **body** is merged; its name, version, namespaces and imports are not |
| Spec-4.49 | an include before the form merges at the start of the body; an include inside the body merges at that point |
| Spec-4.50 | `as alias` merges the statements into a `group` named `alias`, so their paths are `alias.name` |
| Spec-4.51 | only entity blocks and `text` blocks are merged; anything else is `E-BLOCK-01` |
| Spec-4.52 | a document that includes itself, directly or through others, is `E-REF-04` |
| Spec-4.53 | an include inside a block merges the module at the level of that block, so the module's declarations take the path of the scope around them |

The alias is a `group` because that is what an alias has to do: it introduces
a data level, so the module's fields have the paths `alias.name`, and it opens
a scope, so a reference the module makes to one of its own fields still
resolves to that field.

## The edges

`edges` is every include that was resolved: the document that wrote it, the
document it names, the data path of the scope it was written in, and the alias
when it had one. It is what a change-impact tool needs — the path is what says
where the module's declarations land in the form that includes it.

```ts
{ from: '/forms/loan.forms', to: '/forms/address.forms', prefix: ['applicant'], alias: 'addr' }
```

## What it reports

- `E-REF-03` — the target could not be read;
- `E-REF-04` — the documents include each other in a cycle, reported with the
  path of the cycle;
- `E-BLOCK-01` — the included document declares something that may not be
  merged: an `output` block, a `relation`, a `state`, an `action`, a
  `source`. These declare the document rather than a part of it, and merging
  two of them would give one document two output schemas.

The diagnostics of a document that did not parse are the parser's own, and
they stop the merge of that document.

Every statement that came from an included document carries the name of the
file it came from, so a diagnostic inside a module names the module rather
than the form that included it.

## The resolver

The package reads no files itself. A `SourceResolver` says how a path becomes
a canonical path and how a canonical path is read, so the merge can be driven
by a file system, by a test, or by an editor holding its documents in memory.

`@formscript/loader/node` provides one over the file system. The resolver
must give the same file the same canonical path every time, because a cycle
is detected on the canonical path.
