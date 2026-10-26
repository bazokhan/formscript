import { describe, expect, it } from 'vitest';
import {
  ANY,
  INAPPLICABLE,
  UNKNOWN,
  arrayOf,
  canCoerce,
  coerce,
  contentOf,
  deriveValidity,
  describeType,
  isAssignable,
  isEmpty,
  isSubtype,
  isUnknown,
  join,
  scalar,
  typeRefToDescriptor,
} from '../src/index.js';

describe('the type lattice (Spec-5.1)', () => {
  it('makes integer a subtype of number', () => {
    expect(isSubtype(scalar('integer'), scalar('number'))).toBe(true);
    expect(isSubtype(scalar('number'), scalar('integer'))).toBe(false);
  });

  it('makes string a subtype of display', () => {
    expect(isSubtype(scalar('string'), scalar('display'))).toBe(true);
  });

  it('does not make display a subtype of string', () => {
    expect(isSubtype(scalar('display'), scalar('string'))).toBe(false);
  });

  it('makes every type a subtype of any', () => {
    for (const name of ['string', 'number', 'boolean', 'array', 'object'] as const) {
      expect(isSubtype(scalar(name), ANY)).toBe(true);
    }
  });

  it('has no other subtype relations', () => {
    expect(isSubtype(scalar('boolean'), scalar('string'))).toBe(false);
    expect(isSubtype(scalar('date'), scalar('datetime'))).toBe(false);
    expect(isSubtype(scalar('enum'), scalar('string'))).toBe(false);
  });
});

describe('assignability (Spec-5.21)', () => {
  it('assigns any to a declared type, checked at runtime', () => {
    expect(isAssignable(ANY, scalar('number'))).toBe(true);
  });

  it('assigns a subtype to its supertype', () => {
    expect(isAssignable(scalar('integer'), scalar('number'))).toBe(true);
  });

  it('does not assign display to string', () => {
    expect(isAssignable(scalar('display'), scalar('string'))).toBe(false);
  });
});

describe('join', () => {
  it('prefers the more specific type', () => {
    expect(join(scalar('integer'), scalar('number')).name).toBe('number');
    expect(join(scalar('number'), scalar('integer')).name).toBe('number');
  });

  it('falls back to any for unrelated types', () => {
    expect(join(scalar('string'), scalar('boolean')).name).toBe('any');
  });
});

describe('absence (Spec-5.22, Spec-5.4)', () => {
  it('distinguishes unknown from inapplicable', () => {
    expect(UNKNOWN).not.toBe(INAPPLICABLE);
    expect(isUnknown(UNKNOWN)).toBe(true);
    expect(isUnknown(INAPPLICABLE)).toBe(false);
  });

  it('treats null, empty string and empty array as empty', () => {
    expect(isEmpty(UNKNOWN)).toBe(true);
    expect(isEmpty('')).toBe(true);
    expect(isEmpty([])).toBe(true);
  });

  it('does not treat zero or false as empty', () => {
    expect(isEmpty(0)).toBe(false);
    expect(isEmpty(false)).toBe(false);
    expect(isEmpty('a')).toBe(false);
    expect(isEmpty([1])).toBe(false);
  });
});

describe('field content (Spec-5.4)', () => {
  it('reports empty for null, empty string and empty array', () => {
    expect(contentOf(null)).toBe('empty');
    expect(contentOf('')).toBe('empty');
    expect(contentOf([])).toBe('empty');
  });

  it('reports value for zero and false', () => {
    expect(contentOf(0)).toBe('value');
    expect(contentOf(false)).toBe('value');
  });
});

describe('validity derivation (Spec-5.2)', () => {
  const state = { content: 'value', touched: true, applicability: 'applicable' } as const;

  it('is valid when every constraint passes', () => {
    expect(deriveValidity(state, [{ passed: true, deferred: false, severity: 'error' }])).toBe('valid');
  });

  it('is invalid when a constraint fails', () => {
    expect(deriveValidity(state, [{ passed: false, deferred: false, severity: 'error' }])).toBe('invalid');
  });

  it('is pending when a constraint is deferred', () => {
    expect(deriveValidity(state, [{ passed: true, deferred: true, severity: 'error' }])).toBe('pending');
  });

  it('is not applicable regardless of constraints', () => {
    const inapplicable = { ...state, applicability: 'inapplicable' } as const;
    expect(deriveValidity(inapplicable, [{ passed: false, deferred: false, severity: 'error' }])).toBe(
      'not_applicable',
    );
  });

  it('is invalid when the content is unparsed (Spec-5.6, Spec-5.11)', () => {
    const unparsed = { ...state, content: 'unparsed' } as const;
    expect(deriveValidity(unparsed, [{ passed: true, deferred: false, severity: 'error' }])).toBe('invalid');
  });

  it('is invalid when the content is failed (Spec-5.9, Spec-5.11)', () => {
    const failed = { ...state, content: 'failed' } as const;
    expect(deriveValidity(failed, [{ passed: true, deferred: false, severity: 'error' }])).toBe('invalid');
  });

  it('is valid when the only failing constraint is a warning (Spec-5.11)', () => {
    expect(deriveValidity(state, [{ passed: false, deferred: false, severity: 'warning' }])).toBe('valid');
  });

  it('is invalid when an error fails beside a warning (Spec-5.11)', () => {
    const outcomes = [
      { passed: false, deferred: false, severity: 'warning' as const },
      { passed: false, deferred: false, severity: 'error' as const },
    ];
    expect(deriveValidity(state, outcomes)).toBe('invalid');
  });
});

describe('coercion (Spec-5.16)', () => {
  it('permits exactly the four documented conversions', () => {
    expect(canCoerce(scalar('integer'), scalar('number'))).toBe(true);
    expect(canCoerce(scalar('string'), scalar('number'))).toBe(true);
    expect(canCoerce(scalar('number'), scalar('integer'))).toBe(true);
    expect(canCoerce(scalar('string'), scalar('date'))).toBe(true);
    expect(canCoerce(scalar('string'), scalar('datetime'))).toBe(true);
  });

  it('forbids every other conversion', () => {
    expect(canCoerce(scalar('string'), scalar('integer'))).toBe(false);
    expect(canCoerce(scalar('boolean'), scalar('string'))).toBe(false);
    expect(canCoerce(scalar('number'), scalar('string'))).toBe(false);
    expect(canCoerce(scalar('date'), scalar('string'))).toBe(false);
  });

  it('widens an integer to a number', () => {
    expect(coerce(3, scalar('number'))).toEqual({ ok: true, value: 3 });
  });

  it('parses a numeric string', () => {
    expect(coerce('-1.5', scalar('number'))).toEqual({ ok: true, value: -1.5 });
  });

  it('refuses a non-numeric string rather than throwing', () => {
    const result = coerce('abc', scalar('number'));
    expect(result.ok).toBe(false);
  });

  it('refuses a fractional number as an integer', () => {
    expect(coerce(1.5, scalar('integer')).ok).toBe(false);
  });

  it('accepts an exact integer', () => {
    expect(coerce(2, scalar('integer'))).toEqual({ ok: true, value: 2 });
  });

  it('matches a date string against the declared format', () => {
    expect(coerce('2026-10-10', scalar('date')).ok).toBe(true);
    expect(coerce('10/10/2026', scalar('date')).ok).toBe(false);
  });
});

describe('type descriptors', () => {
  it('describes an array', () => {
    expect(describeType(arrayOf(scalar('string')))).toBe('array of string');
  });

  it('converts a parsed type reference', () => {
    const descriptor = typeRefToDescriptor({
      kind: 'array',
      span: { start: { line: 1, column: 1, offset: 0 }, end: { line: 1, column: 1, offset: 0 } },
      element: {
        kind: 'scalar',
        name: 'string',
        span: { start: { line: 1, column: 1, offset: 0 }, end: { line: 1, column: 1, offset: 0 } },
      },
    });
    expect(descriptor.name).toBe('array');
    expect(descriptor.element?.name).toBe('string');
  });
});
