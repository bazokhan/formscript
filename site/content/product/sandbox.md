---
title: Forms other people may write — FormScript sandboxes
description: Expressions are total, pure and cost-bounded, so a tenant can ship a form without shipping a security hole. Unknown features and namespaces fail the build.
---

# Forms other people are allowed to write

You cannot let tenants upload form logic because a general language is a security hole.

**Promise.** Expressions are total, pure, and have no I/O and no loops. Every expression has a static cost bound. Lint in CI; unknown features and namespaces fail the build. Extensions are namespaced and versioned — no silent downgrade.

<div class="mk-points">
  <div class="mk-point">
    <h2>Total and pure</h2>
    <p>No I/O, no loops, no hidden state. An expression either returns a value or fails to compile.</p>
  </div>
  <div class="mk-point">
    <h2>Cost you can budget</h2>
    <p>Every expression carries a static cost bound, so a document cannot become a denial of service.</p>
  </div>
  <div class="mk-point">
    <h2>Unknown means failed</h2>
    <p>Unknown features and namespaces fail the build. Extensions are namespaced and versioned — no silent downgrade.</p>
  </div>
</div>

```forms
form loan version = "1.0" {
  field annual_income {
    type = number
    validate { min = 0, max = 10000000 }
  }
  field eligible {
    type = boolean
    value = annual_income >= 12000
  }
  output {
    annual_income: number
    eligible: boolean
  }
}
```

A tenant can ship that document. They cannot ship a network call inside an expression.

<div class="boundary">
<strong>Boundary.</strong> This is not a complete multi-tenant product. The registry, the CI pipeline, and the host sandbox are yours.
</div>

<div class="cta">
  <a class="button" href="/playground/">Open the playground</a>
  <a class="button ghost" href="/docs/">Docs</a>
</div>
