---
title: FormScript compared — what adjacent tools still own
description: An honest comparison of React Hook Form, Zod, JSON Schema, form-js, SurveyJS, XForms, CEL, JsonLogic, DMN and OpenAPI: what each owns, and what each leaves.
---

# Compared honestly

Each row is a tool a buyer already uses, what it is good at, and which of the four copies of the rule it does not remove.

<table class="compare-table">
<thead>
<tr><th>Tool</th><th>What it owns</th><th>What it does not remove</th></tr>
</thead>
<tbody>
<tr>
<td data-label="Tool">React Hook Form, Formik, TanStack Form</td>
<td data-label="What it owns">The web screen’s state</td>
<td data-label="What it does not remove">The API still reimplements the rule</td>
</tr>
<tr>
<td data-label="Tool">Zod, Yup, Joi, Valibot</td>
<td data-label="What it owns">A TypeScript schema, often shared in a monorepo</td>
<td data-label="What it does not remove">Relevance, calculated fields, “ask this only when,” render intents, a JVM</td>
</tr>
<tr>
<td data-label="Tool">JSON Schema, react-jsonschema-form</td>
<td data-label="What it owns">The shape of the data</td>
<td data-label="What it does not remove">Applicability, derived fields, honest absence, profile-pinned arithmetic</td>
</tr>
<tr>
<td data-label="Tool">form-js</td>
<td data-label="What it owns">A JSON form with a viewer, a visual editor and a playground</td>
<td data-label="What it does not remove">The API still reimplements the rule — the schema is one renderer’s document, and nothing certifies that a second runtime reads it the same way</td>
</tr>
<tr>
<td data-label="Tool">SurveyJS, Form.io, Typeform</td>
<td data-label="What it owns">A product with its own JSON and renderer</td>
<td data-label="What it does not remove">You cannot take the document to a JVM you control and get a conformance result</td>
</tr>
<tr>
<td data-label="Tool">XForms, ODK / OpenRosa</td>
<td data-label="What it owns">The model (and offline field collection)</td>
<td data-label="What it does not remove">Syntax, and everything that is not field collection — FormScript keeps the model</td>
</tr>
<tr>
<td data-label="Tool">CEL</td>
<td data-label="What it owns">Sandboxed expressions with cost bounds</td>
<td data-label="What it does not remove">Forms, widgets, output projection, i18n of a document</td>
</tr>
<tr>
<td data-label="Tool">JsonLogic</td>
<td data-label="What it owns">A rule as JSON, shared between front end and back end, never <code>eval()</code>ed</td>
<td data-label="What it does not remove">Everything around the decision — one rule is one decision; fields, applicability, output projection and render intents are not modelled at all</td>
</tr>
<tr>
<td data-label="Tool">DMN</td>
<td data-label="What it owns">Decision modelling: a notation, an expression language, decision tables</td>
<td data-label="What it does not remove">The form itself — fields, applicability, output projection, and the renderer that turns intents into controls</td>
</tr>
<tr>
<td data-label="Tool">OpenAPI</td>
<td data-label="What it owns">The contract of an HTTP API, in a language-agnostic description</td>
<td data-label="What it does not remove">The rules of the form — applicability, derived values, locale, render intents; it describes HTTP, not a form</td>
</tr>
</tbody>
</table>

The rows for form-js, JsonLogic, DMN and OpenAPI are not opinions about the tools. Each claim is taken from that tool's own documentation: [form-js](https://github.com/bpmn-io/form-js) (view, edit and simulate JSON-based forms), [JsonLogic](https://jsonlogic.com/) (rules as JSON, never `eval()`ed), [DMN](https://www.omg.org/spec/DMN/) (a notation and an expression language, with decision tables) and the [OpenAPI Specification](https://spec.openapis.org/oas/v3.1.0.html) (a language-agnostic interface description for HTTP APIs).

FormScript is a synthesis, not a novelty claim. The product sentence is: **the rule is the document, and two runtimes must agree.**

<div class="mk-points">
  <div class="mk-point">
    <h2>Keep what you own</h2>
    <p>React Hook Form, Zod and JSON Schema are good at what they do. FormScript removes the copy of the rule, not the tools.</p>
  </div>
  <div class="mk-point">
    <h2>Not a novelty claim</h2>
    <p>This is a synthesis of ideas that already exist, aimed at one gap: a rule that two runtimes can both read.</p>
  </div>
  <div class="mk-point">
    <h2>Honest about level</h2>
    <p>Level 4 of 5 is claimed today, and it is checked: a second runtime, written in Kotlin against the specification alone, agrees on every value, validity, error code and output.</p>
  </div>
</div>

<div class="cta">
  <a class="button" href="/one-rule/">See one rule on web and API</a>
  <a class="button ghost" href="/docs/">Docs</a>
  <a class="button ghost" href="/playground/">Playground</a>
</div>
