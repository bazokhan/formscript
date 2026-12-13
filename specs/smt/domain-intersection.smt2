; The decision procedure of Spec-10.20, tier A1, against brute force.
;
; A field's constraints of the bounded fragment below each restrict the field's
; domain to an interval of integers, and the procedure decides satisfiability by
; intersecting those intervals: the domain is empty exactly when the largest
; lower bound is above the smallest upper bound.
;
; The obligation is the rule itself, not an implementation of it: "there is a
; value in every interval" is equivalent to "the largest lower bound is at most
; the smallest upper bound". Asserting the negation and getting unsat proves both
; directions at once: soundness (an empty intersection means no value exists) and
; completeness (a non-empty intersection means one does).
;
; The fragment: three constraints, each a closed interval of integers with bounds
; in [-8, 8]. Outside it the procedure's tiers and its refusal to be a solver are
; what Spec-10.20 says they are; see README.md.
(set-logic LIA)

(declare-fun l0 () Int)
(declare-fun h0 () Int)
(declare-fun l1 () Int)
(declare-fun h1 () Int)
(declare-fun l2 () Int)
(declare-fun h2 () Int)

; The bounded fragment: every bound is in [-8, 8] and every interval is closed.
(assert (and (<= (- 8) l0) (<= l0 8) (<= (- 8) h0) (<= h0 8) (<= l0 h0)))
(assert (and (<= (- 8) l1) (<= l1 8) (<= (- 8) h1) (<= h1 8) (<= l1 h1)))
(assert (and (<= (- 8) l2) (<= l2 8) (<= (- 8) h2) (<= h2 8) (<= l2 h2)))



; The negation of the equivalence the procedure relies on.
(assert
  (not
    (iff
      (exists ((x Int))
        (and (<= l0 x) (<= x h0) (<= l1 x) (<= x h1) (<= l2 x) (<= x h2)))
      (<= (ite (<= l0 l1) (ite (<= l1 l2) l2 l1) (ite (<= l0 l2) l2 l0))
        (ite (<= h0 h1) (ite (<= h0 h2) h0 h2) (ite (<= h1 h2) h1 h2))))))

(check-sat)
