module Strict {

// Absence propagation for a strict operation, machine-checked (Spec-6.8, Spec-6.9).
//
// Spec-6.8 states the rule for a strict operation in three clauses: `E` if any
// operand is `E`; otherwise absent if any operand is absent, `I` if any is `I`
// and otherwise `N`; otherwise the operation is evaluated normally. Spec-6.9
// adds that the error value takes precedence over absence in every strict
// operation.
//
// The four outcomes are a lattice, and the rule is its join. This file encodes
// the rule, proves it is a join (commutative, associative, idempotent, with
// `Normal` as the identity), and proves the precedence Spec-6.9 names.

datatype Absence = Normal | Unknown | Inapplicable | Error

// Spec-6.8, clauses 1 and 2, in the order the specification states them.
function Propagate(a: Absence, b: Absence): Absence {
  if a == Error || b == Error then Error
  else if a == Inapplicable || b == Inapplicable then Inapplicable
  else if a == Unknown || b == Unknown then Unknown
  else Normal
}

lemma PropagateTable()
  ensures Propagate(Normal, Normal) == Normal
  ensures Propagate(Normal, Unknown) == Unknown
  ensures Propagate(Normal, Inapplicable) == Inapplicable
  ensures Propagate(Normal, Error) == Error
  ensures Propagate(Unknown, Inapplicable) == Inapplicable
  ensures Propagate(Unknown, Error) == Error
  ensures Propagate(Inapplicable, Error) == Error
{}

lemma PropagateCommutes(a: Absence, b: Absence)
  ensures Propagate(a, b) == Propagate(b, a)
{}

lemma PropagateAssociates(a: Absence, b: Absence, c: Absence)
  ensures Propagate(Propagate(a, b), c) == Propagate(a, Propagate(b, c))
{}

lemma PropagateIsIdempotent(a: Absence)
  ensures Propagate(a, a) == a
{}

// A normal operand changes nothing: the operation is evaluated normally.
lemma NormalIsIdentity(a: Absence)
  ensures Propagate(Normal, a) == a
{}

// Spec-6.9: the error value takes precedence over absence in every strict
// operation, including the absence of the other operand.
lemma ErrorTakesPrecedence(a: Absence)
  ensures Propagate(Error, a) == Error
{}

// The join is permutation-invariant: swapping two operands of a strict
// operation leaves the answer alone, so the order a runtime evaluates them in
// is unobservable (Spec-6.7 states the same for `and` and `or`).
lemma SwapOperands(a: Absence, b: Absence, c: Absence)
  ensures Propagate(a, Propagate(b, c)) == Propagate(c, Propagate(b, a))
{
  calc {
    Propagate(a, Propagate(b, c));
    { PropagateCommutes(a, Propagate(b, c)); }
    Propagate(Propagate(b, c), a);
    { PropagateAssociates(b, c, a); }
    Propagate(b, Propagate(c, a));
    { PropagateCommutes(c, a); }
    Propagate(b, Propagate(a, c));
    { PropagateAssociates(b, a, c); }
    Propagate(Propagate(b, a), c);
    { PropagateCommutes(Propagate(b, a), c); }
    Propagate(c, Propagate(b, a));
  }
}

}
