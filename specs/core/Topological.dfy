module Topological {

// What "this order respects the dependencies" means, in the direction that makes
// it true, and the facts the order-independence induction needs from it.
//
// The direction is the whole point of this file. "Order respects the
// dependencies" is: every dependency of a node that is still in play appears
// earlier in the order. The mirror sentence — "an earlier node is not a
// dependency of a later one" — reads almost the same and is wrong: it forbids
// exactly what a topological order is allowed to do. Two example lemmas below pin
// the direction, one that must hold and one that must fail, so a future edit that
// reverses the predicate breaks the build instead of passing quietly.

import opened Order

// `order` is a listing of `S`, each node exactly once.
predicate PermutationOf(order: seq<nat>, S: set<nat>) {
  |order| == |S|
  && (forall i :: 0 <= i < |order| ==> order[i] in S)
  && (forall x :: x in S ==> exists i :: 0 <= i < |order| && order[i] == x)
  && (forall p, q :: 0 <= p < q < |order| ==> order[p] != order[q])
}

// Every dependency of a node, among the nodes still in play, appears earlier.
predicate TopologicalOver(order: seq<nat>, deps: seq<set<nat>>, S: set<nat>) {
  forall j :: 0 <= j < |order| && order[j] < |deps| ==>
    forall d :: d in deps[order[j]] && d in S ==>
      exists i :: 0 <= i < j && order[i] == d
}

/* ---------------------------------------------------------------- *
 * The direction, pinned by an example that must hold and one that
 * must not. Node 1 depends on node 0.
 * ---------------------------------------------------------------- */

// Node 1 depends on node 0, and that is the whole document.
const ExampleDeps: seq<set<nat>> := [{}, {0}]

lemma DependencyFirstIsTopological()
  ensures TopologicalOver([0, 1], ExampleDeps, {0, 1})
{
  assert |ExampleDeps| == 2;
  assert ExampleDeps[0] == {} && ExampleDeps[1] == {0};
  forall j | 0 <= j < 2
    ensures forall d :: d in ExampleDeps[[0, 1][j]] && d in {0, 1} ==>
                      exists i :: 0 <= i < j && [0, 1][i] == d
  {
    if j == 1 {
      assert [0, 1][0] == 0;
      assert exists i :: 0 <= i < j && [0, 1][i] == 0;
    }
  }
}

lemma DependencyLastIsNotTopological()
  ensures !TopologicalOver([1, 0], ExampleDeps, {0, 1})
{
  assert |ExampleDeps| == 2;
  assert ExampleDeps[1] == {0};
  assert [1, 0][0] == 1 && 0 in {0, 1};
  assert forall i :: 0 <= i < 0 ==> [1, 0][i] == 0;
}

/* ---------------------------------------------------------------- *
 * What the induction needs.
 * ---------------------------------------------------------------- */

// The first node of an order that respects the dependencies depends on nothing
// still in play: anything it depended on would have to come before it, and
// nothing comes before the first node.
lemma FirstHasNoDependenciesInTheSet(
  order: seq<nat>, deps: seq<set<nat>>, S: set<nat>, d: nat
)
  requires |order| > 0 && order[0] < |deps|
  requires TopologicalOver(order, deps, S)
  requires d in deps[order[0]] && d in S
  ensures false
{
  var i :| 0 <= i < 0 && order[i] == d;
}

// Every node of the order is in play when the order is a listing of the set.
lemma EveryNodeIsInTheSet(order: seq<nat>, S: set<nat>, i: nat)
  requires PermutationOf(order, S) && 0 <= i < |order|
  ensures order[i] in S
{}

}
