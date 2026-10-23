import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extractCatalogue, renderCatalogue } from '../scripts/generate-catalogue.js';
import {
  ERROR_CATALOGUE,
  ERROR_CODES,
  catalogueMessage,
  diagnostic,
  editDistance,
  isErrorCode,
  nearMisses,
  suggest,
} from '../src/index.js';

const SPEC_PATH = fileURLToPath(
  new URL('../../../FormScript-Language-Specification-v2_0_0-r7.md', import.meta.url),
);
const GENERATED_PATH = fileURLToPath(new URL('../src/catalogue.generated.ts', import.meta.url));

describe('the generated catalogue', () => {
  it('matches the specification', () => {
    const expected = renderCatalogue(extractCatalogue(readFileSync(SPEC_PATH, 'utf8')));
    expect(readFileSync(GENERATED_PATH, 'utf8')).toBe(expected);
  });

  it('contains every code the specification defines', () => {
    const specCodes = new Set<string>();
    for (const match of readFileSync(SPEC_PATH, 'utf8').matchAll(/\b([EW])-([A-Z]+)-(\d{2})\b/g)) {
      specCodes.add(`${match[1]}-${match[2]}-${match[3]}`);
    }
    const defined = new Set<string>(ERROR_CODES);
    const missing = [...specCodes].filter((code) => !defined.has(code));
    expect(missing).toEqual([]);
  });

  it('has a unique code for every entry', () => {
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
  });

  it('gives every entry a non-empty message', () => {
    for (const code of ERROR_CODES) {
      expect(catalogueMessage(code).length).toBeGreaterThan(0);
    }
  });
});

describe('diagnostic', () => {
  it('defaults the message to the catalogue entry', () => {
    const d = diagnostic('E-LEX-01');
    expect(d.code).toBe('E-LEX-01');
    expect(d.message).toBe(ERROR_CATALOGUE['E-LEX-01'].message);
    expect(d.severity).toBe('error');
  });

  it('accepts an override message, location, path and context', () => {
    const d = diagnostic('E-REF-01', {
      message: "Unknown field 'emial'. Did you mean 'email'?",
      location: { line: 42, column: 8, file: 'application.forms' },
      path: 'applicant.emial',
      context: { suggestions: ['email'] },
    });
    expect(d.location).toEqual({ line: 42, column: 8, file: 'application.forms' });
    expect(d.path).toBe('applicant.emial');
    expect(d.context?.suggestions).toEqual(['email']);
  });

  it('omits absent optional fields entirely', () => {
    const d = diagnostic('E-SYN-01');
    expect('location' in d).toBe(false);
    expect('path' in d).toBe(false);
    expect('context' in d).toBe(false);
  });
});

describe('isErrorCode', () => {
  it('accepts a catalogue code', () => {
    expect(isErrorCode('E-LEX-01')).toBe(true);
  });

  it('rejects an unknown code', () => {
    expect(isErrorCode('E-NOPE-99')).toBe(false);
  });
});

describe('editDistance', () => {
  it('is zero for equal strings', () => {
    expect(editDistance('email', 'email')).toBe(0);
  });

  it('counts a substitution', () => {
    expect(editDistance('email', 'emial')).toBe(2);
  });

  it('counts an insertion', () => {
    expect(editDistance('email', 'emails')).toBe(1);
  });

  it('returns the length of the longer string for disjoint strings', () => {
    expect(editDistance('abc', 'xyz')).toBe(3);
  });
});

describe('suggest', () => {
  it('suggests the closest candidate', () => {
    expect(suggest('emial', ['email', 'name', 'phone'])).toEqual(['email']);
  });

  it('returns nothing when every candidate is too far', () => {
    expect(suggest('zzzzzzzz', ['email', 'name'])).toEqual([]);
  });

  it('honours the limit', () => {
    expect(suggest('a', ['ab', 'ac', 'ad', 'ae'], { limit: 2 })).toHaveLength(2);
  });
});

describe('nearMisses', () => {
  it('finds candidates sharing a prefix', () => {
    expect(nearMisses('repeet', ['repeat', 'required', 'name'])).toContain('repeat');
  });
});
