# The core semantics, machine-checked

Two Dafny modules, both verified on every push, and neither of them assuming
anything.

| Module | What it encodes | What it proves |
|---|---|---|
| `Kleene.dfy` | the three-valued `and`, `or` and `!` of Spec-6.12, written as the specification's rules | that the rules produce exactly the 25 cells of each printed table; commutativity, associativity, the identities `T` and `F`, both De Morgan laws, double negation, that the dominant value absorbs the error, and that the excluded middle holds for known operands and fails for `N`, `I` and `E` |
| `Strict.dfy` | the absence propagation of Spec-6.8 for a strict operation, with the precedence of Spec-6.9 | that the rule is a join — commutative, associative, idempotent, `Normal` as the identity, `E` above absence — and that swapping two operands does not change the answer, which is what makes evaluation order unobservable |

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

It does not prove the engine. That the TypeScript and the Kotlin runtimes
implement exactly these functions, and that the transaction step of §9 and the
validity derivation of §10 have the properties the specification asserts, is not
in these files. Validating the implementations against a verified core is
FORM-63; the rest of the core semantics (the transaction, the dependency order,
the validity derivation, decimal exactness) is the remainder of FORM-62.

The honest sentence today: *the three-valued logic and the absence-propagation
rule are machine-checked, with no unproved assumption; the engine is not.*
