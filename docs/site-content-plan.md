# Site content plan (FORM-29)

Goal: keep every word of content reachable, show the most important material first, give the rest more whitespace and progressive disclosure. Nothing is deleted. FORM-33 proves it by comparing the extracted text before and after.

Method: 70 built pages inventoried from `site/dist` (words are counted in the main region, `<h2>` sections listed by count).

## Rules

- Tier 1 pages: no collapsing. Reorder so the main call to action and the short explanation come first.
- Tier 2 pages: the intro and first two sections stay open. Later `<h2>` sections wrap in native `<details open>`-style disclosure only when the page is over 800 words, closed by default on narrow screens.
- Tier 3 pages: a short summary block first (the lead paragraph and a table of contents). Each `<h2>` section after the first is a `<details>` closed by default. Deep links to a heading open its section automatically.
- `/reference/specification/` (19,092 words), `/reference/corpus/xforms/` (4,392) and `/reference/corpus/` (2,986) get a sticky in-page outline and per-section disclosure.
- Search and print: all sections are expanded when printing and for the no-JS case. Disclosure uses native `<details>`, so no content is hidden from crawlers or assistive tech.
- Analytics tag, a11y 0 violations and the contrast checks stay as gates on every change.

## Execution order

1. FORM-30: disclosure component in `scripts/site-layout.ts` and `scripts/build-site.ts`, applied to Tier 3 then long Tier 2 pages.
2. FORM-31: home and product pages hierarchy, lead sections first, whitespace.
3. FORM-32: visual refresh in `site/static/styles.css` (type scale, spacing, cards, colour, dark mode if present).
4. FORM-33: extract text of every page before and after; every old sentence must be present in the new HTML; report diff.

## Inventory

### Tier 1: entry points, shown first and fully open

5 pages, 2465 words.

| Page | Words | H2 sections | Tables | Code blocks |
|---|---:|---:|---:|---:|
| `/guide/getting-started/` | 791 | 5 | 0 | 5 |
| `/guide/tutorial/` | 577 | 3 | 0 | 0 |
| `/` | 670 | 5 | 0 | 2 |
| `/playground/` | 42 | 4 | 0 | 0 |
| `/why/` | 385 | 0 | 0 | 0 |

### Tier 2: core learning and product pages, open, with long sections turned into collapsible blocks past the first screen

31 pages, 23034 words.

| Page | Words | H2 sections | Tables | Code blocks |
|---|---:|---:|---:|---:|
| `/a11y/` | 283 | 3 | 0 | 1 |
| `/audit/` | 282 | 3 | 0 | 1 |
| `/compare/` | 522 | 3 | 1 | 0 |
| `/docs/` | 864 | 5 | 0 | 1 |
| `/drafts/` | 293 | 3 | 0 | 1 |
| `/guide/examples/` | 1924 | 7 | 0 | 7 |
| `/guide/language/` | 1918 | 14 | 2 | 14 |
| `/guide/tutorial/absence-and-logic/` | 945 | 9 | 3 | 7 |
| `/guide/tutorial/conditional-questions/` | 882 | 8 | 0 | 6 |
| `/guide/tutorial/errors-and-diagnostics/` | 859 | 8 | 1 | 7 |
| `/guide/tutorial/expressions/` | 948 | 3 | 2 | 9 |
| `/guide/tutorial/fields-and-types/` | 993 | 7 | 1 | 5 |
| `/guide/tutorial/groups-repeats-choices/` | 867 | 7 | 1 | 7 |
| `/guide/tutorial/lists-and-comprehensions/` | 1253 | 9 | 2 | 11 |
| `/guide/tutorial/rendering/` | 809 | 5 | 2 | 0 |
| `/guide/tutorial/state/` | 785 | 5 | 1 | 5 |
| `/guide/tutorial/syntax/` | 767 | 7 | 0 | 8 |
| `/guide/tutorial/text-and-languages/` | 788 | 6 | 0 | 7 |
| `/guide/tutorial/the-builtin-library/` | 985 | 10 | 9 | 1 |
| `/guide/tutorial/the-output-document/` | 860 | 5 | 1 | 8 |
| `/guide/tutorial/tools-and-runtimes/` | 938 | 6 | 2 | 2 |
| `/guide/tutorial/validation/` | 943 | 8 | 1 | 6 |
| `/guide/tutorial/values-and-defaults/` | 674 | 5 | 1 | 4 |
| `/guide/tutorial/what-is-formscript/` | 583 | 4 | 0 | 2 |
| `/i18n/` | 271 | 3 | 0 | 1 |
| `/money/` | 327 | 3 | 0 | 1 |
| `/offline/` | 295 | 3 | 0 | 1 |
| `/one-rule/` | 323 | 3 | 0 | 1 |
| `/payload/` | 262 | 3 | 0 | 1 |
| `/sandbox/` | 257 | 3 | 0 | 1 |
| `/stack/` | 334 | 3 | 1 | 1 |

### Tier 3: reference and corpus material, summary first, detail inside collapsible blocks, long tables scroll in a bounded box

33 pages, 52060 words.

| Page | Words | H2 sections | Tables | Code blocks |
|---|---:|---:|---:|---:|
| `/reference/conformance/` | 1613 | 7 | 5 | 3 |
| `/reference/corpus/` | 2986 | 10 | 6 | 1 |
| `/reference/corpus/xforms/` | 4392 | 7 | 5 | 0 |
| `/reference/integrations/` | 829 | 5 | 4 | 0 |
| `/reference/package/formscript-a11y/` | 363 | 4 | 1 | 1 |
| `/reference/package/formscript-analyzer/` | 666 | 4 | 2 | 1 |
| `/reference/package/formscript-ast/` | 660 | 3 | 1 | 2 |
| `/reference/package/formscript-cli/` | 1375 | 8 | 4 | 7 |
| `/reference/package/formscript-conformance/` | 1051 | 7 | 2 | 2 |
| `/reference/package/formscript-cost/` | 306 | 3 | 2 | 1 |
| `/reference/package/formscript-decimal/` | 402 | 4 | 1 | 1 |
| `/reference/package/formscript-engine/` | 1907 | 6 | 2 | 3 |
| `/reference/package/formscript-errors/` | 394 | 4 | 1 | 3 |
| `/reference/package/formscript-evaluator/` | 1087 | 5 | 3 | 2 |
| `/reference/package/formscript-i18n/` | 505 | 4 | 1 | 2 |
| `/reference/package/formscript-lexer/` | 377 | 4 | 1 | 2 |
| `/reference/package/formscript-loader/` | 1241 | 7 | 2 | 4 |
| `/reference/package/formscript-parser/` | 271 | 4 | 1 | 1 |
| `/reference/package/formscript-profile/` | 442 | 4 | 2 | 2 |
| `/reference/package/formscript-property/` | 864 | 5 | 3 | 1 |
| `/reference/package/formscript-render-dom/` | 912 | 5 | 2 | 1 |
| `/reference/package/formscript-render-html/` | 1046 | 6 | 2 | 2 |
| `/reference/package/formscript-render/` | 1366 | 7 | 2 | 2 |
| `/reference/package/formscript-runtime/` | 1861 | 9 | 2 | 6 |
| `/reference/package/formscript-scope/` | 344 | 3 | 1 | 1 |
| `/reference/package/formscript-spec-lint/` | 442 | 4 | 2 | 1 |
| `/reference/package/formscript-types/` | 607 | 5 | 1 | 2 |
| `/reference/package/formscript-validation/` | 1611 | 5 | 2 | 4 |
| `/reference/packages/` | 426 | 6 | 0 | 0 |
| `/reference/renderers/` | 666 | 5 | 2 | 0 |
| `/reference/runtimes/` | 1315 | 5 | 4 | 3 |
| `/reference/server-rendering/` | 641 | 4 | 0 | 2 |
| `/reference/specification/` | 19092 | 20 | 10 | 8 |

`/404.html` (5 words) is left as is.
