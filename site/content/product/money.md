---
title: Money and dates that match — FormScript
description: Decimal128 arithmetic with round-half-even. 0.1 + 0.2 equals 0.3. Binary floats are not in the data plane.
---

# Money and dates that match

A fee, a tax, or a repayment is wrong by a fraction of a cent because `0.1 + 0.2` is not `0.3` in IEEE-754 binary.

**Promise.** Under profile `core-2026.1`, `number` is decimal128: 34 significant digits, round-half-even. `0.1 + 0.2 == 0.3` is true. An `integer` is not a `number` — `1 + 1` and `1 + 1.0` differ by type, and the conformance suite checks both.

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
