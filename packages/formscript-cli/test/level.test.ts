import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BUILTIN_NAMES } from '@formscript/evaluator';
import { levelReport, missingBuiltins, readDeclaration, specBuiltinNames } from '../src/level.js';

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));

describe('the conformance level (Spec-15.1)', () => {
  it('declares a level', () => {
    const declaration = readDeclaration(REPO_ROOT);
    expect(declaration.declaredLevel).toBeGreaterThanOrEqual(0);
    expect(declaration.declaredLevel).toBeLessThanOrEqual(4);
  });

  it('names the specification it implements', () => {
    const declaration = readDeclaration(REPO_ROOT);
    expect(() => readFileSync(`${REPO_ROOT}/${declaration.specification}`, 'utf8')).not.toThrow();
  });

  it('supports every level it declares', () => {
    const report = levelReport(REPO_ROOT);
    expect(report.supported).toBe(true);
  });

  it('claims level 4, and the evidence for it is complete', () => {
    const report = levelReport(REPO_ROOT);
    const levelFour = report.requirements.find((entry) => entry.level === 4);
    expect(levelFour?.met).toBe(true);
    expect(report.declaration.declaredLevel).toBe(4);
    expect(report.declaration.platforms.length).toBeGreaterThan(1);
  });

  it('carries everything the cross-platform comparison is about', () => {
    const corpus = JSON.parse(
      readFileSync(`${REPO_ROOT}/fixtures/corpus.json`, 'utf8'),
    ) as {
      readonly documents: readonly {
        readonly validity?: {
          readonly fields?: readonly { readonly validity?: string }[];
        };
        readonly filled?: {
          readonly validity?: {
            readonly fields?: readonly { readonly validity?: string }[];
          };
        } | null;
      }[];
    };
    expect(corpus.documents.length).toBeGreaterThan(0);
    for (const document of corpus.documents) {
      // The field values, the validity states, the error codes and the output
      // documents: Spec-15.6 names all four, so the fixture carries all four.
      // A form whose fields sit inside an empty repeat has nothing to judge
      // yet, so the judgement may carry no field — but it must be there.
      expect(document.validity).toBeDefined();
      expect(document.filled?.validity).toBeDefined();
    }
    const judgements = corpus.documents.flatMap((document) => [
      ...(document.validity?.fields ?? []),
      ...(document.filled?.validity?.fields ?? []),
    ]);
    expect(judgements.length).toBeGreaterThan(0);
    // A corpus in which every judgement is "valid" would let the comparison
    // pass on nothing.
    expect(judgements.some((field) => field.validity !== 'valid')).toBe(true);
  });
});

describe('the builtins of §6.4', () => {
  const spec = readFileSync(
    `${REPO_ROOT}/${readDeclaration(REPO_ROOT).specification}`,
    'utf8',
  );

  it('reads them from the specification', () => {
    const names = specBuiltinNames(spec);
    expect(names.length).toBeGreaterThan(60);
    expect(names).toContain('toString');
    expect(names).toContain('coalesce');
    expect(names).toContain('t');
  });

  it('implements every one of them', () => {
    expect(missingBuiltins(spec)).toEqual([]);
  });

  it('implements nothing beyond them', () => {
    const specNames = new Set(specBuiltinNames(spec));
    const extra = BUILTIN_NAMES.filter((name) => !specNames.has(name));
    expect(extra).toEqual([]);
  });
});
