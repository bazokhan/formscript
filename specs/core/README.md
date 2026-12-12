# The core semantics, machine-checked

Two Dafny modules, both verified on every push, and neither of them assuming
anything.

| Module | What it encodes | What it proves |
|---|---|---|
| `Kleene.dfy` | the three-valued `and`, `or` and `!` of Spec-6.12, written as the specification's rules | that the rules produce exactly the 25 cells of each printed table; commutativity, associativity, the identities `T` and `F`, both De Morgan laws, double negation, that the dominant value absorbs the error, and that the excluded middle holds for known operands and fails for `N`, `I` and `E` |
| `Strict.dfy` | the absence propagation of Spec-6.8 for a strict operation, with the precedence of Spec-6.9 | that the rule is a join — commutative, associative, idempotent, `Normal` as the identity, `E` above absence — and that swapping two operands does not change the answer, which is what makes evaluation order unobservable |
| `Transaction.dfy` | the transaction step of §9: nodes numbered so that every dependency comes first (Spec-9.9), an update that sees only the prefix before its node, and one pass over them | that a pass never rewrites a position below where it started, that after a pass every position holds the value its own update computes from the final prefix, and that **a second pass changes nothing** — the fixpoint claim of Spec-9.7, proved rather than tested |
| `Decimal.dfy` | exact decimal values as a coefficient and an exponent, and addition over them (Spec-5.28, Spec-5.32, Spec-4.36) | that `0.1 + 0.2` is exactly `0.3` and that its two spellings are one value, that a sum is either the exact total or a reported overflow with **no rounding path**, and that addition commutes |
| `Validity.dfy` | the validity derivation of Spec-10.13 with the `strict` adjustment of Spec-10.14 and the `$form.valid` rule of Spec-10.17 | that warnings never block a submission, that a passing constraint cannot break one, that a failing `error` constraint always does, that `strict` only makes submission harder, that a pending field blocks a strict form and only a strict form, that `$form.valid` is unmoved by `strict`, and the fixpoint claim: re-judging a form reaches the same judgement because judging does not change the form |

```
npm run verify:dafny
```

The script fails the build if a file declares an `assume` statement, an `axiom`,
or a proof switched off with `{:verify false}`, whatever Dafny itself reports: a
proof with an unproved escape is a claim dressed as a proof. It also pins the
Dafny release and checks the download against its SHA-256.

## What this proves, and what it does not

It proves the *logic* of the specification: the operators, the tables, the laws
and the propagation rule, as sentences a machine has checked.

The fixpoint claim is the one a reader will try to break: "re-judging changes nothing" is proved, not tested, in `RejudgingChangesNothing`. It is true because the judgement is a function of the state and is never stored beside it; a design that cached validity inside the state would have to prove the claim instead of inheriting it.

It does not prove the engine. That the TypeScript and the Kotlin runtimes
implement exactly these functions, and that the transaction step of §9 and the
validity derivation of §10 have the properties the specification asserts, is not
in these files. Validating the implementations against a verified core is
FORM-63. What the transaction model does **not** prove is order independence over
arbitrary topological orders (Spec-9.2). The model numbers the nodes so that a
dependency always comes first, and an update can only see the prefix, so a node
reading a later node is unrepresentable — but two different topological orders of
the same graph are not compared. Proving that needs a model with explicit
dependency sets and an exchange argument over adjacent independent nodes; it is
not claimed here, and `specs/core` should not be read as covering Spec-9.2 until
it exists.

The honest sentence today: *the three-valued logic and the absence-propagation
rule are machine-checked, with no unproved assumption; the engine is not.*
