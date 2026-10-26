---
title: Conformance — what is checked, and what is claimed
description: The conformance level of §15.1 that this implementation declares, the evidence behind it, and the {{conformanceRows}} executed rows of the §18 suite.
---

# Conformance

## The declared level

**Level 4**, of the five levels in §15.1. The declaration lives in
`conformance.json` at the root of the repository, and it is *checked* rather
than asserted:

```bash
npm run formscript -- level
```

The command re-reads §6.4 from the specification, compares its builtin list
with the evaluator's, and reports every level against what the repository
actually contains. A test fails if the declared level is not supported.

| Level | Requires | Status |
|---|---|---|
| 0 | Lexer, parser, semantic analysis, error catalogue | **met** — the catalogue defines {{errorCodes}} codes |
| 1 | Reactive engine, validation, output schema | **met** — §18.5 drives the flagship to one output document |
| 2 | All builtins, i18n, a11y metadata generation | **met** — all {{builtins}} builtins of §6.4 |
| 3 | `source`, `action`, offline queue, pending states | **met** — the runtime resolves, executes and queues |
| 4 | Multi-platform conformance to Spec-15.6 | **claimed** — the platforms are `node` and `jvm` |

## What level 4 is, and what it took

Spec-15.6 is the whole of the requirement:

> For a fixed document and a fixed script of transactions, two conforming
> runtimes MUST produce identical: field values, validity states, validation
> error codes, and output documents.

Four things. Not one of them was missing in the end — but one of them was
missing for a long time, and nobody noticed, because the claim had been left
alone.

**The second runtime.** A Kotlin implementation of the same specification, in
its own repository, written against the specification rather than against this
code, and pinned to the same revision of it — by three hashes and a commit.
Change one number and its suite fails.

**The corpus.** {{corpusDocuments}} real forms from health organisations,
converted into FormScript and run through both runtimes, in two runs each: the
empty one, and the one where every field has an answer. The fixture carries
what the first implementation produced — the output document of every run, the
error codes it reported, and the **validity judgement of every field** beside
the output it belongs to.

**The comparison.** The second runtime compares all four things against its
own: the field values, the validity states — which field is valid, which is
invalid, which is pending, which is not applicable, and which constraint failed
where one did — the validation error codes, and the output documents. Every
one of the {{corpusDocuments}} forms agrees, in both runs.

**Where the comparison runs.** In the second runtime's own suite, against the
fixtures this repository publishes, at the same revision:

```bash
cd formscript-kotlin && ./gradlew test
```

That is the evidence command. It runs the §18 suite, the corpus comparison and
the oracle, against a pinned revision of the specification.

### What the check here proves

`npm run formscript -- level` cannot see the other runtime's test run. What it
can check is that the evidence it is given is complete and pinned: that more
than one platform is declared, that every document of the corpus carries its
field values, its validity states, its error codes and its output documents,
and that the fixtures are the ones of the declared revision. A declaration that
runs ahead of its evidence would fail here.

The agreement itself is the other repository's job, and it is a job it does on
every commit.

## The suite of §18

The specification's own conformance suite is **executed**, not asserted. All
five sections run:

| Section | What it checks | Rows | Result |
|---|---|---|---|
| §18.1 | Documents that must parse | {{rows18.1}} | pass |
| §18.2 | Documents that must be rejected, with the expected code | {{rows18.2}} | pass |
| §18.3 | Evaluation semantics — the value **and** the static type | {{rows18.3}} | pass |
| §18.4 | Documents that must compile | {{rows18.4}} | pass |
| §18.5 | The §17.2 flagship document, end to end | {{rows18.5}} | pass |
| §18.7 | Multi-document rows, each of which needs more than one file | {{rows18.7}} | pass |

```bash
npm run conformance
# or
npm run formscript -- conformance
```

The rows are read from the specification text at run time, so a row added to
§18.3 is picked up by the next run — there is no second copy to keep in step.

### The two rows that are easy to get wrong

**§18.3 distinguishes result type from result value.** The row `1 + 1` → `2`
and the row `1 + 1.0` → `2.0` have the same value and different types. The
runner compares the value with `strictEquals` **and** the static type with the
analyser's `inferType`. A runner that only checked the value would pass a
runtime that computed integers where decimals were required.

**§18.5 asserts the keys that must be absent.** The flagship's output document
omits an inapplicable entity, so the expected result names `postcode`,
`guarantor.guarantor_name` and `guarantor.guarantor_consent` as absent
(Spec-4.35). A runtime that emitted an inapplicable field as `null` would fail
this row.

## The gates

Everything the repository claims is a command that can be run:

| Gate | Command | Result |
|---|---|---|
| The specification is self-consistent | `npm run verify:spec` | {{specErrors}} errors, {{specWarnings}} warnings, {{specNotes}} notes |
| The packages build | `npm run typecheck` | exit 0 |
| The code lints | `npm run lint` | 0 findings |
| The tests pass | `npm test` | {{tests}} passed over {{testFiles}} files |
| The suite passes | `npm run conformance` | {{conformanceRows}} passed, 0 failed |
| Decimal precision | `npx tsx scripts/check-decimal-precision.ts` | 5 of 5 checks |
| The level is supported | `npm run formscript -- level` | level 4 declared |

`npm run verify:all` runs the first four in sequence.

The 19 remaining notes from the specification's own lint are all
`unused-error-code`: a code that §14 defines and the prose does not yet
mention. They are notes, not errors, and each one is a small piece of
housekeeping the specification still owes its reader.

## What the repository contains

The numbers behind the claim, for anyone who wants to check them.

| What | How many |
|---|---|
| Packages | {{packages}} packages, one concern each, no cycles |
| Specification statements | {{statements}}, all listed in [the reference](/reference/specification/) |
| Unit tests | {{tests}} over {{testFiles}} files |
| Conformance rows executed | {{conformanceRows}} — {{rows18.1}} in §18.1, {{rows18.2}} in §18.2, {{rows18.3}} in §18.3, {{rows18.4}} in §18.4, {{rows18.5}} in §18.5 and {{rows18.7}} in §18.7 |
| Error codes | {{errorCodes}}, every one with a stable identity |
| Builtins | {{builtins}}, checked against §6.4 at build time |
| Property suite | {{properties}} properties over the evaluator and the engine — [the package](/reference/package/formscript-property/) |
| Conformance level | **4** of 5 — the declaration, and its evidence |

The two are different instruments. The suite above states *cases*: this
document must parse, that expression must give that value. The property suite
states *properties*: the truth tables must be the ones the specification
prints, a strict builtin must propagate absence, the order of independent
declarations must not change the answer, the arithmetic must be exact. Where
the domain is finite the check is exhaustive; where it is not the input is
generated and shrunk.

The property suite has already paid for itself. It found that `x is between a
and b` — which §6.13 defines as `x >= a and x <= b` — compared its upper bound
in the wrong direction, so `10 is between 1 and 20` answered `false`. The
corpus could not have found that: no converted questionnaire used `between`.
§18.3 had tested it only with an absent operand, and the suite now has three
more rows for it.

And the measurement that is not about the implementation at all: {{corpusSources}}
real questionnaires published by health organisations, converted and run. That
is [the corpus](/reference/corpus/).

The same measurement against a different source language is
[the second corpus](/reference/corpus/xforms/): {{xformsSources}} real XForms,
converted and run, reporting where a language shaped by FHIR stops.

## The measurement that matters: forms that lose nothing

A gap count is an internal number. What a buyer asks is narrower: can I take
this real form and use it? The honest answer is a count of the forms that
converted with **nothing lost** — every question, every rule and every
calculated value carried over.

| corpus | sources | forms converted | of those, converted with zero loss |
|---|---|---|---|
| FHIR questionnaires | {{corpusSources}} | {{corpusConverted}} | {{corpusZeroLoss}} |
| XForms | {{xformsSources}} | {{xformsConverted}} | {{xformsZeroLoss}} |

A source that the converter could not read at all is not a form and is not counted
here; it is listed with its code in the corpus report. Every count comes from the
conversion log each converter wrote, not from a scan of the repository. A form that
lost something is listed with the gap that says what was lost and where in the source
it was.

## What the reference implementation does not yet do

The level is a claim about conformance, and the honest version of it says what
is missing:

- The **engine** does not execute `action` blocks, and does not fetch
  `source` blocks — those belong to §11 and to the runtime, which implements
  them. A field that reads a source sees `null` in the engine.
- The §18.2 runner checks that the expected code is the **first** error reported
  for the row (Spec-18.2), not merely one of the codes. It does not require the
  row to yield exactly one code: the `options`/`optionsFrom` row reports
  `E-CONFLICT-06` and then `E-REF-01`, because the fragment also names a source
  it never declares.

These are recorded in the implementation's progress log, not hidden.
