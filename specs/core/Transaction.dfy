module Transaction {

// The transaction step of §9, machine-checked: one evaluation pass over the
// nodes of a document, and the claim that a second pass changes nothing.
//
// The nodes are numbered so that every dependency has a lower number than the
// node that reads it — Spec-9.9's topological order, with document order as the
// tie-break. An update is given the prefix before its node and nothing else,
// which is exactly the promise that a node depends on nothing that comes after
// it: in this model a node cannot even see the rest of the document.
//
// Three claims are proved here:
//
//   PassLeavesThePrefix  a pass from k never rewrites a position below k
//   PassIsStable         after a pass, every position holds the value its own
//                        update computes from the final prefix
//   PassIsIdempotent     running the pass again on its own result changes
//                        nothing — the fixpoint claim of Spec-9.7
//
// The last one is what a reader will try to break, and it needs the middle one:
// a second pass changes nothing because the first pass left every node already
// holding exactly what the second pass would compute for it.

type Update = seq<int> -> int

function Pass(updates: seq<Update>, state: seq<int>, k: nat): (out: seq<int>)
  requires |state| == |updates| && k <= |updates|
  ensures |out| == |updates|
  decreases |updates| - k
{
  if k == |updates| then state
  else
    var v := updates[k](state[..k]);
    Pass(updates, state[k := v], k + 1)
}

// A pass that starts at k never touches a position below k.
lemma PassLeavesThePrefix(updates: seq<Update>, state: seq<int>, k: nat, m: nat)
  requires |state| == |updates| && k <= |updates| && m <= k
  ensures Pass(updates, state, k)[..m] == state[..m]
  decreases |updates| - k
{
  if k < |updates| {
    var v := updates[k](state[..k]);
    assert (state[k := v])[..m] == state[..m];
    PassLeavesThePrefix(updates, state[k := v], k + 1, m);
  }
}

// After a pass from k, a position j >= k holds the value its own update computes
// from the prefix the pass left behind.
lemma PassIsStable(updates: seq<Update>, state: seq<int>, k: nat, j: nat)
  requires |state| == |updates| && k <= |updates| && j < |updates| && k <= j
  ensures var out := Pass(updates, state, k); out[j] == updates[j](out[..j])
  decreases |updates| - k
{
  if k < |updates| {
    var v := updates[k](state[..k]);
    var next := state[k := v];
    if k == j {
      PassLeavesThePrefix(updates, next, k + 1, k + 1);
      assert Pass(updates, next, k + 1)[..k + 1] == next[..k + 1];
      assert Pass(updates, next, k + 1)[k] == next[k];
      assert next[k] == v;
      assert next[..k] == state[..k];
      assert Pass(updates, next, k + 1)[..k] == state[..k];
      assert Pass(updates, next, k + 1)[..k] == Pass(updates, next, k + 1)[..j];
    } else {
      PassIsStable(updates, next, k + 1, j);
    }
  }
}

// Running the pass again on its own result changes nothing (Spec-9.7).
lemma PassIsIdempotentFrom(updates: seq<Update>, state: seq<int>, k: nat)
  requires |state| == |updates| && k <= |updates|
  ensures Pass(updates, Pass(updates, state, k), k) == Pass(updates, state, k)
  decreases |updates| - k
{
  if k < |updates| {
    var v := updates[k](state[..k]);
    var next := state[k := v];
    var out := Pass(updates, next, k + 1);

    PassIsIdempotentFrom(updates, next, k + 1);
    assert Pass(updates, out, k + 1) == out;

    PassIsStable(updates, state, k, k);
    assert out[k] == updates[k](out[..k]);
    assert out[k := updates[k](out[..k])] == out;
    assert Pass(updates, out, k) == Pass(updates, out, k + 1);
  }
}

lemma PassIsIdempotent(updates: seq<Update>, state: seq<int>)
  requires |state| == |updates|
  ensures Pass(updates, Pass(updates, state, 0), 0) == Pass(updates, state, 0)
{
  PassIsIdempotentFrom(updates, state, 0);
}

}
