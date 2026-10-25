# Positioning

## What FormScript is

A declarative language for form experiences that are supposed to behave identically on any platform. One source file is meant to yield the same data, the same validation results, and the same validation *codes* everywhere.

It is not a UI framework, not a validation library, and not a data-modelling language. It is the description between them. The specification’s thesis: **the rules belong to the form, not to the screen.**

## The problem, in the buyer’s words

A regulated form has one data model and several presentations: a web app, a phone, a kiosk, a printable document, an email confirmation. In practice these drift.

- The web app validates the phone number; mobile does not.
- The PDF omits the field the API requires.
- The rule “this income requires a guarantor” lives in four places and means four slightly different things.

That disagreement is a compliance incident, a support ticket, and a week of reconciling four copies of the same rule.

## One paragraph for a homepage

The rule currently lives in the web app, the phone, the API, and the PDF. They disagree. FormScript puts that rule in one document. Every conforming runtime must return the same values, the same validity, the same error codes, and the same output. Labels may change with locale. A runtime that cannot honour a declaration must say so.

## What this repository actually is

A reference implementation of FormScript Language Specification 1.0.0, plus a documentation site.

| What | How much |
|---|---|
| Specification | 326 numbered statements, linted to 0 errors |
| Packages | 23 (including `@formscript/render-dom` and `@formscript/render-html`), one concern each |
| Conformance | Level **4** of §15.1, checked not asserted |
| Suite | 112 executed rows, all five sections of §18 |
| Site | https://formscript.trugraph.io — playground runs the real engine |
| Licence | Unpublished, all rights reserved |

Level 4 needs two independent runtimes that agree for a fixed document and transaction script. There are two — the TypeScript reference implementation and a Kotlin one in its own repository, pinned to the same revision of the specification — and they agree on every field value, validity state, error code and output document, over the whole corpus. The honest caveat: the corpus that compares them carries the first implementation's own answers, so it catches a divergence rather than a shared misreading; the instruments that catch a shared misreading are the specification's own suite and the oracle. The playground is that TypeScript compiled to JavaScript, and it is not counted as a second runtime.

## Design goals (G1–G11)

From §1.3. For marketing, split them.

**Met inside this runtime (defendable Now):** G1 determinism (one implementation), G3 static analysis, G4 total side-effect-free expressions, G6 accessibility as a contract (two renderers: the browser and the server), G7 localizability, G8 cost bounds, G9 no silent degradation of unknown features, G10 honest absence, G11 two planes.

**Shown across platforms:** G2 portability — the reason the language exists. Spec-15.6 is the test, and two runtimes pass it at a pinned revision of the specification. The caveat to keep: the comparison is differential over the corpus, and the independent instruments are the specification's own suite and the oracle.

G5 (human readability) is a claim about the syntax. Use it as “legal can *read* the rule,” not “anyone can *author* the form.”

## Non-goals (never market the opposite)

From §1.4:

- Not a rendering toolkit, widget set, or CSS engine. Render *intents*, not markup.
- Not arbitrary programming. No user-defined functions, recursion, lambdas, or I/O in expressions.
- Not a persistence layer or a transport. Actions describe *what* to call; the host owns *how*.
- Not a general-purpose layout engine.

The implementation plan also excludes a visual editor, a design system, and backwards compatibility with the legacy JSON v1 editor format.

## Audience

**Primary:** teams that already have the same regulated form on a website and an API, with a phone or a signed document next. Lending, insurance, onboarding, clinical intake, field collection that is not only ODK.

**Secondary:** platform teams that let tenants or partners author forms and need those documents to be sandboxed, lintable, and bounded.

**Not primary:** consumer form-builder buyers, marketing-site lead-gen forms, or teams whose form exists on one stack only.

## Tone

Precise and honest about level 4. The documentation site already has that voice; the commercial front door should keep it. No “10×,” no invented logos, no scores. If a cell on a compare table is unsure, leave it out.
