import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { specRevisionOf, verifyManifest } from '../verify-manifest.js';

/**
 * The check that a published manifest describes what was published.
 *
 * It is fed deliberately broken manifests, so a check that cannot fail is
 * visible as a check that never fires. The defect it exists for is real: a
 * fixture was regenerated after the manifest had hashed it, every check in this
 * repository stayed green, and the stale hash failed 21 tests in the other
 * runtime's repository instead.
 */

function sha256(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

function workspace(): { root: string; specPath: string; fixtures: string } {
  const root = mkdtempSync(join(tmpdir(), 'manifest-check-'));
  const fixtures = join(root, 'fixtures');
  mkdirSync(fixtures);
  writeFileSync(join(fixtures, 'a.json'), '{"a":1}\n', 'utf8');
  const specPath = join(root, 'spec.md');
  writeFileSync(specPath, '*End of specification. FormScript 1.1.0, revision r29.*\n', 'utf8');
  return { root, specPath, fixtures };
}

function manifestOf(root: string, specPath: string) {
  const content = '{"a":1}\n';
  return {
    specRevision: specRevisionOf(readFileSync(specPath, 'utf8')) ?? 0,
    specSha256: sha256(readFileSync(specPath)),
    files: [{ path: 'fixtures/a.json', bytes: content.length, sha256: sha256(content) }],
  };
}

describe('the fixture manifest is checked against the files it publishes', () => {
  it('accepts a manifest that describes the files', () => {
    const { root, specPath } = workspace();
    expect(verifyManifest(manifestOf(root, specPath), { root, specPath })).toEqual([]);
  });

  it('reports a file whose hash changed after the manifest was written', () => {
    const { root, specPath, fixtures } = workspace();
    const manifest = manifestOf(root, specPath);
    writeFileSync(join(fixtures, 'a.json'), '{"a":2}\n', 'utf8');
    const problems = verifyManifest(manifest, { root, specPath });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('fixtures/a.json');
    expect(problems[0]).toContain(manifest.files[0]!.sha256);
  });

  it('reports a revision the specification does not name', () => {
    const { root, specPath } = workspace();
    const manifest = { ...manifestOf(root, specPath), specRevision: 28 };
    const problems = verifyManifest(manifest, { root, specPath });
    expect(problems.some((problem) => problem.includes('r28') && problem.includes('r29'))).toBe(true);
  });

  it('reports a specification hash that is not the file on disk', () => {
    const { root, specPath } = workspace();
    const manifest = { ...manifestOf(root, specPath), specSha256: '0'.repeat(64) };
    const problems = verifyManifest(manifest, { root, specPath });
    expect(problems.some((problem) => problem.includes('0'.repeat(64)))).toBe(true);
  });

  it('reads the revision from the closing line, not from the revision history', () => {
    // The history names every earlier revision in its own rows: a looser search
    // found r26 first, in a row about a closing line that had drifted, and the
    // check then refused a manifest that was right.
    const spec = [
      '## Revision history',
      '',
      '| 3 | the closing line names revision r26 | it named r24 while the text was at r26 |',
      '',
      '*End of specification. FormScript 1.1.0, revision r29.*',
      '',
    ].join('\n');
    expect(specRevisionOf(spec)).toBe(29);
  });

  it('reports a file the manifest names and the directory does not hold', () => {
    const { root, specPath } = workspace();
    const manifest = manifestOf(root, specPath);
    const missing = {
      ...manifest,
      files: [...manifest.files, { path: 'fixtures/gone.json', sha256: '0'.repeat(64) }],
    };
    const problems = verifyManifest(missing, { root, specPath });
    expect(problems.some((problem) => problem.includes('fixtures/gone.json'))).toBe(true);
  });
});
