# `@formscript/cost`

The static cost model of [§6.6](../FormScript-Language-Specification-v2_0_0-r7.md)
of the specification.

The static cost of an expression is a **compile-time** property: it needs the
*declared* maximum size of an iterated collection, which is a property of the
document, not of the current state. That is why this package depends on the AST
and not on the evaluator.

## The model

| Expression | Cost |
|---|---|
| A literal | 0 |
| A reference | 1 |
| A binary operator | `1 + left + right` |
| A call | `1 + Σ arguments` |
| An array literal | its length |
| A comprehension | `body × iterations` |

## Usage

```ts
import { CORE_2026_1_BUDGET, costOf, UNBOUNDED } from '@formscript/cost';

const breakdown = costOf(expression, resolver);
```

`resolver` answers one question: how many times may this collection be
iterated? Returning `null` means *unbounded*, which the model reports as such
rather than guessing. An unbounded iteration is `E-COST-01`.

`CORE_2026_1_BUDGET` is the profile's budget: 100,000 for one expression and
1,000,000 for a document.
