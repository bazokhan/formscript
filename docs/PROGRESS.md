# FormScript — Implementation Progress


**Published specification: 1.1.0** (revision r28). The specification's own
revision history records every change to its normative text; the rows below are
the build log of the work that made it.

Running log of the build. The plan is in [`PLAN.md`](./PLAN.md); the
specification being implemented is
[`FormScript-Language-Specification.md`](../FormScript-Language-Specification.md).

---

## Cycle 1 — Spec repair and monorepo scaffold

**Status:** complete.

### What was done

**Phase 0 — the specification was repaired before any code was written.**

A statement-level checker (`@formscript/spec-lint`) was built first and used
as the instrument. It parses the specification into sections, numbered
statements, error codes, grammar productions and keyword lists, then checks:

| Rule | Checks |
|---|---|
| `duplicate-statement` | a `Spec-N.N` defined twice |
| `unresolved-statement-reference` | a `Spec-N.N` cited but never defined |
| `statement-sequence` | statement numbers not dense and ascending within a chapter |
| `unresolved-section-reference` | a `§N.N` cited but never defined |
| `section-order` | subsection headings not ascending within a chapter |
| `duplicate-error-code` / `unresolved-error-code` | §14 catalogue drift |
| `unused-error-code` | a catalogue entry never cited in the prose (informational) |
| `keyword-list-mismatch` | §3.5 and §20 disagreeing on hard/soft keywords |
| `soft-keyword-unresolved` | a soft keyword with no row in the §4.14 resolution table |
| `grammar-unreachable-production` | a production not reachable from `document` (§4's completeness requirement) |
| `grammar-unknown-nonterminal` | a production referencing an undefined non-terminal |

The checker found **67 errors and 58 warnings** in r5. Every one was a real
defect. The most significant:

1. **`not` had no grammar production.** It was a reserved word (Spec-20.1) with
   defined three-valued semantics, but `not x` did not parse. The `unary`
   production and the §6.2 operator table were both corrected.
2. **The `match` construct had no syntax.** `match_arm` and `pattern` were
   unreachable from `document`: `match_stmt` was `::= "match" expression block`,
   so the arm structure was undefined. `match_stmt` now carries its own arm
   list.
3. **The string-literal grammar was not ISO EBNF.** `string_literal` used
   `'"'` — a single-quote-delimited terminal — which is not a valid terminal
   form, and `escape` omitted `\\`, contradicting the literal table in §3.6.
   Both were rewritten with `"\""` / `"\\"`, and the escape set was aligned.
4. **A field could not bind its `options` to a `source`.** §11.7 required a
   field's options to be able to come from a remote source, but the grammar
   had no way to say so. `optionsFrom` was added as a field property with its
   semantics in §4.7, a new code `E-CONFLICT-06`, and §4.14 rows for
   `optionsFrom`, `form` and `matches`.
5. **Spec-2.5 and Spec-2.6 contradicted each other** about which errors are
   reported. Both were rewritten: report every error of the earliest non-empty
   stage, suppress later stages, never suppress an error of that stage.
6. **`E-VAL-05` cited the wrong statement** (Spec-5.22, which is about
   decimal128; the statement is Spec-5.37).
7. **§8.10 and §8.11 sat between §8.3 and §8.4.** They were moved after §8.9.
8. **Statement numbering had gaps and out-of-order runs.** All 305 statements
   were reassigned densely per chapter, every cross-reference rewritten
   mechanically, and the rule itself stated (Spec-1.1).

The result is **draft r6**, which lints at **0 errors, 0 warnings** (21
informational notes about catalogue entries the prose does not cite — normal
for a normative catalogue).

Two claims in r6 are obligations on the implementation, and are tracked here
until they are true:

- §18's note now says the suite **is** executed against the reference
  implementation. This must be true before delivery (Phase 8).
- The specification's "Status of this document" paragraph now points at the
  revision history and the checker.

**Phase 1 — the repository became a packages monorepo.**

- npm workspaces root with `packages/*`; the previous Vite/Docusaurus
  application was moved aside and is now removed (it predates the
  specification, and the git history keeps it).
- Strict TypeScript base config: `NodeNext` resolution, project references,
  `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `isolatedModules`.
- A single Vitest project with workspace aliases and a capped worker count
  (this box exhausts memory when several Node toolchains run at once).
- Root scripts: `verify:spec`, `typecheck`, `test`, `conformance`, `verify:all`.

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 21 notes |
| Unit tests | `npx vitest run` | 23 passed / 23 |
| Dependency install | `npm install` | 212 packages, exit 0 |

### Notes for the next cycle

- The `tsx` runner is used for scripts so that verification never depends on a
  prior build. `tsc -b` remains the type-check gate.
- The spec-lint package found three defects in *itself* during Cycle 1 (a
  greedy terminal stripper, a definition regex that missed `(G4)`-style
  qualifiers, and an over-strict keyword check). The tool is only as good as
  its own tests, which is why it has them.

---

## Cycle 2 — The data plane, the static analyser, and an executed suite

**Status:** complete for the phases listed; P6–P8 remain.

### What was done

**Phase 2 — the specification advanced from r6 to r7.**

Every change was found by *implementing* the text and observing that the text
could not be satisfied or could not be checked. The revision history carries
**16 rows**. The substantive ones:

1. **The `inapplicable` literal had no grammar.** `inapplicable` is a hard
   keyword and a literal kind (§3.6), but no production could produce it, so no
   document could contain the value the rest of the specification requires.
   `inapplicable_literal` was added to §4.5 and to the `literal` production.
2. **The duration grammar was wrong.** The old EBNF admitted only
   `P<d>D`, `P<d>Y<d>M<d>D` and `PT<d>H<d>M<d>S`, so `P1Y`, `PT30M` and
   `P2Y3M` — all of which §3.6 and §18.1 exhibit — were ungrammatical. It was
   rewritten over new `iso_date` and `iso_time` productions, and the component
   order (`Y M W D` / `H M S`) and the non-empty requirement were stated.
3. **The decimal128 range was ambiguous.** "Exponent range −6143…+6144" does
   not say whether it is the range of the exponent of the *leading digit* or of
   the quantum. It is now named an **adjusted exponent**, subnormal results are
   excluded, and underflow yields the error value.
4. **"Canonical decimal form" was required but never defined.** §4.10 and
   §8.11 both demanded it. A normative definition was added (positional for
   adjusted exponent −6…+20, scientific otherwise, no trailing fractional
   zeros, `0` for zero), pinned for output documents, snapshots and `toString`.
5. **Goal G11 and `E-TYPE-08` had no normative definition anywhere.** The
   fifteen prose citations of "Spec-12.6" all named a statement about CLDR
   plural rules. A new **§12.6 "The two planes"** now defines the data plane
   and the presentation plane, and those fifteen citations were repointed to it.
6. **The diagnostic order left one catalogue class in no stage.** The catalogue
   defines seven classes; the stage order named four. Spec-2.5 now derives a
   diagnostic's stage from its catalogue class and names the constraint stage,
   so the report order of a document with both a type error and a constraint
   error is defined.
7. **`E-TYPE-01`, `E-TYPE-02` and `E-TYPE-03` were interchangeable.** The
   coercion rule named only `E-TYPE-01`, while the catalogue defined three
   distinct codes, so two of them had no normative trigger. Spec-5.17 now
   assigns each to a distinct situation, and §18.2 was corrected to agree.
8. **"Not exactly representable" did not say in which domain.** A 34-digit
   integer literal is exact in decimal128 but not in the `integer` domain, so
   `E-LEX-06` could not be decided. Spec-5.30 now states that an `int_literal`
   has type `integer` and is checked against the signed 64-bit domain, that a
   `dec_literal` has type `number` and is checked against the decimal128
   domain, and that a literal outside the domain of its own kind is
   `E-LEX-06`.

**Phase 3 — the data plane moved from JS doubles to decimal128.**

The evaluator previously used IEEE-754 binary doubles, so `0.1 + 0.2` was not
`0.3` and a large product lost digits. `@formscript/decimal` now implements
decimal128 with 34 significant digits and correctly-rounded round-half-even
arithmetic, and the evaluator's data plane is built on it. The package gained
`fromParts`, `floor`, `ceil`, `truncate`, `round(places, mode)`, `modTrunc` and
`pow`. The evaluator's own suite grew to 71 tests, and every one of them passes.

**Phase 4 — `@formscript/analyzer`: the static analyser of §2.3.**

A new package implements the sixteen static errors §2.3 commits to:
references (`E-REF-01`/`02`), properties (`E-PROP-01`/`02`/`07`), conflicts
(`E-CONFLICT-01`…`06`), types (`E-TYPE-01`/`02`/`03`/`05`/`06`/`07`/`08`),
cycles (`E-CYCLE-01`), relations (`E-REL-01`/`03`), output (`E-OUT-01`),
profiles (`E-PROF-01`), bounds (`E-BOUND-01`…`05`), satisfiability
(`E-SAT-01`), cost (`E-COST-01`) and the warnings `W-BUILTIN-01`, `W-TEXT-01`,
`W-VAL-01`, `W-SYN-08`. It also implements the **two-planes rule** over a
whole expression tree — `len(t("k"))` is caught as well as `t("k")` — and
exposes `applyDiagnosticOrder()` and `stageOf()` so that the report order is
the specification's order rather than the checker's.

**Phase 5 — `@formscript/profile` and the single source of truth.**

The `core-2026.1` profile (cost thresholds, Unicode 16.0, CLDR 46, the
decimal128 shape, the diagnostic order) now lives in one package.
`@formscript/cost` derives its budget from it, so a threshold can no longer be
changed in two places and disagree.

**Phase 6 — `@formscript/conformance`: the suite that reads its own fixtures.**

The suite does not copy §18; it **extracts** §18.1, §18.2 and §18.4 from the
specification at run time. A fixture cannot drift from the specification
because it is the specification. §18.2's expression fragments are wrapped as
`form a version = "1.0" { field x { type = any, value = … } }`, which is what
§18.2 itself specifies.

**Phase 7 — two defects in the reference implementation itself.**

- `@formscript/scope` compared a declaration against the *root* scope when
  checking for duplicates, so a nested duplicate was missed. `DuplicateDeclaration`
  now carries the path at which the duplicate was found.
- `npm run typecheck` was **silently skipping every test file**: the script ran
  `tsc -b`, whose `tsconfig.build.json` excludes `test/`. A separate
  `tsconfig.test.json` was added. Turning the gate on immediately exposed
  **seven real type errors** in five test files (a `kind` property that the AST
  does not have on `Block`, a `Document | null` returned as `Document`, and a
  `readonly Statement[]` returned as `Statement[]`). All seven are fixed.
  The gate has never been green until now.

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 20 notes |
| Build + source typecheck | `npx tsc -b` | exit 0 |
| Test typecheck | `npx tsc -p tsconfig.test.json` | exit 0 (7 errors found and fixed) |
| Unit tests | `npx vitest run` | 451 passed / 14 files |
| Conformance suite | `npx tsx packages/formscript-conformance/src/cli.ts` | 74 passed, 0 failed (§18.1 46, §18.2 24, §18.4 4) |
| Decimal precision | `npx tsx scripts/check-decimal-precision.ts` | 5/5 checks passed |

All 20 remaining spec-lint notes are `unused-error-code` — catalogue entries
that the prose does not cite. The catalogue is normative in itself, so an
uncited code is not a defect.

### Open obligations carried into Cycle 3

- §18.3 (evaluation semantics) and §18.5 (the §17.2 flagship document) are
  **not yet executed** by the conformance runner. §18's note claims the suite
  *is* executed against the reference implementation; that claim is true for
  §18.1, §18.2 and §18.4 only, and must be made true for the rest.
- `@formscript/validation` (§10) and `@formscript/engine` (§9) are empty
  scaffolds.
- `@formscript/render` (§15.2) and `@formscript/runtime` (§11) are empty
  scaffolds.
- `@formscript/cli` is an empty scaffold, though `npm run formscript` already
  points at it.
- The §18.2 runner checks that the expected code is *among* the reported codes.
  A stricter reading — that the row yields exactly one code — is not yet
  enforced.

---

## Cycle 3 — The remaining packages, an executed suite, and a command line

**Status:** complete. Every package in the phase map now has sources, and the
conformance suite is executed end to end.

### What was done

**Phase 6 — validation and the reactive engine.**

`@formscript/validation` (§10) implements every constraint of §4.8, the
severity rules, the guarded and deferred constraints, the `pending` validity
state, and the two-tier satisfiability analysis of §10.6. `@formscript/engine`
(§9) owns the transaction: the eight steps of Spec-9.6 run literally and in
order, over a dependency graph whose node ids are stable and readable
(`value:<path>`, `derived:<path>:<property>`, `collection:<path>`,
`relation:<name>:<path>`, `form:valid`). 105 tests.

**Phase 7 — the platform surface.**

`@formscript/render` (§15.2, §15.3) emits render intents and checks the
renderer obligations. `@formscript/runtime` (§11) implements sources with their
cache and pending state, actions with their typed status, and the durable
offline queue with its three conflict policies. 116 tests.

**Phase 8 — the conformance suite, executed in full.**

§18 was the specification's own claim that the suite *is* executed rather than
asserted, and until this cycle only three of its five sections were. The
runner now executes all five:

| Section | What it executes | Rows |
|---|---|---|
| §18.1 | Documents that must parse | 46 |
| §18.2 | Documents that must be rejected, with the expected code | 24 |
| §18.3 | Evaluation semantics — the expression, its value **and** its static type | 26 |
| §18.4 | Documents that must compile | 4 |
| §18.5 | The §17.2 flagship document, end to end | 1 |

§18.3 is the subtle one. Its rows distinguish `1 + 1` → `2` from `1 + 1.0` →
`2.0` by **result type**, not by value: the runner compares the value with
`strictEquals` and the static type with the analyzer's `inferType`. §18.5
drives the flagship through the engine and asserts the whole output document —
including the keys that must be **absent**, because those entities are
inapplicable (Spec-4.35).

**Phase 8 — the command line.**

`@formscript/cli` is no longer a scaffold. `formscript lint`, `ast`, `run`,
`conformance`, `spec-lint` and `errors` are the same operations the packages
already performed, given a command line and an exit code. The CLI never
re-implements a rule: `lint` runs the lexer, the parser and the analyzer the
conformance suite uses, so a diagnostic the user sees is a diagnostic the
specification defines. `runCli(argv, io)` takes its output sink as an argument
and never touches `process`, so it is testable; 20 tests.

**The specification was repaired again — nine more rows, 18 to 26.**

Each row was found by building the implementation and observing that the text
could not be satisfied or could not be checked.

| Row | Defect |
|---|---|
| 18 | §10.4: `$form.valid` was undetermined, because Spec-10.14 adjusts the judgement of Spec-10.13 and Spec-10.15 forbids `strict` from changing any data-plane result |
| 19 | §4.6: the infix `matches` operator had no grammar production, although §4.3, §18.3 and Spec-6.39 all use it |
| 20 | §17.2: the `rate_card` source read `loan.term`, and `loan` is a `page` — which introduces neither a scope nor a data level (Spec-7.14) |
| 21 | §17.2: the `output` block declared `employment` as a `string` while the field is an `enum`, which Spec-4.34 forbids |
| 22 | §5.6: the canonical decimal form was defined for a `number` only, so an `integer` had **no** defined text on the wire; and rule 2 said "the digits of *d*" without saying how the trailing zeros *d* dropped come back, so `100` could not be derived from *d* = `1` |
| 23 | §4.10: the output rule spoke only of a `number`, so the engine's JSON-string form for an `integer` was a runtime choice rather than a specified one |
| 24 | §7.4: Spec-7.13 said a `choice` *is* a field whose type is `enum`, while §8.1 made `type` required and also listed `options` and `optionsFrom` — so a `choice` could declare a `string` type, and the two ways of stating a choice set overlapped without a rule |
| 25 | §11.3: Spec-11.10 said an action "MUST declare" a conflict policy and then gave `retry` as the default — so a document that declared nothing both satisfied and violated the rule, and the default was the one that re-sends a payment instruction |
| 26 | §11.3: an unreachable `source` had no specified outcome at all, and a failed source was indistinguishable from a source that yielded nothing |

Row 24 resolves the conflict by making the `choice` the one place a closed
option set is written: its `type` MUST be an `enum`, and `options` and
`optionsFrom` on a `choice` are now `E-PROP-02`. A form that needs a remote
option set declares a `field` with `optionsFrom`, which §4.26–§4.28 already
govern. Row 25 makes the default `skip` — safe, because a replayed request that
carries a payment instruction would send it twice.

**The implementation followed the specification, not the other way round.**

- `@formscript/scope`, `@formscript/analyzer` and `@formscript/engine` now
  implement Spec-7.14's transparency: a `section` and a `page` introduce
  neither a scope nor a data level, so a field inside `section address` is
  addressed as `address`.
- The parser accepts `any` and `all` as comprehension functions, and the infix
  `matches` operator.
- The analyzer resolves a member of a comprehension binding (`item.balance`),
  accepts a `repeat` as an output path, and no longer fires `E-TYPE-08` on a
  ternary branch — a branch is an alternative, not an operand, so a `display`
  value there is the expression's own result and may be a `custom` constraint's
  message (Spec-12.9).
- The engine's `initialRuntime().value` is the `UNKNOWN` sentinel rather than
  JavaScript `null`, which had been leaking into arithmetic.
- `@formscript/runtime` now defaults a conflict policy to `skip` (row 25) and
  records whether the policy was declared.

**The implementation declares its conformance level (Spec-15.1).**

Spec-15.1 says an implementation MUST declare its level and MUST NOT claim one
whose requirements it does not meet. The declaration is `conformance.json` at
the repository root, and it is **checked, not asserted**: `formscript level`
re-reads §6.4 from the specification, compares its builtin list with the
evaluator's, and reports each level of §15.1 against what the repository
actually contains. A test fails if the declared level is not supported.

| Level | Requires | Status |
|---|---|---|
| 0 | Lexer, parser, semantic analysis, error catalogue | met |
| 1 | Reactive engine, validation, output schema | met |
| 2 | All builtins, i18n, a11y metadata generation | met — all 67 builtins of §6.4 |
| 3 | `source`, `action`, offline queue, pending states | met |
| 4 | Multi-platform conformance to §15.4 | **not claimed** — one runtime |

Level 4 needs two independent runtimes that produce identical results for a
fixed document and transaction script (Spec-15.6). There is one here, so the
level is not claimed.

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 19 notes |
| Build + source typecheck | `npx tsc -b` | exit 0 |
| Test typecheck | `npx tsc -p tsconfig.test.json` | exit 0 |
| Unit tests | `npx vitest run` | 718 passed / 20 files |
| Conformance suite | `npx tsx packages/formscript-conformance/src/cli.ts` | 101 passed, 0 failed (§18.1 46, §18.2 24, §18.3 26, §18.4 4, §18.5 1) |
| Decimal precision | `npx tsx scripts/check-decimal-precision.ts` | 5/5 checks passed |
| Conformance level | `npm run formscript -- level` | level 3 declared, levels 0–3 met, level 4 not claimed |

The 19 remaining spec-lint notes are all `unused-error-code`. One fewer than in
Cycle 2, because Spec-11.11 now cites `E-IO-01` in the prose.

### What the owner can run

```bash
npm run verify:spec                              # the specification is self-consistent
npm run verify:all                               # spec + typecheck + every test
npm run formscript -- lint examples/demo.forms   # diagnose a document
npm run formscript -- run examples/demo.forms name=Ada age=36
npm run formscript -- conformance                # the §18 suite
npm run formscript -- spec-lint                  # the specification lint
npm run formscript -- errors                     # the §14 catalogue
npm run formscript -- level                      # the conformance level of §15.1
```

`examples/demo.forms` lints with 0 errors and 0 warnings, and its output
document is `{"name":"Ada","age":"36","greeting":"Hello, Ada"}` — the numbers
are JSON strings holding their canonical decimal text, because the engine
returns a value tree rather than JSON text and a JSON number cannot carry a
canonical decimal (Spec-4.36, rows 22 and 23).

### Open obligations carried into Cycle 4

- The §18.2 runner checks that the expected code is *among* the reported codes.
  A stricter reading — that the row yields exactly one code — is not enforced.
- `action` blocks are not executed by the engine; their `when` guards are
  ordinary expressions, and their remote effects belong to §11.
- `source` fetching is not performed by the engine, so a field that reads one
  sees `null`. The runtime implements the fetching; the engine does not call it.
- `optionsFrom` and computed option labels are modelled in the dependency
  graph, but the option *set* is not materialised.
- `state` blocks are parsed but are not exposed to expressions.
- The `run` command applies input assignments only: it does not mutate a
  repeat, drive an `action`, or fetch a `source`.

---

## Cycle 4 — The documentation website

**Status:** complete. The site is built, verified in a browser, and deployable.

### What was done

**A documentation website, built from the repository.** `site/` holds the
source: `site/content/*.md` for the guide, `site/examples/*.forms` for the
gallery, and `site/static/` for the stylesheet and the playground. The
build (`scripts/build-site.ts`) renders the Markdown with `marked`, highlights
the code with `highlight.js` — including a custom `forms` dialect — and writes
28 pages into `site/dist`.

**Every package and every feature is documented, by construction.** The
package pages are generated from each package's own README, with its
specification sections, its dependencies and its **complete public API** — the
exported symbols are extracted from the sources at build time, so the
reference cannot drift from the code. The specification page is generated from
the specification itself: all 312 normative statements, chapter by chapter,
with the text that binds an implementation.

**The playground runs the reference implementation.** The seventeen
browser-safe packages — every package that does not touch the filesystem — are
compiled to JavaScript and loaded in the page as native ES modules. A form
typed into the playground is lexed, parsed, analysed and executed by the same
code the conformance suite runs. The output document it prints is byte for
byte what the command line prints.

The cross-package specifiers are rewritten to relative paths at build time
rather than resolved with an import map: import maps are not available in
every browser, and a relative path is.

**The build fails if the bundle does not work.** `scripts/check-browser-bundle.ts`
loads the built bundle and runs a form through it — lex, parse, analyse,
evaluate — before the site is written. It is a gate, not a smoke test.

**The examples are exemplary.** All seven lint with 0 errors and 0 warnings:
the loan application, every constraint kind, repeats/groups/choices,
comprehensions, conditionals, internationalization and exact decimal
arithmetic. Writing them is what surfaced the difference between a `section`
and a `group` — the first adds no data level, the second does.

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 19 notes |
| Build, source, test and script typecheck | `npm run typecheck` | exit 0 |
| Lint | `npm run lint` | 0 findings |
| Unit tests | `npx vitest run` | 718 passed / 20 files |
| Conformance suite | `npm run conformance` | 101 passed, 0 failed |
| Browser bundle | `npm run build:site` | 4 checks passed |
| Site coverage | `npm run build:site` | 976 checks passed — 20 packages, every exported symbol, every example, every normative statement |
| The site itself | a browser | 28 pages, playground executes forms |

### Open obligations carried into Cycle 5

- The site is **not yet deployed**. `Dockerfile` and `deploy/nginx.conf` are
  ready and the canonical URL is `https://formscript.trugraph.io`, but the
  hosting platform needs an API token or SSH access to create the service.
- The examples gallery is static. Each example links into the playground, but
  the gallery itself does not execute.
- The §18.2 runner's strictness, and the engine's `action` and `source`
  gaps, are unchanged from Cycle 3.

---

## Cycle 5 — Removing the dead weight, making the gate real, and deploying

**Status:** complete, except for the DNS record that points the canonical host
at the server.

### What was done

**The legacy application is gone.** The Vite/React editor and the Docusaurus
site that preceded the specification were deleted — 509 MB of code that the
specification never described and the monorepo replaced. The git history keeps
it. What remains is the specification, the packages, the conformance suite, the
CLI and the generated website: nothing else.

**The lint gate is a gate now.** `eslint.config.js` had never been run. Running
it produced **15 real findings** — an unnecessary escape in the RE2 check, an
inline `import()` type annotation, ten unused bindings across eight packages,
two lexical declarations in a lexer switch case, and a `this`-aliasing in
`Decimal.pow` that is now a named static helper. All fifteen are fixed and the
gate runs in `verify:all`.

**The site is deployed.** The hosting platform holds the application *FormScript
Documentation* in the project *Websites* on the server the deployment server, built from
this repository's `master` branch by the GitHub App installation, behind the
server's Traefik proxy. The proxy already holds the router for
`formscript.trugraph.io` with the Let's Encrypt resolver attached, so the
certificate is issued the moment the name resolves.

**The image build was wrong, and the server said so.** The first deployment
failed with `Cannot find package '@formscript/errors' imported from
/app/site/build/js/formscript-analyzer/src/index.js`. The cause was the order
of the `Dockerfile`: `npm ci` ran before `packages/` was copied, so npm had no
workspace packages to link into `node_modules`, and the site tooling imports
the packages by name. The fix copies the packages before the install and
compiles the workspace before the site is built — the packages resolve each
other through their built entry points, so `dist` has to exist first. The
image was then built locally and run locally before it was deployed.

**"Every package and every feature is documented" is now a gate, not a claim.**
`scripts/check-site-coverage.ts` compares the built pages against the source:
every package must have a page, every exported symbol of every package must
appear on it, every normative statement must appear on the specification page,
and every example must appear on the examples page. It runs as part of
`npm run build:site`, so the site cannot be built with a hole in it.

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 19 notes |
| Build, source, test and script typecheck | `npm run typecheck` | exit 0 |
| Lint | `npm run lint` | 0 findings |
| Unit tests | `npx vitest run` | 718 passed / 20 files |
| Conformance suite | `npm run conformance` | 101 passed, 0 failed |
| Container image | `docker build .` | builds; 28 pages; bundle gate passes inside the image |
| The image, locally | a browser | playground executes the demo form; `money` yields `subtotal 59.97` |
| Deployment | hosting platform | application `running:healthy`; container healthy |
| The deployed site | every URL in `sitemap.xml` | 28 / 28 returned 200 |
| The deployed playground | a browser | `No diagnostics. The document is clean.` and `{"name":"Ada","age":"36","greeting":"Hello, Ada"}` |
| TLS | the proxy | Let's Encrypt certificate; HTTP → HTTPS 302 |

The playground's output on the deployed site is byte for byte the output of
`formscript run` on the command line.

### Open obligations carried into Cycle 6

- ~~`formscript.trugraph.io` does not resolve yet.~~ **Resolved.** The zone is
  served by a registrar whose API refused the automated change, so the record
  was added in its dashboard instead — an
  `A` record for `formscript` pointing at `<server IP>`. The authoritative
  nameserver and the public resolvers answer it, the proxy issued the
  certificate, and every page of the site is served over TLS at the canonical
  host.
- The examples gallery is static. Each example links into the playground, but
  the gallery itself does not execute.
- The §18.2 runner's strictness, and the engine's `action` and `source` gaps,
  are unchanged from Cycle 3.

---

## Cycle 6 — The specification decides, and the data plane follows

**Status:** complete.

### What was done

**The §18.2 rule was decided, then enforced.** "Rejected with the stated code"
did not say whether the code had to be the only one, and both readings were
satisfiable at once. Measuring the twenty-four rows settled it: twenty-three
yield exactly one code, and the one that declares `options` and `optionsFrom`
together yields its conflict code *first* and the unresolved reference second,
because the fragment names a source it never declares. So "exactly one code"
would reject a correct implementation, and "among the codes reported" would
accept one that reports the stated code last. Revision row 27 makes the
primary diagnostic explicit — Spec-18.2, Spec-18.3 and Spec-2.7 now all say
the stated code must be the **first** error — and the runner enforces it.
Reverting the predicate to "among" fails two of the three new tests.

**A `state` block is no longer a group.** The engine modelled a `state` as a
data-bearing group, which meant a state could not be read (the analyser
reported `E-REF-01` for `draft.page`), and a state that shared a name with a
field *displaced the field* from the output projection. Now a state declares
its name in the form root scope (Spec-8.7), its members are expressions
evaluated in the current transaction (Spec-8.5), it contributes no data level
(Spec-7.1) and never appears in the output (Spec-8.6); a state that shadows a
field is `E-REF-02` and the field survives.

**An action's and a source's status are readable.** `$submit.status` used to
evaluate to `null`, because the engine's namespace resolver knew only `env`,
`user` and `form`. The engine now resolves `$action_name.status` and
`$source_name.status` for names the document declares, and the host supplies
the value — the engine fetches nothing (Spec-6.3, Spec-11.2, Spec-11.7). The
source's vocabulary was wrong in the runtime: it said `success` where §6.3 says
`ready`.

**`optionsFrom` materialises a choice set.** A field that named a source for
its options had no options at all. The engine now takes the source's value
from the host, exposes the materialised set (Spec-4.26, Spec-4.27), and
reports `E-TYPE-04` when the source yields a value outside the field's enum
(Spec-4.28) — while an unresolved source leaves the set empty and the field
untrapped (Spec-11.7).

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 19 notes |
| Build, source, test and script typecheck | `npm run typecheck` | exit 0 |
| Lint | `npm run lint` | 0 findings |
| Unit tests | `npx vitest run` | 749 passed / 20 files |
| Conformance suite | `npm run conformance` | 101 passed, 0 failed |
| The site | `npm run build:site` | 28 pages; 990 coverage checks passed |
| The canonical host | every URL in `sitemap.xml` | 28 / 28 returned 200 over TLS |
| The canonical playground | a browser | `No diagnostics. The document is clean.`; `money` yields `subtotal 59.97` |
| The certificate | the proxy | `CN = formscript.trugraph.io`, Let's Encrypt, valid to 2027-01-21 |

### Open obligations carried into Cycle 7

- The examples gallery is static. Each example links into the playground, but
  the gallery itself does not execute.
- Spec-8.7 puts a `state`'s name in the *form root scope* while every other
  block declares in its enclosing scope. The implementation follows the text, so
  a nested state is visible form-wide. Worth a look in a later revision.
- Conformance level 4 is still not claimed: it needs two independent runtimes,
  and there is one.

---

## Cycle 7 — A form you can fill in

**Status:** Cycle 7a (the site on a phone) and Cycle 7c (the live form) are
complete. The remaining cycles are listed at the end of this log.

The site had a problem of the same kind the language was built to solve: the
implementation was complete and nobody could see it work. The playground lexed,
parsed, analysed and executed a document and printed a JSON object. That is a
compiler's output, not a form. A visitor could not type into anything, could
not see a condition open, could not see a validation message, and could not see
the thing the language exists for.

### Cycle 7a — the site on a phone

The site was usable on a desktop and broken on a phone. The navigation toggle
sat *inside* the `<nav>` it controlled, so on a narrow screen the button was
hidden with the menu it was meant to open; every table pushed the page
sideways; the tap targets were smaller than a thumb; and
`prefers-reduced-motion` was ignored. The toggle now lives outside the `<nav>`
it controls, the navigation collapses below 860px and closes on a link, on
`Escape` and on an outside click, every table is wrapped in a scroll container,
and the type scale, the gutters and the tap targets are sized for a phone.

Verified: **zero horizontal scroll and zero overflowing elements** at 320, 375,
390, 430, 768, 1024 and 1440 pixels, across seven pages.

### Cycle 7c — the live form

`@formscript/render-dom` is a new package: the DOM binding of the fourteen
render intents of §15.2. The specification is explicit that FormScript emits
*intents, never markup*, and that "a renderer maps intents to platform
widgets" — so the renderer is a host-side concern, and the reference
implementation now ships one, bound to one platform.

| Intent | Widget |
|---|---|
| `RenderTextInput` | `<input type=text>` |
| `RenderNumberInput` | `<input type=number>` |
| `RenderChoice` | a radio group, or a `<select>` above six options (§7.12) |
| `RenderMultiSelect` | a checkbox group, or a `<select multiple>` above six options |
| `RenderDate` | `<input type=date>`, or `datetime-local` for a `datetime` |
| `RenderToggle` | `<input type=checkbox>` |
| `RenderFile` | `<input type=file>` |
| `RenderSignature` | a `<canvas>`, or a text control when the host has no canvas |
| `RenderLocation` | a pair of number controls and a geolocation button |
| `RenderGroup` | `<fieldset>` with a `<legend>` (§13.6) |
| `RenderRepeat` | a repeated `<fieldset>` with add and remove buttons |
| `RenderProgress` | `<progress>` |

The obligations of §15.3 and §13 are implemented, not asserted:

- **A labelled control for every active field** (Spec-15.4). A field with no
  `label` shows its name; a group, a repeat and a radio group carry theirs in
  a `<legend>`.
- **The field state is exposed** (Spec-15.4, §13): `aria-required`,
  `aria-invalid` and `aria-describedby`, pointing at the hint, the help and
  the error message.
- **Focus and the caret survive a state propagation** (Spec-15.5). The
  renderer reconciles by key, so an element whose identity survives is updated
  in place instead of being replaced; the caret is restored when the text
  changes under it. A renderer that re-renders the whole form on every
  keystroke is non-conforming, and this one is not that.
- **A failed submit renders the summary of §13.4**: every failing field is
  listed at the top of the form, the summary takes the focus, it is announced
  with `role="alert"`, each entry links to its field, and the same message is
  rendered inline at the field. A re-failing submission returns the focus to
  the summary (§13.5).

Two supporting changes were needed in the packages below it:

- `@formscript/render` gained `renderFormTree`, which returns the entities of
  a document with the path, the declaration and the intent each one selects,
  and a text resolver, so a `t("key")` label resolves against the catalogue.
- `@formscript/a11y` now exports the entity helpers and the choice threshold
  its accessible tree already used.

Sixteen jsdom tests cover the widgets, the conditions, the repeats, the error
summary and the focus obligations, and the browser-bundle gate now renders a
form with jsdom and drives it, so a broken browser bundle fails the build.

### An engine bug the live form exposed

Turning the flagship example into the playground's default document exposed a
real defect. `pmt(0.05 / 12, term, annual_income)` inside `group applicant`
evaluated to the error value, and the loan application's monthly payment was
never computed.

The cause: **the engine did not implement Spec-6.20.** Reference resolution
walks the lexical scope chain — the current block, then the enclosing blocks,
then the form root — and the engine only ever looked up the *whole* dotted
path in its model. A name written inside a group therefore never reached its
sibling. The scope package has always resolved references correctly, which is
why the analyzer did not report `E-REF-01`; the engine was the odd one out.

The engine now resolves a reference through the scope chain, in the evaluator
and in the constraint environment alike, and four regression tests cover the
group sibling, the form-root name, the repeat sibling and a constraint that
reads a sibling.

This is why the site's own example is the playground's default document: the
example is the claim, and the playground now checks it.

### The site's numbers cannot drift

The home page claimed "twenty packages, 718 tests" — both stale. The numbers
are now filled in at build time from the repository: the package count, the
test count, the test-file count and the number of normative statements. The
coverage gate fails the build if the home page states a number the repository
does not have. The gate also fails the build if any page uses an element id
twice — a mistake this cycle made, when the live form pane was given the id
`live` and the toolbar's "live" checkbox already held it.

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 19 notes |
| Build, source, test and script typecheck | `npm run typecheck` | exit 0 |
| Lint | `npm run lint` | 0 findings |
| Unit tests | `npx vitest run` | 769 passed / 21 files |
| Conformance suite | `npm run conformance` | 101 passed, 0 failed |
| The site | `npm run build:site` | 29 pages; 1017 coverage checks passed |
| The browser bundle | the build gate | 7 checks, including a rendered form driven through jsdom |
| The live form | a browser | the derived payment computes, the condition opens and closes the guarantor field, a failed submit shows the summary and takes the focus |

### Open obligations carried into Cycle 8

- The examples gallery is static. Each example links into the playground, but
  the gallery itself does not execute.
- Spec-8.7 puts a `state`'s name in the *form root scope* while every other
  block declares in its enclosing scope. The implementation follows the text, so
  a nested state is visible form-wide. Worth a look in a later revision.
- Conformance level 4 is still not claimed: it needs two independent runtimes,
  and there is one.
- §16.2 extensions (`E-EXT-01`/`02`/`03`, import resolution, namespace
  contribution) and the §19 migration tool are still unimplemented, and the
  runtime is not yet driven from the command line.

## Cycle 8 — A form a server writes, and an accessibility sweep

**Status:** complete.

Two things were missing. A FormScript form could only be rendered by a browser,
so a server that wanted to serve one had to ship a runtime to the person; and
the site had never been measured against an accessibility standard, so nobody
knew which of its pages a person using a keyboard or a screen reader could
actually use.

### The server-side binding

`@formscript/render-html` is a new package: the server-side HTML binding of the
render intents of §15.2. The specification says FormScript emits *intents, never
markup*, and that "a renderer maps intents to platform widgets" — so a renderer
is a host-side concern, and the reference implementation now ships two: one for
the browser, one for a server.

The obligations of §15.3 are the same ones the browser binding meets, because
they are the specification's:

- a labelled control for every active field, the label in a `<legend>` where the
  control carries it
- the field state exposed to the assistive technology — `aria-required`,
  `aria-invalid`, `aria-describedby` pointing at the hint, the help and the
  error message
- no value rendered without its label
- the `pending` source state shown, not trapped
- the identity of a field preserved across re-renders, because the identity of a
  control is the path the engine addresses the field by
- a failed submit answered with the error summary of §13.4, every entry linking
  to its field, and the same message written inline at the field

`readPostedForm` reads a posted body against the model of the engine, so a
checkbox that was not ticked still writes `false` and a multiple choice that
chose nothing still writes an empty list. The buttons that change the shape of a
repeat are submit buttons, not script: they post `__fs_repeat`, and the server
calls `mutateRepeat`. A form served without JavaScript can still change the
shape of a repeat.

The choices the specification does not make — the path as the identity of a
control, the six-option threshold, the hidden answer beside a toggle, the typed
signature — are recorded in the package README, because they are this
implementation's choices and not the language's.

`npm run demo:server` serves the loan application at
`http://127.0.0.1:4310/`. The page is written by the server; posting it back
reads the body, runs the engine and writes the answer. The site page
`/reference/server-rendering/` shows a form the *build* wrote, the same way a
server would.

### The accessibility sweep

The sweep is `npm run a11y`: it serves the built site, drives a real Chrome
over the DevTools Protocol, and runs axe-core against **every page in both the
light and the dark theme** — the contrast failures differ per theme, so one
theme is not evidence.

The first sweep found a violation on **every one of the 46 pages**: 113 in
total. Some were real defects, and one was a defect in the sweep itself.

The sweep was measuring a CSS transition in flight. The theme attribute changes
the background colour over 120 ms, and axe read the colour mid-animation — a
button whose foreground had already changed but whose background had not. That
is why the first report showed `#ffffff` on `#818cf8`, a pairing that appears
nowhere in the stylesheet. The fix was in the tool: transitions and animations
are switched off for the measurement, and the page settles for a frame before
the rules that read colours run.

The rest were real, and they were in the site's own colours:

- the campaign cards mixed their accent with white at 85 % in the dark theme,
  which lands at 3.74:1 on the card; 70 % passes for every campaign accent
- a code surface is dark in *either* theme, but the light theme's highlight
  colours were painted on it — the keyword colour was 1.97:1
- the call-to-action band used the brand gradient, which is a light indigo in
  the dark theme, under white text
- the playground's panes were `h3` under an `h1`, a skipped level
- the editor used CodeMirror's default highlight colours, which are made for a
  white page, on a dark code surface

After the fixes the sweep found 18 violations, all of them the light theme's
comment colour at 4.43:1 against a 4.5:1 threshold, in the code blocks and the
output pane. Darkening that one token to `#5f6d80` closed the last of them.

**The sweep now reports 0 violations on all 48 pages, in both themes.**

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 19 notes |
| Build, source, test and script typecheck | `npm run typecheck` | exit 0 |
| Lint | `npm run lint` | 0 findings |
| Unit tests | `npx vitest run` | 1072 passed / 28 files |
| Conformance suite | `npm run conformance` | 112 passed, 0 failed |
| The site | `npm run build:site` | 47 pages; 1095 coverage checks passed |
| Accessibility | `npm run a11y` | 0 violations on 48 pages, both themes |
| The server-side form | a real server | a posted body is read, the payment is computed, the answer is written back |

### Open obligations carried into Cycle 9

- The examples gallery is still static. Each example links into the playground,
  but the gallery itself does not execute. *(Out of date when it was written: the
  gallery renders each example live in the browser, as of Cycle 7c.)*
- Spec-8.7 puts a `state`'s name in the *form root scope* while every other
  block declares in its enclosing scope. The implementation follows the text, so
  a nested state is visible form-wide. Worth a look in a later revision.
- Conformance level 4 is still not claimed: it needs two independent runtimes,
  and there is one.
- `npm audit` reports four advisories in `vitest` and `tinypool`. They are
  development-time only, and the fix is a major upgrade of the test runner.
- The site has no automated check that the *contrast* of a new colour passes;
  the sweep catches it after the fact, not before.

---

## Cycle 9 — Two runtimes, one answer, and a contrast gate

**Status:** complete.

The second runtime had been written against the specification's own rows and
against the corpus, and the two runtimes agreed on every one of them: all 232
converted forms parse, all 232 reach the same verdict, and the two engines agree
about the value of every field in every one of them. Then a question was asked
of both that the specification had never answered: *what is the type of this
value?*

### What `typeOf` returns

The specification never said. The reference implementation answered in its own
way, the Kotlin runtime answered in its own way, and the two answers were
different for the same value:

| Value | The reference | The Kotlin |
|---|---|---|
| `30d` | `string` | `duration` |
| `1.0` | `integer` | `number` |
| `1 / 0` | the error value | `error` |

The reference's answers were measured by running it. The Kotlin's were read from
its type table, and the table above is what that table said.

Spec-6.56 now says what `typeOf` returns: the type of the **value**, not the
type the document declares for it. A decimal whose value has no fractional part
is an `integer`; a date, a datetime or a duration literal is its own source text
and so a `string`; only a moment a runtime computed is a `date`; and the error
value propagates rather than being named, as it does out of the predicates.

The Kotlin runtime answers the same way now. The runtime `duration` value is
gone — a duration literal is its source text, so it is a `string` as a date
literal is, and it compares as one — and `TypeOfTest` pins the vocabulary
against the answers the reference implementation gives.

The pin moved with it: the Kotlin runtime is now written against r16, and the
fixtures a second implementation is judged by are reissued at that revision.

### The contrast gate

`npm run a11y` measures the rendered pages, but it needs a browser and a built
site, so it runs after the build and cannot stop a bad commit.

`npm run contrast` is the gate that comes before the merge. It reads the theme
tokens and the rules that paint the site, and checks **164 pairs** in both
themes: every text colour on every surface, the links, the ink on the brand,
the state colours, the code palette on the code surfaces, the eleven campaign
accents, and the band at the foot of the page. It runs in a second, and it is
part of `npm run verify:all`.

It found two pairs below the threshold, and both were latent: `--text-faint` on
`--bg-alt` was 4.40:1, and `--warn` on `--surface-3` was 4.47:1. Neither pair
is painted today, but the tokens allow them, so the tokens moved —
`--text-faint` to `#5b697c` and `--warn` to `#a94b06`, the same amber the JSON
numbers already use.

The gate checks the pairs the design *names*. A new colour on a new surface has
to be added to it; the sweep is what catches the pair nobody named.

### The advisories

`npm audit` reported four advisories in the test runner — two moderate and two
critical, in `vitest`, `tinypool` and `@vitest/mocker`. The runner moved to
vitest 5, and the audit is clean: **0 vulnerabilities**. The 1072 tests pass
unchanged.

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 19 notes |
| Contrast | `npm run contrast` | 164 pairs in 2 themes; 0 below the minimum |
| Build, source, test and script typecheck | `npm run typecheck` | exit 0 |
| Lint | `npm run lint` | 0 findings |
| Unit tests | `npx vitest run` | 1072 passed / 28 files |
| Conformance suite | `npm run conformance` | 112 passed, 0 failed |
| The site | `npm run build:site` | 47 pages; 1096 coverage checks passed |
| Accessibility | `npm run a11y` | 0 violations on 48 pages, both themes |
| The second runtime | `./gradlew test` | 120 tests in 18 files; 0 failures |

## Cycle 10 — An oracle, and a stylesheet that says the pairs

**Status:** complete.

The two runtimes agreed with each other. That was the problem: the fixtures a
second implementation is judged by are the *first* implementation's answers, so
agreement between the two only proved that the first one had not changed. A
question the two runtimes answered differently would have found a defect; a
question they answered the same way would never.

So the instrument had to come from somewhere else.

### The oracle

`fixtures/spec-oracle.json` is a set of documents whose expected outputs were
written **by hand out of the specification**, each one citing the statement that
gives it. It is independent of the reference implementation's *code*, which is
the point: an oracle copied from the implementation only proves the
implementation still agrees with itself.

It found three real defects in the reference in one pass:

1. a `repeat` that grew an element never re-read the guards of the entities it
   held, so a field that had become applicable stayed inapplicable;
2. the dependency graph ordered a group's composition *after* the group's own
   guard, so the guard read the previous composition;
3. a dotted path was read as a member of the value of the entity it starts at
   by the runtime, and as the field it names by the graph.

The first and the second are now the subject of **r17** and **r18**:

| Revision | Statement | What it settles |
|---|---|---|
| r17 | Spec-8.7 | a `state`'s name lives in the form root scope, and the text says what two states of the same name do |
| r18 | Spec-9.12 | what a change to the shape of a `repeat` recomputes, including the applicability of the entities the repeat holds |
| r18 | Spec-6.20 | that a dotted path names the field, and not a member of the value |

The Kotlin runtime answers the oracle now, and the pin moved to r18: the
specification's SHA-256, the fixture manifest's SHA-256 and the commit of this
repository that the fixtures were taken from.

### The stylesheet that says the pairs

`npm run contrast` used to check a list of pairs that a human had written down.
It now **derives** the pairs from the stylesheet: it resolves the theme tokens,
finds the rules that paint one surface with one colour, composites any alpha
over what is underneath, and compares the result against WCAG AA. The pairs the
design depends on are declared as a contract, so a token that drifts fails in a
second.

It found two pairs below the threshold that the hand-written list had missed,
and both were in the tutorial's own colours once the tutorial arrived. The
stylesheet changed as well: the selectors now name the panel that encloses them,
which is both more honest CSS and what makes the gate agree with the browser.

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings |
| Contrast | `npm run contrast` | 295 pairs in 2 themes; 0 below the minimum |
| Build, source, test and script typecheck | `npm run typecheck` | exit 0 |
| Lint | `npm run lint` | 0 findings |
| Unit tests | `npx vitest run` | 1098 passed / 29 files |
| The site | `npm run build:site` | 47 pages; coverage checks passed |
| Accessibility | `npm run a11y` | 0 violations on 48 pages, both themes |
| The second runtime | `./gradlew test` | 134 tests; 0 failures |

### Open obligations carried into Cycle 11

- The examples gallery is not static: `site/static/examples-live.js` lexes,
  parses, analyses and renders every example in the browser, and the live page
  mounts seven of them. The note carried from Cycle 8 is retired.
- Spec-8.7 is now settled in r17, so the "worth a look in a later revision"
  is done.
- Conformance level 4 is still not claimed. The second runtime exists, but it is
  judged against fixtures taken from this one, so it is a second reading of the
  same instrument rather than an independent one. The oracle is the first step
  towards an independent judgement, not the whole of it.
- The contrast gate names the pairs it checks. A colour on a surface nobody
  named is still caught by the sweep, and by nothing else.
- The documentation site had no course. A reader who wanted to learn the
  language had a reference and a specification and no way in between.

## Cycle 11 — A course that runs, and documents that agree

**Status:** complete.

The site had a guide, a language reference, a package reference and the
specification, and no way in between. A reader who wanted to *write* FormScript
had to read a reference and then guess.

### The audit came first

Before writing anything, the site's pages and the repository's own documents
were checked against the repository. The findings were not cosmetic:

| Where | What it said | What is true |
|---|---|---|
| `site/content/language.md` | 67 builtins | 68 |
| `site/content/language.md` | `between` is a constraint; `matches(…)` is the pattern constraint | `between` is an operator; the constraint is `pattern = …` |
| `site/content/getting-started.md` | `verify:all` runs four gates | it runs six |
| `README.md` | FormScript Language Specification **v2.0** | **1.0.0** |
| `README.md`, `packages/formscript-evaluator/README.md` | all 67 builtins | all 68 |
| `docs/ARCHITECTURE.md` | `a11y` and `render` depend on `ast` | on `ast` **and** `types` |
| `docs/ARCHITECTURE.md` | `cli` depends on nine packages | on fourteen |
| `docs/ARCHITECTURE.md` | — | `formscript-property` was missing from the table |
| `docs/PROGRESS.md` | ended at Cycle 9 | two cycles had no entry |
| `docs/marketing/*` | 101 conformance rows, 718 tests | 112 rows, and the home page carries no counts at all |
| the specification's own footer | `FormScript.0-draft r7` | r19, and the published version is 1.0.0 |

The architecture table claimed it "cannot drift from the build". Nothing read
it. Three rows had drifted and one package had been left out, so the claim was
false and the table is now read by a gate.

### The tutorial

`site/content/tutorial/` is a course of **seventeen sections**, from what
FormScript is to how to run it outside the site. The sections are files named
`NN-slug.md`; the order, the numbers and the index are generated from the
files, so the course cannot describe itself wrongly.

The important part is that it is **checked**. `scripts/check-tutorial.ts` reads
every example out of the course and puts it through the same lexer, parser,
analyser and engine the conformance suite uses:

- a `forms` block is a complete document, and must analyse without an error and
  run;
- a `forms-fragment` block is a fragment, and must parse in the context of a
  form;
- a `forms-invalid` block is broken on purpose, and must produce exactly the
  code it says it produces.

**83 examples, every one of them analyses and runs.** The gate is part of
`npm run verify:all`.

A fourth rule came later, and it is the one that caught the worst of it. A
`json` block states an output document, so the engine has to produce it: the
block is compared with the output document of the nearest complete document
before it, given the answers the prose in between names as `path=value`. The
four JSON blocks in the course are checked this way, and **87 checks** run in
total.

Writing the course found four rules the reference implementation enforces and
the prose had never said:

1. an iterated `array` must declare a bound (`array(0..20) of …`) or the
   document is rejected — `E-COST-01`;
2. `pmt` takes `(rate, periods, principal)`;
3. `isActive` and `shadow` take a path **as an array of segments**
   (`["address", "city"]`), not as a string;
4. `$this` may not be the bound position of a comprehension — use the bound
   identifier, and `position()` inside a repeat's field.

A `page` or a `section` introduces no scope, so a root field and a section
field of the same name collide (`E-REF-02`), and a `state` member resolves in
the root scope, so a group field of that name is `E-REF-01`.

And three claims the prose made were simply wrong, which is what the fourth
rule exists to prevent:

- the page on the builtin library listed the *declared* type names as the
  answer `typeOf` gives. `typeOf` answers with the type of the **value**, and
  the specification names nine of them (Spec-6.56); a duration literal is a
  `string`, because a duration is its own source text;
- the course said the language has ten types. The lattice of §5.1 has fourteen
  — the ten common ones and `file`, `signature`, `location` and `geo`;
- the worked example of the output document showed a monthly payment of
  `85.61` and then `485.61`. The engine produces
  `94.35616822005466422484060584474639` and
  `471.780841100273321124203029223732`, because a `number` is a decimal128 and
  the arithmetic is exact to the end of its thirty-four digits. The example
  now shows what the engine really prints, and says why it is not rounded.

### The gates

Two new gates stand in front of the merge, both of them cheap:

| Gate | What it reads | What it holds |
|---|---|---|
| `npm run tutorial` | every example in the course, and every output document it shows | the course teaches working code, and shows the numbers the engine really prints |
| `npm run docs` | `README.md`, `docs/ARCHITECTURE.md`, `docs/PLAN.md` | the repository's documents describe the repository |

The second one is the answer to a claim that was not true. It checks that every
workspace package has a row in the architecture table and that the row's
dependencies are the ones `package.json` declares, that the plan's package tree
names every package and names nothing that is not there, that the README's
package table is complete, and that the number of builtins the README states is
the number the evaluator has. **96 checks over 23 packages.**

### The specification

**r19** changes one line: the closing line of the document. It said
`*End of specification. FormScript.0-draft r7.*` while the text was at r18, and
"0-draft" named a version that was never published. Nothing checked it, which is
why it was eleven revisions behind. It now names version 1.0.0 and revision
r19.

The oracle was moved to r19 with it, and it now carries a test that says which
revision it was written against, so it cannot quietly fall behind the
specification again.

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 19 notes |
| Contrast | `npm run contrast` | 295 pairs in 2 themes; 0 below the minimum |
| Build, source, test and script typecheck | `npm run typecheck` | exit 0 |
| The tutorial's examples | `npm run tutorial` | 87 checks passed; every example runs and every output document is the engine's |
| The repository's documents | `npm run docs` | 96 checks passed; 23 packages |
| Lint | `npm run lint` | 0 findings |
| Unit tests | `npx vitest run` | 1098 passed / 29 files |
| Conformance suite | `npm run conformance` | 112 passed, 0 failed |
| The site | `npm run build:site` | 65 pages; 1199 coverage checks passed |
| Accessibility | `npm run a11y` | 0 violations on 66 pages, both themes |
| The fixtures | `npm run corpus:fixtures` | revision r19; 232 corpus documents |

### Open obligations carried into Cycle 12

- Conformance level 4 is still not claimed. The second runtime exists, but the
  oracle is a handful of documents and the corpus fixtures are still the first
  implementation's answers. An oracle over the whole corpus is the next step.
- The contrast gate names the pairs it checks. A colour on a surface nobody
  named is still caught by the sweep, and by nothing else.
- The tutorial is in English. The specification has a whole chapter on
  internationalisation, and a course that only exists in one language is a
  partial answer to the problem the language is for.

## Cycle 12 — The landscape: what runs, what renders, what connects

**Status:** complete.

Cycle 11 asked whether the documents described the repository. They did. It did
not ask whether the site told a reader **what exists**, and that turned out to
be a different question with a different answer: nowhere on the site was there
a list of the runtimes, of the renderers, or of the things a FormScript form
integrates with. A reader who asked "what can I actually run this in?" had to
assemble the answer out of four places and infer the rest.

### What was already wrong

The gap was not only a gap. Four claims were false or stale, and each was
checked against the code rather than against a memory of it.

| Where | It said | The truth |
|---|---|---|
| `site/content/conformance.md` | the `optionsFrom` option set is "modelled in the dependency graph but not materialised" | it **is** materialised — `choiceSetOf` returns the options of the source, and a test asserts it |
| `site/content/conformance.md` | "`state` blocks are parsed but are not exposed to expressions" | a state member reads in an expression: `draft.currentPage` evaluated to `"applicant"` in the output document |
| `site/content/conformance.md` | "This repository holds one runtime, so the level is not claimed" | true of *this* repository, and true — but it read as "no second runtime exists", which the site never said anywhere |
| the site's footer | "One runtime today; a second is not claimed" | two runtimes exist |
| `site/content/docs.md`, `site/content/language.md` | the language has **ten** types | the lattice of Spec-5.1 has **fourteen** |
| `docs/marketing/RUNTIME.md` | "This repository has one runtime", and "Highest-value next runtime: Kotlin" | the Kotlin runtime exists, in its own repository, pinned to r19 |

### The three pages

| Page | What it answers |
|---|---|
| [`/reference/runtimes/`](/reference/runtimes/) | the three runtimes — the TypeScript reference, the browser bundle, the Kotlin runtime — and which instrument is worth what |
| [`/reference/renderers/`](/reference/renderers/) | the renderer contract: the fourteen intents, the obligations of Spec-15.4 and Spec-15.5, the two renderers that exist and what does not |
| [`/reference/integrations/`](/reference/integrations/) | the host obligations — transport, clock, store, the status of a source and an action — and what is wired up today |

They are in the docs sidebar, in the footer, and on the docs home, and the
tutorial's last two sections point at them.

### The instruments, and which of them is worth what

The runtimes page says plainly what the cross-runtime evidence is made of,
because that is the question behind "why not level 4?":

| Instrument | Independent of the reference implementation? |
|---|---|
| The §18 suite — 112 rows read from the specification text at run time | **Yes** |
| The oracle — documents whose expected outputs were written by hand out of the specification | **Yes** |
| The corpus — 232 real forms, empty run and filled run | **No.** Its expected outputs are the reference implementation's own answers, so it catches a divergence but not a shared misreading |
| The property suite — 11 properties | **Partly** |

So the honest claim is not "one runtime" and it is not "two runtimes, level 4".
It is: *two independent implementations exist and they agree on everything
measurable; the instruments that could catch a shared misreading are the
specification's own suite and the oracle.*

### Level 4

Still not claimed, and now for the reasons stated on the page itself rather
than by omission:

1. **The declaration is per implementation.** `conformance.json` declares
   `platforms: ["node"]`, and the check marks level 4 met only when there is
   more than one. Each repository holds one runtime and each declares no level.
   Neither may claim for itself what the other would have to prove.
2. **Most of the cross-runtime evidence is differential.** Extending the oracle
   across the corpus is the step that would change this, and it is an
   obligation this repository carries openly.

### The new check

The renderers page lists every intent, so the site coverage gate reads the
list back out of the code: `RENDER_INTENT_KINDS` is compared against the
built page, and a new intent that nobody documented fails the build. The
three landscape pages are also required to be built and to be linked from the
docs home.

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 19 notes |
| Contrast | `npm run contrast` | 295 pairs in 2 themes; 0 below the minimum |
| Build, source, test and script typecheck | `npm run typecheck` | exit 0 |
| The tutorial's examples | `npm run tutorial` | 87 checks passed |
| The repository's documents | `npm run docs` | 96 checks passed; 23 packages |
| Lint | `npm run lint` | 0 findings |
| Unit tests | `npx vitest run` | 1099 passed / 29 files |
| Conformance suite | `npm run conformance` | 112 passed, 0 failed |
| The site | `npm run build:site` | 68 pages; 1219 coverage checks passed |
| Accessibility | `npm run a11y` | 0 violations on 69 pages, both themes |

### Open obligations carried into Cycle 13

- The oracle covers four documents. Until it covers the corpus, the cross-runtime
  evidence is mostly differential, and level 4 cannot honestly be claimed.
- There is still no single command that runs Spec-15.6 against two binaries.
  The comparison lives inside the Kotlin test suite, and it reads a corpus
  whose expected values came from the first implementation.
- No renderer exists for PDF, for printing, for React Native or for Android.
- The contrast gate names the pairs it checks. A colour on a surface nobody
  named is still caught by the sweep, and by nothing else.
- The tutorial is in English. The specification has a whole chapter on
  internationalisation, and a course that only exists in one language is a
  partial answer to the problem the language is for.

## Cycle 13 — The level 4 claim, and the one comparison that was missing

**Status:** complete.

Cycle 12 ended with level 4 unclaimed, and with the reason written down
rather than left out. The question that followed was blunt: two runtimes
exist, so why is the claim not made?

### The question, read literally

The answer was to read Spec-15.6 as it is written, rather than as it had been
read:

> For a fixed document and a fixed script of transactions, two conforming
> runtimes MUST produce identical: field values, validity states, validation
> error codes, and output documents.

Four things. The requirement names nothing else — not instrument independence,
not an evidence command, not an oracle over the corpus. The previous cycle had
treated the *strength* of the evidence as if it were a *requirement*, and that
is what withheld the claim.

### What was actually missing

The cross-runtime comparison compared the output documents, the validation
error codes and the field values. It did **not** compare the **validity
states** — and Spec-15.6 names them.

Both engines computed the per-field judgement, and both threw it away. The
field was judged valid, invalid, pending or not applicable, and which
constraint failed where one did, and none of it was written down anywhere for
the other runtime to compare against. Nothing noticed, because nothing
compared it, and a claim that is never tested is a claim that never fails.

### What was done

**Both engines keep the judgement.** The TypeScript engine stores the
judgement of every field and exposes it as `fieldValidities()`; the Kotlin
engine does the same. The values are the specification's own — `valid`,
`invalid`, `pending`, `not_applicable` (Spec-5.2) — and the violation codes
are the catalogue's, so the comparison is about the language and not about a
private representation.

**The fixture carries it.** `fixtures/corpus.json` now holds, for every
document and in both the empty run and the filled run, the output document,
the error codes and the validity judgement of every field. The file grew from
1.3 MB to 3.5 MB.

**The second runtime compares it.** The Kotlin differential now compares the
validity states field by field — the state, whether the form is submittable,
which field failed first, and the violation codes of each field — in both
runs. Its suite passes against the new fixture: 135 tests, 0 failures.

**The declaration follows the evidence, not the other way round.** The order
was deliberate: the fixture was published and pushed first, the second
runtime's suite was run against it and passed, and only then was the
declaration changed. A declaration that runs ahead of its evidence is worse
than no declaration.

### The check that guards it

`platforms.length > 1` was a proxy: it would have marked level 4 met on a
declaration alone. The check now verifies the **evidence**:

| The check requires | Why |
|---|---|
| more than one platform declared | two runtimes, not one |
| every document of the corpus carries a validity judgement, in both runs | the comparison needs one, and it is the thing that was missing |
| the fixtures are the ones of the declared revision | a second runtime is judged against one revision of the specification |

`npm run formscript -- level` reports the level against that evidence, and a
test fails if the declared level is not supported. The declaration is now
`{"declaredLevel": 4, "platforms": ["node", "jvm"]}`.

### The honest caveat, which did not go away

The corpus is a **differential** instrument: its expected outputs are the
first implementation's own answers, so it catches a divergence but not a
shared misreading. The independent instruments are the rows of §18, read from
the specification text at run time, and the oracle, whose expected values
were written by hand out of the specification.

So the claim is not that the two runtimes cannot both be wrong in the same
way. It is that they cannot both be wrong in the same way *and* differ on
every field of every real questionnaire, in every validity state, in every
error code and in every output document — and that the parts of the language
the two could plausibly share a misreading of are covered by the suite and
the oracle.

Extending the oracle across the corpus remains the next step, and it is an
obligation this repository carries openly. It strengthens the claim; it is
not what the claim was waiting for.

### The copy that had to change

A declaration is only as good as the words around it, and the words said
"level 3" in twenty-one files: the site's footer, the homepage band, the
compare page, the tutorial, the repository README, the architecture note and
the marketing folder. All of them now say level 4, and the marketing claims
ledger moves the rows that the evidence now covers from **Spec** to **Now**.

Two facts on the site were frozen and have been made live instead: the
corpus count and the pin hashes. The runtimes page now reads the revision,
the specification's hash and the manifest's hash out of the artefacts when
the site is built, so it cannot quote a hash that has moved on. The corpus
count is read from the conversion logs rather than from the fixture, because
the fixture is not in the image the site is built in, and a number that is
only right in one of the two build contexts is a number that is wrong in the
other.

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 19 notes |
| Contrast | `npm run contrast` | 295 pairs in 2 themes; 0 below the minimum |
| Build, source, test and script typecheck | `npm run typecheck` | exit 0 |
| The tutorial's examples | `npm run tutorial` | 87 checks passed |
| The repository's documents | `npm run docs` | 96 checks passed; 23 packages |
| Lint | `npm run lint` | 0 findings |
| Unit tests | `npx vitest run` | 1100 passed / 29 files |
| Conformance suite | `npm run conformance` | 112 passed, 0 failed |
| The level | `npm run formscript -- level` | level 4 met, with its evidence |
| The site | `npm run build:site` | 68 pages; 1220 coverage checks passed |
| Accessibility | `npm run a11y` | 0 violations on 69 pages, both themes |
| The second runtime | `cd formscript-kotlin && ./gradlew test` | 135 tests, 0 failures |

### Open obligations carried into Cycle 14

- The oracle still covers four documents. Extending it across the corpus would
  turn the cross-runtime evidence from differential into independent.
- There is still no single command that runs Spec-15.6 against two binaries.
  The comparison lives inside the Kotlin test suite, and it reads a corpus
  whose expected values came from the first implementation.
- The comparison runs one way: the JVM publishes nothing, so the TypeScript
  repository cannot run the comparison itself. It verifies that the evidence
  is complete and pinned.
- No renderer exists for PDF, for printing, for React Native or for Android.
- The contrast gate names the pairs it checks. A colour on a surface nobody
  named is still caught by the sweep, and by nothing else.
- The tutorial is in English. The specification has a whole chapter on
  internationalisation, and a course that only exists in one language is a
  partial answer to the problem the language is for.

---

## Cycle 14 — The CI, and the gate that failed on a clean checkout

### What was not there

The repository had no CI. Every gate — the specification check, the contrast
sweep, the type-check, the tutorial, the documents, the lint, the tests, the
conformance suite, the site build, the accessibility sweep, the corpus report
— ran on one machine, by hand, by whoever remembered. A change could be pushed
without any of them running, and the only evidence that they had ever passed
was somebody's memory.

### What was added

`.github/workflows/ci.yml`, with three jobs.

| Job | What it runs | What it protects |
|---|---|---|
| `verify` | `npm run build`, then `npm run verify:all`, then `npm run conformance`, then `npm run formscript -- level` | the specification's consistency, the sources, the tests, and the declaration's own evidence |
| `site` | `npm run build`, then `npm run build:site`, then `npm run a11y` | the site builds, and every page on it is free of accessibility violations |
| `corpus` | `npm run corpus:report`, then `git diff --exit-code -- corpus/reports` | the committed report is the one the documents produce |

The last one is the interesting one. The corpus report is a document about
other documents, and it had never been compared with anything.

### What the first run found

Two things, and both of them were true before the workflow existed.

**The type-check failed on a clean checkout.** `scripts/check-browser-bundle.ts`
imports the site's compiled bundle, and that bundle is produced by
`tsc -p tsconfig.site.json` — which nothing in the type-check chain ran. On
this machine it passed, because the site had been built here. On the runner it
failed with `Cannot find module '../site/build/js/formscript-lexer/src/index.js'`.
The fix is in `package.json`: the type-check builds the site's JavaScript
before it checks the scripts, so the chain produces what it depends on.

**The corpus report was stale.** The committed report said the
one of the corpus questionnaires produced 41 output keys. The engine
produces 27, and the fixture the two runtimes are compared against says 27.
The report had not been regenerated when the output projection gained its
rule, and nothing had ever compared it with anything. The fixture was current,
so the cross-runtime evidence was never wrong; the report was a number that
had rotted silently.

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 17 notes |
| Build, source, test and script typecheck | `npm run typecheck` | exit 0 |
| Unit tests | `npx vitest run` | 1100 passed / 29 files |
| Conformance suite | `npm run conformance` | 112 passed, 0 failed |
| The corpus report | `npm run corpus:report` | 69 documents, 4624 gaps (274 lossy) |
| The CI | `gh run view 40242103521` | the `site` and `corpus` jobs passed; the `verify` job found the type-check defect and failed |

### Open obligations carried into Cycle 15

- The `corpus` job is a gate on a report, and the report is still written by
  hand into the prose of `docs/marketing/`. The numbers in the marketing
  documents are not yet generated from the artefacts.
- The second runtime is not in this workflow. Its suite runs in its own
  repository, and the two are pinned to each other by three hashes and a
  commit that a human has to move.
- The `verify` job runs the specification's own consistency check. It does not
  yet run the multi-document rows, because the specification has none.

---

## Cycle 15 — What an `include` does

### What was wrong

The `include` directive had no semantics.

The grammar had it. The parser read it, and kept it in the document's
directives. The analyser skipped it, deliberately: `case 'include': break;`.
Nothing else in the repository mentioned it. A file named by an `include` was
never opened.

This matters more than a missing feature, because the specification already
said what it did. Spec-4.2 read:

> An `include` directive names a file to be merged into the current FormScript
> document at the point of inclusion.

That is a sentence, not a definition. It does not say how the path is
resolved, what is merged, where it is merged, what the alias does, what may
be merged, or what happens when a document includes itself. Two
implementations could have read it, merged different trees, and produced
different output documents from the same pair of files. And §2.1 already
called a document that may be included a **module**, which is the word for the
thing this project is missing.

The directive was in the language, in the parser, and in the conformance
suite's "must parse" rows, and it meant nothing.

### What the specification now says

§4.15 is new, with six statements, and it says the things the sentence left
out.

| Statement | What it settles |
|---|---|
| Spec-4.47 | the path is resolved relative to the directory of the document that names it; a target that cannot be read is `E-REF-03` |
| Spec-4.48 | the named file is a document with one form; its **body** is merged; its name, version, namespaces and imports are not |
| Spec-4.49 | an include before the form merges at the start of the body; an include inside the body merges at that point; the order is the order of the includes |
| Spec-4.50 | `as alias` merges into a `group` named `alias`, so the names are addressed as `alias.name` and their paths are `alias.name` |
| Spec-4.51 | only entity blocks and `text` blocks may be merged; anything else is `E-BLOCK-01` |
| Spec-4.52 | a document that includes itself, directly or through others, is `E-REF-04`, reported with the cycle's path |

Two of those decisions are worth stating here, because they are the ones a
reader will question.

**The alias is a `group`.** A group already does the two things the alias
needs. It introduces a data level, so the module's fields have the paths
`alias.name` and the including form addresses them that way; and it opens a
scope, so a reference the module makes to one of its own fields resolves
inside the group and keeps meaning what it meant in the module. A module that
reads its own fields therefore needs no rewriting, and a module that reads a
field of the including form still finds it, because resolution walks outward
from the current scope (Spec-6.20).

**The other block forms are excluded.** The `output` block is the form's
projection of itself, a `relation` ties fields together, a `state` is a named
capture, an `action` or a `source` is a call the host makes. Merging two of
them would give one document two output schemas, or two relations over the
same fields. That is not a composition; it is a conflict.

### What it does not do yet

The specification is at r20 and the implementation is not. The parser still
recognises the directive and the analyser still skips it, because that is
Cycle 16's work.

The state is stated rather than hidden: the fixtures are pinned at r19, the
text is at r20, and `conformance.json` says so in the note the level
declaration reads.

### The other things this cycle changed

- `E-REF-04` is in the catalogue, and the generated catalogue follows it.
- §2.3's static-error commitment, which is normative and exhaustive, has its
  seventeenth item: an include that names a file which cannot be read cannot
  be evaluated at all.
- §18.7 is new. §18 is the minimum test surface, and the semantics of an
  include cannot be tested by a row that holds one document — the file the row
  names has to exist for the row to mean anything. The rows name fixture
  directories and say what must happen: a merged field, an aliased field, a
  missing target, a cycle, and a block that may not be merged.
- The oracle was moved to r20 and re-verified against it. It covers the
  statements the change did not touch, and the test proves the values still
  hold.

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 17 notes |
| The oracle against r20 | `npx vitest run packages/formscript-engine/test/oracle.test.ts` | 17 passed |
| Build, source, test and script typecheck | `npm run typecheck` | exit 0 |
| Unit tests | `npx vitest run` | 1100 passed / 29 files |
| Conformance suite | `npm run conformance` | 112 passed, 0 failed |

### Open obligations carried into Cycle 16

- Nothing implements §4.15 yet. The merge, the alias group, the cycle and the
  missing target are specified and absent.
- The fixtures are pinned at r19 while the text is at r20. Both runtimes have
  to implement §4.15 before either can be re-pinned, because §18.7's rows have
  to pass in both.
- The multi-document rows of §18.7 need a runner that can read a directory,
  and the conformance package reads the specification for its rows. The two
  have to meet.

---

## Cycle 16 — The include directive, implemented

### What was built

`@formscript/loader`, a new package, and one line of the analyser.

The loader takes a parsed document and returns a new one in which every
included document has been merged in. The merge is a transformation of the
tree, not of the text: the statements of an included document become
statements of the including form, and an alias becomes a `group` around them.
Everything downstream — the scope, the dependency graph, the output projection,
the render intents — reads the tree, so a module that is merged is a module
the engine understands like any other part of the form.

The package reads no files itself. A `SourceResolver` says how a path becomes
a canonical path and how a canonical path is read, so the merge can be driven
by a file system, by a test, or by an editor holding its documents in memory.
`@formscript/loader/node` provides the one over the file system.

### What it reports

| Code | When |
|---|---|
| `E-REF-03` | the target could not be read |
| `E-REF-04` | the documents include each other in a cycle, reported with the path of the cycle |
| `E-BLOCK-01` | the included document declares something that may not be merged |

A document that did not parse stops the merge of that document, and the
parser's own diagnostics are reported in their place.

### The one line of the analyser

A diagnostic inside a module has to name the module. The spans of the
statements that came from an included document now carry the file they came
from, and the analyser prefers a span's own file over the one it was given.
Without it, an error in a module would be reported against the form that
included it, at a line number that belonged to another file.

### The rows

§18.7's five rows run in the conformance suite, against the fixture
directories under `fixtures/includes/`. They are directories of documents
rather than documents, because an `include` names a file and the file has to
exist for the row to mean anything:

| Case | What it proves |
|---|---|
| `plain` | an included document's fields become the form's fields |
| `aliased` | an aliased include becomes a group, and its fields have the paths `alias.name` |
| `missing` | a target that cannot be read is `E-REF-03` |
| `cycle` | two documents that include each other are `E-REF-04` |
| `not-mergeable` | an `output` block in an included document is `E-BLOCK-01` |

The suite is 117 rows now, and the loader has its own nine tests.

### The command line

`formscript lint`, `ast` and `run` resolve the includes before they analyse
the document. A form whose fields come from another document is now a form
the command line can read:

```
output: {"addr.street":"High Street","addr.city":"Cairo","addr.upper":"Cairo","amount":null}
```

The `addr.upper` value is the module's own field, computed from the module's
other field, inside the group the alias made. Nothing had to be rewritten for
it to keep meaning what it meant.

### Verification performed

| Check | Command | Result |
|---|---|---|
| Specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 17 notes |
| Build, source, test and script typecheck | `npm run typecheck` | exit 0 |
| Unit tests | `npx vitest run` | 1112 passed / 30 files |
| Conformance suite | `npm run conformance` | 117 passed, 0 failed |
| The level | `npm run formscript -- level` | level 4 met, with its evidence |

### Open obligations carried into Cycle 17

- The second runtime does not implement §4.15. The rows of §18.7 pass in one
  implementation and in none of the others, which is not conformance.
- The fixtures are still pinned at r19. They cannot move to r20 until both
  runtimes pass the rows of §18.7.
- The fixture directories are not published to the second runtime, and the
  manifest lists only the JSON files. The rows need documents as well as
  definitions.

---

## Cycle 17 — The second runtime, and the pin at r20

### What was built

The Kotlin runtime has the same merge now, in `ast/Includes.kt`: the same
tree transformation, the same three codes, and the same rules about what may
be merged. An alias is a group there too, and a module that reads its own
field still reads it inside the group the alias made.

The rows of §18.7 run in the JVM as well, against the same documents. A row
that holds in one implementation and in none of the others is not
conformance, and a row that holds in both by reading the same fixture is.

### The pin

The fixtures moved to r20 with the specification, and the pin moved with
them. The pin is three hashes and a commit, and it is checked by a test that
reads the manifest and compares every fixture against it:

| | Before | Now |
|---|---|---|
| The revision | r19 | r20 |
| The specification's SHA-256 | `4b09eeb0…` | `e332de74…` |
| The manifest's SHA-256 | `61661ec2…` | `6400f7f4…` |
| The commit | `a663dd7c…` | `1ba14eed…` |

The fixture set carries a new file. The §18.7 rows are directories of
documents, and a directory is not a JSON file, so the publish step packs each
case and its documents into `fixtures/includes.json`. The first runtime
reads the directories; the second reads the packed file; the manifest hashes
the packed file, so the two cannot drift.

### The sites that broke

The site build runs the conformance suite, so it failed on the new rows for
want of a fixture root — a row that fails is a row that fails, even when the
failure is the runner's own setup. The build passes the root now, and the
pages that quote the row count were wrong by five: it is 117 rows, across
six sections.

### Verification performed

| Check | Command | Result |
|---|---|---|
| The first implementation | `npm run conformance` | 117 passed, 0 failed |
| The second implementation | `cd formscript-kotlin && ./gradlew test` | 136 tests, 0 failures |
| The fixture snapshot | `PinTest` in the second implementation | the manifest is the pinned one, and every fixture matches its SHA-256 |
| The specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 17 notes |
| The unit tests | `npx vitest run` | 1112 passed / 30 files |

### Open obligations carried into Cycle 18

- The comparison still runs one way. The JVM publishes nothing, so this
  repository cannot run the comparison itself; it checks that the evidence is
  complete and pinned.
- There is still no single command that runs Spec-15.6 against two binaries.
- The oracle still covers four documents, so most of the cross-runtime
  evidence is still differential.
- Nothing yet measures what a shared module *saves*. The rows show that the
  composition works; they do not show that it is worth a team.

---

## Cycle 18 — Nested includes, and the impact report

### What was built

**An `include` written inside a block was silently ignored.** The loader
expanded the includes at the top level of the form body and nowhere else, so
a module merged inside a `group` produced a form that did not contain the
module — and no diagnostic said so, because the analyzer ignores a statement
it does not recognise as its business. A form that merged three modules into
three groups would have passed every gate and submitted two thirds of its
fields.

The merge now recurses through the block tree, and each include records the
data path of the scope it was written in. That prefix is what says where the
module's declarations land: a `group` adds a level, a `section` and a `page`
do not, because they introduce no data level (Spec-7.14).

The second runtime had the same hole and the same fix, in `ast/Includes.kt`.

**`formscript impact` is new.** It reads a tree of documents — every `.forms`
file under a path, and the includes between them — and answers two questions:

- *What is the graph?* Which modules are there, and which documents depend on
  each of them.
- *What does a change break?* Given two trees, what a change to one breaks in
  the documents that use it.

A change breaks a consumer when the consumer reads a declaration the change
removed, or one whose type changed. The report names the consumer and the path
it reads the declaration by, so the failure is a sentence rather than a diff
to read:

```text
formscript impact — 3 documents, 1 modules, 1 changes
  changed modules/address.forms  city  string → number
            application.forms reads city
            loan.forms reads addr.city

1 breaking change
```

The exit code is 1 when something breaks, so a build can fail on it. That is
the point of the tool: a shared module is a contract, and a contract nobody
checks is a contract nobody keeps.

To find that, the tool resolves what a document *reads* against the scopes it
reads them in, which is the same resolution the analyzer does — so the report
names the declaration a reference actually reaches, not the one it looks like.

### The specification

**Spec-4.53** says where a nested include lands, and §18.7 gains three rows
that pin it: a module merged inside a `group`, inside a `group` with an alias,
and inside a `section` — the last of which keeps the path of the scope around
it.

The revision moved to r21 with them.

### The pin

| | Before | Now |
|---|---|---|
| The revision | r20 | r21 |
| The specification's SHA-256 | `e332de74…` | `47eecf0b…` |
| The manifest's SHA-256 | `6400f7f4…` | `65f2a374…` |
| The commit | `1ba14eed…` | `414783f9…` |

### The sites that broke

Three of them, and none of them was the code:

- The oracle's revision was r20, so the oracle test failed against the new
  specification. The oracle's *answers* are unchanged — none of its four
  documents uses an include — but the revision it certifies is not, and a
  stale certificate is worse than none.
- `docs/marketing/POSITIONING.md` said 23 packages and 112 executed rows. It
  was 24 packages (the loader is the twenty-fourth) and 117 rows, and is now
  120. A number in a document about numbers rots silently.
- The site page that quotes the row count said 117 rows across six sections.
  It is 120 across six sections.

### Verification performed

| Check | Command | Result |
|---|---|---|
| The first implementation | `npm run conformance` | 120 passed, 0 failed |
| The second implementation | `cd formscript-kotlin && ./gradlew test --rerun-tasks` | 140 tests, 0 failures |
| The fixture snapshot | `PinTest` in the second implementation | the manifest is the pinned one, and every fixture matches its SHA-256 |
| The specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 17 notes |
| The unit tests | `npx vitest run` | 1126 passed / 31 files |
| The declared level | `npm run formscript -- level` | the declared level is supported |
| The site | `npm run build:site` | 69 pages, 1256 coverage checks passed |
| The accessibility | `npm run a11y` | 0 violations on 70 pages |

### Open obligations carried into Cycle 19

- The impact report is a TypeScript tool. The second runtime has no
  equivalent, and a report only one implementation can produce is a report
  only one team can trust.
- Nothing yet measures what a shared module *saves*. The rows show that the
  composition works; they do not show that it is worth a team.
- The comparison still runs one way: there is still no single command that
  runs Spec-15.6 against two binaries.
- The oracle still covers four documents, so most of the cross-runtime
  evidence is still differential.
- A module may still only contribute entity blocks and text. A module that
  needs a cross-field rule of its own has to state it in the form that owns
  the data, which is a rule about composition that has not been written down
  anywhere yet.

---

## Cycle 19 — Composition, measured

### What was built

**A measured demonstration that composition changes nothing about a form.**

`examples/composition/` holds one loan application — the §17.2 document,
unchanged — in two shapes: `loan-monolith.forms`, and `loan.forms` with four
shared modules. The composed version moves the identity section, the address
section, the income fields and the guarantor group into modules and includes
them where they were. A second form, the contact form, shares the address
module, which is the point of a shared module: two forms need the same
address rules.

`npm run measure:composition` runs both forms with the same transactions —
the four the §18.5 flagship row uses, plus three that make the form answer
more of itself — and compares everything a runtime produces.

| Surface | | |
|---|---|---|
| the field values | the same | 24 |
| the validity states | the same | 6 |
| the validation error codes | the same | 6 |
| the output document | the same | 14 keys |
| the render intents | the same | 36 |

The four surfaces are the four Spec-15.6 names. The render intents are
checked as well, because the labels of a composed form come from the merged
text catalogue, and that is worth checking rather than assuming.

**The numbers, before and after.**

| | one document | composed |
|---|---|---|
| the loan application | 294 lines, 1 document | 314 lines, 5 documents |
| the address block | 2 copies | 1 copy, read by 2 forms |
| a change to the postcode's type | 2 files to edit, and nothing names the forms | 1 file to edit, 2 forms named |

The cost is twenty lines and four files, and it is a cost worth paying only
when two forms need the same part. That is in the demonstration rather than
hidden in it: a form that is only one form should stay one document.

**The impact report learned to read a contract, not only a type.**

The report said nothing about a change from `string(2..10)` to
`string(4..10)`, because it compared the *type* of a declaration and the
type of both is `string`. A declaration's contract is its type, its rules
and its options; a change to any of them can break a consumer, and a change
to the label cannot. The report now compares the contract — the shape of the
statements that declare it, with the spans removed — and says "the rules
changed" when the type held and the rules moved.

The spans had to go: a statement's span in this parser runs to the end of
the next token, so the text of `type = string` is `type = string }` in one
document and `type = string,` in another. Comparing the text of a
declaration therefore reported a change whenever a label was added next to
it. Comparing the shape does not.

### Verification performed

| Check | Command | Result |
|---|---|---|
| The unit tests | `npx vitest run` | 1128 passed / 31 files |
| The first implementation | `npm run conformance` | 120 passed, 0 failed |
| The declared level | `npm run formscript -- level` | the declared level is supported |
| The specification consistency | `npm run verify:spec` | 0 errors, 0 warnings, 17 notes |
| The site | `npm run build:site` | 69 pages, 1256 coverage checks passed |
| The accessibility | `npm run a11y` | 0 violations on 70 pages |
| The measurement | `npm run measure:composition` | the four surfaces are the same |

### Open obligations carried into Cycle 20

- The impact report is a TypeScript tool. The second runtime has no
  equivalent, and a report only one implementation can produce is a report
  only one team can trust.
- The measurement compares one form against itself. It does not yet measure
  a form that a *team* maintains: how many forms share a module across a
  repository, and what the module graph of a real estate looks like.
- The comparison still runs one way: there is still no single command that
  runs Spec-15.6 against two binaries.
- The oracle still covers four documents, so most of the cross-runtime
  evidence is still differential.
- A module may still only contribute entity blocks and text. A module that
  needs a cross-field rule of its own has to state it in the form that owns
  the data, which is a rule about composition that has not been written down
  anywhere yet.

---

## Cycle 20 — The oracle, extended, and Spec-15.6 against both runtimes

### What was built

**The oracle holds seven documents.** It held four, and the four covered a
number, a choice, a repeat and a boolean. The three that were added cover
ground the four did not:

| Document | What it pins |
|---|---|
| `enketo-setvalue-triggered-by-calc` | a derived field takes the value of the field it reads, and is recomputed when that value changes (Spec-7.4) |
| `enketo-repeat-relevant-select1` | a group contributes a data level (Spec-7.14); a guard is read in the element of the repeat it is written in (Spec-9.12); an inapplicable field is omitted and an empty one is an explicit null (Spec-4.35) |
| `enketo-repeat-calc` | a repeat projects its elements as JSON objects (Spec-4.45), and an integer is carried as the canonical decimal string (Spec-4.36) |

**The oracle found a misreading, and it was mine.** One of the new runs
expected *no* output document, on the reading that a form with an unanswered
required field cannot be submitted and so has no output document
(Spec-10.13). The implementation produced one. The implementation is right
and the reading was not: Spec-5.2 makes the content of an input field that
was never answered `empty`, and only `unparsed` and `failed` keep a form
from having an output document (Spec-4.35). **A form that is not submittable
still has an output document.** The distinction is worth a row of its own,
so the oracle now pins it — and the second runtime agrees with the first
about it, which is worth more than it sounds: the Kotlin comparison is
stricter than the TypeScript one about a key that is absent rather than
null, so the two of them agreeing about it is not an accident of the
comparison.

**`npm run conformance:cross` runs Spec-15.6 against both binaries.** It
runs the suite of §18 in this repository, runs the suite of the second
runtime in the Kotlin repository, and checks that both repositories hold the
same pinned fixtures — the same revision and the same hashes. One verdict,
and the exit code says whether the obligation is discharged:

```text
FormScript — Spec-15.6, both runtimes

  the first runtime — TypeScript, this repository
    18.1     50 passed,    0 failed  pass
    18.2     24 passed,    0 failed  pass
    18.3     32 passed,    0 failed  pass
    18.4      5 passed,    0 failed  pass
    18.5      1 passed,    0 failed  pass
    18.7      8 passed,    0 failed  pass
    total   120 passed,    0 failed

  the second runtime — Kotlin, D:\Trugraph\formscript-kotlin
    suite   140 tests,    0 failed  pass

  the pin
    this repository   r21
    the second one    r21
    the same fixtures  yes

both runtimes satisfy the same pinned revision of the specification — r21
```

The CI has a job for it: it checks out both repositories, builds the
reference implementation, and runs the command.

### Verification performed

| Check | Command | Result |
|---|---|---|
| The unit tests | `npx vitest run` | 1139 passed / 31 files |
| The oracle | `npx vitest run packages/formscript-engine/test/oracle.test.ts` | 28 passed — 7 documents, 15 runs |
| The first implementation | `npm run conformance` | 120 passed, 0 failed |
| The second implementation | `cd formscript-kotlin && ./gradlew test --rerun-tasks` | 140 tests, 0 failures |
| Both, together | `npm run conformance:cross` | both satisfy the same pinned revision, r21 |
| The declared level | `npm run formscript -- level` | the declared level is supported |

### Open obligations carried into Cycle 21

- The oracle is seven documents out of 232. Until it covers the corpus, the
  cross-runtime evidence is still mostly differential: the corpus fixtures
  carry the first implementation's own answers, so they catch a divergence
  and not a shared misreading. The oracle is the instrument that catches a
  shared misreading, and it is still a handful of documents.
- The impact report is a TypeScript tool. The second runtime has no
  equivalent, and a report only one implementation can produce is a report
  only one team can trust.
- The measurement compares one form against itself. It does not yet measure
  a form that a *team* maintains: how many forms share a module across a
  repository, and what the module graph of a real estate looks like.
- A module may still only contribute entity blocks and text. A module that
  needs a cross-field rule of its own has to state it in the form that owns
  the data, which is a rule about composition that has not been written down
  anywhere yet.


## Cycle 21 — Parameters, and a cross-runtime job that could read both repositories

**Status:** complete.

### What was done

**The cross-runtime job was red, and the reason was a credential.** The `cross`
job checked out `bazokhan/formscript-kotlin` with the workflow's own
`GITHUB_TOKEN`. That token is scoped to the repository the workflow runs in, so
the checkout of the second private repository failed with "Not Found" and the
job never reached the conformance run. A **read-only deploy key** replaces it:
the key grants that job nothing but the contents of that one repository, and
nothing anywhere else, which is narrower than any personal access token would
have been. The public host keys are GitHub's own, taken from
`https://api.github.com/meta`.

**A module may now declare parameters.** Composition reuses a module by path,
and the path was the only thing that could vary between two uses of one
module. An applicant's address and an employer's address are the same shape
with the same rules, but they are not the same form: one is required, the
other is not; one is labelled "Address of applicant", the other "Address of
employer". Without parameters the only way to get that was to copy the module
file and edit the copy — the duplication composition exists to remove.

```forms
form address version = "1.0" {
  param street_label = "Street"
  param street_required = true

  field street {
    type     = string
    label    = street_label
    required = street_required
  }
}
```

```forms
include "./address.forms" as applicant with {
  street_label = "Address of applicant"
}
```

The design is in [`PARAMETERS.md`](../docs/PARAMETERS.md). The decision that
shapes everything else is that **the value is substituted when the module is
merged**: the merged form holds no parameter, so it is the tree an author
would have written by hand, and the runtime of the merged form is the runtime
of an ordinary form. Nothing about the data plane changes, in either runtime,
because neither runtime ever learns that parameters exist.

The alternative — a parameter as a runtime constant — is more expressive, and
it was rejected for the guarantee it costs. It would put a new declaration
kind into the scope model, the type checker and the evaluator of every
runtime, for a benefit the composition step already provides: a module on its
own is analysed with its declared values.

Every value of a parameter is a **literal**, or the name of a parameter of the
including document. A value is written in the including form's scope and
lands in the module's scope; a literal has no scope, so it cannot be captured
by a name the module happens to use, and two implementations cannot disagree
about what it means.

The specification moved to **r22** with it: §4.16 and Spec-4.54 to
Spec-4.62, `param` and `with` as soft keywords, five new error codes
(`E-SYN-09`, `E-REF-05` to `E-REF-08`) and `E-REF-09` for a document that
declares parameters and was never composed. The statement count is 343.

**Seven rows were added to §18.7**, because a parameter only means something
where a module is included with a value:

| Row | What it holds |
|---|---|
| `parameterized` | the declared value is used |
| `parameterized-supplied` | the supplied value is used |
| `parameterized-twice` | one module, two values, two output paths |
| `parameter-unknown` | `E-REF-05` |
| `parameter-no-value` | `E-REF-06` |
| `parameter-not-literal` | `E-REF-08` |
| `parameter-name-clash` | `E-REF-07` |

**The second runtime reached the same place, and found a gap of its own.** The
comparison of a whole output document had never been exercised there: the rows
compared *keys*, and a Java map prints as `{street=Main Street}` rather than
as JSON. Three of the new rows compare whole documents, so the comparison is
now made against the JSON model, with numbers compared by value so that `1.50`
and `1.5` are the same number.

### Verification performed

| Check | Command | Result |
|---|---|---|
| The unit tests | `npx vitest run` | 1150 passed / 32 files |
| The specification | `npm run verify:spec` | 0 errors, 0 warnings, 17 notes |
| The first implementation | `npm run conformance` | 127 passed, 0 failed |
| The second implementation | `cd formscript-kotlin && ./gradlew test --rerun-tasks` | 151 tests, 0 failures |
| Both, together | `npm run conformance:cross` | both satisfy the same pinned revision, r22 |
| The published fixtures | `npm run corpus:fixtures` | revision r22, 232 corpus documents |
| The declared level | `npm run formscript -- level` | the declared level is supported |

### Open obligations carried into Cycle 22

- The oracle is seven documents out of 232. Until it covers the corpus, the
  cross-runtime evidence is still mostly differential: the corpus fixtures
  carry the first implementation's own answers, so they catch a divergence
  and not a shared misreading. The oracle is the instrument that catches a
  shared misreading, and it is still a handful of documents.
- The impact report does not follow a parameter. It compares the contract of a
  declaration, and a module's declaration now reads `default = street_default`
  — a name the reader has to resolve by looking at the include. Renaming a
  parameter is reported as a change to the declaration that uses it, but the
  report does not yet name the *includes* that supply the value, which are the
  things that break.
- The impact report is a TypeScript tool. The second runtime has no
  equivalent, and a report only one implementation can produce is a report
  only one team can trust.
- A parameter's value is a literal. A module that needs a value which depends
  on the form cannot have one; it must read the fields of the form that
  includes it instead, which is possible but not obvious, and the
  specification does not yet say so in the place a reader would look.
- The measurement compares one form against itself. It does not yet measure
  a form that a *team* maintains: how many forms share a module across a
  repository, and what the module graph of a real estate looks like.
- A module may still only contribute entity blocks and text. A module that
  needs a cross-field rule of its own has to state it in the form that owns
  the data, which is a rule about composition that has not been written down
  anywhere yet.

## Cycle 22 — The impact report follows a parameter

**Status:** complete.

### What was done

**A parameter is part of the contract of the module that declares it, and the
change-impact report said nothing about it.** The report compares the contract
of a declaration — its type, its rules and its options — and names the
documents that read it. A parameter is not a declaration, so a rename read as
a change to every declaration that used the parameter, and a changed value
read as nothing at all.

Now the report says which is which. A document that **supplies** a value for a
parameter depends on the module declaring it; a document that supplies none
**takes the value the module declares**. So a change to a declared value
reaches the documents that take it and not the ones that bring their own, and
a parameter that is removed or renamed breaks the documents that supply it:

```text
formscript impact — 3 documents, 1 modules, 1 changes
  changed modules/address.forms  street_default  "Main Street" → "Broadway"
            application.forms takes the declared value of street_default

1 breaking change
```

A reference to a parameter is a marker in a contract rather than a name, so a
rename is reported against the parameter and not against every declaration
that reads it.

**The specification moved to r23**, for a reason the implementations had
already settled and the words had not. A parameter's value belongs to the
`include` that names the document and not to the document: one module
included twice is two uses, and each use may have its own value. Both
implementations bind the value per include, as the module is expanded, and the
`parameterized-twice` row of §18.7 holds in both. The words now say it.

The rationale also says what to reach for **instead of** a parameter when the
value depends on the form: the fields of the form that includes it, because
reference resolution walks outward (Spec-6.20). The rule that a value is a
literal reads, on its own, like a dead end.

**A NUL byte was in the source of the impact report.** It separated the
consumer from the reference in the key that deduplicates a use, which is
right, and it was invisible: a reader saw `${use.consumer}${use.reference}`
and could not tell that the two were not joined directly. It is an escape
now, and the separator is visible.

### Verification performed

| Check | Command | Result |
|---|---|---|
| The unit tests | `npx vitest run` | 1154 passed / 32 files |
| The specification | `npm run verify:spec` | 0 errors, 0 warnings, 17 notes |
| The first implementation | `npm run conformance` | 127 passed, 0 failed |
| The second implementation | `cd formscript-kotlin && ./gradlew test --rerun-tasks` | 151 tests, 0 failures |
| Both, together | `npm run conformance:cross` | both satisfy the same pinned revision, r23 |
| The declared level | `npm run formscript -- level` | the declared level is supported |

### Open obligations carried into Cycle 23

- The oracle is seven documents out of 232. Until it covers the corpus, the
  cross-runtime evidence is still mostly differential: the corpus fixtures
  carry the first implementation's own answers, so they catch a divergence
  and not a shared misreading. The oracle is the instrument that catches a
  shared misreading, and it is still a handful of documents.
- The impact report names the documents that include a module directly. A
  document that reaches the module through another module is named by that
  module, and the module graph shows the chain — but the report does not say
  "this document takes the value of that parameter" across two levels.
- The impact report is a TypeScript tool. The second runtime has no
  equivalent, and a report only one implementation can produce is a report
  only one team can trust.
- There is no example of a parameterised composition in the tree the
  measurement runs on, and no example a reader can copy. The feature is in
  the specification and in the conformance rows; it is not in
  `examples/`, where the composition story is told.
- The measurement compares one form against itself. It does not yet measure
  a form that a *team* maintains: how many forms share a module across a
  repository, and what the module graph of a real estate looks like.
- A module may still only contribute entity blocks and text. A module that
  needs a cross-field rule of its own has to state it in the form that owns
  the data, which is a rule about composition that has not been written down
  anywhere yet.

---

## Cycle 23 — The oracle checks all four surfaces, and the hole it found

**Status:** complete.

### What was done

**The oracle checked one surface out of four.** Spec-15.6 asks two conforming
runtimes to produce identical *field values*, *validity states*, *validation
error codes* and *output documents*. The oracle — the instrument that judges a
runtime against the **words** of the specification rather than against the first
implementation's answers — checked the output document and nothing else. A
runtime that agreed on the output and disagreed on every validity state would
have passed it.

Each of the nineteen runs now states all four surfaces:

| Surface | What the run states | The specification |
|---|---|---|
| Field values | the content, the applicability, the Touched flag, and the value an expression reads, for every field of the form | Spec-5.2, Spec-5.8 |
| Validity states | `$form.valid`, whether the form is submittable, the first failing field, the invalid fields, the pending fields | Spec-10.13, Spec-10.16, Spec-10.17 |
| Error codes | every violation as `path: code`, and every deferred constraint | Spec-10.5, Spec-5.12 |
| Output documents | the document itself, as before | Spec-4.35 |

The two absences are told apart in the values — `null` is not `inapplicable`
(Spec-5.22) — and a number is its canonical decimal form (Spec-5.32). The
second runtime now checks the same four surfaces against the same file, in its
own suite, and not the output document alone.

**The oracle found a hole in the specification on its first run.** A field whose
content is `unparsed` — one the user typed into a number field, where the type
refused it — was:

- kept, with the raw text, so that typing is not lost (Spec-5.6) ✓
- read as `null` by other expressions (Spec-5.6) ✓
- **judged `valid`**, so the form was valid and submittable ✗
- **reported under no code at all** ✗
- and the output document was correctly withheld (Spec-4.35) ✓

Three statements wanted that field to be invalid — Spec-4.35 ("blocks
submission"), Spec-5.6 ("is itself a type finding") and the `E-EVAL-05` row of
§14.6 ("the field is invalid by type finding") — and the derivation of validity
in Spec-5.11 could not produce `invalid` from it, because it read only the
applicability and the constraint outcomes. A field with no constraints at all
was `valid` by derivation, whatever it held. The hole was in the **words** as
much as in the code, and the words are now closed:

- **§5.2.1** — the validity table names the content axis: `invalid` means a
  binding constraint fails **or** the content is `unparsed` or `failed`.
- **Spec-5.11** — the derivation yields `invalid` for those contents.
- **Spec-5.6** — the finding is reported *against the field*, under `E-EVAL-05`.
- **Spec-4.35** — the sentence cites the invalidity, so the reason a form is not
  submittable is written down.
- **Spec-10.13** — "every active, **required** field is valid" became "every
  active field is valid", with a `pending` field carved out. The word
  "required" let a field that was *not* required but held the wrong type pass,
  which contradicted Spec-4.35.
- **§14.6** — the `E-EVAL-05` row says the finding is reported against the field.

The specification is at **r24**. The engine judges such a field invalid, reports
the finding against it under `E-EVAL-05`, judges no constraint on it — there is
no value to test — and the form is neither valid nor submittable. The second
runtime does the same.

**A snapshot that did not restore the state it described.** A date entered as
text is serialised as that text (Spec-4.46). The first implementation kept the
text in the data plane and turned it into an instant on the way back in, so a
form that was saved and reloaded produced a different output document:

```text
before the restore   {"d":"2024-01-01"}
after the restore    {"d":"2024-01-01T00:00:00.000Z"}
```

A snapshot that does not restore the state it describes is not save-and-resume
(Spec-8.24). The restore keeps the text now, in both runtimes, and the output
document is the same on both sides of a save.

**The command line now shows the code of a violation.** `formscript run` printed
the path and the message of a violation and not its code, and the code is the
part two runtimes have to agree on (Spec-15.6). It is printed now.

**The cross job in CI was racing the second repository's push.** The two
repositories are pushed in one breath, and the order is not the order of the
workflow: the second runtime's repository is pushed after this one, so a cross
job that starts at once can find it one push behind. The check was right either
way — the obligation is only discharged when both hold the same pinned fixtures
— and it reported a true negative: the two repositories really did hold r24 and
r23 at that moment. The job now waits for the push it is waiting for, fetching
the second repository again on each attempt, and the wait costs nothing in the
ordinary case, because the first comparison already matches.

### Verification performed

| Check | Command | Result |
|---|---|---|
| The unit tests | `npx vitest run` | 1167 passed / 32 files |
| The specification | `npm run verify:spec` | 0 errors, 0 warnings, 17 notes |
| The first implementation | `npm run conformance` | 127 passed, 0 failed |
| The second implementation | `cd formscript-kotlin && ./gradlew test --rerun-tasks` | 152 tests, 0 failures |
| Both, together | `npm run conformance:cross` | both satisfy the same pinned revision, r24 |
| The declared level | `npm run formscript -- level` | the declared level is supported |
| The site | `npm run build:site` | 69 pages, 1276 coverage checks |
| Accessibility | `npm run a11y` | 0 violations on 70 pages |
| Both workflows | `gh run list` | the TypeScript workflow green on four jobs, the Kotlin workflow green |

### Open obligations carried into Cycle 24

- The oracle is still seven documents out of 232. It now checks four surfaces
  instead of one, which is four times the evidence, and it is still seven
  documents. The corpus fixtures are differential: they catch a divergence and
  not a shared misreading, and the oracle is the instrument that catches a
  shared misreading.
- The oracle has no document that exercises a `choice` bound to a source, a
  cross-field constraint, or a `group` that is not a repeat's parent. The
  features are in the corpus and in the conformance rows, and they are not in
  the instrument.
- A type finding is a violation, and a violation carries the kind of the
  constraint that failed. The kind of a type finding is `type`, which is not a
  constraint kind, and the renderers show a violation's message without asking
  what kind it was.
- The specification's rule for a `date` on the wire is two sentences that pull
  in different directions for a value the runtime computed: "a `date` is
  serialised as `YYYY-MM-DD`" and "a `datetime` that the runtime computed — a
  moment, such as the result of `now()` or `today()` — is serialised in UTC
  with exactly three fractional digits". Both runtimes serialise a computed
  `today()` as the instant, and both serialise an entered date as its text,
  and the words should say which is which without a reader having to decide.
- The impact report names the documents that include a module directly, and
  does not say "this document takes the value of that parameter" across two
  levels. The second runtime has no equivalent of the report at all.

---

## Cycle 24 — The oracle covers the features the corpus exercises and it did not

**Status:** complete.

### What was done

**The oracle had no document for a constraint that reads another field, and
none for a group that is not a repeat's parent.** The corpus has 232 documents
and a hundred and thirty-odd of them carry a cross-field constraint or a group
of their own. The oracle carried seven documents, and none of them had either.
The instrument that catches a shared misreading was not looking at two of the
features the corpus exercises most.

The oracle now carries nine documents and twenty-five runs:

| Document | What it exercises |
|---|---|
| `enketo-constraint-dependency` | a `custom` constraint that reads another field, and the field it reads changing under it |
| `enketo-pages-nolabel` | two `group`s that are not a repeat's parent, so each contributes a data level of its own |
| `enketo-setvalue-triggered-by-calc` | a write to a derived field, which the runtime rejects (Spec-7.4) |

**The oracle now states the diagnostics too.** A run names the codes the
transaction reports, and not only the codes the fields carry. The case that
made it necessary is the write to a derived field: nothing about the field
changes, so the four surfaces of the field values, the validity states and the
output document are all the same whether the write was accepted or rejected —
and the rejection is the whole of the difference. It is reported under
`E-STATE-01`, and the run says so.

**The cross-field constraint is judged again when the field it reads changes.**
The `validate` expression is a derived node in the graph of §9.2, and the
graph carries the edge from the value it reads to the constraint that reads
it, so one topological pass judges the constraint after the value it reads has
settled. A run where the other field breaks the rule and this one holds an
answer gives `E-VAL-02` against the field, and the field's own value is still
projected: only `unparsed` or `failed` content withholds an output document.

**One case is left out on purpose.** A `custom` constraint over a field that
holds nothing is not stated in the specification: §10 says a constraint whose
`when` is false does not run, and says nothing about a constraint over an
empty field. The two implementations agree that a value-based constraint over
an empty field has nothing to compare and is not judged, and that a `custom`
constraint is judged whatever the field holds — but the words do not say it,
and a run that pins one side of a silence is not a run the specification
gives. The case is named in the obligations below, and it belongs to the
revision that says it.

### Verification performed

| Check | Command | Result |
|---|---|---|
| The unit tests | `npx vitest run` | 1175 passed / 32 files |
| The specification | `npm run verify:spec` | 0 errors, 0 warnings, 17 notes |
| The first implementation | `npm run conformance` | 127 passed, 0 failed |
| The second implementation | `cd formscript-kotlin && ./gradlew test --rerun-tasks` | 152 tests, 0 failures |
| Both, together | `npm run conformance:cross` | both satisfy the same pinned revision, r24 |
| The declared level | `npm run formscript -- level` | the declared level is supported |
| The site | `npm run build:site` | 69 pages, 1276 coverage checks |
| Accessibility | `npm run a11y` | 0 violations on 70 pages |

### Open obligations carried into Cycle 25

- The specification says nothing about a constraint over a field that holds
  nothing. A value-based constraint has nothing to compare and is not judged;
  a `custom` constraint may read another field, and is judged whatever the
  field holds. Both implementations agree, and the words do not say it. The
  rule belongs in §10, and the oracle's case for it belongs with it.
- The catalogue's `E-STATE-01` row cites §7.1, and the rule it describes is
  Spec-7.4.
- The catalogue does not say which code a kind of constraint reports. The
  messages carry it — `E-VAL-01` for `required`, `E-VAL-04` for
  `accepted`, `E-VAL-03` for the cross-field kinds, `E-VAL-02` for the
  rest — and both implementations read the messages that way, but a runtime
  that read them differently would report the same failure under another code.
- The oracle has no document with a `choice` bound to a `source`. The
  corpus has a hundred and four, and the case is the choice set of a field
  whose source has not resolved: the set is empty (Spec-11.7), and the field
  is judged against an empty set. **Corrected in Cycle 25:** the number is
  wrong and the premise is wrong with it. No document of the corpus declares
  a `source` at all, and a `choice` cannot be bound to one — Spec-7.13 says a
  `choice` MUST NOT declare `options` or `optionsFrom`. The case that was
  really missing was the choice set of a field that declares `options`, and
  the rule behind it was not implemented at all.
- The specification's rule for a `date` on the wire is two sentences that pull
  in different directions for a value the runtime computed: "a `date` is
  serialised as `YYYY-MM-DD`" and "a `datetime` that the runtime computed — a
  moment, such as the result of `now()` or `today()` — is serialised in UTC
  with exactly three fractional digits". Both runtimes serialise a computed
  `today()` as the instant, and both serialise an entered date as its text,
  and the words should say which is which without a reader having to decide.
- The impact report names the documents that include a module directly, and
  does not say "this document takes the value of that parameter" across two
  levels. The second runtime has no equivalent of the report at all.

## Cycle 25 — The choice set constrains the value, and the words say so

**A field's choice set constrained nothing.** Spec-4.24 says that `options`
constrains a field's value to one of the option keys. Neither runtime
enforced it. A field that declared `options = ["a" = "A"]` accepted the value
`z`, the form was valid, the form was submittable, and the output document
carried `z`:

```text
before   field country { type = string, options = ["nl" = "Netherlands", "usa" = "United States"] }
         assigned "de"
after    validity valid, no violation, output {"country":"de"}
```

The specification never said what such a value is. It said that the choice
set constrains the value, and it did not say what a value outside the set
reports, whether the field is invalid, or whether the output document keeps
the value. So the two implementations agreed on nothing, and a third
implementation that read Spec-4.24 and enforced it would have disagreed with
both.

**§10.7 says what the choice set does.** A field whose choice set is not
empty — the option keys of its `options`, or the values its `source` yielded —
accepts only values among those keys. A value outside them violates the choice
set: the field is `invalid` (Spec-5.11), the violation is reported under
`E-VAL-02`, and the value keeps its content and is still projected into the
output document (Spec-4.35). The choice set does not change the field's type:
a value among the keys that does not fit the declared type is a type finding
(Spec-5.6), and a value that fits the type but is not among the keys violates
the choice set.

**§10.7 says what an empty choice set does.** A field whose choice set is
empty accepts any value of its declared type. The set is empty when the field
declares neither `options` nor `optionsFrom` (Spec-4.27), when its source has
not resolved (Spec-11.7), when its source failed (Spec-11.11), and when its
source yielded no values (Spec-4.28). Spec-4.27 already said this for the
first case; the rest of the cases are the same rule seen from the runtime.

**§10.8 says what a constraint over a field that holds nothing does.** This
was the silence the previous cycle named, and it is now closed in three
parts:

- A constraint that judges the field's own value — `min`, `max`,
  `minLength`, `maxLength`, `pattern`, `email`, `phone`, `url`, `unique`,
  `in`, `notIn`, `multipleOf`, and the choice set — is **vacuous** when the
  field's content is `empty`: it is not evaluated, and it neither passes nor
  fails.
- `required` and `accepted` judge whether the field was answered, and are
  evaluated whatever the field holds. A `custom` constraint is evaluated
  whatever the field holds, and an absent result is valid (Spec-10.6).
- A cross-field constraint whose comparison is absent is **deferred**
  (Spec-10.33). `equal`, `notEqual` and `cross` compare two values; when
  either is absent the comparison is absent (Spec-5.23), so the constraint
  cannot be judged. It is reported under `E-VAL-05` and the field is
  `pending` rather than `invalid`.

The last part fixes a defect both runtimes had. A `notEqual` over two
unanswered fields compared two absent values and found them different, so
the field was invalid and the form was not submittable before anybody had
typed anything. A form that cannot be submitted before anybody has typed
anything is a form nobody can submit. The comparison is now absent, the
constraint is deferred, and the form is pending and submittable.

**The catalogue now says which code a kind of constraint reports.** §14.6
carries a table of the kinds and the codes: `required` is `E-VAL-01`,
`accepted` is `E-VAL-04`, the cross-field kinds are `E-VAL-03`, and the rest
— with the choice set — are `E-VAL-02`. The messages carried this mapping
before, and both implementations read the messages that way, but a runtime
that read them differently would report the same failure under another code
and agree with the other runtime on everything else. The `E-STATE-01` row now
cites Spec-7.4, the rule it describes, rather than §7.1, where `field` is
defined.

**The corpus answers a field with a choice set with one of its option keys.**
The filled run assigned the string `example` to every field it could, and
`example` is not among the option keys of the sixty-eight fields of the
corpus that declare `options`. A fill the form forbids is not an answer any
person could have given, and the fixture said about the generator rather
than about the form. The filled run now answers with a permitted key, as it
already answered an `enum` field with a member of the enum.

**The oracle carries the three rules.** A new document,
`examples/constraints.forms`, holds a field with a choice set, a field that
compares itself with another, and a field with a bound, and six runs state
what the specification says for each: nothing answered, a value inside the
choice set, a value outside it, the comparison holding, the comparison
failing, and the bound failing. The expected values were written from the
specification before the runtime was run, and the runtime agreed with them on
every one of the six. The oracle is at ten documents and thirty-one runs.

The specification is at **r25**, with 347 statements.

### Verification performed

| Check | Command | Result |
|---|---|---|
| The unit tests | `npx vitest run` | 1193 passed / 32 files |
| The specification | `npm run verify:spec` | 0 errors, 0 warnings, 14 notes |
| The first implementation | `npm run conformance` | 127 passed, 0 failed |
| The second implementation | `cd formscript-kotlin && ./gradlew test --rerun-tasks` | 155 tests, 0 failures |
| Both, together | `npm run conformance:cross` | both satisfy the same pinned revision, r25 |
| The declared level | `npm run formscript -- level` | the declared level is supported |
| The corpus | `npm run corpus:fixtures` | r25, 232 documents |
| The site | `npm run build:site` | 69 pages, 1280 coverage checks |
| Accessibility | `npm run a11y` | 0 violations on 70 pages |

### Open obligations carried into Cycle 26

- The specification's rule for a `date` on the wire is two sentences that pull
  in different directions for a value the runtime computed: "a `date` is
  serialised as `YYYY-MM-DD`" and "a `datetime` that the runtime computed — a
  moment, such as the result of `now()` or `today()` — is serialised in UTC
  with exactly three fractional digits". Both runtimes serialise a computed
  `today()` as the instant, and both serialise an entered date as its text,
  and the words should say which is which without a reader having to decide.
- The impact report names the documents that include a module directly, and
  does not say "this document takes the value of that parameter" across two
  levels. The second runtime has no equivalent of the report at all.
- The specification says that a `source` that yields no values leaves the
  field with an empty choice set (Spec-4.28) and that a source that failed
  leaves the fields that depend on it without one (Spec-11.11). Both are
  now the same rule in §10.7, but no document of the corpus declares a
  `source`, so no run of the oracle or the corpus exercises a choice set that
  was resolved at runtime rather than declared.
- The catalogue's codes are now mapped to the kinds of constraint, but the
  `severity` of a constraint — a `warn` prefix, §10.5 — is not in the
  catalogue, and a runtime that read the severity from somewhere else would
  report the same failure with a different severity.

## Cycle 26 — A computed date is a moment, and a warning does not stop a form

**Three holes, found by holding the words against the runtimes.**

**Spec-4.46 contradicted itself.** The rule for a date on the wire said two
things that pull in different directions:

```text
before   Spec-4.46: A `date` or a `datetime` value MUST be serialised as a
         string in RFC 3339 form. A `date` is serialised as `YYYY-MM-DD`. A
         `datetime` that the runtime computed — a moment, such as the result
         of `now()` or `today()` — MUST be serialised in UTC with exactly
         three fractional digits, `YYYY-MM-DDTHH:MM:SS.sssZ`.
```

`today()` is both a date and a moment, so the two sentences disagreed about
it. Both runtimes serialised it as the instant, and Spec-6.35 and Spec-6.56
already said that `today()` returns the UTC *date* of the transaction
timestamp and that only a computed date is a `date` rather than its own source
text. The sentence that was the odd one out was the sentence and not the
code. Spec-4.46 now says which is which: a `date` or a `datetime` that was
entered as text is serialised as that text, and one the runtime computed is a
moment and is serialised as the instant. No statement number moves.

**The oracle could not pin a computed value.** It ran at whatever moment it
happened to run at, so `today()` was a different value every time the suite
ran, and two runtimes running a second apart would have disagreed about it. The
fixture now names the instant every run is evaluated at —
`2026-03-04T05:06:07.890Z` — and both runtimes read it, so a value the
runtime computed is a fact the oracle can state rather than a race it has to
avoid.

**A warning stopped the form.** §10.5 said that a constraint of severity
`warning` does not block submit. §5.2.1, Spec-5.11, Spec-10.13 and
Spec-10.18 made every failing constraint invalid whatever its severity, and
both runtimes implemented that. So `warn max = 250_000` on the annual income
of the loan example made the field invalid:

```text
before   field annual_income { ... validate { required when ...; min = 6000; warn max = 250_000 } }
         assigned 300000
         the field was invalid, and it was among the form's invalid fields
after    the field is valid, and carries one violation: E-VAL-02, severity `warning`
         the same bound without the `warn` prefix still invalidates the field
```

A warning is guidance. Guidance does not stop a form from being submitted,
and §10.5 said so in the first place.

### What was done

**The words now agree with themselves.** The table of the four validity states
in §5.2.1, the derivation in Spec-5.11, Spec-10.13 and Spec-10.18 all say
that only a constraint of severity `error` invalidates a field or blocks
submission. A constraint outcome carries the severity of the constraint that
produced it, in both runtimes. A deferral stays severity-agnostic: a deferred
constraint makes the field `pending` whatever its severity.

**The oracle carries the two new rules, and a clock.** Two documents were
added. `examples/dates.forms` holds a computed date, a computed datetime and
an entered date in one output document, so the two wire forms sit side by side
and the specification says which is which. `examples/warnings.forms` holds a
field with a warning that fails: the violation is reported under `E-VAL-02`
with the severity `warning`, the field is `valid` and the form is submittable.
The expected values were written from the specification before the runtime was
run, and both runtimes agree with every one of them. The oracle is at twelve
documents and thirty-five runs.

**The closing line names the revision, and something checks it.** The closing
line of the specification said r24 while the text was at r26. The r19 revision
found the same drift — the line had said r7 while the text was at r18 — fixed
it by hand, and said that it was the one line in the file that could drift
unnoticed, because nothing checked it. Two revisions later it had drifted
again. It says r26 now, and the specification linter compares the closing line
with the revision history and fails when the two disagree.

**A violation's severity is compared now, not only its code.** Spec-10.18
says a constraint declared with the `warn` prefix carries the severity
`warning` and every other constraint carries `error`, and both runtimes
agreed with that — but the oracle compared a violation's path and code, and
so did the corpus, so a runtime that labelled every violation `warning` would
have passed both. The oracle's code surface now carries the severity, and so
does the corpus's. The oracle's eleven codes were written by hand out of the
specification before the runtime was run: the only `warn` constraint in the
oracle is the one in the warnings document, so every code there is a warning
and every code anywhere else is an error.

**The second runtime's README had drifted.** Its pin table said revision 19
while the pin said 24. It states the pin now, and a test checks that it does,
so the table cannot drift again. The README also named a stale commit in its
refresh snippet, and left the §18.7 rows out of the table of the rows that
runtime runs.

**The published counts were behind the work.** The oracle was called seven
documents on the site and in the marketing pages when it held twelve, the
pinned revision was called r24 when it was r26, and the build log's own
header said r24.

### Verification performed

| Check | Command | Result |
|---|---|---|
| The unit tests | `npx vitest run` | 1214 passed / 32 files |
| The specification | `npm run verify:spec` | 0 errors, 0 warnings, 14 notes |
| The first implementation | `npm run conformance` | 127 passed, 0 failed |
| The second implementation | `cd formscript-kotlin && ./gradlew test --rerun-tasks` | 158 tests, 0 failures |
| Both, together | `npm run conformance:cross` | both satisfy the same pinned revision, r26 |
| The declared level | `npm run formscript -- level` | the declared level is supported |
| The corpus | `npm run corpus:fixtures` | r26, 232 corpus documents |
| The oracle | `npx vitest run packages/formscript-engine/test/oracle.test.ts` | 49 passed — 12 documents, 35 runs |
| The site | `npm run build:site` | 69 pages, 1281 coverage checks |
| Accessibility | `npm run a11y` | 0 violations on 70 pages |

The specification is at **r26**, with 347 statements, and no statement number
moved.

### Open obligations carried into Cycle 27

- The impact report names the documents that include a module directly, and
  does not say "this document takes the value of that parameter" across two
  levels. The second runtime has no equivalent of the report at all: it has no
  CLI. Both are tool-parity work, and neither is done.
- No document of the corpus declares a `source`, so no run of the oracle or
  the corpus exercises a choice set that was resolved at runtime rather than
  declared. The rule is now the same rule in §10.7, and no run proves it.
- The corpus's 424 violations are all of severity `error`: no converted form
  of the corpus declares a `warn` constraint, because a questionnaire
  converted from XForms cannot carry one. The corpus's severity comparison
  therefore catches a runtime that mislabels every violation and nothing more.
  The warning path is covered by the oracle alone.
- The oracle is twelve documents out of 232. Until it covers the corpus, the
  cross-runtime evidence is mostly differential: the corpus fixtures carry the
  first implementation's own answers, so they catch a divergence and not a
  shared misreading.

## Cycle 27 — A failed source carries its failure, and the report says who includes a module

**Three things, found by holding the words against the runtimes and by
reading a report against the tree it described.**

**A source that failed and a source that yielded nothing were the same
state.** Spec-11.11 says that a source that fails to resolve leaves the fields
that depend on it without a choice set and that the failure is reported as
`E-IO-01`, and that a field whose source failed is not in the state of a field
whose source yielded no values. Neither runtime reported the failure:

```text
before   a field whose source failed   choice set empty, not pending, no diagnostic
         a field whose source yielded   choice set empty, not pending, no diagnostic
         nothing                          the same state
after    a field whose source failed   choice set empty, not pending, E-IO-01
         a field whose source yielded   choice set empty, not pending, no diagnostic
```

The two states the statement tells apart were one state, and a runtime with no
source resolver of its own could not tell them apart at all. Both engines now
report the failure as `E-IO-01` when a field depends on a source whose status
is `error`. The failure is a notice and not a failure of the transaction: the
fields that depend on the source are left without a choice set, the form still
works (Spec-11.7), and one failure is reported once however many fields depend
on the source.

**No run exercised a choice set the host had resolved.** The rule of §10.7 for
such a choice set was the same rule in the words and in no run at all: no
document of the corpus declares a `source`, and a questionnaire converted from
XForms cannot carry one. The oracle now says what the host said — each run may
name the status of a source and the value it yielded, and both runtimes read
it — and `examples/sources.forms` carries the three states the specification
names, in four runs whose expected values were written out of the
specification before the runtime was run. The oracle is at thirteen documents
and thirty-nine runs.

**The impact report told a document that includes a module from one that
reaches it through another.** A document's edge list carries the includes of
the modules it includes, so the report listed a document as including a module
whose include it does not write:

```text
before   address.forms  2 dependents
           loan.forms          the loan includes the address module
           person.forms        the person module includes the address module
after    address.forms  2 dependents
           includes  person.forms
           reaches   loan.forms
```

A change to the module reaches both, and the reader of the report needs to
know which is which.

**One carried obligation was wrong, and the report was already right.** The
obligation carried from Cycle 25 said that the report "does not say 'this
document takes the value of that parameter' across two levels". It does. A
document two levels up takes the value a module declares when the include
between them supplies none, and does not take it when that include supplies
one — and the report said exactly that in both cases, as a tree of three
documents confirms. What the report did not do was tell a document that
includes a module from one that reaches it through another, and that is what
this cycle fixed. The obligation is closed as wrong, not as unfinished.

### What was done

**The words did not change; the code did.** Spec-11.11 already said that the
failure is reported as `E-IO-01`, so there was nothing to amend. The
catalogue's row for `E-IO-01` cited nothing, and now cites Spec-11.11 and
says what the failure leaves behind — that is the one normative change, and
it is r27.

**The oracle carries the state of the sources.** The fixture says, per run,
the status of each source and the value it yielded; the first runtime reads
them from the fixture and the second runtime reads them from its own copy of
it, so the two cannot disagree about a source by running at different moments
— the same argument the fixed clock makes about a computed value.

### Verification performed

| Check | Command | Result |
|---|---|---|
| The unit tests | `npx vitest run` | 1224 passed / 32 files |
| The specification | `npm run verify:spec` | 0 errors, 0 warnings, 14 notes |
| The first implementation | `npm run conformance` | 127 passed, 0 failed |
| The second implementation | `cd formscript-kotlin && ./gradlew test --rerun-tasks` | 161 tests, 0 failures |
| Both, together | `npm run conformance:cross` | both satisfy the same pinned revision, r27 |
| The declared level | `npm run formscript -- level` | the declared level is supported |
| The corpus | `npm run corpus:fixtures` | r27, 232 corpus documents |
| The oracle | `npx vitest run packages/formscript-engine/test/oracle.test.ts` | 54 passed — 13 documents, 39 runs |
| The site | `npm run build:site` | 69 pages, 1281 coverage checks |
| Accessibility | `npm run a11y` | 0 violations on 70 pages |

The specification is at **r27**, with 347 statements, and no statement number
moved.

### Open obligations carried into Cycle 28

- The second runtime has no equivalent of the impact report at all: it has no
  CLI. The report is a tool and not part of the specification, so there is no
  rule for it to break — but a runtime that cannot answer "what does a change
  to this module break?" cannot be used the way the first one is.
- The oracle is thirteen documents out of 232. Until it covers the corpus, the
  cross-runtime evidence is mostly differential: the corpus fixtures carry the
  first implementation's own answers, so they catch a divergence and not a
  shared misreading.
- The corpus's 424 violations are all of severity `error`: no converted form
  of the corpus declares a `warn` constraint, because a questionnaire
  converted from XForms cannot carry one. The corpus's severity comparison
  therefore catches a runtime that mislabels every violation and nothing more.
  The warning path is covered by the oracle alone.
- The runtime-resolved choice set is covered by the oracle alone too, for the
  same reason: no converted form of the corpus declares a `source`.

## Cycle 28 — The deployment builds the image, and the image carries what it reads

**The site had been serving a build from eight cycles ago, and nothing had said so.**

The deployment of `bazokhan/formscript` to the hosting platform failed on every push from
2026-10-25 23:25 UTC to 2026-10-26 08:24 UTC: twenty-three deployments in a
row, all of them red. The container was healthy, the router held the host, the
certificate was valid, and every URL returned 200 — and none of it was the
repository. The image that was running had been built from `d099364`, and the
page that publishes the specification's pin said **r19** while the repository
was at **r27**.

Nothing was red, because the thing that failed was the build of the image, and
the build of the image was not run by anything that reports.

**The cause was the build context.** The site build runs the §18 conformance
suite, and the suite's §18.7 rows name directories of documents that live in
`fixtures/includes`. The image copied `fixtures/manifest.json` and nothing else
from `fixtures/`, so inside the image the suite could not read a document it
named:

```text
Error: the conformance suite has 15 failing row(s); the first is 18.7 "plain":
expected the document main.forms, got it could not be read
```

`npm run build:site` exits 1, the image never builds, and the deployment fails.

**Nothing in the repository could have caught it.** The site job builds the site
on the host, where every file is present. The image is a different build, from
a different context, with a different set of files in it. The two were never the
same build, and only one of them was ever run — so the repository was green, the
deployment was red, and the site quietly served a build from before the last
eight cycles.

### What was done

**The image carries the documents the suite reads.** `fixtures/includes/` is
copied into the image beside the manifest, and the build inside the image
passes.

**The image is built in CI, and asked to serve the site.** A new `image` job
builds the image and runs it, so a change the deployment would reject is
rejected before the push rather than after it. The site job and the image job
are not the same check, and now both are run.

**The words of the specification did not change.** The contents of a build
context are not a rule of the language. The specification is at **r27**, with
347 statements, and no statement number moved.

### The same trap, in the same place, once more

The counts were made to come from the tools, and the tools read the fixtures.
The image carried the manifest and the §18.7 directories and not the oracle's
fixture, so the build inside the image found nothing to count, and the page
that had said "12 documents" said "0 documents" instead. A zero is not a
failure: the build passed, the deployment passed, the page was served, and it
was wrong.

So the whole of `fixtures/` is copied into the image, and two things are true
from now on:

- a count that is published is never zero, because there is no such thing as
  none of the oracle's documents — and the build fails if a page says there
  is;
- the CI job that builds the image reads the page the container serves and
  refuses a zero in it. A build that starts and answers is not a build that
  is right.
### Verification performed

| Check | Command | Result |
|---|---|---|
| The image, built here | `docker build -t formscript-site:local .` | builds; the site inside it passes every check |
| The image, served | a container on port 8099 | 200; the pin reads r27, spec `4a145f7a…`, manifest `4f37aefc…` |
| CI | run 40302753009 | 5 jobs, all successful — including the new image job |
| The deployment | Hosting platform, deployment for `806706a` | `finished` — the first success since the failures above |
| The deployed site | every URL in the sitemap | 69 / 69 returned 200 |
| The deployed pin | `https://formscript.trugraph.io/reference/runtimes/` | r27, spec `4a145f7a…`, manifest `4f37aefc…` |
| The published counts | `npm run docs` | 120 checks passed, and the numbers it compares are the tools' own |
| The gate, proved | a number changed by one | `FAIL … it says 128 rows of the suite, and there are 127` |
| The site | `npm run build:site` | 69 pages, 1287 coverage checks, and no placeholder left unfilled |
| The image, served again | a container on port 8098 | 13 documents of the oracle, 127 rows of the suite, the pin at r27 |

The outage was twenty-three failed deployments. The site served the build of
`d099364` throughout it.

### The counts the site publishes, and the four that were wrong

With the site serving again, the pages that publish numbers were read against
the tools that produce them. Four of them were wrong, and they were wrong in
the way Cycle 26 found: a number written by hand beside a number written by a
tool, and only the second one checked.

| What the page said | What the tool says |
|---|---|
| "the suite passes … 112 passed, 0 failed" | `npm run conformance` prints **127 passed, 0 failed** — the placeholder counted the five §18 tables and forgot the fifteen rows of §18.7 |
| "Conformance rows executed … all five sections of §18" | there are **six** sections: 18.1, 18.2, 18.3, 18.4, 18.5 and 18.7 |
| "the specification is self-consistent … 0 errors, 0 warnings, 19 notes" | `npm run verify:spec` says **14 notes** |
| "The oracle … 12 documents — 9 converted from the corpus and 3 written for the oracle" | the fixture holds **13 documents**: 9 converted and **4** written (`constraints`, `dates`, `warnings`, `sources`) |

The first is the serious one: the page names a command and reports a number the
command does not print. The other three are counts that moved and were not
moved with them — the oracle's own count, in the very cycle that added a
document to it.

**A number on a page comes from the thing it describes, or it does not go on
the page.** So it is that way now, everywhere:

- `{{conformanceRows}}` is the number of rows the suite runs, not the sum of
  five of its six tables, and §18.7 is counted and published as a section of
  its own.
- `{{specErrors}}`, `{{specWarnings}}` and `{{specNotes}}` come from the
  specification linter.
- `{{oracleDocuments}}`, `{{oracleConverted}}` and `{{oracleWritten}}` come out
  of the fixture, so a document added to the oracle moves the number by
  itself.
- The rows of each section are published where they already were: the site had
  a table of them, and it had no row for §18.7.

**The documents that are not templates are checked instead.** The README and
the marketing documents state the same numbers in prose, and prose cannot be
filled in. So `npm run docs` now reads the number each of them states and
compares it with the tool that produces it: the suite's rows and its per-
section rows, the oracle's documents and their two kinds, the revision the
fixtures are pinned to, the number of sections, and the linter's three counts.
A number that is not read out of the thing it describes is a claim, and a claim
that is never checked is a claim that never fails.

**A placeholder that cannot be filled is a hole in a published page.** The site
already refused to publish an unfilled `{{word}}`, but the pattern it refused
did not match `{{rows18.1}}`, so the rows table was one shape away from
publishing the names of numbers. Every shape is now refused.
### Open obligations carried into Cycle 29

- The second runtime has no equivalent of the impact report at all: it has no
  CLI. The report is a tool and not part of the specification, so there is no
  rule for it to break — but a runtime that cannot answer "what does a change
  to this module break?" cannot be used the way the first one is. The fixture
  the two are judged against is published (`fixtures/impact.json`, eleven cases
  and nine breaking changes); the Kotlin side of it is not written.
- The oracle is thirteen documents out of 232. Until it covers the corpus, the
  cross-runtime evidence is mostly differential: the corpus fixtures carry the
  first implementation's own answers, so they catch a divergence and not a
  shared misreading.
- The corpus's 424 violations are all of severity `error`: no converted form
  of the corpus declares a `warn` constraint, because a questionnaire
  converted from XForms cannot carry one. The corpus's severity comparison
  therefore catches a runtime that mislabels every violation and nothing more.
  The warning path is covered by the oracle alone.
- The runtime-resolved choice set is covered by the oracle alone too, for the
  same reason: no converted form of the corpus declares a `source`.

---

## Cycle 29 — The shorthand layer: the corpus migrates, and the check proves it changed nothing

**Status:** complete.

### What was done

**The specification gained a shorthand layer (r28, §4.17).** The declarations
authors write most — a field's type, its boolean flags, its label, an enum
whose labels are its keys, and the output block that re-lists every field —
have short spellings that expand during parsing to the same abstract syntax
(Spec-4.63 to Spec-4.69). Nothing was removed: every long form from r27 still
parses, and a shorthand document and its long-form twin produce the same form
model. Both runtimes implement the expansion, and the cross-runtime job runs
both against the same 145 conformance rows.

**The corpus migrated, with an AST-stability check as the gate.** The codemod
(`scripts/corpus/to-shorthand.ts`) rewrites a file only when the converted
source, re-parsed, is the original's syntax tree — spans aside, with the text
entries compared as one catalogue, since Spec-4.65 merges synthesised entries
into a single block at the top of the form body. A file that does not compare
equal is left on disk untouched and reported.

The measurement, corpus-wide (219 forms):

| | before | after | change |
|---|---|---|---|
| files converted | — | 216 of 219 | the other three carry no convertible declaration |
| lines | 28,029 | 16,546 | −41% |
| characters | 1,153,005 | 829,865 | −28% |

Every conversion kept its file's abstract syntax identical; the spec oracle's
embedded forms moved to the shorthand source and all 111 oracle behaviour
tests pass on it; the fixtures were republished and both runtimes agree on
them.
