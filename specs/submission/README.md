# The submission and concurrent-write protocol, model-checked

`Submission.tla` is a TLA+ model of the boundary §11 describes: a client that
submits and retries, a network that can lose the answer, and a server that holds
the records and the document version. TLC explores every interleaving of a
bounded model, so the two properties it checks hold for all of them rather than
for the ones a test happened to try:

| Invariant | What it says |
|---|---|
| `NoDoubleSubmit` | one submission identity is recorded once, however many times the client retries and however many answers the network loses |
| `NoLostUpdate` | two writes that started from the same document version cannot both be accepted |
| `VersionCountsWrites` | the document version equals the number of accepted writes |
| `StoredIsAccepted` | nothing is stored that the ledger does not record |

`MC.cfg` is the protocol as specified. `MCNoDedupe.cfg` removes the
deduplication and `MCNoVersion.cfg` removes the version precondition; both are
**expected to fail**, and `scripts/check-tla.sh` fails the build if either one
passes. That is the check on the check: a model that still passes with the
mechanism deleted proves nothing about the mechanism.

```
npm run verify:tla
```

## What this proves, and what it does not

It proves the *design* has these properties: given a server that dedupes on the
submission identity and refuses a stale base version, no accepted double
submission and no lost update is reachable, for the bounded model.

It does not prove that the TypeScript or the Kotlin runtime implements this
design. That link is a separate piece of work (FORM-63): both engines are run
against a verified checker, and a mutation test proves the checker rejects a
deliberately broken engine. Until then, the honest sentence is "the protocol is
model-checked; the implementations are not proved to follow it".

## The bounds

`Clients = {"c1", "c2"}`, `Identities = {"i1", "i2"}`, `MaxVersion = 2`, and
`Bound` limits the ledger to four entries and the wire to two requests. TLC
exhausts that space (1,181 distinct states, depth 9) in about a second. A wider
model would find no new class of bug: every action is symmetric in the clients
and the identities, and the state that matters is the version arithmetic.
