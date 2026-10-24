/**
 * The default maximum number of rows in a `repeat` that declares no `max`
 * (Spec-7.9).
 *
 * A repeat's `max` is the iteration bound the cost model uses (Spec-6.6), so a
 * repeat must always have one. The default is finite — an unbounded repeat
 * cannot be costed — and high enough for the long-tailed repeats real forms
 * contain.
 */
export const DEFAULT_REPEAT_MAX = 100;
