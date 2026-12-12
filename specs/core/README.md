# The core semantics, machine-checked

Two Dafny modules, both verified on every push, and neither of them assuming
anything.

| Module | What it encodes | What it proves |
|---|---|---|
| `Kleene.dfy` | the three-valued `and`, `or` and `!` of Spec-6.12, written as the specification's rules | that the rules produce exactly the 25 cells of each printed table; commutativity, associativity, the identities `T` and `F`, both De Morgan laws, double negation, that the dominant value absorbs the error, and that the excluded middle holds for known operands and fails for `N`, `I` and `E` |
| `Strict.dfy` | the absence propagation of Spec-6.8 for a strict operation, with the precedence of Spec-6.9 | that the rule is a join — commutative, associative, idempotent, `Normal` as the identity, `E` above absence — and that swapping two operands does not change the answer, which is what makes evaluation order unobservable |
| `Transaction.dfy` | the transaction step of §9: nodes numbered so that every dependency comes first (Spec-9.9), an update that sees only the prefix before its node, and one pass over them | that a pass never rewrites a position below where it started, that after a pass every position holds the value its own update computes from the final prefix, and that **a second pass changes nothing** — the fixpoint claim of Spec-9.7, proved rather than tested |
| `Decimal.dfy` | exact decimal values as a coefficient and an exponent, and addition over them (Spec-5.28, Spec-5.32, Spec-4.36) | that `0.1 + 0.2` is exactly `0.3` and that its two spellings are one value, that a sum is either the exact total or a reported overflow with **no rounding path**, and that addition commutes |
| `Order.dfy` | a document as an explicit dependency set per node, an order as any sequence of nodes, and the exchange argument (Spec-9.2) | that a node reads only its dependencies, that two writes at different positions commute, that an evaluation reads the order only from where it is, and that **swapping two adjacent nodes that do not depend on each other leaves every value unchanged** |
| `Connectivity.dfy` | an evaluation split into a prefix and the rest, the exchange argument lifted from a position to the whole evaluation, and the walk that moves one node to the front | that evaluating a prefix and then carrying on is evaluating the order in one go, that an evaluation reads only the order's own prefix, that **a swap of two independent neighbours changes the whole evaluation**, and that **walking a node that nothing before it depends on, and that depends on nothing before it, to the front changes nothing either** (`BubbleIsInvisible`) |
| `LinearExtension.dfy` | the connectivity of linear extensions, and with it Spec-9.2 | any two orders that respect the dependencies evaluate to the same state, by induction on the nodes in play; a listing stays a listing and stays dependency-respecting through a swap and through a walk; evaluating from a position is evaluating the tail |
| `Expr.dfy` | where the expected values for generated documents come from | a document as a dependency set and an expression per node, turned into the model's `Doc`; an expression's value depends only on the nodes it reads, so a declared dependency set is honest |
| `Trace.dfy` | checking an engine's trace against this model | an accepted trace reads, at every step, exactly the values its dependencies held at that moment, computed by the checker from the writes rather than taken on the engine's word; an accepted trace covers the order it claims; a step cannot claim to have read something it does not depend on |
| `Topological.dfy` | what "this order respects the dependencies" means, and the facts the order-independence induction needs from it | that the direction is the true one, pinned by an example that must hold and one that must fail; that the first node of such an order depends on nothing still in play; that every node of a listing of a set is in that set |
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
FORM-63. Order independence (Spec-9.2) is now half proved, and the halves should not be
confused. `Order.dfy` proves the **exchange argument**: in a model with explicit
dependency sets, swapping two adjacent nodes that do not depend on each other
leaves every value unchanged, because a node reads only its dependencies, two
writes at different positions commute, and an evaluation reads the order only
from the position it is at.

Spec-9.2 is closed. `LinearExtension.dfy` proves `AnyTwoTopologicalOrdersAgree`:
any two orders of the same nodes that both respect the dependencies evaluate to
the same state, by induction on the number of nodes in play — take the first node
of the second order, walk it to the front of the first (it depends on nothing
still in play, and nothing before it depends on it), peel it off both, and apply
the same argument to what is left. The walk is `Bubble` from `Connectivity.dfy`,
its invisibility is `BubbleIsInvisible`, and the predicate it preserves is
`TopologicalOver` from `Topological.dfy`.

A note on the direction, because it is a trap worth pinning: "every dependency of
a node that is still in play appears earlier in the order" and "an earlier node is
not a dependency of a later one" read almost the same and mean opposite things —
the second forbids what a topological order is allowed to do. Two example lemmas
in `Topological.dfy` fix the direction: with node 1 depending on node 0, `[0, 1]`
must be topological and `[1, 0]` must not. Reversing the predicate breaks one of
them and the build fails. Until that is proved, the honest statement is "any two orders that
differ by an exchange of independent neighbours agree", not "any two topological
orders agree", and `specs/core` must not be read as covering Spec-9.2 whole.

The honest sentence today: *the three-valued logic and the absence-propagation
rule are machine-checked, with no unproved assumption; the engine is not.*

### What the trace checker can and cannot catch

`Trace.dfy` is the link between this model and the implementations. An engine
reports, per step, the node it evaluated, the values it read and the value it
wrote; the checker accepts the trace only if the steps follow the order and every
read is the value that dependency held at that moment.

`TraceCoversThePlan` is the whole check for a committed transaction: the trace
covers the plan the engine reported before it evaluated, and every step is honest.
`TraceFollowsThePlan` is the same check for a transaction that failed, whose trace
is a prefix of the plan because evaluation stopped where it failed — a prefix, and
only a prefix: a trace that skips a step of the plan is rejected either way. The plan supplies the
order and the dependency edges; the trace supplies only what the engine says it
read and wrote. That split is the difference between a check that can fail and
one that cannot: a checker that derives its expectations from the artefact it is
judging agrees with it by construction.

It catches a step taken out of dependency order, a read of a node that is not a
dependency, a stale read, a skipped step, a repeated step and a write recorded
against the wrong node.

It cannot catch a wrong **value**. Whether the written value is the right
function of the reads is the engine's own logic, and this model has no way to
compute it: `doc.updates` is an arbitrary function here. That part is covered by
the corpus oracle and by the cross-engine comparison, and no amount of trace
checking turns it into a proof. Trace checking validates the implementations; it
does not verify them.

The state a transaction starts from is the one input the checker cannot get from
the plan, and the harness takes it from the trace's first read of each node the
transaction had not written. A control case makes that honest: a form where a node
is read and never written in the transaction, run twice, once with the initial
state the trace implies and once with a wrong one. The first is accepted and the
second is rejected, so a harness that guessed would be caught.
