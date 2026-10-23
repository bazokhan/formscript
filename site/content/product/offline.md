---
title: Offline without a double charge — FormScript offline rules
description: Unsent submissions queue in order, and the default conflict policy is skip, so a payment is never re-sent by accident. A failed source is not an empty one.
---

# Offline without a double charge

An offline retry sends a payment twice. A rate on screen was computed from a stale cache.

**Promise.** Actions declare a conflict policy; the default is `skip`, so a payment is never re-sent by accident. Sources declare a cache lifetime. A failed source is a different state from a source that returned nothing. Pending options do not trap the person as “empty.”

<div class="mk-points">
  <div class="mk-point">
    <h3>Skip by default</h3>
    <p>An action declares a conflict policy, and the default is <code>skip</code>. A payment is never re-sent by accident.</p>
  </div>
  <div class="mk-point">
    <h3>Failed is not empty</h3>
    <p>A source that errored is a different state from a source that returned nothing. The UI can say which happened.</p>
  </div>
  <div class="mk-point">
    <h3>No trap states</h3>
    <p>Pending options do not present as “empty”, so nobody is asked to pick from a list that has not arrived yet.</p>
  </div>
</div>

```forms
form loan version = "1.0" {
  field annual_income {
    type = number
    validate { min = 0 }
  }
  field monthly {
    type = number
    value = pmt(0.05 / 12, 60, annual_income)
  }
  output {
    annual_income: number
    monthly: number
  }
}
```

The host stores the queue and applies the conflict policy; the document keeps the payment figure honest when the device comes back online.

<div class="boundary">
<strong>Boundary.</strong> The engine does not open sockets. `@formscript/runtime` builds the requests; the host supplies transport, clock, and the durable store. Today’s CLI does not fetch sources or drive actions.
</div>

<div class="cta">
  <a class="button" href="/playground/#loan-application">Open the playground</a>
  <a class="button ghost" href="/docs/">Docs</a>
</div>
