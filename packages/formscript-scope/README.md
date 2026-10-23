# `@formscript/scope`

The symbol table and lexical scoping of [§6.3](../FormScript-Language-Specification-v2_0_0-r7.md)
and [§6.11](../FormScript-Language-Specification-v2_0_0-r7.md) of the
specification.

Scoping is a property of a *document*, not of a *parse*: the same expression
resolves differently in two blocks. This package therefore builds a scope tree
from a finished AST, and leaves the parser free of scope concerns.

## Usage

```ts
import { buildScopes, resolveReference, scopeChain } from '@formscript/scope';

const { root, declarations, duplicates } = buildScopes(document);

resolveReference(root, ['household', 'members']);   // the declaration, or null
scopeChain(scope);                                   // the scope and its ancestors
```

## What it reports

`buildScopes` returns:

- `root` — the scope of the form body;
- `declarations` — every declaration with its path (`['household', 'members']`),
  its kind, its declared type, and, for a `repeat`, its declared `max`;
- `duplicates` — a name declared twice **in the same scope**. A declaration
  that shadows an outer one is not a duplicate; it is a shadow, and the scope
  chain resolves it.

References under the `$` namespace (`$env`, `$user`, `$form`) are resolved by
the runtime and are never checked statically (§2.4).
