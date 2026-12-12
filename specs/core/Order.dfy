module Order {

// Order independence, with explicit dependency sets (Spec-9.2).
//
// The transaction module numbers the nodes so that every dependency comes first,
// which makes a node reading a later node unrepresentable — but it never compares
// two orders of the same graph. This module does: a document here is a dependency
// set per node and an update per node, an order is any sequence of the nodes, and
// the question is what changes when the order changes.
//
// Proved here:
//
//   ReadIgnoresOtherPositions     a node reads its dependencies and nothing else
//   WriteCommutes                 two writes at different positions commute
//   EvalDependsOnTheTail          an evaluation reads the order from where it is
//   SwapIndependentIsInvisible    the exchange argument: two adjacent nodes that
//                                 do not depend on each other can be evaluated in
//                                 either order, and every value afterwards is
//                                 the same
//
// What is not in this file, and is proved one level up: that any two orders
// respecting the dependencies are connected by such swaps, and therefore agree.
// `Connectivity.dfy` lifts the swap to a whole evaluation, `Topological.dfy` says
// what respecting the dependencies means, and `LinearExtension.dfy` runs the
// induction that concludes `AnyTwoTopologicalOrdersAgree`.

type Update = map<nat,int> -> int

datatype Doc = Doc(deps: seq<set<nat>>, updates: seq<Update>)

predicate WellFormed(doc: Doc, state: seq<int>) {
  |state| == |doc.deps| == |doc.updates|
  && (forall n :: 0 <= n < |doc.deps| ==> forall d :: d in doc.deps[n] ==> d < |doc.deps|)
}

predicate InRange(order: seq<nat>, doc: Doc) {
  forall k :: 0 <= k < |order| ==> order[k] < |doc.deps|
}

function Read(state: seq<int>, deps: set<nat>): map<nat,int>
  requires forall d :: d in deps ==> d < |state|
{
  map d: nat | d in deps :: state[d]
}

function Eval(doc: Doc, order: seq<nat>, state: seq<int>, i: nat): (out: seq<int>)
  requires WellFormed(doc, state)
  requires InRange(order, doc)
  ensures |out| == |state|
  decreases |order| - i
{
  if i >= |order| then state
  else
    var n := order[i];
    var v := doc.updates[n](Read(state, doc.deps[n]));
    Eval(doc, order, state[n := v], i + 1)
}

function SwapAt(order: seq<nat>, i: nat): seq<nat>
  requires i + 1 < |order|
{
  order[i := order[i + 1]][i + 1 := order[i]]
}

lemma SwapAtKeepsTheLength(order: seq<nat>, i: nat)
  requires i + 1 < |order|
  ensures |SwapAt(order, i)| == |order|
{}

lemma SwapAtKeepsTheRange(doc: Doc, order: seq<nat>, i: nat)
  requires InRange(order, doc) && i + 1 < |order|
  ensures InRange(SwapAt(order, i), doc)
{}

// A node's update reads its dependencies and nothing else, so writing a position
// it does not depend on cannot change what it reads.
lemma ReadIgnoresOtherPositions(state: seq<int>, deps: set<nat>, n: nat, v: int)
  requires forall d :: d in deps ==> d < |state|
  requires n < |state| && n !in deps
  ensures Read(state[n := v], deps) == Read(state, deps)
{}

// Two writes at different positions reach the same state in either order.
lemma WriteCommutes(state: seq<int>, a: nat, b: nat, va: int, vb: int)
  requires a < |state| && b < |state| && a != b
  ensures state[a := va][b := vb] == state[b := vb][a := va]
{}

// An evaluation reads the order only from the position it is at, so two orders
// with the same tail evaluate the same way.
lemma EvalDependsOnTheTail(doc: Doc, o1: seq<nat>, o2: seq<nat>, state: seq<int>, i: nat)
  requires WellFormed(doc, state)
  requires InRange(o1, doc) && InRange(o2, doc)
  requires |o1| == |o2| && i <= |o1|
  requires forall k :: i <= k < |o1| ==> o1[k] == o2[k]
  ensures Eval(doc, o1, state, i) == Eval(doc, o2, state, i)
  decreases |o1| - i
{
  if i < |o1| {
    var n := o1[i];
    assert o2[i] == n;
    EvalDependsOnTheTail(doc, o1, o2, state[n := doc.updates[n](Read(state, doc.deps[n]))], i + 1);
  }
}

// The exchange argument.
lemma SwapIndependentIsInvisible(doc: Doc, order: seq<nat>, state: seq<int>, i: nat)
  requires WellFormed(doc, state)
  requires InRange(order, doc)
  requires i + 1 < |order|
  requires var a := order[i]; var b := order[i + 1];
           a != b && a !in doc.deps[b] && b !in doc.deps[a]
  ensures Eval(doc, order, state, i) == Eval(doc, SwapAt(order, i), state, i)
{
  var a := order[i];
  var b := order[i + 1];
  var va := doc.updates[a](Read(state, doc.deps[a]));
  var vb := doc.updates[b](Read(state, doc.deps[b]));

  // Evaluating `a` does not change what `b` reads, and the other way round.
  ReadIgnoresOtherPositions(state, doc.deps[b], a, va);
  ReadIgnoresOtherPositions(state, doc.deps[a], b, vb);

  // Both orders leave the same state after the pair, so the rest is identical.
  WriteCommutes(state, a, b, va, vb);

  SwapAtKeepsTheLength(order, i);
  SwapAtKeepsTheRange(doc, order, i);
  assert SwapAt(order, i)[i] == b && SwapAt(order, i)[i + 1] == a;
  assert forall k :: i + 2 <= k < |order| ==> SwapAt(order, i)[k] == order[k];
  EvalDependsOnTheTail(doc, order, SwapAt(order, i), state[a := va][b := vb], i + 2);
}

}
