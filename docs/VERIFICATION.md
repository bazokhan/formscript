# What is verified

Every artifact below is produced by a job in CI, and each entry says what the
artifact proves and what it does not. A sentence that is not backed by one of
these belongs in [CLAIMS.md](./marketing/CLAIMS.md) under **Spec** or **Do not
say**, not here.

## The artifacts

| Artifact | Job | Proves | Does not prove |
|---|---|---|---|
| The core semantics, machine-checked in Dafny (`specs/dafny`) | *The core semantics, machine-checked* | the theorems of §9 hold of the model: the graph is acyclic, one pass reaches the fixed point, and the order of evaluation does not change the result | that the engine implements the model. That is the next row |
| The engine's traces, checked against the model | *The core semantics, machine-checked* | every finished transaction of the 219 corpus documents and 40 generated traces follows the plan the model verifies, and five mutations of the checker are rejected | anything about a document the corpus does not hold |
| The submission protocol, model-checked in TLA+ (`specs/submission`) | *The submission protocol, model-checked* | no double submission and no lost update in every interleaving of the bounded model, and both invariants fail when one mechanism is deleted | that the implementation is the model. The runtime's own tests are that half |
| The generated cases (`fixtures/generated-oracle.json`) | *Verify the specification and the implementation* | the two runtimes agree with one verified oracle on the output document, for cases generated from the grammar from a seed, and a failure names the seed | that the outputs are right in general: the oracle covers the output document, and validity, codes and diagnostics are not derived from it |
| The specification oracle over the corpus (`fixtures/spec-oracle.json`) | both runtimes | the two runtimes agree with the specification on field values, validity states, error codes and output documents for those documents | the rest of the corpus, whose expected values are the first implementation's answers |
| The transaction journal (`fixtures/journal.json`) | both runtimes | both runtimes record the same history for the same script of transactions, byte for byte, digests and chain included | that a host stores or protects it |
| The SMT obligations (`specs/smt`) | *The SMT obligations, each unsat* | three lemmas, each asserted as its own negation so that Z3 answering `unsat` is the lemma: the interval rule the constraint decision procedure applies is equivalent to "no value satisfies every constraint"; adding two decimals of one scale is exact and stays at that scale; and the procedure's `multipleOf` branch gives the same verdict as brute force over the stated fragment | that the procedure matches the rule elsewhere. The finite-set, pattern and length branches, several steps on one field, tier A2, and the decimal profiles other than `core-2026.1` are not in those files, and the fragments are bounded as each file says |
| The fixture manifest (`fixtures/manifest.json`) | *Verify the specification and the implementation* | the pin a second implementation is judged by describes the files it names, and the revision it names is the revision of the specification file | that the fixtures are right; that is what the comparisons above are for |

## The limit

Nothing here proves the two runtimes equivalent. They are checked against one
verified oracle and against each other on the surfaces that oracle covers, and
the corpus comparison is against the first implementation's answers rather than
against the specification. Equivalence would be a proof nobody has written, and
the honest sentence is the one in CLAIMS.md: two conforming runtimes agree at one
pinned revision of the specification, on the four surfaces of Spec-15.6, for the
documents and scripts that were run.

The boundary of §11 is one runtime's: the TypeScript runtime sends, the Kotlin
runtime implements §3 to §10 (see its README). No statement here covers a header
the Kotlin runtime does not send.
