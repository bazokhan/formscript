module Connectivity {

// The exchange argument, lifted from one position to a whole evaluation.
//
// `Order.dfy` proves that swapping two adjacent independent nodes leaves the
// values from the position of the swap onwards unchanged. An evaluation starts at
// the beginning, so that lemma alone does not yet say the *whole* evaluation is
// unchanged — this file supplies the step between the two: evaluating a prefix,
// then continuing, is evaluating the order in one go, and the prefix before the
// swap is untouched by it.
//
// What is NOT here, and is the remaining piece of Spec-9.2: composing that step
// over a walk that moves one node several positions (the `Bubble` function and
// its induction), and the outer induction that peels the front node off two
// dependency-respecting orders in turn. `specs/core/README.md` says so.

import opened Order

// Evaluating the positions [i, j) of an order, then stopping.
function EvalPrefix(doc: Doc, order: seq<nat>, state: seq<int>, i: nat, j: nat): (out: seq<int>)
  requires WellFormed(doc, state)
  requires InRange(order, doc)
  requires i <= j <= |order|
  ensures |out| == |state|
  decreases j - i
{
  if i >= j then state
  else
    var n := order[i];
    var v := doc.updates[n](Read(state, doc.deps[n]));
    EvalPrefix(doc, order, state[n := v], i + 1, j)
}

// Evaluating the whole order is evaluating all of it in one go.
lemma EvalIsTheWholePrefix(doc: Doc, order: seq<nat>, state: seq<int>, i: nat)
  requires WellFormed(doc, state) && InRange(order, doc) && i <= |order|
  ensures EvalPrefix(doc, order, state, i, |order|) == Eval(doc, order, state, i)
  decreases |order| - i
{
  if i < |order| {
    var n := order[i];
    var next := state[n := doc.updates[n](Read(state, doc.deps[n]))];
    EvalIsTheWholePrefix(doc, order, next, i + 1);
  }
}

// Evaluating [i, j) and then carrying on from j is evaluating [i, j2) in one go.
lemma EvalPrefixSplits(doc: Doc, order: seq<nat>, state: seq<int>, i: nat, j: nat, j2: nat)
  requires WellFormed(doc, state) && InRange(order, doc)
  requires i <= j <= j2 <= |order|
  ensures EvalPrefix(doc, order, state, i, j2)
        == EvalPrefix(doc, order, EvalPrefix(doc, order, state, i, j), j, j2)
  decreases j - i
{
  if i < j {
    var n := order[i];
    var next := state[n := doc.updates[n](Read(state, doc.deps[n]))];
    EvalPrefixSplits(doc, order, next, i + 1, j, j2);
  }
}

// A swap at position k leaves every position before k where it was.
lemma SwapAtKeepsThePrefix(order: seq<nat>, k: nat, m: nat)
  requires k + 1 < |order| && m <= k
  ensures SwapAt(order, k)[..m] == order[..m]
{}

// An evaluation of a prefix reads only the order's own prefix.
lemma EvalPrefixDependsOnTheOrderPrefix(
  doc: Doc, o1: seq<nat>, o2: seq<nat>, state: seq<int>, i: nat, j: nat
)
  requires WellFormed(doc, state) && InRange(o1, doc) && InRange(o2, doc)
  requires |o1| == |o2| && i <= j <= |o1|
  requires forall p :: i <= p < j ==> o1[p] == o2[p]
  ensures EvalPrefix(doc, o1, state, i, j) == EvalPrefix(doc, o2, state, i, j)
  decreases j - i
{
  if i < j {
    var n := o1[i];
    var next := state[n := doc.updates[n](Read(state, doc.deps[n]))];
    assert o2[i] == n;
    EvalPrefixDependsOnTheOrderPrefix(doc, o1, o2, next, i + 1, j);
  }
}

// The exchange argument, for the whole evaluation: a swap at position k changes
// nothing at all, not merely the values from k onwards.
lemma SwapIsInvisibleFromTheStart(doc: Doc, order: seq<nat>, state: seq<int>, k: nat)
  requires WellFormed(doc, state) && InRange(order, doc) && k + 1 < |order|
  requires var a := order[k]; var b := order[k + 1];
           a != b && a !in doc.deps[b] && b !in doc.deps[a]
  ensures Eval(doc, order, state, 0) == Eval(doc, SwapAt(order, k), state, 0)
{
  var swapped := SwapAt(order, k);
  var before := EvalPrefix(doc, order, state, 0, k);

  SwapAtKeepsTheRange(doc, order, k);
  SwapAtKeepsTheLength(order, k);

  // The swap is at position k, so every position before k is untouched and the
  // state the swap starts from is the same in both orders.
  SwapAtKeepsThePrefix(order, k, k);
  EvalPrefixDependsOnTheOrderPrefix(doc, order, swapped, state, 0, k);
  assert EvalPrefix(doc, swapped, state, 0, k) == before;

  SwapIndependentIsInvisible(doc, order, before, k);
  assert Eval(doc, order, before, k) == Eval(doc, swapped, before, k);

  EvalPrefixSplits(doc, order, state, 0, k, |order|);
  EvalPrefixSplits(doc, swapped, state, 0, k, |order|);
  EvalIsTheWholePrefix(doc, order, state, 0);
  EvalIsTheWholePrefix(doc, swapped, state, 0);
  EvalIsTheWholePrefix(doc, order, before, k);
  EvalIsTheWholePrefix(doc, swapped, before, k);
  assert Eval(doc, order, state, 0) == Eval(doc, order, before, k);
  assert Eval(doc, swapped, state, 0) == Eval(doc, swapped, before, k);
}

// Walking the element at position k to the front, one swap at a time.
function Bubble(order: seq<nat>, k: nat): seq<nat>
  requires k < |order|
  decreases k
{
  if k == 0 then order else Bubble(SwapAt(order, k - 1), k - 1)
}

lemma BubbleKeepsTheLength(order: seq<nat>, k: nat)
  requires k < |order|
  ensures |Bubble(order, k)| == |order|
  decreases k
{
  if k > 0 {
    SwapAtKeepsTheLength(order, k - 1);
    BubbleKeepsTheLength(SwapAt(order, k - 1), k - 1);
  }
}

lemma BubbleKeepsTheRange(doc: Doc, order: seq<nat>, k: nat)
  requires InRange(order, doc) && k < |order|
  ensures InRange(Bubble(order, k), doc)
  decreases k
{
  if k > 0 {
    SwapAtKeepsTheRange(doc, order, k - 1);
    BubbleKeepsTheRange(doc, SwapAt(order, k - 1), k - 1);
  }
}

// The element that was at position k is now at the front.
lemma BubblePutsItFirst(order: seq<nat>, k: nat)
  requires k < |order|
  ensures |Bubble(order, k)| > 0 && Bubble(order, k)[0] == order[k]
  decreases k
{
  BubbleKeepsTheLength(order, k);
  assert |Bubble(order, k)| == |order|;
  if k > 0 {
    SwapAtKeepsTheLength(order, k - 1);
    BubblePutsItFirst(SwapAt(order, k - 1), k - 1);
  }
}

// The composition: an element that nothing before it depends on, and that depends
// on nothing before it, can be walked all the way to the front and the whole
// evaluation is unchanged. This is the step a connectivity argument applies once
// per node.
lemma BubbleIsInvisible(doc: Doc, order: seq<nat>, state: seq<int>, k: nat)
  requires WellFormed(doc, state) && InRange(order, doc) && k < |order|
  requires forall p :: 0 <= p < k ==>
             order[p] != order[k]
             && order[p] !in doc.deps[order[k]]
             && order[k] !in doc.deps[order[p]]
  ensures InRange(Bubble(order, k), doc)
  ensures Eval(doc, order, state, 0) == Eval(doc, Bubble(order, k), state, 0)
  decreases k
{
  BubbleKeepsTheRange(doc, order, k);
  BubbleKeepsTheLength(order, k);
  if k == 0 {
  } else {
    var swapped := SwapAt(order, k - 1);

    assert order[k - 1] != order[k];
    assert order[k - 1] !in doc.deps[order[k]];
    assert order[k] !in doc.deps[order[k - 1]];

    SwapIsInvisibleFromTheStart(doc, order, state, k - 1);
    assert Eval(doc, order, state, 0) == Eval(doc, swapped, state, 0);

    SwapAtKeepsTheRange(doc, order, k - 1);
    SwapAtKeepsTheLength(order, k - 1);
    assert forall p :: 0 <= p < k - 1 ==>
             swapped[p] != swapped[k - 1]
             && swapped[p] !in doc.deps[swapped[k - 1]]
             && swapped[k - 1] !in doc.deps[swapped[p]];

    BubbleIsInvisible(doc, swapped, state, k - 1);
    assert Eval(doc, swapped, state, 0) == Eval(doc, Bubble(swapped, k - 1), state, 0);
  }
}

}
