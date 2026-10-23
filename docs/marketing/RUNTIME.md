# The second runtime

## Why a second runtime is a marketing event

Portability (G2) is the product. Level 4 is the test: for a fixed document and a fixed script of transactions, two conforming runtimes must produce identical field values, validity states, validation error codes, and output documents (Spec-15.6).

This repository has one runtime. The playground is that TypeScript compiled to the browser. Shipping React Native would add a screen and still be the same engine. A Rust or Go port would satisfy the letter of level 4 in a place almost no form is filled. A PDF renderer is a projection of the output document and can wait.

## Highest-value next runtime: Kotlin

One implementation runs:

- on Android, where the form is filled, often offline
- on a JVM API, where banks and insurers already reject the submission

Those are the two places a JavaScript sidecar is politically or operationally unacceptable, and they are independent of this repository, so §15.4 becomes a test rather than a level you decline to claim.

iOS can bind the same evaluator later through Kotlin Multiplatform. A Swift port can wait. HTML already has `@formscript/render-dom`.

## What “done” means for marketing

Build against the loan document already in the spec and in `site/examples/loan-application.forms`:

- same inputs
- same field values
- same validity
- same error codes
- same output, including guarantor keys **omitted** when that group is inapplicable

Stop when those match the TypeScript engine. A widget set can follow the render intents after the data plane matches.

Until that fixture is green, every page that talks about “every platform” must stay at **Spec**. When it is green, move G2 and the flagship landing page to **Now**, declare level 4 only if the evidence command agrees, and put the two outputs on the homepage.

## What not to start first (commercially)

| Runtime | Why it is weaker as the *first* second implementation |
|---|---|
| React Native / Expo | Same JS engine; proves a shell, not Spec-15.6 |
| Swift-only | Misses the JVM API, which is where the second check actually runs |
| Rust / Go | Strong engineering story, weak form-filling story |
| PDF / email renderer | Projection of output; does not prove a second evaluator |
| Python | Useful for data teams; rare as the system of record for a regulated submit |

Planning for a Kotlin runtime belongs to the other agent. This file records only the *marketing* reason to prefer it, so campaigns and the language stay aligned.
