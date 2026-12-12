module Trace {

// Checking an engine's trace against the verified core (Spec-9.2's counterpart on
// the implementation side).
//
// A trace is what an engine reports it did, one step per node: which node it
// evaluated, the values it says it read for that node's dependencies, and the
// value it wrote. The checker here decides whether a trace is consistent with the
// core's model of evaluation: the steps follow the order, each step's reads are
// exactly the values its dependencies hold at that moment, and the writes are
// applied in that order.
//
// What this can and cannot catch is the point of the file, so it is written down
// rather than implied. It catches: a step taken out of dependency order, a read of
// a node that is not a dependency, a stale read (the value a dependency held
// before it was written), a skipped step, a repeated step, and a write recorded
// against the wrong node. It cannot catch a wrong *value*: whether the written
// value is the right function of the reads is the engine's own logic, and the
// core has no way to compute it. That part is covered by the corpus oracle
// (Spec-9.2's rule set, `formscript-engine/test/spec-rules.ts`) and by the
// cross-engine comparison, and `specs/core/README.md` says so.

import opened Order

// One step of a trace, as an engine reports it.
datatype Step = Step(node: nat, values: map<nat, int>, writes: int)

// Every node of the order is a node of the document.
predicate InRangeDeps(order: seq<nat>, deps: seq<set<nat>>) {
  forall k :: 0 <= k < |order| ==> order[k] < |deps|
}

// The state after the steps [i, j) have written what they say they wrote.
function ApplyFrom(state: seq<int>, trace: seq<Step>, i: nat, j: nat): (out: seq<int>)
  requires i <= j <= |trace|
  requires forall t :: i <= t < j ==> trace[t].node < |state|
  ensures |out| == |state|
  decreases j - i
{
  if i >= j then state
  else ApplyFrom(state[trace[i].node := trace[i].writes], trace, i + 1, j)
}

// The checker: the trace is honest about its reads, step by step, against the
// state the previous steps left behind.
predicate TraceIsHonest(
  deps: seq<set<nat>>, order: seq<nat>, state: seq<int>, trace: seq<Step>, i: nat
)
  requires |state| == |deps|
  requires forall d :: 0 <= d < |deps| ==> forall x :: x in deps[d] ==> x < |deps|
  requires InRangeDeps(order, deps)
  requires forall t :: i <= t < |trace| ==> trace[t].node < |state|
  decreases |trace| - i
{
  if i >= |trace| then true
  else
    var st := trace[i];
    i < |order|
    && st.node == order[i]
    && st.node < |deps|
    && st.values == Read(state, deps[st.node])
    && TraceIsHonest(deps, order, state[st.node := st.writes], trace, i + 1)
}

// The whole check: the trace covers the plan the engine reported, and every step
// of it is honest. Both halves come from the engine's own account of what it was
// going to do and what it did, so a trace cannot be judged against itself.
predicate TraceFollowsThePlan(
  deps: seq<set<nat>>, order: seq<nat>, state: seq<int>, trace: seq<Step>
)
  requires |state| == |deps|
  requires forall d :: 0 <= d < |deps| ==> forall x :: x in deps[d] ==> x < |deps|
  requires InRangeDeps(order, deps)
  requires forall t :: 0 <= t < |trace| ==> trace[t].node < |state| && trace[t].node < |deps|
{
  |trace| <= |order| && TraceIsHonest(deps, order, state, trace, 0)
}

// A transaction that committed evaluated the whole plan. One that did not stopped
// where it failed, so its trace is a prefix — and only a prefix: it cannot skip a
// step of the plan and still be accepted.
predicate TraceCoversThePlan(
  deps: seq<set<nat>>, order: seq<nat>, state: seq<int>, trace: seq<Step>
)
  requires |state| == |deps|
  requires forall d :: 0 <= d < |deps| ==> forall x :: x in deps[d] ==> x < |deps|
  requires InRangeDeps(order, deps)
  requires forall t :: 0 <= t < |trace| ==> trace[t].node < |state| && trace[t].node < |deps|
{
  |trace| == |order| && TraceFollowsThePlan(deps, order, state, trace)
}

// The point of the checker: an accepted trace's every read is the value its
// dependency held at that moment, computed by the checker from the writes alone,
// not taken on the engine's word.
lemma HonestTraceReadsTheStateItLeft(
  deps: seq<set<nat>>, order: seq<nat>, state: seq<int>, trace: seq<Step>, i: nat
)
  requires |state| == |deps|
  requires forall d :: 0 <= d < |deps| ==> forall x :: x in deps[d] ==> x < |deps|
  requires InRangeDeps(order, deps)
  requires forall t :: i <= t < |trace| ==> trace[t].node < |state| && trace[t].node < |deps|
  requires TraceIsHonest(deps, order, state, trace, i)
  ensures forall j :: i <= j < |trace| ==>
            trace[j].values == Read(ApplyFrom(state, trace, i, j), deps[trace[j].node])
  decreases |trace| - i
{
  if i < |trace| {
    var st := trace[i];
    assert ApplyFrom(state, trace, i, i) == state;
    assert |state[st.node := st.writes]| == |state|;
    HonestTraceReadsTheStateItLeft(deps, order, state[st.node := st.writes], trace, i + 1);
    forall j | i + 1 <= j < |trace|
      ensures trace[j].values == Read(ApplyFrom(state, trace, i, j), deps[trace[j].node])
    {
      assert ApplyFrom(state, trace, i, j) == ApplyFrom(state[st.node := st.writes], trace, i + 1, j);
    }
  }
}

// An accepted trace of a full-length run covers the order: one step per node, in
// the order given.
lemma HonestTraceCoversTheOrder(
  deps: seq<set<nat>>, order: seq<nat>, state: seq<int>, trace: seq<Step>, i: nat
)
  requires |state| == |deps|
  requires forall d :: 0 <= d < |deps| ==> forall x :: x in deps[d] ==> x < |deps|
  requires InRangeDeps(order, deps)
  requires |trace| == |order|
  requires forall t :: i <= t < |trace| ==> trace[t].node < |state| && trace[t].node < |deps|
  requires TraceIsHonest(deps, order, state, trace, i)
  ensures forall j :: i <= j < |trace| ==> trace[j].node == order[j]
  decreases |trace| - i
{
  if i < |trace| {
    HonestTraceCoversTheOrder(deps, order, state[trace[i].node := trace[i].writes], trace, i + 1);
  }
}

// A step cannot claim to have read something it does not depend on.
lemma AStepReadsOnlyItsDependencies(deps: seq<set<nat>>, state: seq<int>, st: Step)
  requires |state| == |deps|
  requires forall d :: 0 <= d < |deps| ==> forall x :: x in deps[d] ==> x < |deps|
  requires st.node < |deps| && st.values == Read(state, deps[st.node])
  ensures forall d :: d in st.values ==> d in deps[st.node]
{}

}
