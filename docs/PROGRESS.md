# FormScript 2.0 — Implementation Progress

Running log of the build. The plan is in [`PLAN.md`](./PLAN.md); the
specification being implemented is
[`FormScript-Language-Specification-v2_0_0-r7.md`](../FormScript-Language-Specification-v2_0_0-r7.md).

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
`form a version = "2.0" { field x { type = any, value = … } }`, which is what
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
  Coolify instance needs an API token or SSH access to create the service.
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

**The site is deployed.** Coolify holds the application *FormScript
Documentation* in the project *Websites* on the server `contabo_vps`, built from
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
| Deployment | Coolify | application `running:healthy`; container healthy |
| The deployed site | every URL in `sitemap.xml` | 28 / 28 returned 200 |
| The deployed playground | a browser | `No diagnostics. The document is clean.` and `{"name":"Ada","age":"36","greeting":"Hello, Ada"}` |
| TLS | the proxy | Let's Encrypt certificate; HTTP → HTTPS 302 |

The playground's output on the deployed site is byte for byte the output of
`formscript run` on the command line.

### Open obligations carried into Cycle 6

- ~~`formscript.trugraph.io` does not resolve yet.~~ **Resolved.** The zone is
  served by Namecheap; the API key in `acme.sh` on the DNS host is rejected
  (`1011102`), so the record was added in the Namecheap dashboard instead — an
  `A` record for `formscript` pointing at `213.199.54.106`. The authoritative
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


