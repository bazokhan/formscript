# The SMT obligations

Each file here asserts the **negation** of a lemma, so Z3 answering `unsat` is the
lemma: the negation has no model. `python3 scripts/check-smt.py` runs them and
fails on anything that is not `unsat`, including `unknown` and a failure to run,
because a proof nobody ran is not evidence. CI archives the files and the output.

## What is proved

| File | Lemma |
|---|---|
| `domain-intersection.smt2` | The rule the decision procedure of Spec-10.20 (tier A1) uses for a field's constraints — the domain is empty exactly when the largest lower bound is above the smallest upper bound — is equivalent to "no value satisfies every constraint", in both directions at once: soundness (an empty intersection means no value exists) and completeness (a non-empty one means a value does) |
| `decimal-exactness.smt2` | Adding two decimals of one scale is exact in real arithmetic and stays at that scale: `a/100 + b/100 = (a+b)/100`, with no rounding and no third value between. This is the lemma the verified core's exact arithmetic rests on (Spec-5.32, Spec-4.36) |

## The bounded fragment, and its limits

The first obligation quantifies over **three** closed integer intervals whose
bounds lie in `[-8, 8]`. The second quantifies over integer numerators with
`|A|, |B| < 10^6` at scale 2. Neither bound is an accident: they are what the
encoding can be checked against brute force on, and they are stated so a reader
knows what was proved rather than what was intended.

What this does **not** prove:

- That the implementation of the decision procedure matches the rule. The rule is
  proved; that `satisfiability.ts` computes it is covered by its tests, not here.
- That the fragment covers the constraint language. Tier A2, the constraint kinds
  outside intervals, and the decimal profiles other than `core-2026.1` are not in
  these files. A lemma outside the fragment is a lemma nobody has proved.
- That the bounded fragment generalises by itself. The intersection lemma is
  uniform in the number of intervals and in the bounds, and the encoding says so
  in a comment; the proof is over the stated bounds, and a reader who wants the
  general statement needs the general proof.
