/**
 * Fetch the XForms sources into the gitignored cache and write the manifest.
 *
 * The manifest pins every upstream artefact by the SHA-256 of the bytes that
 * were read, so a later run can prove the corpus was built from the same
 * inputs. The upstream files themselves are not committed: they are fetched
 * again from the pinned URLs, and only the manifest travels with the repo.
 *
 *   npm run corpus:xfetch          fetch and refresh the manifest
 *   npm run corpus:xfetch -- --offline   rebuild the manifest from the cache
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { XFORMS_SOURCES, type XFormsSource } from './xforms-sources.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const CACHE_DIR = join(ROOT, 'corpus', 'cache', 'xforms');
const MANIFEST = join(ROOT, 'corpus', 'manifest', 'xforms-sources.json');

interface ManifestEntry {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly release: string;
  readonly licence: string;
  readonly copyright: string;
  readonly licenceEvidence: string;
  readonly domain?: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly cacheFile: string;
}

interface Manifest {
  readonly description: string;
  readonly sources: readonly ManifestEntry[];
}

const offline = process.argv.includes('--offline');

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function download(source: XFormsSource): Promise<Buffer> {
  const response = await fetch(source.url, {
    headers: { accept: 'application/xml, text/xml, */*' },
    redirect: 'follow',
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} for ${source.url}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

async function main(): Promise<void> {
  mkdirSync(CACHE_DIR, { recursive: true });
  mkdirSync(dirname(MANIFEST), { recursive: true });

  const entries: ManifestEntry[] = [];
  const failures: string[] = [];

  for (const source of XFORMS_SOURCES) {
    const target = join(CACHE_DIR, `${source.id}.xml`);
    let bytes: Buffer;

    if (offline) {
      if (!existsSync(target)) {
        failures.push(`${source.id}: not in the cache and --offline was given`);
        continue;
      }
      bytes = readFileSync(target);
    } else {
      try {
        bytes = await download(source);
      } catch (error) {
        failures.push(`${source.id}: ${(error as Error).message}`);
        continue;
      }
      writeFileSync(target, bytes);
    }

    entries.push({
      id: source.id,
      name: source.name,
      url: source.url,
      release: source.release,
      licence: source.licence,
      copyright: source.copyright,
      licenceEvidence: source.licenceEvidence,
      domain: source.domain,
      sha256: sha256(bytes),
      bytes: bytes.byteLength,
      cacheFile: `corpus/cache/xforms/${source.id}.xml`,
    });
    process.stdout.write(`fetched ${source.id} (${bytes.byteLength} bytes)\n`);
  }

  const manifest: Manifest = {
    description:
      'The XForms documents the second corpus is built from. The artefacts themselves are not ' +
      'redistributed; fetch them from `url` and check `sha256` against the bytes you receive.',
    sources: entries,
  };
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  process.stdout.write(`manifest: ${MANIFEST} (${entries.length} sources)\n`);
  for (const failure of failures) {
    process.stdout.write(`FAILED ${failure}\n`);
  }
  if (failures.length > 0) {
    process.exitCode = 1;
  }
}

await main();
