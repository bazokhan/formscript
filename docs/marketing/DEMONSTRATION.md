# The demonstration

A consumer website would show that you can render inputs. A competitor matrix would show that you can write. Neither shows the property being sold.

## The proof (use this everywhere)

One document, three executions, one rule change.

1. A person fills the **loan application** in the browser (live HTML from `@formscript/render-dom`, which the current docs site never shows).
2. The API, running the other runtime (Node today, Kotlin when it exists), accepts or rejects with the **same codes** and the **same output**. The guarantor block is **absent** from both when the rule says it was not asked.
3. Changing the income threshold in the document changes the browser, the API, and a confirmation projected from that output. The confirmation stands in for the PDF and the email — the drift §1.2 actually names.

Record that as a two-minute walkthrough. Keep the same fixture as a test between engines. The commercial page and the conformance suite should be the same story.

## What the flagship form already contains

The §17.2 / examples loan document is not a toy:

- groups and pages that do not invent extra data levels
- a computed monthly payment (`pmt`)
- a guarantor group gated on income (`when`)
- text catalogue (including Arabic in the homepage snippet)
- `output` that omits inapplicable keys
- in the full spec example: sources, actions, repeats, files, plurals

Marketing should not invent a different hero form. Adding fields for a campaign that the suite does not execute will drift.

## What the current site shows vs what it should

| Today | Needed on the commercial front door |
|---|---|
| Source in a highlighted block | The same source |
| Playground: source + JSON output | Live HTML form + JSON output + second execution |
| The home page carries the promise, not the counts — the numbers live on the conformance page | The guarantor rule moving in three places |
| Package API pages | Link from the demo, do not lead with them |

The documentation website is a strong *reference* site and a quiet *product* site. Do not gut it. Put the demo on `/` (see [`PAGES.md`](./PAGES.md)).

## What not to build as the first demo

- A consumer to-do or contact form (“see, it renders `<input>`”).
- A competitor landing with scores and logos.
- A visual form builder. That is a non-goal of the spec and a different product.
- A full multi-tenant SaaS. That is an application of the language, not a demonstration of it.
