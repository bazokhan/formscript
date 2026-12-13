; Does the decision procedure of Spec-10.20 (tier A1) agree with brute force
; on the `multipleOf` branch? The lemma: for a bounded interval and a bounded
; step, the procedure reports "the interval holds no multiple" exactly when no
; value in the interval is a multiple of the step, whole when the field's type is
; `integer`.
;
; This is the obligation that found the bug it now guards. The procedure used to
; take the first multiple at or above the lower bound and, for an integer field,
; reject it for not being whole - and with it the whole interval - without
; looking at the next multiple. An integer field with `min = 1.2`, `max = 3` and
; `multipleOf = 0.5` was reported as having no satisfiable value, though `2` and
; `3` satisfy it.
;
; The fragment. Values are decimals at scale 2, written as integer hundredths.
;   lo, hi  in [-200, 200]           (-2.00 .. 2.00)
;   step    in {25, 50, 100, 200}    (0.25, 0.50, 1.00, 2.00)
;   integral: whether the field's type is `integer`
; Every multiple of a step of 25 hundredths or more that can lie in [-200, 200]
; is `step * q` for q in [-8, 8], so the brute-force side is a finite disjunction
; over those q and needs no quantifier. The bound is stated rather than assumed.
;
; The procedure, as written in packages/formscript-validation/src/domains.ts:
;   lattice   = the smallest whole multiple of the step when the field is an
;               integer (1.00, 1.00, 1.00, 2.00 for the four steps), else the step
;   candidate = ceil(lo / lattice) * lattice
;   empty     = candidate > hi
;
; The negation of the lemma is asserted. `unsat` is the lemma.

(set-logic ALL)

(define-fun ceildiv ((a Int) (b Int)) Int
  (- (div (- a) b)))

(declare-const lo Int)
(declare-const hi Int)
(declare-const step Int)
(declare-const integral Bool)

(assert (>= lo (- 200)))
(assert (<= lo 200))
(assert (>= hi (- 200)))
(assert (<= hi 200))
(assert (or (= step 25) (= step 50) (= step 100) (= step 200)))
(assert (<= lo hi))

; The lattice the search steps along: the smallest whole multiple of the step for
; an integer field, the step itself otherwise.
(define-fun lattice () Int
  (ite integral
       (ite (= step 200) 200 100)
       step))

(define-fun candidate () Int (* (ceildiv lo lattice) lattice))

(define-fun procedureSaysEmpty () Bool (> candidate hi))

(define-fun acceptable ((q Int)) Bool
  (and (<= lo (* step q)) (<= (* step q) hi) (or (not integral) (= (mod (* step q) 100) 0))))

(define-fun bruteForceSaysEmpty () Bool
  (and
    (not (acceptable -8))
    (not (acceptable -7))
    (not (acceptable -6))
    (not (acceptable -5))
    (not (acceptable -4))
    (not (acceptable -3))
    (not (acceptable -2))
    (not (acceptable -1))
    (not (acceptable 0))
    (not (acceptable 1))
    (not (acceptable 2))
    (not (acceptable 3))
    (not (acceptable 4))
    (not (acceptable 5))
    (not (acceptable 6))
    (not (acceptable 7))
    (not (acceptable 8))))

(assert (not (= procedureSaysEmpty bruteForceSaysEmpty)))

(check-sat)
