# Architecture

How the packages fit together, and why the seams are where they are.

The organising rule is the specification's own pipeline (§2.1): source text →
tokens → AST → semantic model → render intents. Each package owns one stage, or
one cross-cutting concern, and depends only on the stages before it.

```
   source text
        │
        ▼
  ┌───────────┐   ┌──────────┐   ┌───────────┐   ┌────────────┐
  │  lexer    │──▶│  parser  │──▶│ analyzer  │──▶│  engine    │
  │   §3      │   │   §4     │   │  §2.3     │   │    §9       │
  └───────────┘   └──────────┘   └───────────┘   └────────────┘
        │                │              │                 │
        ▼                ▼              ▼                 ▼
   ┌─────────┐     ┌──────────┐   ┌──────────┐    ┌──────────────┐
   │  ast    │     │  scope   │   │  types   │    │  validation  │
   │   §4    │     │  §6.3    │   │   §5     │    │     §10      │
   └─────────┘     └──────────┘   └──────────┘    └──────────────┘
                                                            │
   ┌──────────┐   ┌──────────┐   ┌──────────┐               │
   │  errors  │   │  cost    │   │ decimal  │               │
   │   §14    │   │  §6.6    │   │  §5.6    │               │
   └──────────┘   └──────────┘   └──────────┘               ▼
                                                     ┌──────────────┐
                                                     │    render    │
                                                     │    §15.2     │
                                                     └──────────────┘
```

## The packages

| Package | Section | Depends on | Owns |
|---|---|---|---|
| `spec-lint` | §1–§20 | — | The specification's own consistency checker |
| `errors` | §14 | — | The error catalogue and diagnostic objects |
| `ast` | §4 | — | Node definitions, spans, tree walking |
| `lexer` | §3 | `errors`, `ast` | Source text → tokens |
| `parser` | §4 | `errors`, `ast`, `lexer` | Tokens → AST |
| `loader` | §4.15 | `ast`, `errors`, `lexer`, `parser` | Include resolution: the merge of one document into another |
| `types` | §5 | `ast` | The type lattice, coercion, absence, field state |
| `scope` | §6.3 | `ast`, `types` | The symbol table and lexical scoping |
| `decimal` | §5.6 | — | Exact decimal128 arithmetic |
| `profile` | §5.6 | `errors` | Profile pinning |
| `cost` | §6.6 | `ast`, `profile` | The static cost model and its budgets |
| `evaluator` | §6 | `ast`, `decimal`, `errors`, `types` | Expression evaluation |
| `analyzer` | §2.3, §9.4 | `ast`, `cost`, `errors`, `scope`, `types`, `validation` | The static-error commitment |
| `validation` | §10 | `ast`, `decimal`, `errors`, `evaluator`, `types` | Constraint evaluation, validity derivation |
| `engine` | §9 | `ast`, `decimal`, `errors`, `evaluator`, `scope`, `types`, `validation` | Transactions, the dependency graph, output projection |
| `property` | — | `analyzer`, `ast`, `decimal`, `engine`, `errors`, `evaluator`, `lexer`, `parser`, `types` | Property-based and metamorphic tests of the language (private, test-only) |
| `i18n` | §12 | — | Text catalogue, ICU parsing, CLDR plural rules |
| `a11y` | §13 | `ast`, `types` | Accessibility metadata and the error summary |
| `render` | §15.2 | `ast`, `types` | Render intents |
| `render-dom` | §15.3 | `a11y`, `ast`, `engine`, `render`, `validation` | The browser binding of the render intents |
| `render-html` | §15.3 | `a11y`, `ast`, `engine`, `render`, `validation` | The server-side HTML binding of the render intents |
| `render-print` | §15.2 | `a11y`, `ast`, `engine`, `render`, `render-html` | A paginated PDF from the same intents: one column, Helvetica, A4, no clock |
| `runtime` | §11 | `ast`, `decimal`, `errors`, `evaluator`, `types` | Sources, actions, the offline queue |
| `conformance` | §18 | `analyzer`, `ast`, `decimal`, `engine`, `errors`, `evaluator`, `lexer`, `loader`, `parser`, `types` | The conformance suite and its runner |
| `cli` | — | `a11y`, `analyzer`, `ast`, `conformance`, `engine`, `errors`, `evaluator`, `i18n`, `lexer`, `loader`, `parser`, `runtime`, `spec-lint`, `types`, `validation` | Command-line entry point |

Packages marked "—" have no workspace dependency. They are the leaves of the
graph and can be read in isolation. The table is the `dependencies` field of
each package's `package.json`, and `scripts/check-docs.ts` reads the table and
compares it with that field, so it cannot drift from the build.

## Why these seams

**`ast` depends on nothing.** The node definitions are the contract between
every other package. If the AST moved, the lexer, parser, scope builder,
analyzer and engine would all move with it, so it is kept free of even a
dependency on the error catalogue.

**`errors` depends on nothing, and is generated.** The catalogue in
`packages/formscript-errors/src/catalogue.generated.ts` is produced by
`scripts/generate-catalogue.ts` *from the specification's own §14 table*. A test
asserts that the generated file matches the current specification, so the two
cannot drift apart silently.

**`lexer` and `parser` are separate.** The lexer owns the token contract —
keywords, punctuation, literals — and the parser owns the grammar. The parser
takes `Token[]`, never source text, so it never has to re-derive a lexical
rule. This is also what makes the grammar table in §4 mechanically checkable:
`spec-lint` parses the same EBNF the parser implements.

**`scope` is separate from `parser`.** Scoping is a property of a *document*,
not of a *parse*: the same expression is resolved differently in two blocks.
Building the scope tree from a finished AST keeps the parser free of scope
concerns, and lets the analyzer reuse the tree it needs for reference
resolution.

**`types` sits under `scope`.** The scope builder needs to know a declaration's
*type* to answer `resolveReference` completely, and the type lattice is what
turns a `TypeRef` in the source into a `TypeDescriptor`.

**`decimal` depends on nothing.** It is the only place in the repository where
arithmetic happens, and it is deliberately standalone: the guarantee that
`0.1 + 0.2 == 0.3` is true is a guarantee about this package, not about the
evaluator that uses it.

**`analyzer` asks `validation` for §10.6.1.** The decision procedure that decides whether a field has a satisfiable value lives in `validation` and nowhere else, so the analyzer depends on it rather than carrying its own copy: a rule fixed there is fixed on the surface an author sees, and there is one place a rule can be wrong. `analyzer` and `evaluator` are otherwise siblings. They share `types` and `scope` but
not each other. The evaluator answers "what is this expression's value"; the
analyser answers "can this document ever be compiled". The analyser's tier A1
satisfiability analysis (§10.6.1) works on the AST and the type lattice and
never evaluates an expression, which is what keeps it free of the evaluator's
absence semantics.

**`cost` is separate from the evaluator.** The static cost model (§6.6) is a
compile-time property: it needs the *declared* maximum size of an iterated
collection, which is a property of the document, not of the current state. It
therefore depends on the AST and not on the evaluator.

## Data flow

A document is processed once, in one direction:

1. `tokenize(source)` → tokens plus lexical diagnostics.
2. `parse(tokens)` → AST plus syntactic diagnostics.
3. `analyze(document)` → semantic, static-type and constraint diagnostics.
4. The engine evaluates expressions and projects the output document.

Diagnostics from all four stages are merged and filtered by
`applyDiagnosticOrder`, which implements Spec-2.5: every error of the earliest
non-empty stage is reported, and every error of a later stage is suppressed
until the earlier one is resolved.

## Conventions

- **Relative imports carry the `.js` extension.** The packages are ESM with
  `NodeNext` resolution, so `./parser.js` is the specifier that resolves.
- **Type-only imports use `import type`.** `verbatimModuleSyntax` is on.
- **No external dependencies** in the core packages. `decimal`, `i18n` and
  `a11y` are dependency-free by design; a platform's ICU and CLDR data are read
  through the host, not bundled.
- **Comments are one line at most**, and only where the code is not
  self-evident. The specification carries the reasoning; the code carries the
  behaviour.
- **Every behaviour traces to a section.** A function that cannot be justified
  by a numbered statement does not belong here.

## Build and verification

```
npm run verify:spec   # the specification is internally consistent
npm run contrast      # the colour pairs of the site against WCAG AA
npm run typecheck     # tsc -b over every package, then the test tree
npm run tutorial      # every example in the tutorial analyses and runs
npm run docs          # the repository's documents describe the repository
npm test              # every package's tests
npm run verify:all    # all of them, in sequence
npm run conformance   # the §18 suite on its own
npm run formscript    # the command line
```

`tsc -b` covers `src/`; `tsconfig.test.json` covers `test/`. Both run in
`npm run typecheck`, because a gate that silently skips a third of the
TypeScript in the repository is not a gate.

`npm run formscript -- <command>` is the owner's entry point to the whole
toolchain: `lint` diagnoses a document, `ast` prints it, `run` evaluates it,
`conformance` and `spec-lint` check the specification, `errors` lists the
catalogue, and `level` declares the implementation's conformance level of §15.1.
The CLI is a thin shell — it formats, the packages decide — so a diagnostic it
prints is one the specification defines.

## The website

The documentation site is not a hand-written set of pages. It is generated
from the repository:

| Page | Generated from |
|---|---|
| the guide | the Markdown in `site/content` |
| the tutorial | the Markdown in `site/content/tutorial`, one file per section |
| a package's reference page | that package's README, plus the exported symbols extracted from its `src/` |
| the packages index | every `packages/*/package.json` |
| the specification | every normative statement of the specification file |
| the examples | every `site/examples/*.forms` document |

The playground is the implementation. The packages are compiled to browser
JavaScript, their cross-package specifiers are rewritten to relative paths
because a browser has no package manager, and the page loads them as native ES
modules. A form typed into the page is lexed, parsed, analysed and executed by
the same code the conformance suite runs.

Two gates stand between the repository and the published site:
`scripts/check-browser-bundle.ts` runs a form through the built bundle, and
`scripts/check-site-coverage.ts` proves that every package, every exported
symbol, every example and every normative statement is actually on a page.
Both run inside `npm run build:site`, so the site cannot be built with a hole
in it.

A third gate stands in front of the *tutorial*, because a tutorial that shows
code which does not compile is worse than no tutorial:
`scripts/check-tutorial.ts` reads every example out of the course and puts it
through the same lexer, parser and analyser the conformance suite uses. A
complete document must analyse without an error and must run; a fragment must
parse in the context of a form; and an example that is deliberately broken must
produce exactly the code it says it produces. The output documents the pages
show are checked too: a `json` block is compared with the output of the nearest
complete document before it, given the answers the prose in between names.

Two more gates stand in front of the merge. `scripts/check-contrast.ts` reads
the theme tokens and the rules that paint the site, and checks the colour
pairs the design depends on against WCAG AA in both themes — it runs inside
`npm run verify:all`, in a second, and it needs no browser.
`scripts/check-a11y.ts` then measures the built pages with axe-core, over the
DevTools Protocol, in the light and the dark theme: the contrast failures
differ per theme, so one theme is not evidence. The first gate names the pairs
it checks; the second catches the pair nobody named.

The image is `Dockerfile` (node builds the site, nginx serves it) and
`deploy/nginx.conf` (clean URLs, gzip, security headers). The site runs on
A self-hosted platform — the deployment server — and the canonical host
`formscript.trugraph.io` is served by the same container through the server's
Traefik proxy, which terminates TLS.

## The conformance level

Spec-15.1 requires an implementation to declare its level and forbids claiming
one it does not meet. The declaration is `conformance.json` at the repository
root:

```json
{ "declaredLevel": 4, "platforms": ["node", "jvm"] }
```

It is **checked, not asserted**. `formscript level` re-reads §6.4 from the
specification, compares the builtin list with the evaluator's, and reports
each level of §15.1 against what the repository actually contains; a test
fails if the declared level is not supported. Level 4 is claimed, because
Spec-15.6 needs two independent runtimes and there are two: this one and the
Kotlin runtime in `bazokhan/formscript-kotlin`, pinned to the same revision of
the specification. The level-4 check verifies the evidence rather than the
count — that every document of the corpus carries its field values, its
validity states, its error codes and its output documents, and that the
fixtures are the ones of the declared revision.

The machine this was built on exhausts its memory if several Node toolchains
run at once, so the test runner is capped at two workers and the gates are run
one at a time.
