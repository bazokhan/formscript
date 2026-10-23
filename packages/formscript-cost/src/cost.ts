import { childExpressions, type Expression } from '@formscript/ast';
import { CORE_2026_1 } from '@formscript/profile';

export interface CostBudget {
  readonly maxExprCost: number;
  readonly maxDocCost: number;
}

/** The default budget of `core-2026.1` (Spec-5.42, Spec-6.48, Spec-6.49). */
export const CORE_2026_1_BUDGET: CostBudget = {
  maxExprCost: CORE_2026_1.maxExprCost,
  maxDocCost: CORE_2026_1.maxDocCost,
};

/**
 * Resolves the declared maximum size of an iterated collection.
 * `null` means the collection is unbounded, which is rejected (Spec-6.47).
 */
export interface IterationResolver {
  maxIterations(collection: Expression): number | null;
}

/** A resolver that treats every collection as unbounded. */
export const UNBOUNDED: IterationResolver = {
  maxIterations: () => null,
};

export type CostBreakdown =
  | { readonly kind: 'finite'; readonly cost: number }
  | { readonly kind: 'unbounded'; readonly reason: string };

/**
 * The static cost of an expression (Spec-6.45). Literals cost 0, a field
 * reference costs 1, and a binary operator costs `1 + left + right`.
 */
export function costOf(expression: Expression, resolver: IterationResolver): CostBreakdown {
  switch (expression.kind) {
    case 'literal':
      return { kind: 'finite', cost: 0 };

    case 'identifier':
      return { kind: 'finite', cost: 1 };

    case 'binary': {
      const left = costOf(expression.left, resolver);
      if (left.kind === 'unbounded') return left;
      const right = costOf(expression.right, resolver);
      if (right.kind === 'unbounded') return right;
      return { kind: 'finite', cost: 1 + left.cost + right.cost };
    }

    case 'call': {
      let total = 1;
      for (const arg of expression.args) {
        const cost = costOf(arg, resolver);
        if (cost.kind === 'unbounded') return cost;
        total += cost.cost;
      }
      return { kind: 'finite', cost: total };
    }

    case 'array-literal':
      return { kind: 'finite', cost: expression.elements.length };

    case 'comprehension': {
      const iterations = resolver.maxIterations(expression.source);
      if (iterations === null) {
        return {
          kind: 'unbounded',
          reason: 'the iterated collection has no declared maximum size',
        };
      }
      const body = costOf(expression.body, resolver);
      if (body.kind === 'unbounded') return body;
      return { kind: 'finite', cost: body.cost * iterations };
    }

    default: {
      let total = 1;
      for (const child of childExpressions(expression)) {
        const cost = costOf(child, resolver);
        if (cost.kind === 'unbounded') return cost;
        total += cost.cost;
      }
      return { kind: 'finite', cost: total };
    }
  }
}

export function costNumber(cost: CostBreakdown): number {
  return cost.kind === 'finite' ? cost.cost : Number.POSITIVE_INFINITY;
}
