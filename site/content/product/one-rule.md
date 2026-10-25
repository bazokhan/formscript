---
title: One rule on the web and the API — the FormScript way
description: Stop writing the same eligibility rule twice. One FormScript document is the rule: both runtimes return the same values, validity, error codes and output.
---

# One rule, web and API

The same eligibility rule means something different on web, mobile, and the API. That disagreement is a compliance incident.

**Promise.** One document is the rule. Conforming runtimes return the same values, the same validity, the same error codes, and the same output.

**Today.** Node and the browser share this TypeScript engine — so you stop *authoring* the form rules twice. You still *execute* them on both sides (the browser for feedback; the server because the browser can be skipped). And a second runtime, written in Kotlin against the specification alone, agrees on every value, validity, error code and output — which is level 4.

<div class="mk-points">
  <div class="mk-point">
    <h2>One schema, two runtimes</h2>
    <p>The browser and the server read the same file. There is no second DTO to keep quietly in step.</p>
  </div>
  <div class="mk-point">
    <h2>One error dictionary</h2>
    <p><code>E-VAL-01</code> means the same thing in the console, in the API response and in the support ticket.</p>
  </div>
  <div class="mk-point">
    <h2>One place to change it</h2>
    <p>When the rule changes, the diff is one file — and the reviewer sees the rule, not a spread of conditionals.</p>
  </div>
</div>

```forms
form loan version = "1.0" {
  field annual_income {
    type = number
    validate { min = 0 }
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
    guarantor.guarantor_name: string
  }
}
```

When income is 8 000, `guarantor_name` is **omitted** from the output. When income is 25 000, it is required. Both sides must agree.

<div class="boundary">
<strong>Boundary.</strong> Rules that are not part of the form — authorization, fraud, inventory — stay on the server.
</div>

<div class="cta">
  <a class="button" href="/playground/#loan-application">Run the loan form</a>
  <a class="button ghost" href="/docs/">Developer docs</a>
</div>
