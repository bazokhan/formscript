# The second runtime

## Why a second runtime is a marketing event

Portability (G2) is the product. Level 4 is the test: for a fixed document and a fixed script of transactions, two conforming runtimes must produce identical field values, validity states, validation error codes, and output documents (Spec-15.6).

The playground is the TypeScript runtime compiled to the browser, so it is the same engine in a different environment — a deployment, not a second opinion. Shipping React Native would add a screen and still be the same engine. A Rust or Go port would satisfy the letter of level 4 in a place almost no form is filled. A PDF renderer is a projection of the output document and can wait.

## The Kotlin runtime exists

The second runtime is written. It lives in `bazokhan/formscript-kotlin`, in another repository, in another language, and it was written against the specification rather than against this code.

| What it does | State |
|---|---|
| §18.1 the parse rows | 60 of 60 |
| §18.2 the reject rows | 24 of 24, decided with the exact code |
| §18.3 the evaluation rows | 32 of 32 |
| §18.4 the must-compile rows | 5 of 5 |
| The corpus | all 232 converted forms parse, reach the same verdict, and produce the same output document in the empty run and in the filled run — and agree on every field's validity state and every error code |
| The oracle | all 21 documents — 9 converted from the corpus, 4 written for the oracle and 8 more authored for the oracle (absence, arithmetic, applicability, strings, calendar, repeats, repeat-relevance, constraint-order) — whose expected values were written by hand out of the specification |

It is held to a **pinned revision** — r28 — by three hashes and a commit. Change one number and the suite fails.

## Why level 4 is claimed

One reason, and it is the interesting one.

Spec-15.6 names four things that two conforming runtimes must produce identically: field values, validity states, validation error codes and output documents. Three of them were being compared for a long time. The **validity states** were not: the corpus carried the output document and the error codes, and the judgement of each field was computed by both runtimes and then thrown away. Nothing noticed, because nothing compared it, and a claim that is never tested is a claim that never fails. Both runtimes now keep the judgement, the fixture carries it, and the second runtime compares it field by field.

The declaration is **per implementation**, and this one declares what it can show: `conformance.json` declares `platforms: ["node", "jvm"]`, and the check marks level 4 met only when the evidence is there — more than one platform declared, every document of the corpus carrying all four of the things Spec-15.6 names, and the fixtures being the ones of the declared revision. A declaration that runs ahead of its evidence fails the check.

Most of the cross-runtime evidence is still **differential**. The corpus is 232 real forms whose expected outputs are this implementation's own answers, so it catches a divergence but not a shared misreading. The independent instruments are the 145 rows of §18 — read from the specification text at run time — and the 21 documents of the oracle.

So the honest claim today is: *two independent implementations exist, they agree on everything Spec-15.6 names, and the instruments that could catch a shared misreading cover the specification's own suite and a handful of documents.*

## What "done" means for marketing

Extend the oracle across the corpus, so that the independent instrument covers the 232 forms and not twelve of them. Then the claim strengthens from "the two runtimes agree" to "the two runtimes agree, and the answers were not written by the other one":

- same inputs
- same field values
- same validity
- same error codes
- same output, including guarantor keys **omitted** when that group is inapplicable

— against a corpus whose expected values came from the specification rather than from the other implementation.

Until that is green, every page that talks about "every platform" must stay at **Spec** — level 4 is about two conforming runtimes, not about every platform. When it is green, put the two outputs on the homepage and say so.

## What not to start first (commercially)

| Runtime | Why it is weaker as the *next* implementation |
|---|---|
| React Native / Expo | Same JS engine; proves a shell, not Spec-15.6 |
| Swift-only | Misses the JVM API, where the second check actually runs |
| Rust / Go | Strong engineering story, weak form-filling story |
| PDF / email renderer | Projection of output; does not prove a second evaluator |
| Python | Useful for data teams; rare as the system of record for a regulated submit |

iOS can bind the same Kotlin evaluator later through Kotlin Multiplatform. HTML already has `@formscript/render-dom`.
