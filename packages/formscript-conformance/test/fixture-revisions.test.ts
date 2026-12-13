import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const FIXTURES = join(ROOT, 'fixtures');

interface Revisioned {
  readonly specRevision?: number;
}

/**
 * Every fixture that states a revision states the manifest's revision.
 *
 * A fixture that says r28 while the manifest pins r29 is two answers to one
 * question, and the reader has no way to tell which one the runtime was held to.
 * This test is what stops that drift: the generated-oracle fixture carried a stale
 * revision for a day because nothing compared the two.
 */
describe('the fixtures state one revision (Spec-15.6)', () => {
  const manifest = JSON.parse(readFileSync(join(FIXTURES, 'manifest.json'), 'utf8')) as {
    readonly specRevision: number;
  };

  it('the manifest states the revision of the specification in the tree', () => {
    const spec = readFileSync(join(ROOT, 'FormScript-Language-Specification.md'), 'utf8');
    const start = spec.indexOf('## Revision history');
    const match = /^### r(\d+)\b/m.exec(spec.slice(start));
    expect(match).not.toBeNull();
    expect(manifest.specRevision).toBe(Number.parseInt(match?.[1] ?? '', 10));
  });

  it('every fixture that states a revision states the same one', () => {
    const disagreeing = readdirSync(FIXTURES)
      .filter((name) => name.endsWith('.json'))
      .map((name) => ({ name, fixture: JSON.parse(readFileSync(join(FIXTURES, name), 'utf8')) as Revisioned }))
      .filter((entry) => entry.fixture.specRevision !== undefined)
      .filter((entry) => entry.fixture.specRevision !== manifest.specRevision)
      .map((entry) => `${entry.name} says r${entry.fixture.specRevision ?? ''}`);
    expect(disagreeing).toEqual([]);
  });
});
