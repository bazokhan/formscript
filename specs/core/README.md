# The core semantics, machine-checked

Two Dafny modules, both verified on every push, and neither of them assuming
anything.

| Module | What it encodes | What it proves |
|---|---|---|
| `Kleene.dfy` | the three-valued `and`, `or` and `!` of Spec-6.12, written as the specification's rules | that the rules produce exactly the 25 cells of each printed table; commutativity, associativity, the identities `T` and `F`, both De Morgan laws, double negation, that the dominant value absorbs the error, and that the excluded middle holds for known operands and fails for `N`, `I` and `E` |
| `Strict.dfy` | the absence propagation of Spec-6.8 for a strict operation, with the precedence of Spec-6.9 | that the rule is a join — commutative, associative, idempotent, `Normal` as the identity, `E` above absence — and that swapping two operands does not change the answer, which is what makes evaluation order unobservable |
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
FORM-63. The remainder of FORM-62 is the transaction step of §9 (the pass and its
idempotence, which needs a stability lemma: after a pass, each position already
holds the value its update would compute), the dependency order of Spec-9.9, and
decimal exactness.

The honest sentence today: *the three-valued logic and the absence-propagation
rule are machine-checked, with no unproved assumption; the engine is not.*
