---
title: Forms other people are allowed to write — FormScript
description: Total, pure, cost-bounded expressions. Unknown features fail the build. Extensions are namespaced.
---

# Forms other people are allowed to write

You cannot let tenants upload form logic because a general language is a security hole.

**Promise.** Expressions are total, pure, and have no I/O and no loops. Every expression has a static cost bound. Lint in CI; unknown features and namespaces fail the build. Extensions are namespaced and versioned — no silent downgrade.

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
