/**
 * Checks a fixture manifest against the files it publishes.
 *
 * The manifest is the pin a second implementation is judged by, so a manifest
 * that disagrees with its own files is a pin that fails somewhere else: the
 * other runtime hashes every fixture it is given and refuses one that does not
 * match, and the failure then lands in the repository that did nothing wrong.
 * The publishing side therefore checks what it just wrote, and says which file
 * is wrong rather than only that something is.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface ManifestFile {
  readonly path: string;
  readonly bytes?: number;
  readonly sha256: string;
}

export interface ManifestDocument {
  readonly specRevision: number;
  readonly specSha256: string;
  readonly files: readonly ManifestFile[];
}

export interface ManifestCheckOptions {
  /** The directory the manifest's `fixtures/<name>` paths are relative to its parent of. */
  readonly root: string;
  /** The specification file the manifest's revision and hash must agree with. */
  readonly specPath: string;
}

/**
 * The revision the specification file names, or `null` when it names none.
 *
 * The closing line is the one place a document states the revision it is at.
 * A looser search finds the revision history first, which names every earlier
 * revision in its own text: the first match in the file is r26, in a row about
 * a closing line that had drifted.
 */
export function specRevisionOf(spec: string): number | null {
  const match = /^\*End of specification\..*revision r(\d+)\.\*\s*$/m.exec(spec);
  return match ? Number(match[1]) : null;
}

function sha256(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

/**
 * Every way the manifest disagrees with what it describes, each naming the
 * file it is about. An empty list is a manifest a second implementation can be
 * held to.
 */
export function verifyManifest(
  manifest: ManifestDocument,
  options: ManifestCheckOptions,
): string[] {
  const problems: string[] = [];

  const spec = readFileSync(options.specPath);
  const specHash = sha256(spec);
  if (manifest.specSha256 !== specHash) {
    problems.push(
      `the manifest says the specification hashes to ${manifest.specSha256}, and ${options.specPath} hashes to ${specHash}`,
    );
  }
  const revision = specRevisionOf(spec.toString('utf8'));
  if (revision !== null && manifest.specRevision !== revision) {
    problems.push(
      `the manifest says the fixtures are from r${manifest.specRevision}, and the specification is r${revision}`,
    );
  }

  for (const file of manifest.files) {
    const path = join(options.root, file.path);
    if (!existsSync(path)) {
      problems.push(`the manifest names ${file.path}, and that file is not there`);
      continue;
    }
    const content = readFileSync(path);
    const actual = sha256(content);
    if (actual !== file.sha256) {
      problems.push(
        `the manifest says ${file.path} hashes to ${file.sha256}, and the file hashes to ${actual}`,
      );
    }
    if (file.bytes !== undefined && file.bytes !== content.byteLength) {
      problems.push(
        `the manifest says ${file.path} is ${file.bytes} bytes, and the file is ${content.byteLength}`,
      );
    }
  }

  return problems;
}
