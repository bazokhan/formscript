# FormScript

A reference implementation of the **FormScript Language Specification 1.0.0**.

FormScript is a declarative language for describing form experiences that
behave identically on any platform. One source file renders on web, mobile and
desktop, and produces the same data, the same validation results, and the same
validation *codes* everywhere.

This repository contains two things:

| What | What it is |
|---|---|
| [`FormScript-Language-Specification.md`](./FormScript-Language-Specification.md) | The normative specification. Self-contained, machine-checkable grammar, and a conformance suite that the implementation in this repository executes. |
| [`packages/`](./packages) | The reference implementation, one package per concern. |

Documentation lives in [`docs/`](./docs):

- [`docs/PLAN.md`](./docs/PLAN.md) — the phased implementation plan
- [`docs/PROGRESS.md`](./docs/PROGRESS.md) — the running build log
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — how the packages fit together

## Quick start

```bash
npm install          # install workspace dependencies
npm run verify:spec  # check the specification is internally consistent
npm run contrast     # check the colour pairs of the site against WCAG AA
npm run typecheck    # type-check every package
npm run tutorial     # check that every example in the tutorial runs
npm run docs         # check that this README describes the repository
npm test             # run every package's tests
npm run verify:all   # all of the above, in sequence
```

## The documentation website

The site in [`site/`](./site) is the documentation website: the guide, the
**tutorial** — a course of seventeen sections that teaches the language from
its first line to its output document — the examples, a reference page for
every package with its complete public API, and every one of the 347 normative
statements of the specification.

```bash
npm run build:site      # build it into site/dist
npm run serve:site      # preview it at http://localhost:4321
```

The site is a static bundle, and the **playground runs the reference
implementation itself**: the lexer, parser, analyser and engine are compiled
from this repository to browser JavaScript and loaded as native ES modules, so
a form typed into the page is lexed, parsed, analysed and executed in the
browser. The build fails if that bundle does not work.

It deploys as a static site — `Dockerfile` and `deploy/nginx.conf` build it
and serve it with nginx, and the canonical URL is
`https://formscript.trugraph.io`.

**It is deployed.** The site runs on a self-hosted platform, on the
the deployment server, behind the Traefik proxy that terminates TLS. The
canonical host is wired to the same container and its certificate is issued by
the proxy's own ACME resolver; the host name resolves once the DNS record
exists.

## The command line

```bash
npm run formscript -- lint examples/demo.forms
npm run formscript -- run examples/demo.forms name=Ada age=36
npm run formscript -- conformance
npm run formscript -- spec-lint
npm run formscript -- errors
npm run formscript -- help
```

`formscript lint` runs the same lexer, parser and analyzer the conformance
suite uses, so a diagnostic you see here is a diagnostic the specification
defines. `formscript run` evaluates a form with the engine of §9 and prints the
output document of §4.33. See
[`packages/formscript-cli/README.md`](./packages/formscript-cli/README.md).

## Composing a form

A form may include other documents, so a part of a form can be written once
and used by every form that needs it. The loan application in
[`examples/composition/`](./examples/composition) is in two shapes — one
document, and a parent with four shared modules — and the measurement says
they are the same form:

```bash
npm run measure:composition
```

[`docs/COMPOSITION.md`](./docs/COMPOSITION.md) holds the numbers and what they
do and do not claim. `formscript impact` is the other half: it compares two
trees and reports what a change to one breaks in the forms that use it, so a
build can fail on it.

```bash
npm run formscript -- impact examples/composition
```

A module may also declare parameters, so that one module serves several uses
with different values: an applicant's address and an employer's address are
the same shape, and they are not the same form.

```forms
form address version = "1.0" {
  param street_label = "Street"

  field street {
    type  = string
    label = street_label
  }
}
```

```forms
include "./address.forms" as applicant with {
  street_label = "Address of applicant"
}
```

The value is substituted when the module is merged, so the composed form holds
no parameter and is a form like any other.
[`docs/PARAMETERS.md`](./docs/PARAMETERS.md) says why.

## Packages

| Package | Specification section | Responsibility |
|---|---|---|
| `@formscript/spec-lint` | §1–§20 | Static consistency checker for the specification itself |
| `@formscript/errors` | §14 | Error catalogue: codes, severities, diagnostic objects |
| `@formscript/ast` | §4 | Abstract syntax tree node definitions |
| `@formscript/lexer` | §3 | Source text → tokens |
| `@formscript/parser` | §4 | Tokens → AST |
| `@formscript/loader` | §4.15, §4.16 | Include resolution: merging one document into another, and the parameters of a module |
| `@formscript/types` | §5 | Type lattice, type references, absence, field state |
| `@formscript/scope` | §3.4, §6.3 | Symbol table and lexical scoping |
| `@formscript/decimal` | §5.6 | Exact decimal128 arithmetic |
| `@formscript/cost` | §6.6 | Static cost model and budgets |
| `@formscript/evaluator` | §6 | Expression evaluation |
| `@formscript/analyzer` | §2.3, §9.4 | Static analysis |
| `@formscript/validation` | §10 | Constraint evaluation and validity derivation |
| `@formscript/engine` | §9 | Transactions, dependency graph, output projection |
| `@formscript/property` | — | Property-based and metamorphic tests of the language (private, test-only) |
| `@formscript/i18n` | §12 | Text catalogue and locale resolution |
| `@formscript/a11y` | §13 | Accessibility metadata |
| `@formscript/render` | §15.2 | Render intents |
| `@formscript/render-dom` | §15.3 | The browser binding of the render intents |
| `@formscript/render-html` | §15.3 | The server-side HTML binding of the render intents |
| `@formscript/render-print` | §15.2 | A paginated PDF from the same intents: the print binding |
| `@formscript/profile` | §5.6 | Profile pinning |
| `@formscript/runtime` | §11 | Sources, actions, offline queue |
| `@formscript/conformance` | §18 | The conformance suite and its runner |
| `@formscript/cli` | — | Command-line entry point |

## Conformance level

**This implementation declares conformance level 4** of §15.1.

| Level | Requires | Status |
|---|---|---|
| 0 | Lexer, parser, semantic analysis, error catalogue | met |
| 1 | Reactive engine, validation, output schema | met |
| 2 | All builtins, i18n, a11y metadata generation | met — all 68 builtins of §6.4 |
| 3 | `source`, `action`, offline queue, pending states | met |
| 4 | Multi-platform conformance to Spec-15.6 | **claimed** — the platforms are `node` and `jvm` |

Level 4 needs two independent runtimes that produce identical field values,
validity states, validation error codes and output documents for a fixed
document and a fixed script of transactions (Spec-15.6). There are two: this
TypeScript implementation, and a Kotlin one in
[`bazokhan/formscript-kotlin`](https://github.com/bazokhan/formscript-kotlin),
pinned to the same revision of the specification and compared against the
corpus this repository publishes.

The declaration lives in [`conformance.json`](./conformance.json) and is
**checked, not asserted**:

```bash
npm run formscript -- level
```

It re-reads §6.4 from the specification, compares the builtin list with the
evaluator's, and reports each level against the evidence in the repository. A
test (`packages/formscript-cli/test/level.test.ts`) fails if the declared level
is not supported, and the level-4 check fails if the corpus it is compared
against does not carry every field value, validity state, error code and output
document, or if the fixtures are not the ones of the declared revision.

The comparison itself is one command, which runs Spec-15.6 against **both**
runtimes and reports one verdict:

```bash
npm run conformance:cross
```

It runs the suite of §18 here, runs the suite of the Kotlin runtime beside
this repository, and checks that the two repositories hold the same pinned
fixtures. Set `FORMSCRIPT_KOTLIN_REPO` if the second runtime is somewhere
else.

## What came before

This repository was a Vite + React visual editor with a Docusaurus site. Both
were removed: they predate the specification, their JSON configuration format
is a different thing from the FormScript language, and keeping them was dead
weight. The git history keeps them — `git log -- legacy/` if you need them.

## Licence

Unpublished; all rights reserved.

## Licence

FormScript is free software under the **GNU Affero General Public License v3.0** ([`LICENSE`](./LICENSE)), Copyright (C) 2026 Mohamed Elbaz ([`NOTICE`](./NOTICE)).

The corpus under [`corpus/forms/`](./corpus/forms) contains forms converted from other people's forms. Those keep their own licences: see [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) and [`LICENSING.md`](./LICENSING.md).

## Contributing

See [`CONTRIBUTING.md`](./CONTRIBUTING.md).
