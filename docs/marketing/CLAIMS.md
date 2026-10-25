# Claim grades

Every public sentence about FormScript should be graded. Campaigns use **Now** as proof and **Spec** as labelled roadmap. **Do not say** is not a softer version of **Spec**.

## Now

True of this repository on Node and in the browser (the same TypeScript engine, including the playground).

Examples:

- One `.forms` document can be linted, analysed, and evaluated with `@formscript/engine`.
- The output document distinguishes omitted (not asked) from `null` (asked, not answered).
- Arithmetic is decimal128 under `core-2026.1`; `0.1 + 0.2 == 0.3`.
- Diagnostics have stable codes from the §14 catalogue.
- `@formscript/render-dom` maps the fourteen intents to HTML and keeps focus across updates.
- `formscript lint` / `run` / `conformance` / `level` exist and the level command checks the declaration.
- Two conforming runtimes produce identical field values, validity states, validation error codes and output documents for a fixed document and a fixed script of transactions (Spec-15.6, level 4). The second runtime is a Kotlin implementation, pinned to the same revision of the specification.

## Spec

The language requires it. A host (transport, clock, durable store), or a renderer that is not yet shipped, is still missing.

Examples:

- A Kotlin runtime for Android; the JVM one exists.
- Live `source` fetching and `action` execution by the engine (today the host supplies status and values; `@formscript/runtime` builds requests).
- A PDF, email, iOS, or Compose renderer.
- Cross-device snapshot restore that has been demonstrated between two runtimes.
- A second runtime that is *not* pinned to the same revision of the specification as the first.

When using a Spec claim on a page, say so in the same paragraph. Do not bury the gap in a footnote.

## Do not say

The language does not support the claim, or the repository contradicts it.

- You no longer need a UI library / design system / React.
- You no longer validate on the server.
- One file deploys to iOS, Android, web, and PDF *today*.
- “Guaranteed identical on *every* platform.” The claim is two conforming runtimes at one pinned revision of the specification.
- Replaces JSON Schema, XForms, SurveyJS, and your form builder.
- Non-engineers can *write* any form (they can *read* a rule).
- Handles every business rule (credit policy outside the document stays outside).
- `npm install @formscript/…` from the public registry (packages are private).
- Automatic migration of stored answers between form revisions.
- FormScript generates the PDF / the email / the payment.

## Moving a claim

When evidence appears (second runtime green on the loan fixture, published packages, a host that fetches sources), edit this file first, then [`PAIN-POINTS.md`](./PAIN-POINTS.md) and [`PAGES.md`](./PAGES.md). Do not leave a **Now** claim that `conformance.json` would fail.
