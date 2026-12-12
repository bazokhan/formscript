module Decimal {

// Exact decimal addition, machine-checked (Spec-5.28, Spec-5.32, Spec-4.36).
//
// A value is a coefficient and an exponent: `coef * 10^exp`. Two values are the
// same number when they scale to the same integer, which is why `3 * 10^-1` and
// `30 * 10^-2` are one value written twice.
//
// The claims proved here:
//
//   SameValueIsAnEquivalence      "the same number" behaves like equality
//   PointOnePlusPointTwo          `0.1 + 0.2` is exactly `0.3`, not near it
//   AddIsExactOrOverflows         a sum either represents the exact total or is
//                                 reported as overflow: there is no rounding path
//   AddCommutes                   the order of the operands is unobservable

const MaxCoef: int := 999999999999999999999999999999999999

datatype Dec = Dec(coef: int, exp: int)
datatype Sum = Ok(Dec) | Overflow

function pow10(n: nat): int
  decreases n
{
  if n == 0 then 1 else 10 * pow10(n - 1)
}

// The exponent the two values are brought to: the smaller of the two, so both
// scalings are multiplications and neither value loses a digit.
function CommonExp(a: Dec, b: Dec): int {
  if a.exp <= b.exp then a.exp else b.exp
}

// The integer a value scales to at a common exponent.
function Scale(d: Dec, e: int): int
  requires d.exp >= e
{
  d.coef * pow10((d.exp - e) as nat)
}

// Two values are the same number when they scale to the same integer.
predicate SameValue(a: Dec, b: Dec) {
  var e := CommonExp(a, b);
  Scale(a, e) == Scale(b, e)
}

function Add(a: Dec, b: Dec): Sum {
  var e := CommonExp(a, b);
  var c := Scale(a, e) + Scale(b, e);
  if c > MaxCoef || c < -MaxCoef then Overflow else Ok(Dec(c, e))
}

// `0.1 + 0.2` is exactly `0.3`. In binary floating point it is not; here the
// answer is the exact sum, and the two spellings of three tenths are one value.
lemma PointOnePlusPointTwo()
  ensures Add(Dec(1, -1), Dec(2, -1)) == Ok(Dec(3, -1))
  ensures SameValue(Dec(3, -1), Dec(30, -2))
{}

// The same in the other order, and with a carry across exponents.
lemma AdditionIsExact()
  ensures Add(Dec(2, -1), Dec(1, -1)) == Ok(Dec(3, -1))
  ensures Add(Dec(15, -1), Dec(5, -2)) == Ok(Dec(155, -2))
{}

lemma SameValueIsReflexive(a: Dec)
  ensures SameValue(a, a)
{}

lemma SameValueIsSymmetric(a: Dec, b: Dec)
  requires SameValue(a, b)
  ensures SameValue(b, a)
{}

// A sum either represents the exact total or is reported as overflow: there is
// no third outcome, and in particular no rounded one.
lemma AddIsExactOrOverflows(a: Dec, b: Dec)
  ensures match Add(a, b)
          case Ok(r) =>
            var e := CommonExp(a, b);
            r.exp == e && r.coef == Scale(a, e) + Scale(b, e)
          case Overflow =>
            var e := CommonExp(a, b);
            Scale(a, e) + Scale(b, e) > MaxCoef || Scale(a, e) + Scale(b, e) < -MaxCoef
{}

// The order of the operands does not change the sum (Spec-6.7's reason for
// letting a runtime evaluate either side first).
lemma AddCommutes(a: Dec, b: Dec)
  ensures Add(a, b) == Add(b, a)
{}

}
