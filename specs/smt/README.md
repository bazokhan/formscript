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
| `multiple-of.smt2` | The `multipleOf` branch of the same procedure agrees with brute force: the interval holds no acceptable value exactly when the first acceptable value at or above the lower bound lies above the upper bound, where "acceptable" means a multiple of the step that is whole when the field's type is `integer` |

## The bounded fragment, and its limits

The first obligation quantifies over **three** closed integer intervals whose
bounds lie in `[-8, 8]`. The second quantifies over integer numerators with
`|A|, |B| < 10^6` at scale 2. The third fixes the interval to `[-2.00, 2.00]` and
the step to one of `0.25`, `0.50`, `1.00`, `2.00`, with integrality a flag; its
brute-force side is a finite disjunction over `step * q` for `q` in `[-8, 8]`,
which is every multiple that can lie in the interval, so it needs no quantifier.

`multiple-of.smt2` found the bug it now guards: the procedure used to stop at the
first multiple at or above the lower bound and, for an integer field, reject it
for not being whole - and with it the whole interval - without looking at the
next multiple. An integer field with `min = 1.2`, `max = 3` and `multipleOf = 0.5`
was reported as having no satisfiable value, though `2` and `3` satisfy it. The
encoding comes back `sat` against that rule and `unsat` against the rule in the
tree, which is how a reader can tell the obligation is not vacuous. Neither bound is an accident: they are what the
encoding can be checked against brute force on, and they are stated so a reader
knows what was proved rather than what was intended.

What this does **not** prove:

- That the implementation of the decision procedure matches the rule, except where
  `multiple-of.smt2` says so. The interval rule is proved, and the `multipleOf`
  branch is proved against brute force over the fragment below; that
  `satisfiability.ts` computes the rest is covered by its tests, not here.
- That the rest of the procedure agrees with brute force. The finite-set branch,
  the pattern branch, the length branch, and several steps on one field (which the
  procedure tests one at a time, so it can call a field satisfiable that is not)
  are outside these files.
- That the fragment covers the constraint language. Tier A2, the constraint kinds
  outside intervals, and the decimal profiles other than `core-2026.1` are not in
  these files. A lemma outside the fragment is a lemma nobody has proved.
- That the bounded fragment generalises by itself. The intersection lemma is
  uniform in the number of intervals and in the bounds, and the encoding says so
  in a comment; the proof is over the stated bounds, and a reader who wants the
  general statement needs the general proof.
