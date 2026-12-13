# FormScript — Implementation Plan

A phased plan for building a reference implementation of the FormScript Language
Specification 1.0.0 (revision r24) as a packages monorepo.

**Status:** the implementation, the conformance suite and the documentation
website are complete and deployed — see [`PROGRESS.md`](./PROGRESS.md) for the
running log. The remaining open items are listed at the end of that log.

---

## 0. Principles

1. **The spec is the contract.** Every implementation decision traces to a section
   number (`Spec-N.N`) or a section (`§N.N`). Where the spec is silent or wrong,
   the spec is fixed first (Phase 0) and the fix is recorded in the spec itself.
2. **Each part gets its own package.** A package boundary is drawn wherever two
   concerns have independent reasons to change, or where one needs to be
   independently testable, publishable, or sandboxable.
3. **No dead weight.** A package earns its place only if it carries a coherent
   contract of its own. A package that is a namespace with one file is merged
   into its natural neighbour.
4. **Verification is a deliverable.** Every package ships with tests; the repo
   ships with scripts the owner can run to check the claim independently.
5. **Honest conformance.** A runtime declares the conformance level (§15.1) it
   actually meets, and the conformance suite (§18) is executed, not asserted.

---

## 1. Phase map

| Phase | Scope | Exit criterion | Status |
|---|---|---|---|
| **P0** | Spec repair → r6 | `npm run verify:spec` reports zero errors | done |
| **P1** | Monorepo scaffold | `npm run typecheck` and `npm test` run green on an empty suite | done |
| **P2** | Foundation: errors, AST, lexer, parser | §18.1 "must parse" rows pass; §18.2 lexical/syntactic rows pass | done |
| **P3** | Types, scope, decimal128, cost | §5 type rules pass; §6.6 cost budgets enforced | done |
| **P4** | Evaluator | §18.3 evaluation-semantics rows pass | done — the rows are executed from Cycle 3 |
| **P5** | Static analyzer | §18.2 semantic rows pass with the exact expected codes | done |
| **P6** | Validation + reactive engine | §18.4 "must compile" rows pass; §17.2 flagship produces one output document | done |
| **P7** | i18n, a11y, render intents, profile, runtime | §11–§15 obligations implemented and tested | done |
| **P8** | Conformance suite + CLI + docs | `npm run verify:all` green; CLI usable end-to-end | done |
| **P9** | Documentation website + deployment | The site builds from the repository and is served under its canonical URL | done — the site is live at `https://formscript.trugraph.io` |

Phases are ordered by dependency, not by size. Each phase ends with a
verification cycle before the next begins.

---

## 2. Package layout

```
packages/
  formscript-errors/       §14  Error catalogue: codes, severities, diagnostic objects
  formscript-ast/          §4  Abstract syntax tree node definitions
  formscript-lexer/        §3  Lexical analysis: source text → tokens
  formscript-parser/       §4  Grammar: tokens → AST
  formscript-loader/       §4.15  Include resolution: merging one document into another
  formscript-types/        §5  Type lattice, type references, coercion, absence, field state
  formscript-scope/        §3.4/§6.3/§6.11  Symbol table and lexical scoping
  formscript-decimal/      §5.6  Exact decimal128 arithmetic (round-half-even)
  formscript-cost/         §6.6  Static cost model and budget enforcement
  formscript-evaluator/    §6   Operators, three-valued logic, absence, builtins, comprehensions
  formscript-analyzer/     §2.3/§9.4/§10.6  Static analysis: refs, types, cycles, satisfiability
  formscript-validation/   §10  Constraint evaluation, severity, validity derivation
  formscript-engine/       §9   Transactions, dependency graph, relations, overrides, output
  formscript-i18n/         §12  Text catalogue, locale resolution, ICU message formatting
  formscript-a11y/         §13  Accessibility metadata generation
  formscript-render/       §15.2  Render-intent emission
  formscript-render-dom/   §15.2/§15.3  The DOM binding of render intents
  formscript-render-html/  §15.2/§15.3  The server-side HTML binding of render intents
  formscript-render-print/ §15.2        A paginated PDF from the same intents
  formscript-profile/      §5.6  Profile pinning: decimal, Unicode, CLDR, cost thresholds
  formscript-runtime/      §11  Source/action execution, offline queue
  formscript-conformance/  §18  Machine-readable conformance suite + runner
  formscript-cli/            Command-line entry point
  formscript-spec-lint/      Static consistency checker for the specification itself
  formscript-property/       Property-based and metamorphic tests of the language
```

Dependency direction is strictly downward: `errors` ← `ast` ← `lexer`/`parser` ←
`types` ← `scope` ← `cost` ← `evaluator` ← `validation` ← `analyzer`/`engine` ←
`runtime`/`cli`, with `render-dom` above `engine` as a host-side concern. No
package imports upward, and no cycles are permitted. The analyzer sits above
`validation` because it asks it for the §10.6.1 decision procedure rather than
carrying a second copy of the rules.

---

## 3. Phase detail

### P0 — Spec repair

* Build `formscript-spec-lint` first: a mechanical checker for duplicate
  statement ids, unresolved `Spec-N.N` and `§N.N` references, statement
  sequence gaps, section ordering, error-code catalogue drift, keyword-list
  disagreement between §3.5 and §20, and grammar-producer reachability from
  `document` (§4's completeness requirement).
* Fix every finding. Known defects going in:
  1. `not` is a reserved word (§20) and has semantics (Spec-20.4) but has no
     grammar production.
  2. §11.7 requires a field's `options` to be able to come from a `source`,
     but the grammar has no way to bind a `source` to a field.
  3. Spec-2.5 and Spec-2.6 make contradictory demands about which errors are
     reported.
  4. `E-VAL-05` cites the wrong statement.
  5. Statement numbering is not dense/ascending in several chapters; §8.10 and
     §8.11 sit between §8.3 and §8.4.
* Re-lint until clean; publish as **r6**.

### P1 — Monorepo scaffold

* npm workspaces root, `tsconfig.base.json` with strict + project references,
  a single Vitest project with workspace aliases.
* The pre-existing Vite/Docusaurus application is removed: it predates the
  specification, and the git history keeps it.

### P2 — Foundation

* `@formscript/errors` — the full §14 catalogue as data, with a factory that
  produces conforming diagnostic objects (Spec-14.1, Spec-14.2, Spec-14.3).
* `@formscript/ast` — discriminated-union node types for every production in §4.
* `@formscript/lexer` — §3: UTF-8, comments, identifiers, keywords, literals,
  punctuation, longest-match. Emits `E-LEX-*` diagnostics with `line:column`.
* `@formscript/parser` — §4: recursive descent with the §4.14 keyword-resolution
  table driving soft-keyword interpretation. Emits `E-SYN-*`.

### P3 — Types, scope, decimal, cost

* `@formscript/types` — the §5.1 lattice, the §5.3 coercion table (four
  permitted conversions, everything else `E-TYPE-01`/`E-TYPE-03`), the §5.2
  three-axis field state, and the §5.5 absence model (`null` vs `inapplicable`).
* `@formscript/scope` — declaration collection, lexical scoping (§6.11),
  `E-REF-01` with edit-distance suggestions (Spec-14.2).
* `@formscript-decimal` — decimal128 with round-half-even to 34 significant
  digits and exponent range −6143…+6144, built on `BigInt` with no dependency.
* `@formscript/cost` — the §6.6 cost table, `MAX_EXPR_COST`, `MAX_DOC_COST`,
  the runtime budget, and `E-COST-01`/`E-COST-02`.

### P4 — Evaluator

* Total, pure evaluation (§6.1): every operation returns a value; the error
  value replaces exceptions.
* Kleene three-valued logic with two absences and the error value (§6.39).
* Absence propagation and dominance (§6.8, §5.17).
* The §6.4 builtin library, the §6.5 comprehension forms, and the §6.46
  RE2-subset regular-expression dialect.

### P5 — Static analyzer

* The §2.3 list, which is normative and exhaustive: all sixteen classes must
  be detected before evaluation.
* Static cycle detection over the §9.2 dependency graph (`E-CYCLE-01`).
* Relation causality proof (§8.12) — one acyclicity check per possible holder.
* Satisfiability analysis, tier A1 (§10.6.1) and tier A2 (§10.6.2), with no
  solver, no search, and no backtracking.
* The two-planes rule (§12.6): a `display` value must not reach a data-plane
  result, and the check is made on the whole expression tree rather than on the
  outermost node, so `len(t("k"))` is caught as well as `t("k")`.

### P6 — Validation + engine

* `@formscript/validation` — all §4.8 constraints, `warn` severity, guarded
  constraints, the `pending` validity state, `$form.valid`, and the
  `strict` form property.
* `@formscript/engine` — the §9.6 transaction, the dependency graph, the
  single-pass fixed point, relations with a held member, overridable derived
  fields with a source, the shadow store, and the §4.10 output projection with
  its null/omitted distinction.

### P7 — Platform surface

* `@formscript/i18n` — the §12.4 fallback chain, ICU `plural`/`select`, and
  CLDR plural categories for languages with three or six forms.
* `@formscript/a11y` — the §13.1 requirement table, the §13.4 error summary
  contract, and `aria-describedby` wiring metadata.
* `@formscript/render` — the §15.2 intent table and the §15.3 renderer
  obligations.
* `@formscript/profile` — `core-2026.1` and the rules for publishing a new one.
* `@formscript/runtime` — §11.2 sources with cache and pending state, §11.1
  actions with typed status, §11.3 the durable offline queue and conflict
  policy.

### P8 — Conformance, CLI, docs

* `@formscript/conformance` — §18.1–§18.5 as machine-readable fixtures plus a
  runner that reports pass/fail per row. The flagship §17.2 document ships as
  a fixture (Spec-18.1).
* `@formscript/cli` — `formscript lint`, `formscript ast`, `formscript run`,
  `formscript conformance`, `formscript spec-lint`, `formscript errors`.
* Documentation per package, plus a top-level architecture document.

### P9 — Documentation website and deployment

* The site is **generated from the repository**: the guide pages are Markdown
  under `site/content`, the package pages are each package's README plus the
  public API extracted from its source, and the specification page lists every
  normative statement. The site cannot drift from the code, because it is built
  from the code.
* The **playground runs the implementation**. The browser bundle is compiled
  from the packages, its cross-package specifiers are rewritten to relative
  paths at build time, and the build fails if a form does not lex, parse,
  analyse and evaluate correctly inside that bundle.
* The deployment is a static image: `Dockerfile` builds the site, nginx serves
  it, and `deploy/nginx.conf` gives clean URLs, gzip and security headers.
* The site is deployed on a self-hosted platform, the deployment server,
  and the canonical host `formscript.trugraph.io` is wired to the same
  container's Traefik router, so the certificate is issued by the proxy's own
  ACME resolver as soon as the domain resolves.

---

## 4. Verification strategy

| Command | Checks |
|---|---|
| `npm run verify:spec` | The specification is internally consistent |
| `npm run contrast` | The colour pairs of the site meet WCAG AA in both themes |
| `npm run typecheck` | Every package **and every test file** type-checks under strict mode |
| `npm run tutorial` | Every example in the tutorial analyses and runs |
| `npm run docs` | The repository's own documents still describe the repository |
| `npm test` | Every package's unit and integration tests pass |
| `npm run conformance` | §18 rows pass against the reference implementation |
| `npm run verify:all` | All of the above, in sequence |

Heavy commands are serialised by design: this development box exhausts memory
when several `tsc`/`eslint`/`vitest` processes run at once, so the root
`vitest.config.ts` caps worker count and no script runs concurrently with
another.

---

## 5. Explicit non-goals

* A transport implementation. The spec describes *what* to call (§11), never
  how.
* A general-purpose layout engine (§1.4).
* Backwards compatibility with the legacy JSON v1 contract. The spec is a
  language; the legacy JSON was a visual editor's storage format. A compiler
  between them is a separate product decision, not part of the spec.

`@formscript/render-dom` is the exception that proves the rule: it is a
*renderer* in the sense of §15.2 — the thing that maps intents to platform
widgets — bound to one platform, the DOM. The specification deliberately does
not define a renderer, so the reference implementation ships exactly one, and
the playground uses it to show that a FormScript document really does become a
form. A visual editor or a design system is still out of scope.
