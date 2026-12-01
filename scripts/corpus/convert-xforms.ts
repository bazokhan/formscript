/**
 * Convert every XForms source in the cache into a FormScript document.
 *
 * The converter itself lives in `xforms-converter.ts` so that it can be
 * tested without touching the disk; this file only reads the cache and writes
 * the results.
 *
 *   npm run corpus:xconvert
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { withProvenance, type Provenance } from './provenance.js';
import { toIdentifier } from './rules.js';
import { parseXml } from './xml.js';
import { readXForms, XFormsError } from './xforms.js';
import {
  Converter,
  type ConvertedDocument,
  type RejectedSource,
  type Report,
} from './xforms-converter.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const CACHE_DIR = join(ROOT, 'corpus', 'cache', 'xforms');
const FORMS_DIR = join(ROOT, 'corpus', 'forms', 'xforms');
const REPORT = join(ROOT, 'corpus', 'reports', 'xforms-conversion.json');

function main(): void {
  const manifestPath = join(ROOT, 'corpus', 'manifest', 'xforms-sources.json');
  if (!existsSync(manifestPath)) {
    throw new Error('the XForms manifest is missing; run `npm run corpus:xfetch` first');
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    sources: readonly (Provenance & { id: string; url: string })[];
  };

  mkdirSync(FORMS_DIR, { recursive: true });
  mkdirSync(dirname(REPORT), { recursive: true });

  const documents: ConvertedDocument[] = [];
  const rejected: RejectedSource[] = [];

  for (const source of manifest.sources) {
    const cachePath = join(CACHE_DIR, `${source.id}.xml`);
    if (!existsSync(cachePath)) {
      throw new Error(`the cache file for '${source.id}' is missing; run \`npm run corpus:xfetch\``);
    }
    const raw = readFileSync(cachePath, 'utf8');

    let root;
    try {
      root = parseXml(raw);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      rejected.push({ id: source.id, code: 'REJECT-NOT-XML', detail });
      process.stdout.write(`rejected ${source.id}: ${detail}\n`);
      continue;
    }

    let form;
    try {
      form = readXForms(root);
    } catch (error) {
      if (!(error instanceof XFormsError)) throw error;
      rejected.push({ id: source.id, code: 'REJECT-NOT-AN-XFORM', detail: error.message });
      process.stdout.write(`rejected ${source.id}: ${error.message}\n`);
      continue;
    }

    const converter = new Converter(form);
    converter.setNames(toIdentifier(source.id), source.url);
    converter.loadInstanceTexts(root);
    const converted = converter.convert();

    writeFileSync(join(FORMS_DIR, `${source.id}.forms`), withProvenance(converted.output, source), 'utf8');

    documents.push({
      id: source.id,
      name: source.id,
      title: form.title,
      itemCount: converted.itemCount,
      fieldCount: converted.fieldCount,
      outputCount: converted.outputCount,
      gaps: converted.gaps,
    });

    const lossy = converted.gaps.filter((g) => g.severity === 'lossy').length;
    process.stdout.write(
      `converted ${source.id}: ${converted.itemCount} items, ${converted.outputCount} outputs, ` +
        `${converted.gaps.length} gaps (${lossy} lossy)\n`,
    );
  }

  const report: Report = {
    description:
      'What the XForms to FormScript converter could and could not carry over. ' +
      'Every gap names the XForms location that produced it.',
    documents,
    rejected,
  };
  writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  process.stdout.write(
    `report: ${REPORT} (${documents.length} documents, ${rejected.length} rejected)\n`,
  );
}

main();
