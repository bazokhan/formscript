---
title: Stop maintaining the form stack — one FormScript document
description: One document instead of a client schema, a server schema, show/hide code, calculated hooks and a private label file. Your UI stack stays exactly as it is.
---

# Stop maintaining the form stack

What a team can stop *duplicating* once both sides run a conforming runtime:

| Stop duplicating | Why |
|---|---|
| Zod / Yup / Joi / JSON Schema of the same fields | The document is the schema and the rules |
| A second server DTO validator for those fields | The server evaluates the document |
| Show/hide in the component and again in the API | `when` is applicability on both sides |
| A custom hook per calculated field | `value =` builds the dependency graph |
| A hand-written error-code dictionary | The catalogue is fixed and shared |
| A separate JSON file of labels | `text` + `t("key")` |

<div class="mk-points">
  <div class="mk-point">
    <h3>Fewer moving parts</h3>
    <p>One document replaces the schema, the visibility layer, the calculated-field hooks and the label file.</p>
  </div>
  <div class="mk-point">
    <h3>Your stack stays</h3>
    <p>React, Vue, your design system, HTTP, auth and the database are all still yours. FormScript replaces the rule layer only.</p>
  </div>
  <div class="mk-point">
    <h3>One opinionated format</h3>
    <p>Render intents mean the document drives the screen, so the screen stops inventing its own validation rules.</p>
  </div>
</div>

```forms
form loan version = "1.0" {
  field annual_income { type = number, validate { min = 0 } }
  field monthly {
    type = number
    value = annual_income / 12
  }
  group guarantor {
    field guarantor_name {
      type = string
      when = annual_income > 10000
      required = true
    }
  }
  output {
    annual_income: number
    monthly: number
    guarantor.guarantor_name: string
  }
}
```

**It does not replace** React or Vue, your design system, HTTP, auth, the database, a payment SDK, or a PDF engine. `@formscript/render` emits intents; `@formscript/render-dom` maps them to HTML.

<div class="boundary">
<strong>Do not say.</strong> “Delete your UI library.” Say: stop maintaining a second schema, a second visibility layer, and a second error dictionary for the same form.
</div>

<div class="cta">
  <a class="button" href="/playground/#loan-application">Open the playground</a>
  <a class="button ghost" href="/docs/">Docs</a>
</div>
