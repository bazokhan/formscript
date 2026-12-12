module LinearExtension {

// The connectivity of linear extensions, and with it Spec-9.2 in full: any two
// orders that respect the dependencies agree.
//
// `Order.dfy` gives the exchange argument, `Connectivity.dfy` lifts it to a whole
// evaluation and walks one node to the front, `Topological.dfy` says what
// respecting the dependencies means. This file closes the argument: take the
// first node of the second order, walk it to the front of the first order (it
// depends on nothing still in play, and nothing before it depends on it), then
// peel it off both orders and apply the same argument to what is left. Induction
// on the number of nodes in play.

import opened Order
import opened Topological
import opened Connectivity

/* ---------------------------------------------------------------- *
 * A listing stays a listing through a swap and through a walk.
 * ---------------------------------------------------------------- */

lemma PermutationOfSwapAt(order: seq<nat>, S: set<nat>, k: nat)
  requires PermutationOf(order, S) && k + 1 < |order|
  ensures PermutationOf(SwapAt(order, k), S)
{
  SwapAtKeepsTheLength(order, k);
  var s := SwapAt(order, k);
  assert |s| == |order|;
  assert s[k] == order[k + 1] && s[k + 1] == order[k];
  assert forall j :: 0 <= j < |s| ==> s[j] == order[j] || j == k || j == k + 1;
  forall p, q | 0 <= p < q < |s|
    ensures s[p] != s[q]
  {
    if p == k && q == k + 1 {
      assert s[p] == order[k + 1] && s[q] == order[k];
    } else if p == k {
      assert s[p] == order[k + 1] && s[q] == order[q];
    } else if p == k + 1 {
      assert s[p] == order[k] && s[q] == order[q];
    } else if q == k {
      assert s[p] == order[p] && s[q] == order[k + 1];
    } else if q == k + 1 {
      assert s[p] == order[p] && s[q] == order[k];
    } else {
      assert s[p] == order[p] && s[q] == order[q];
    }
  }
}

lemma PermutationOfBubble(order: seq<nat>, S: set<nat>, k: nat)
  requires PermutationOf(order, S) && k < |order|
  ensures PermutationOf(Bubble(order, k), S)
  decreases k
{
  if k > 0 {
    PermutationOfSwapAt(order, S, k - 1);
    PermutationOfBubble(SwapAt(order, k - 1), S, k - 1);
  }
}

/* ---------------------------------------------------------------- *
 * Respecting the dependencies survives a swap and a walk.
 * ---------------------------------------------------------------- */

lemma TopologicalSwapAt(order: seq<nat>, deps: seq<set<nat>>, S: set<nat>, k: nat)
  requires PermutationOf(order, S) && TopologicalOver(order, deps, S)
  requires k + 1 < |order|
  requires order[k] < |deps| && order[k + 1] < |deps|
  requires order[k] !in deps[order[k + 1]] && order[k + 1] !in deps[order[k]]
  ensures TopologicalOver(SwapAt(order, k), deps, S)
{
  var s := SwapAt(order, k);
  SwapAtKeepsTheLength(order, k);
  assert s[k] == order[k + 1] && s[k + 1] == order[k];
  assert forall j :: 0 <= j < |s| && j != k && j != k + 1 ==> s[j] == order[j];
  forall j | 0 <= j < |s| && s[j] < |deps|
    ensures forall d :: d in deps[s[j]] && d in S ==> exists i :: 0 <= i < j && s[i] == d
  {
    forall d | d in deps[s[j]] && d in S
      ensures exists i :: 0 <= i < j && s[i] == d
    {
      if j < k {
        var i :| 0 <= i < j && order[i] == d;
        assert s[i] == order[i];
      } else if j == k {
        var i :| 0 <= i < k + 1 && order[i] == d;
        assert i != k;
        assert s[i] == order[i];
      } else if j == k + 1 {
        var i :| 0 <= i < k + 1 && order[i] == d;
        if i == k {
          assert d == order[k];
          var i2 :| 0 <= i2 < k && order[i2] == order[k];
          assert false;
        }
        assert s[i] == order[i];
      } else {
        var i :| 0 <= i < j && order[i] == d;
        if i == k {
          assert s[k + 1] == d && k + 1 < j;
        } else if i == k + 1 {
          assert s[k] == d && k < j;
        } else {
          assert s[i] == order[i];
        }
      }
    }
  }
}

lemma TopologicalBubble(doc: Doc, order: seq<nat>, S: set<nat>, k: nat)
  requires PermutationOf(order, S) && TopologicalOver(order, doc.deps, S)
  requires InRange(order, doc) && k < |order|
  requires forall p :: 0 <= p < k ==>
             order[p] != order[k]
             && order[p] !in doc.deps[order[k]]
             && order[k] !in doc.deps[order[p]]
  ensures TopologicalOver(Bubble(order, k), doc.deps, S)
  decreases k
{
  if k > 0 {
    var swapped := SwapAt(order, k - 1);
    PermutationOfSwapAt(order, S, k - 1);
    SwapAtKeepsTheRange(doc, order, k - 1);
    assert order[k - 1] !in doc.deps[order[k]];
    assert order[k] !in doc.deps[order[k - 1]];
    TopologicalSwapAt(order, doc.deps, S, k - 1);
    assert swapped[k - 1] == order[k];
    assert forall p :: 0 <= p < k - 1 ==> swapped[p] == order[p];
    assert forall p :: 0 <= p < k - 1 ==> swapped[p] != swapped[k - 1];
    assert forall p :: 0 <= p < k - 1 ==> swapped[p] !in doc.deps[swapped[k - 1]];
    assert forall p :: 0 <= p < k - 1 ==> swapped[k - 1] !in doc.deps[swapped[p]];
    TopologicalBubble(doc, swapped, S, k - 1);
  }
}

/* ---------------------------------------------------------------- *
 * Peeling the front node off both orders.
 * ---------------------------------------------------------------- */

lemma EvalFromPositionIsTheTail(doc: Doc, order: seq<nat>, state: seq<int>, i: nat)
  requires WellFormed(doc, state) && InRange(order, doc) && i <= |order|
  ensures Eval(doc, order, state, i) == Eval(doc, order[i..], state, 0)
  decreases |order| - i
{
  if i < |order| {
    var n := order[i];
    var next := state[n := doc.updates[n](Read(state, doc.deps[n]))];
    assert order[i..][0] == n;
    EvalFromPositionIsTheTail(doc, order, next, i + 1);
    EvalFromPositionIsTheTail(doc, order[i..], next, 1);
    assert order[i..][1..] == order[i + 1..];
  }
}

lemma PermutationOfTail(order: seq<nat>, S: set<nat>)
  requires PermutationOf(order, S) && |order| > 0
  ensures PermutationOf(order[1..], S - {order[0]})
{
  var x := order[0];
  assert |order[1..]| == |order| - 1;
  assert |S - {x}| == |S| - 1;
  assert forall i :: 0 <= i < |order[1..]| ==> order[1..][i] in S - {x};
  assert forall y :: y in S - {x} ==> exists i :: 0 <= i < |order[1..]| && order[1..][i] == y;
  forall p, q | 0 <= p < q < |order[1..]|
    ensures order[1..][p] != order[1..][q]
  {}
}

lemma TopologicalOverTail(order: seq<nat>, deps: seq<set<nat>>, S: set<nat>, x: nat)
  requires TopologicalOver(order, deps, S) && |order| > 0 && order[0] == x
  ensures TopologicalOver(order[1..], deps, S - {x})
{
  assert |order[1..]| == |order| - 1;
  forall j | 0 <= j < |order[1..]| && order[1..][j] < |deps|
    ensures forall d :: d in deps[order[1..][j]] && d in S - {x} ==>
                      exists i :: 0 <= i < j && order[1..][i] == d
  {
    assert order[1..][j] == order[j + 1];
    forall d | d in deps[order[j + 1]] && d in S - {x}
      ensures exists i :: 0 <= i < j && order[1..][i] == d
    {
      var i :| 0 <= i < j + 1 && order[i] == d;
      assert i != 0;
      var im := i - 1;
      assert 0 <= im && im < j;
      assert order[1..][im] == d;
    }
  }
}

/* ---------------------------------------------------------------- *
 * Spec-9.2: any two orders that respect the dependencies agree.
 * ---------------------------------------------------------------- */

lemma AnyTwoTopologicalOrdersAgree(
  doc: Doc, S: set<nat>, o1: seq<nat>, o2: seq<nat>, state: seq<int>
)
  requires WellFormed(doc, state)
  requires InRange(o1, doc) && InRange(o2, doc)
  requires PermutationOf(o1, S) && PermutationOf(o2, S)
  requires TopologicalOver(o1, doc.deps, S) && TopologicalOver(o2, doc.deps, S)
  ensures Eval(doc, o1, state, 0) == Eval(doc, o2, state, 0)
  decreases |S|
{
  if S == {} {
    assert |o1| == 0 && |o2| == 0;
  } else {
    var x := o2[0];
    assert |o2| > 0 && x in S;
    assert exists i :: 0 <= i < |o1| && o1[i] == x;
    var k :| 0 <= k < |o1| && o1[k] == x;

    forall d | d in doc.deps[x] && d in S {
      FirstHasNoDependenciesInTheSet(o2, doc.deps, S, d);
    }
    assert forall d :: d in doc.deps[x] && d in S ==> false;

    forall p | 0 <= p < k
      ensures o1[p] != x && o1[p] !in doc.deps[x] && x !in doc.deps[o1[p]]
    {
      if x in doc.deps[o1[p]] {
        assert x in S;
        var i :| 0 <= i < p && o1[i] == x;
        assert false;
      }
    }

    BubbleIsInvisible(doc, o1, state, k);
    PermutationOfBubble(o1, S, k);
    TopologicalBubble(doc, o1, S, k);
    BubbleKeepsTheRange(doc, o1, k);
    BubblePutsItFirst(o1, k);

    var bubbled := Bubble(o1, k);
    assert bubbled[0] == x && |bubbled| == |o1|;

    var v := doc.updates[x](Read(state, doc.deps[x]));
    var next := state[x := v];
    assert Eval(doc, bubbled, state, 0) == Eval(doc, bubbled, next, 1);
    assert Eval(doc, o2, state, 0) == Eval(doc, o2, next, 1);
    EvalFromPositionIsTheTail(doc, bubbled, next, 1);
    EvalFromPositionIsTheTail(doc, o2, next, 1);

    PermutationOfTail(bubbled, S);
    PermutationOfTail(o2, S);
    TopologicalOverTail(bubbled, doc.deps, S, x);
    TopologicalOverTail(o2, doc.deps, S, x);

    AnyTwoTopologicalOrdersAgree(doc, S - {x}, bubbled[1..], o2[1..], next);
  }
}

}
