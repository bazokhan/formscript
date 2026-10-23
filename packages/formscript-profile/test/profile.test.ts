import { describe, expect, it } from 'vitest';
import {
  CORE_2026_1,
  checkDocumentVersion,
  parseVersion,
  profileById,
  supportedProfiles,
} from '../src/index.js';

describe('the core-2026.1 profile (Spec-5.45)', () => {
  it('pins the cost thresholds', () => {
    expect(CORE_2026_1.maxExprCost).toBe(100_000);
    expect(CORE_2026_1.maxDocCost).toBe(1_000_000);
  });

  it('pins the Unicode and CLDR versions', () => {
    expect(CORE_2026_1.unicodeVersion).toBe('16.0');
    expect(CORE_2026_1.cldrVersion).toBe('46');
  });

  it('pins decimal128 with round-half-even and no subnormals', () => {
    expect(CORE_2026_1.decimal).toEqual({
      significantDigits: 34,
      rounding: 'half_even',
      adjustedExponentMin: -6143,
      adjustedExponentMax: 6144,
      subnormals: false,
    });
  });

  it('pins the diagnostic order', () => {
    expect(CORE_2026_1.diagnosticOrder).toEqual([
      'lexical',
      'syntactic',
      'semantic',
      'type',
      'constraint',
    ]);
  });

  it('is published and findable by its identifier', () => {
    expect(profileById('core-2026.1')).toBe(CORE_2026_1);
    expect(supportedProfiles()).toContain(CORE_2026_1);
  });

  it('does not publish an unknown identifier', () => {
    expect(profileById('core-1999.1')).toBeUndefined();
  });
});

describe('parseVersion', () => {
  it('parses a major and minor version', () => {
    expect(parseVersion('2.0')).toEqual({ major: 2, minor: 0, patch: 0 });
  });

  it('parses a patch version', () => {
    expect(parseVersion('2.0.3')).toEqual({ major: 2, minor: 0, patch: 3 });
  });

  it('rejects a malformed version', () => {
    expect(parseVersion('two point oh')).toBeNull();
    expect(parseVersion('2')).toBeNull();
  });
});

describe('checkDocumentVersion (Spec-16.2, Spec-16.4)', () => {
  const runtime = { major: 2, minor: 0 };

  it('accepts a document the runtime implements', () => {
    expect(checkDocumentVersion('2.0', runtime).ok).toBe(true);
  });

  it('rejects a newer major version', () => {
    const result = checkDocumentVersion('3.0', runtime);
    expect(result.ok).toBe(false);
    expect(result.code).toBe('E-VER-01');
  });

  it('rejects a newer minor version rather than ignoring it', () => {
    const result = checkDocumentVersion('2.4', runtime);
    expect(result.ok).toBe(false);
    expect(result.code).toBe('E-VER-01');
  });

  it('accepts an older minor version', () => {
    expect(checkDocumentVersion('2.0', { major: 2, minor: 4 }).ok).toBe(true);
  });

  it('rejects a malformed version', () => {
    expect(checkDocumentVersion('latest', runtime).code).toBe('E-VER-01');
  });
});
