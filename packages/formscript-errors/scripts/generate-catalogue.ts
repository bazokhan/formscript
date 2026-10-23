import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SPEC = fileURLToPath(
  new URL('../../../FormScript-Language-Specification-v2_0_0-r7.md', import.meta.url),
);
const OUT = fileURLToPath(new URL('../src/catalogue.generated.ts', import.meta.url));

const CATEGORY_BY_HEADING: Record<string, string> = {
  '14.1': 'lexical',
  '14.2': 'syntactic',
  '14.3': 'semantic',
  '14.4': 'type',
  '14.5': 'constraint',
  '14.6': 'runtime',
  '14.7': 'warning',
};

export interface CatalogueRow {
  code: string;
  message: string;
  category: string;
  notes: string;
}

/** Extracts every catalogue row from section 14 of the specification. */
export function extractCatalogue(source: string): CatalogueRow[] {
  const lines = source.split(/\r?\n/);
  let heading = '';
  let inCatalogue = false;
  const entries: CatalogueRow[] = [];

  // A cell may contain an escaped pipe (`\|`), so `[^|]*` is not enough.
  const cell = '(?:[^|\\\\]|\\\\.)*?';
  const rowPattern = new RegExp(
    `^\\|\\s*\`([EW]-[A-Z]+-\\d{2})\`\\s*\\|\\s*(${cell})\\s*\\|\\s*(${cell})\\s*\\|\\s*$`,
  );

  const unescape = (value: string): string =>
    value.replace(/\\\|/g, '|').replace(/\\\\/g, '\\').trim();

  for (const line of lines) {
    if (/^##\s+14\.\s/.test(line)) {
      inCatalogue = true;
      continue;
    }
    if (inCatalogue && /^##\s+\d/.test(line)) {
      inCatalogue = false;
      continue;
    }
    if (!inCatalogue) continue;

    const sub = /^###\s+(14\.\d+)/.exec(line);
    if (sub?.[1]) {
      heading = sub[1];
      continue;
    }

    const row = rowPattern.exec(line);
    if (!row?.[1]) continue;

    entries.push({
      code: row[1],
      message: unescape(row[2] ?? ''),
      category: CATEGORY_BY_HEADING[heading] ?? 'other',
      notes: unescape(row[3] ?? ''),
    });
  }

  return entries;
}

/** Renders the catalogue as the contents of a TypeScript source file. */
export function renderCatalogue(entries: CatalogueRow[]): string {
  const body = entries
    .map(
      (entry) =>
        `  '${entry.code}': { code: '${entry.code}', message: ${JSON.stringify(
          entry.message,
        )}, category: '${entry.category}', notes: ${JSON.stringify(entry.notes)} },`,
    )
    .join('\n');

  const categories = [...new Set(entries.map((e) => e.category))].sort();

  return `/**
 * GENERATED FILE — do not edit.
 *
 * Source: FormScript-Language-Specification-v2_0_0-r7.md, section 14.
 * Regenerate with: npm run generate:catalogue
 * Verify with:     npm test (packages/formscript-errors)
 */

export type ErrorCategory =
${categories.map((c) => `  | '${c}'`).join('\n')};

export interface CatalogueEntry {
  readonly code: string;
  readonly message: string;
  readonly category: ErrorCategory;
  readonly notes: string;
}

export const ERROR_CATALOGUE = {
${body}
} as const satisfies Record<string, CatalogueEntry>;

export type ErrorCode = keyof typeof ERROR_CATALOGUE;

export const ERROR_CODES = Object.keys(ERROR_CATALOGUE) as ErrorCode[];
`;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop() ?? '')) {
  const source = readFileSync(SPEC, 'utf8');
  const entries = extractCatalogue(source);
  writeFileSync(OUT, renderCatalogue(entries), 'utf8');
  console.log(`generated ${entries.length} error codes -> ${OUT}`);
}
