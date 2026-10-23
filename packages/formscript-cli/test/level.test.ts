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

  it('does not claim level 4, which needs two runtimes', () => {
    const report = levelReport(REPO_ROOT);
    const levelFour = report.requirements.find((entry) => entry.level === 4);
    expect(levelFour?.met).toBe(false);
    expect(report.declaration.declaredLevel).toBeLessThan(4);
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
