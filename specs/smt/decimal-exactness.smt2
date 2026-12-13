; The decimal lemma the verified core relies on (Spec-5.32, Spec-4.36).
;
; The core models a decimal as an exact rational, and the engine's data plane is
; decimal128 (Spec-5.32): no binary floating point, and no rounding on the way in
; or out. The lemma a proof of exactness rests on is that adding two decimals of
; one scale is exact in real arithmetic and stays at that scale: writing a as
; A/10^s and b as B/10^s, their sum is (A+B)/10^s, with no third value between.
;
; Asserting the negation and getting unsat proves it for every pair of integers in
; the bounded fragment, not for the pairs a test happens to try. The bound is the
; fragment: |A|, |B| < 10^6 at scale 2, which is what README.md states as the
; limit. The lemma is uniform in the scale and the bound, so the fragment is a
; guard against a typo in the encoding rather than a restriction on the argument.
(set-logic LRA)

(declare-fun a () Int)
(declare-fun b () Int)

(assert (and (< (- 1000000) a) (< a 1000000)))
(assert (and (< (- 1000000) b) (< b 1000000)))

; (a/100 + b/100) is exactly ((a+b)/100): no rounding, and the scale is unchanged.
(assert
  (not
    (= (+ (/ (to_real a) 100.0) (/ (to_real b) 100.0))
       (/ (to_real (+ a b)) 100.0))))

(check-sat)
