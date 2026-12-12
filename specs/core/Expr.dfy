module Expr {

// Expected values for generated documents, computed from the verified core.
//
// The generator in `@formscript/conformance` produces documents and scripts from
// the grammar; what it cannot produce is the *right answer*, because asking the
// TypeScript engine would make the answer agree with the thing under test. This
// module is where the answer comes from instead: a document is a dependency set
// per node and an expression per node, `DocOf` turns that into the `Doc` that
// `Order.Eval` evaluates, and the values it computes are the expected ones.
//
// The booleans are 0 and 1 here. The model has no boolean type of its own, and the
// translation is stated rather than implied: a comparison yields 1 when true and 0
// when false, and the harness compares against the engine's booleans through the
// same translation.

import opened Order

datatype Expr =
  | Lit(value: int)
  | Ref(node: nat)
  | Add(left: Expr, right: Expr)
  | Sub(left: Expr, right: Expr)
  | Mul(left: Expr, right: Expr)
  | Lt(left: Expr, right: Expr)
  | Gt(left: Expr, right: Expr)
  | Eq(left: Expr, right: Expr)
  | And(left: Expr, right: Expr)
  | Or(left: Expr, right: Expr)
  | Not(inner: Expr)

// The nodes an expression reads.
function Refs(e: Expr): set<nat>
  decreases e
{
  match e
  case Lit(_) => {}
  case Ref(n) => {n}
  case Add(l, r) => Refs(l) + Refs(r)
  case Sub(l, r) => Refs(l) + Refs(r)
  case Mul(l, r) => Refs(l) + Refs(r)
  case Lt(l, r) => Refs(l) + Refs(r)
  case Gt(l, r) => Refs(l) + Refs(r)
  case Eq(l, r) => Refs(l) + Refs(r)
  case And(l, r) => Refs(l) + Refs(r)
  case Or(l, r) => Refs(l) + Refs(r)
  case Not(i) => Refs(i)
}

// The value of an expression, given the values of the nodes it can see. A node
// that is not in the map reads 0, which the generator never produces: it only
// reads fields it has already defined.
function EvalMap(e: Expr, values: map<nat, int>): int
  decreases e
{
  match e
  case Lit(v) => v
  case Ref(n) => if n in values then values[n] else 0
  case Add(l, r) => EvalMap(l, values) + EvalMap(r, values)
  case Sub(l, r) => EvalMap(l, values) - EvalMap(r, values)
  case Mul(l, r) => EvalMap(l, values) * EvalMap(r, values)
  case Lt(l, r) => if EvalMap(l, values) < EvalMap(r, values) then 1 else 0
  case Gt(l, r) => if EvalMap(l, values) > EvalMap(r, values) then 1 else 0
  case Eq(l, r) => if EvalMap(l, values) == EvalMap(r, values) then 1 else 0
  case And(l, r) => if EvalMap(l, values) != 0 && EvalMap(r, values) != 0 then 1 else 0
  case Or(l, r) => if EvalMap(l, values) != 0 || EvalMap(r, values) != 0 then 1 else 0
  case Not(i) => if EvalMap(i, values) == 0 then 1 else 0
}

// One node's update: apply its expression to the values it can see.
function UpdateOf(e: Expr): Update
{
  (values: map<nat, int>) => EvalMap(e, values)
}

function UpdatesOf(exprs: seq<Expr>): seq<Update>
  decreases |exprs|
{
  if |exprs| == 0 then [] else [UpdateOf(exprs[0])] + UpdatesOf(exprs[1..])
}

// A document whose nodes are these expressions over these dependency sets.
function DocOf(deps: seq<set<nat>>, exprs: seq<Expr>): Doc
  requires |deps| == |exprs|
{
  Doc(deps, UpdatesOf(exprs))
}

// An expression's value depends only on the nodes it reads: two states that agree
// on those nodes give the same value. This is what makes a dependency set honest —
// a node declared to depend on `deps` cannot be affected by anything else.
lemma ExpressionReadsOnlyItsReferences(e: Expr, a: map<nat, int>, b: map<nat, int>)
  requires forall n :: n in Refs(e) ==> n in a && n in b && a[n] == b[n]
  ensures EvalMap(e, a) == EvalMap(e, b)
  decreases e
{
  match e {
    case Lit(_) => {}
    case Ref(n) => {}
    case Add(l, r) => {
      ExpressionReadsOnlyItsReferences(l, a, b);
      ExpressionReadsOnlyItsReferences(r, a, b);
    }
    case Sub(l, r) => {
      ExpressionReadsOnlyItsReferences(l, a, b);
      ExpressionReadsOnlyItsReferences(r, a, b);
    }
    case Mul(l, r) => {
      ExpressionReadsOnlyItsReferences(l, a, b);
      ExpressionReadsOnlyItsReferences(r, a, b);
    }
    case Lt(l, r) => {
      ExpressionReadsOnlyItsReferences(l, a, b);
      ExpressionReadsOnlyItsReferences(r, a, b);
    }
    case Gt(l, r) => {
      ExpressionReadsOnlyItsReferences(l, a, b);
      ExpressionReadsOnlyItsReferences(r, a, b);
    }
    case Eq(l, r) => {
      ExpressionReadsOnlyItsReferences(l, a, b);
      ExpressionReadsOnlyItsReferences(r, a, b);
    }
    case And(l, r) => {
      ExpressionReadsOnlyItsReferences(l, a, b);
      ExpressionReadsOnlyItsReferences(r, a, b);
    }
    case Or(l, r) => {
      ExpressionReadsOnlyItsReferences(l, a, b);
      ExpressionReadsOnlyItsReferences(r, a, b);
    }
    case Not(i) => ExpressionReadsOnlyItsReferences(i, a, b);
  }
}


}
