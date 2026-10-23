---
title: FormScript compared — what adjacent tools still own
description: An honest comparison of React Hook Form, Zod, JSON Schema, SurveyJS and XForms: what each one still owns, and which copy of the rule it leaves behind.
---

# Compared honestly

Each row is a tool a buyer already uses, what it is good at, and which of the four copies of the rule it does not remove.

| Tool | What it owns | What it does not remove |
|---|---|---|
| React Hook Form, Formik, TanStack Form | The web screen’s state | The API still reimplements the rule |
| Zod, Yup, Joi, Valibot | A TypeScript schema, often shared in a monorepo | Relevance, calculated fields, “ask this only when,” render intents, a JVM |
| JSON Schema, react-jsonschema-form | The shape of the data | Applicability, derived fields, honest absence, profile-pinned arithmetic |
| SurveyJS, Form.io, Typeform | A product with its own JSON and renderer | You cannot take the document to a JVM you control and get a conformance result |
| XForms, ODK / OpenRosa | The model (and offline field collection) | Syntax, and everything that is not field collection — FormScript keeps the model |
| CEL | Sandboxed expressions with cost bounds | Forms, widgets, output projection, i18n of a document |

FormScript is a synthesis, not a novelty claim. The product sentence is: **the rule is the document, and two runtimes must agree.**

<div class="mk-points">
  <div class="mk-point">
    <h3>Keep what you own</h3>
    <p>React Hook Form, Zod and JSON Schema are good at what they do. FormScript removes the copy of the rule, not the tools.</p>
  </div>
  <div class="mk-point">
    <h3>Not a novelty claim</h3>
    <p>This is a synthesis of ideas that already exist, aimed at one gap: a rule that two runtimes can both read.</p>
  </div>
  <div class="mk-point">
    <h3>Honest about level</h3>
    <p>Level 3 of 5 is claimed today. A second independent runtime is level 4, and it is not claimed yet.</p>
  </div>
</div>

<div class="cta">
  <a class="button" href="/one-rule/">See one rule on web and API</a>
  <a class="button ghost" href="/docs/">Docs</a>
  <a class="button ghost" href="/playground/">Playground</a>
</div>
