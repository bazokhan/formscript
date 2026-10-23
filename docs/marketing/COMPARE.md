# Adjacent tools

A narrow table, not a market survey. Each row is a tool a buyer already uses, what it is good at, and which of the four copies of the rule it does not remove.

No scores, no “10× faster,” no logos you have not tested against. If a cell is unsure, omit the row.

| Tool | What it owns | What it does not remove |
|---|---|---|
| React Hook Form, Formik, TanStack Form | The web screen’s state | The API still reimplements the rule |
| Zod, Yup, Joi, Valibot | A TypeScript schema, often shared in a monorepo | Relevance, calculated fields, “ask this only when,” render intents, a JVM |
| JSON Schema, react-jsonschema-form | The shape of the data | Applicability, derived fields, honest absence, profile-pinned arithmetic |
| SurveyJS, Form.io, Typeform, Google Forms | A product with its own JSON and renderer | You cannot take the document to a JVM you control and get a conformance result |
| XForms, ODK / OpenRosa | The model (and, for ODK, offline field collection at scale) | Syntax, and everything that is not field collection — FormScript keeps the model |
| FHIR Questionnaire / SDC | Clinical artifacts, modular `linkId` reuse | General commercial forms; FormScript borrows the include/fragment idea |
| CEL | Sandboxed expressions with cost bounds | Forms, widgets, output projection, i18n of a document |
| ICU MessageFormat | Plurals and gender in copy | The data plane; FormScript uses it on the presentation plane only |
| PDF libraries, email templates | A presentation of a payload | They become wrong when the payload was a different form |
| form-js | A JSON form with a viewer, a visual editor and a playground | The API still reimplements the rule — the schema is one renderer’s document, and nothing certifies that a second runtime reads it the same way |
| JsonLogic | A rule as JSON, shared between front end and back end, never `eval()`ed | Everything around the decision — one rule is one decision; fields, applicability, output projection and render intents are not modelled at all |
| DMN | Decision modelling: a notation, an expression language, decision tables | The form itself — fields, applicability, output projection, and the renderer that turns intents into controls |
| OpenAPI | The contract of an HTTP API, in a language-agnostic description | The rules of the form — applicability, derived values, locale, render intents; it describes HTTP, not a form |

Every claim about a third-party tool is taken from that tool's own documentation,
and the page links to it. Do not publish a cell that has not been checked there.

## How to talk about “replacement”

FormScript is a synthesis (§1.5), not a novelty claim. Marketing that says “we invented forms” is false. Marketing that says “the rule is the document, and two runtimes must agree” is the product.

On `/compare`, lead with the four copies (web, mobile, API, PDF/email). Then the table. Then the loan demo.

## Claims to refuse on this page

- Feature matrices with checkmarks you have not verified.
- Pricing comparisons (FormScript is not sold as a SaaS in this repository).
- “Compatible with X” unless a fixture exists.
