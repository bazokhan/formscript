module Validity {

// The validity derivation of §10, machine-checked.
//
// Spec-10.13 states submittability as a rule: a form is submittable iff every
// active field is valid and every active constraint of severity `error` passes,
// save that a `pending` field does not block submission unless the form is
// `strict`. Spec-10.14 says `strict` is the only thing that changes that, and
// Spec-10.17 says `$form.valid` is the same judgement computed without the
// `strict` adjustment.
//
// This file encodes the rule and proves the properties that follow from it, and
// then the fixpoint claim a reader will try to break: judging a form does not
// change the form, so a second judgement is the first one. That is what makes
// "re-judging changes nothing" true, and it is a property of the design — the
// judgement is derived from the state and never stored beside it.

datatype Severity = Error | Warning

datatype Constraint = Constraint(severity: Severity, holds: bool)

datatype Judgement = Judgement(valid: bool, submittable: bool)

// A constraint that fails and carries severity `error` is what blocks a
// submission (Spec-10.13, §10.5).
predicate FailingError(c: Constraint) {
  c.severity == Error && !c.holds
}

predicate NoFailingError(cs: seq<Constraint>) {
  forall i :: 0 <= i < |cs| ==> !FailingError(cs[i])
}

// Spec-10.13, with the `strict` adjustment of Spec-10.14 as the second clause.
predicate Submittable(cs: seq<Constraint>, pending: nat, strict: bool) {
  NoFailingError(cs) && (!strict || pending == 0)
}

// Spec-10.17: `$form.valid` is the submittability judgement computed without the
// `strict` adjustment.
predicate Valid(cs: seq<Constraint>, pending: nat) {
  Submittable(cs, pending, false)
}

// The judgement a transaction derives at step 6 of Spec-9.6.
function Judge(cs: seq<Constraint>, pending: nat, strict: bool): Judgement {
  Judgement(Valid(cs, pending), Submittable(cs, pending, strict))
}

// ---------------------------------------------------------------------------
// What follows from the rule.
// ---------------------------------------------------------------------------

lemma WarningsNeverBlock(cs: seq<Constraint>, pending: nat, strict: bool)
  requires forall i :: 0 <= i < |cs| ==> cs[i].severity == Warning
  ensures Submittable(cs, pending, strict) == (!strict || pending == 0)
{}

lemma AddingAPassingConstraintKeepsTheFormSubmittable(
  cs: seq<Constraint>, pending: nat, strict: bool, c: Constraint
)
  requires Submittable(cs, pending, strict) && !FailingError(c)
  ensures Submittable(cs + [c], pending, strict)
{}

lemma AddingAFailingErrorBlocksSubmission(
  cs: seq<Constraint>, pending: nat, strict: bool, c: Constraint
)
  requires FailingError(c)
  ensures !Submittable(cs + [c], pending, strict)
{
  assert (cs + [c])[|cs|] == c;
  assert !NoFailingError(cs + [c]);
}

lemma StrictOnlyMakesItHarder(cs: seq<Constraint>, pending: nat)
  ensures Submittable(cs, pending, true) ==> Submittable(cs, pending, false)
{}

// Spec-10.17, stated as the thing a reader would check: the `strict` flag moves
// `submittable` and never moves `valid`.
lemma StrictMovesSubmittableAndNotValid(cs: seq<Constraint>, pending: nat)
  ensures Valid(cs, pending) == Judge(cs, pending, false).valid
  ensures Judge(cs, pending, true).valid == Judge(cs, pending, false).valid
{}

// A pending field blocks only a strict form.
lemma PendingBlocksOnlyAStrictForm(cs: seq<Constraint>, pending: nat)
  requires pending > 0 && NoFailingError(cs)
  ensures Submittable(cs, pending, false)
  ensures !Submittable(cs, pending, true)
{}

// ---------------------------------------------------------------------------
// The fixpoint claim.
// ---------------------------------------------------------------------------

// The form as the validity step sees it: the constraints, the pending count and
// the `strict` flag. The data plane (the values) is not here because the
// judgement does not read it — it is derived from it.
datatype Form = Form(cs: seq<Constraint>, pending: nat, strict: bool)

// Step 6 of a transaction, in two parts so the claim is about them separately:
// the form it leaves behind, and the judgement it derives from that form.
function StepForm(f: Form): Form {
  f
}

function StepJudgement(f: Form): Judgement {
  Judge(f.cs, f.pending, f.strict)
}

// Re-judging changes nothing: the second step sees the form the first one left,
// which is the form it was given, so it reaches the same judgement. A design
// that stored the judgement beside the state would have to prove this rather
// than inherit it from the judgement being a function of the state.
lemma RejudgingChangesNothing(f: Form)
  ensures StepForm(f) == f
  ensures StepJudgement(StepForm(f)) == StepJudgement(f)
{}

}
