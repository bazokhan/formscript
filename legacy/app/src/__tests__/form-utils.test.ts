import { describe, it, expect } from 'vitest';
import { evaluateCondition, evaluateConditions } from '../utils/form-utils';

describe('evaluateCondition', () => {
  it('equals', () => {
    expect(evaluateCondition('equals', 'a', 'a')).toBe(true);
    expect(evaluateCondition('equals', 'a', 'b')).toBe(false);
  });

  it('in', () => {
    expect(evaluateCondition('in', ['a', 'b'], 'a')).toBe(true);
    expect(evaluateCondition('in', ['a', 'b'], 'c')).toBe(false);
  });
});

describe('evaluateConditions', () => {
  it('combines with AND', () => {
    const ok = evaluateConditions(
      [
        { type: 'value', source: 'x', operator: 'equals', value: '1' },
        { type: 'prop', source: 'role', operator: 'equals', value: 'admin' },
      ],
      { x: '1' },
      { role: 'admin' }
    );
    expect(ok).toBe(true);
  });
});
