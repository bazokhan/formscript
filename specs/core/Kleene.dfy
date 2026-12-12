module Kleene {

// The three-valued logic of Spec-6.12, machine-checked.
//
// The specification states the operators as rules, then as two tables, then
// claims four algebraic laws and one caveat. This file encodes the rules, proves
// that the rules produce exactly the table cells the specification prints, and
// proves the laws. Nothing here is assumed: there is no `assume`, no `axiom` and
// no `{:verify false}`, and `scripts/check-dafny.sh` fails the build if one
// appears.
//
// The five values are the specification's: T and F are known true and false,
// N is the unknown value, I is inapplicable, E is the error value (Spec-5.2).

datatype Tri = T | F | N | I | E

// Spec-6.12, first rule: `a and b` is F if either is F; otherwise E if either is
// E; otherwise I if either is I; otherwise N if either is N; otherwise T.
function And(a: Tri, b: Tri): Tri {
  if a == F || b == F then F
  else if a == E || b == E then E
  else if a == I || b == I then I
  else if a == N || b == N then N
  else T
}

// Spec-6.12, second rule: `a or b` is T if either is T; otherwise E if either is
// E; otherwise I if either is I; otherwise N if either is N; otherwise F.
function Or(a: Tri, b: Tri): Tri {
  if a == T || b == T then T
  else if a == E || b == E then E
  else if a == I || b == I then I
  else if a == N || b == N then N
  else F
}

// Spec-6.12, third rule: `!a` is F for T, T for F, and `a` itself for N, I, E.
function Not(a: Tri): Tri {
  if a == T then F
  else if a == F then T
  else a
}

// ---------------------------------------------------------------------------
// The tables the specification prints, cell by cell.
// ---------------------------------------------------------------------------

lemma AndTable()
  ensures And(T, T) == T && And(T, F) == F && And(T, N) == N && And(T, I) == I && And(T, E) == E
  ensures And(F, T) == F && And(F, F) == F && And(F, N) == F && And(F, I) == F && And(F, E) == F
  ensures And(N, T) == N && And(N, F) == F && And(N, N) == N && And(N, I) == I && And(N, E) == E
  ensures And(I, T) == I && And(I, F) == F && And(I, N) == I && And(I, I) == I && And(I, E) == E
  ensures And(E, T) == E && And(E, F) == F && And(E, N) == E && And(E, I) == E && And(E, E) == E
{}

lemma OrTable()
  ensures Or(T, T) == T && Or(T, F) == T && Or(T, N) == T && Or(T, I) == T && Or(T, E) == T
  ensures Or(F, T) == T && Or(F, F) == F && Or(F, N) == N && Or(F, I) == I && Or(F, E) == E
  ensures Or(N, T) == T && Or(N, F) == N && Or(N, N) == N && Or(N, I) == I && Or(N, E) == E
  ensures Or(I, T) == T && Or(I, F) == I && Or(I, N) == I && Or(I, I) == I && Or(I, E) == E
  ensures Or(E, T) == T && Or(E, F) == E && Or(E, N) == E && Or(E, I) == E && Or(E, E) == E
{}

lemma NotTable()
  ensures Not(T) == F && Not(F) == T
  ensures Not(N) == N && Not(I) == I && Not(E) == E
{}

// ---------------------------------------------------------------------------
// The laws the specification claims.
// ---------------------------------------------------------------------------

lemma AndCommutes(a: Tri, b: Tri)
  ensures And(a, b) == And(b, a)
{}

lemma OrCommutes(a: Tri, b: Tri)
  ensures Or(a, b) == Or(b, a)
{}

lemma AndAssociates(a: Tri, b: Tri, c: Tri)
  ensures And(And(a, b), c) == And(a, And(b, c))
{}

lemma OrAssociates(a: Tri, b: Tri, c: Tri)
  ensures Or(Or(a, b), c) == Or(a, Or(b, c))
{}

// `T` is the identity of `and`, and `F` of `or`.
lemma AndIdentity(a: Tri)
  ensures And(T, a) == a
{}

lemma OrIdentity(a: Tri)
  ensures Or(F, a) == a
{}

lemma DeMorganAnd(a: Tri, b: Tri)
  ensures Not(And(a, b)) == Or(Not(a), Not(b))
{}

lemma DeMorganOr(a: Tri, b: Tri)
  ensures Not(Or(a, b)) == And(Not(a), Not(b))
{}

lemma DoubleNegation(a: Tri)
  ensures Not(Not(a)) == a
{}

// The dominant value absorbs the error: `F` in `and`, `T` in `or` (Spec-6.12).
lemma DominantAbsorbsError(a: Tri)
  ensures And(F, a) == F
  ensures Or(T, a) == T
{}

// The law of the excluded middle holds for known operands only (Spec-6.12).
lemma ExcludedMiddleForKnownOperands()
  ensures Or(T, Not(T)) == T
  ensures Or(F, Not(F)) == T
{}

lemma ExcludedMiddleFailsForUnknown()
  ensures Or(N, Not(N)) == N
  ensures Or(I, Not(I)) == I
  ensures Or(E, Not(E)) == E
{}

// `and` and `or` are symmetric, which is what lets Spec-6.7 say that evaluation
// order is unobservable and that short-circuiting is a legal optimisation.
lemma OrderIsUnobservable(a: Tri, b: Tri)
  ensures And(a, b) == And(b, a)
  ensures Or(a, b) == Or(b, a)
{}

}
