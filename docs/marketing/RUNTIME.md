# The second runtime

## Why a second runtime is a marketing event

Portability (G2) is the product. Level 4 is the test: for a fixed document and a fixed script of transactions, two conforming runtimes must produce identical field values, validity states, validation error codes, and output documents (Spec-15.6).

The playground is the TypeScript runtime compiled to the browser, so it is the same engine in a different environment — a deployment, not a second opinion. Shipping React Native would add a screen and still be the same engine. A Rust or Go port would satisfy the letter of level 4 in a place almost no form is filled. A PDF renderer is a projection of the output document and can wait.

## The Kotlin runtime exists

The second runtime is written. It lives in `bazokhan/formscript-kotlin`, in another repository, in another language, and it was written against the specification rather than against this code.

| What it does | State |
|---|---|
| §18.1 the parse rows | 50 of 50 |
| §18.2 the reject rows | 24 of 24, decided with the exact code |
| §18.3 the evaluation rows | 32 of 32 |
| §18.4 the must-compile rows | 5 of 5 |
| The corpus | all 232 converted forms parse, reach the same verdict, and produce the same output document in the empty run and in the filled run |
| The oracle | all 4 documents, whose expected values were written by hand out of the specification |

It is held to a **pinned revision** — r19 — by three hashes and a commit. Change one number and the suite fails.

## Why level 4 is still not claimed

Two reasons, and the second is the interesting one.

The declaration is **per implementation**. `conformance.json` declares `platforms: ["node"]`, and the check marks level 4 met only when there is more than one. Each repository holds one runtime and each declares no level. Neither may claim for itself what the other would have to prove.

Most of the cross-runtime evidence is **differential**. The corpus is 232 real forms whose expected outputs are this implementation's own answers, so it catches a divergence but not a shared misreading. The independent instruments are the 112 rows of §18 — read from the specification text at run time — and the four documents of the oracle.

So the honest claim today is: *two independent implementations exist, they agree on everything measurable, and the instruments that could catch a shared misreading cover the specification's own suite and a handful of documents.*

## What "done" means for marketing

Extend the oracle across the corpus, so that the independent instrument covers the 232 forms and not four of them. Then:

- same inputs
- same field values
- same validity
- same error codes
- same output, including guarantor keys **omitted** when that group is inapplicable

— against a corpus whose expected values came from the specification rather than from the other implementation.

Until that is green, every page that talks about "every platform" must stay at **Spec**. When it is green, move G2 and the flagship landing page to **Now**, declare level 4 only if the evidence command agrees, and put the two outputs on the homepage.

## What not to start first (commercially)

| Runtime | Why it is weaker as the *next* implementation |
|---|---|
| React Native / Expo | Same JS engine; proves a shell, not Spec-15.6 |
| Swift-only | Misses the JVM API, where the second check actually runs |
| Rust / Go | Strong engineering story, weak form-filling story |
| PDF / email renderer | Projection of output; does not prove a second evaluator |
| Python | Useful for data teams; rare as the system of record for a regulated submit |

iOS can bind the same Kotlin evaluator later through Kotlin Multiplatform. HTML already has `@formscript/render-dom`.
