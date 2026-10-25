---
title: Money that matches — exact decimals in FormScript 1.0
description: Decimal128 arithmetic with round-half-even, so 0.1 + 0.2 really is 0.3. Binary floating point never enters the data plane, and an integer is never a number.
---

# Money and dates that match

A fee, a tax, or a repayment is wrong by a fraction of a cent because `0.1 + 0.2` is not `0.3` in IEEE-754 binary.

**Promise.** Under profile `core-2026.1`, `number` is decimal128: 34 significant digits, round-half-even. `0.1 + 0.2 == 0.3` is true. An `integer` is not a `number` — `1 + 1` and `1 + 1.0` differ by type, and the conformance suite checks both.

<div class="mk-points">
  <div class="mk-point">
    <h2>Decimal128 in the data plane</h2>
    <p>34 significant digits, round-half-even. <code>0.1 + 0.2 == 0.3</code> is true, and the suite checks it.</p>
  </div>
  <div class="mk-point">
    <h2>Integer is not number</h2>
    <p><code>1 + 1</code> and <code>1 + 1.0</code> differ by type. Quantity and price stop being interchangeable by accident.</p>
  </div>
  <div class="mk-point">
    <h2>Canonical form on the wire</h2>
    <p>A number that cannot ride in a JSON number without losing its canonical form is emitted as a JSON string.</p>
  </div>
</div>

```forms
form invoice version = "1.0" {
  field unit_price { type = number, validate { min = 0 } }
  field quantity { type = integer, validate { min = 1 } }
  field vat {
    type = number
    value = round(unit_price * quantity * 0.2, 2)
  }
  field monthly {
    type = number
    value = round((unit_price * quantity + vat) / 12, 2)
  }
  output {
    unit_price: number
    quantity: integer
    vat: number
    monthly: number
  }
}
```

On the wire, numbers that cannot ride in a JSON number without losing the canonical form are emitted as JSON **strings**.

<div class="boundary">
<strong>Boundary.</strong> Displayed currency strings are presentation. Stored amounts are decimals. The two planes must not mix (`E-TYPE-08`).
</div>

<div class="cta">
  <a class="button" href="/playground/#money">Run the money example</a>
  <a class="button ghost" href="/docs/">Docs</a>
</div>
