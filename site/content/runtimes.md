---
title: Runtimes
description: The three runtimes of FormScript, what each one is, and the instruments that judge them.
summary: Three runtimes, one specification, and what each one is held to.
---

# Runtimes

A **runtime** is an implementation of the language: something that takes a
document, runs the transactions against it, and produces an output document.
The specification defines the language. A runtime is one answer to it.

There are three runtimes here, and they are not the same kind of thing.

| Runtime | Where it runs | What it is |
|---|---|---|
| **The reference implementation** | Node 20.19 or later | the TypeScript packages in this repository — the one the specification's §18 suite is written against |
| **The browser bundle** | a browser, as ES modules | the *same* implementation, compiled and loaded natively. Not a second implementation |
| **The Kotlin runtime** | the JVM, Java 21 | a second implementation, in another language, in another repository |

The second row is the one to be careful about. The playground on this site is
the reference implementation compiled to the browser, so it is the same code
answering in a different environment. That is a deployment, not a second
opinion, and it is never counted as one.

## The reference implementation

The packages in this repository. It is the implementation the §18 suite is
written against, and the one that declares a conformance level.

```bash
npm run formscript -- level      # what it claims, and what backs the claim
npm run formscript -- conformance # the §18 suite, on its own
```

Its declared level is **4**, and the declaration lives in `conformance.json` at
the root of the repository. It is checked rather than asserted: the command
re-reads §6.4 from the specification, compares its builtin list with the
evaluator's, and reports every level against what the repository actually
contains. A test fails if the declared level is not supported.

## The Kotlin runtime

A second implementation of the same specification, in another language, in the
repository [`bazokhan/formscript-kotlin`](https://github.com/bazokhan/formscript-kotlin). It was written against the
specification, not against the TypeScript code.

It is held to a **pinned revision** of the specification. The pin is three
hashes and a commit, and the suite checks every one of them:

| The pin names | The value, read from the artefacts |
|---|---|
| The revision | r{{specRevision}} |
| The specification file | `{{specSha}}` |
| The fixture manifest | `{{manifestSha}}` |
| The commit the fixtures came from | the commit that last touched `fixtures/` — `git log -1 -- fixtures/` |

The three hashes are read out of the artefacts themselves when this page is
built, so it cannot quote one that has moved on. The second runtime holds the
same three values in its own pin file, together with the commit, and fails if
any of them differs.

Change one number and the suite fails. That is deliberate: a second
implementation is judged against the words of **one** revision of the
specification, and the revision moves only when the implementation moves with
it.

## The instruments

What a runtime is judged by, and what each instrument is worth.

| Instrument | What it is | Independent of the reference implementation? |
|---|---|---|
| **The §18 suite** | {{conformanceRows}} rows read from the specification text at run time: {{rows18.1}} documents that must parse, {{rows18.2}} that must be rejected with a named code, {{rows18.3}} evaluation rows, {{rows18.4}} that must compile, the flagship end to end, and {{rows18.7}} multi-document rows that need more than one file | **Yes.** The rows are written in the specification, so a row added to §18.3 is picked up by the next run — there is no second copy to keep in step |
| **The oracle** | {{oracleDocuments}} documents — {{oracleConverted}} converted from the corpus and {{oracleWritten}} written for the oracle — whose expected outputs were written **by hand out of the specification**, each one citing the statement that gives it | **Yes.** This is the instrument that makes the second runtime a second reading rather than a second copy |
| **The corpus** | {{corpusDocuments}} real forms from FHIR and XForms, each run empty and filled | **No.** The corpus fixtures carry the reference implementation's own answers, so this is a *differential* test: it catches a divergence, not a shared misreading |
| **The property suite** | {{properties}} properties over the evaluator and the engine | **Partly.** The properties are written in the reference repository's own tests |

That last column is the whole story of level 4, and it is worth being exact
about.

## Why level 4 is claimed

Level 4 is *multi-platform conformance to Spec-15.6*: for a fixed document and
a fixed script of transactions, two conforming runtimes must produce identical
field values, validity states, validation error codes and output documents.

The Kotlin runtime passes the §18 suite, the corpus and the oracle. The corpus
comparison is the one that matters here, and it covers all four of the things
Spec-15.6 names, over all {{corpusDocuments}} forms, in two runs each:

| What Spec-15.6 names | What the comparison does |
|---|---|
| field values | every field of every form is answered, and the two runtimes compute the same values |
| validity states | every field's judgement is compared: `valid`, `invalid`, `pending` or `not_applicable`, and which constraint failed where one did |
| validation error codes | every form's verdict is compared, code by code |
| output documents | every output document is compared, entry by entry, in the empty run and in the filled run |

That comparison runs in the second runtime's own suite, against the fixtures
this repository publishes, at the same revision:

```bash
cd formscript-kotlin && ./gradlew test
```

And the declaration here is checked rather than asserted:

```bash
npm run formscript -- level
```

The check cannot see the other runtime's test run. What it can check is that the
evidence is complete and pinned: more than one platform declared, every
document of the corpus carrying its field values, its validity states, its error
codes and its output documents, and the fixtures being the ones of the declared
revision.

### The one that was missing

Three of those four were being compared for a long time. The **validity
states** were not: the corpus carried the output document and the error codes,
and the judgement of each field — which is valid, which is invalid, which is
pending, which is not applicable — was computed by both runtimes and then
thrown away.

Nothing noticed, because nothing compared it, and a claim that is never tested
is a claim that never fails. The engine now keeps the judgement of every field,
the fixture carries it beside the output it belongs to, and the second runtime
compares it field by field.

### The honest caveat

The corpus is a **differential** instrument: its expected outputs are this
implementation's own answers, so it catches a divergence but not a shared
misreading. The independent instruments are the {{conformanceRows}} rows of §18
— read from the specification text at run time — and the seven documents of the
oracle, whose expected values were written by hand out of the specification.

So the claim is not that the two runtimes cannot both be wrong in the same way.
It is that they cannot both be wrong in the same way *and* differ on {{corpusDocuments}} real
questionnaires, on every field, in every validity state, in every error code
and in every output document — and that the parts of the language the two
could plausibly share a misreading of are covered by the suite and the oracle.

Extending the oracle across the corpus is the next step, and it is an
obligation this repository carries openly.

## See also

- [Conformance](/reference/conformance/) — the level, the suite and the evidence
- [Renderers](/reference/renderers/) — what a runtime hands a renderer
- [Integrations](/reference/integrations/) — what a host must supply
- [The packages](/reference/packages/) — the reference implementation, package by package
