/**
 * Checks that the repository's own documents still describe the repository.
 *
 * `docs/ARCHITECTURE.md` says its dependency table "is the `dependencies` field
 * of each package's `package.json`, so it cannot drift from the build". That was
 * a claim, not a check: nothing read the table, and three rows had drifted. A
 * table that can rot is not a table, so this script reads it.
 *
 * Four things are checked:
 *
 * - every workspace package has a row in the architecture table, and the
 *   dependencies it lists are the ones the package actually declares;
 * - the package tree in `docs/PLAN.md` names every package, and names nothing
 *   that is not there;
 * - the package table in `README.md` names every package;
 * - the number of builtins the README states is the number the evaluator has.
 *
 * The fifth thing is the one that kept going wrong. The documents publish
 * numbers — the rows of the §18 suite, the documents of the oracle, the revision
 * the fixtures are pinned to — and each of them moved while the prose beside it
 * did not. A published number that is not read out of the thing it describes is
 * a claim, and a claim that is never checked is a claim that never fails. So
 * every number the documents state about those three things is compared with the
 * tool that produces it.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { BUILTIN_NAMES } from '@formscript/evaluator';
import { readSuite } from '@formscript/conformance';
import { parseSpec, lintSpec } from '@formscript/spec-lint';

import { readOracleCounts } from './site-data.js';

const ROOT = process.cwd();

interface Package {
  readonly name: string;
  readonly directory: string;
  readonly dependencies: readonly string[];
}

function packages(): readonly Package[] {
  const directory = join(ROOT, 'packages');
  const found: Package[] = [];
  for (const entry of readdirSync(directory).sort()) {
    const path = join(directory, entry, 'package.json');
    let manifest: { name?: string; dependencies?: Record<string, string> };
    try {
      manifest = JSON.parse(readFileSync(path, 'utf8')) as {
        name?: string;
        dependencies?: Record<string, string>;
      };
    } catch {
      continue;
    }
    found.push({
      name: (manifest.name ?? `@formscript/${entry}`).replace('@formscript/', ''),
      directory: entry,
      dependencies: Object.keys(manifest.dependencies ?? {})
        .filter((name) => name.startsWith('@formscript/'))
        .map((name) => name.replace('@formscript/', ''))
        .sort(),
    });
  }
  return found;
}

const problems: string[] = [];
let checks = 0;

function expect_(condition: boolean, message: string): void {
  checks += 1;
  if (!condition) problems.push(message);
}

// The architecture table: `| `pkg` | §N | `dep`, `dep` | ... |`.
const architecture = readFileSync(join(ROOT, 'docs', 'ARCHITECTURE.md'), 'utf8');
const rows = new Map<string, readonly string[]>();
for (const line of architecture.split('\n')) {
  const match = /^\|\s*`([a-z0-9-]+)`\s*\|[^|]*\|([^|]*)\|/.exec(line);
  if (match === null) continue;
  const cell = (match[2] ?? '').replace(/`/g, '').trim();
  rows.set(
    match[1] as string,
    cell === '—'
      ? []
      : cell
          .split(',')
          .map((name) => name.trim())
          .filter((name) => name.length > 0)
          .sort(),
  );
}

for (const pkg of packages()) {
  const declared = rows.get(pkg.name);
  if (declared === undefined) {
    problems.push(`docs/ARCHITECTURE.md: no row for the package ${pkg.name}`);
    continue;
  }
  checks += 1;
  if (declared.join(',') !== pkg.dependencies.join(',')) {
    problems.push(
      `docs/ARCHITECTURE.md: ${pkg.name} depends on [${declared.join(', ')}], and its package.json says [${pkg.dependencies.join(', ')}]`,
    );
  }
}

// The package tree in the plan.
const plan = readFileSync(join(ROOT, 'docs', 'PLAN.md'), 'utf8');
const planned = new Set<string>();
for (const match of plan.matchAll(/^\s*formscript-([a-z0-9-]+)\/\s+\S/gm)) {
  planned.add(match[1] as string);
}
for (const pkg of packages()) {
  expect_(planned.has(pkg.name), `docs/PLAN.md: the package tree does not name ${pkg.name}`);
}
for (const name of planned) {
  expect_(
    packages().some((pkg) => pkg.name === name),
    `docs/PLAN.md: the package tree names ${name}, and there is no such package`,
  );
}

// The package table in the README.
const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
const listed = new Set<string>();
for (const match of readme.matchAll(/^\|\s*`@formscript\/([a-z0-9-]+)`\s*\|/gm)) {
  listed.add(match[1] as string);
}
for (const pkg of packages()) {
  expect_(listed.has(pkg.name), `README.md: the package table does not name ${pkg.name}`);
}

// The number of builtins, in the README and in the evaluator's own README.
const builtins = BUILTIN_NAMES.length;
for (const path of ['README.md', join('packages', 'formscript-evaluator', 'README.md')]) {
  const source = readFileSync(join(ROOT, path), 'utf8');
  const stated = new Set<string>();
  for (const match of source.matchAll(/\b(\d+)\s+builtins\b/g)) {
    stated.add(match[1] as string);
  }
  expect_(stated.size > 0, `${path}: it does not say how many builtins there are`);
  for (const number of stated) {
    expect_(
      Number(number) === builtins,
      `${path}: it says there are ${number} builtins, and the evaluator has ${builtins}`,
    );
  }
}

// The numbers the documents publish, and the tools that produce them.
//
// The suite's rows are counted out of the specification text, the oracle's
// documents out of the fixture, the revision out of the manifest, and the notes
// out of the specification linter. Each number the documents state about them
// is compared with the number the tool gives.
const specPath = join(ROOT, 'FormScript-Language-Specification.md');
const suite = readSuite(specPath);
const suiteRows =
  suite.mustParse.length +
  suite.mustReject.length +
  suite.mustCompile.length +
  suite.evaluation.length +
  (suite.flagship === null ? 0 : 1) +
  suite.multiDocument.length +
  suite.unreadable.length;
const oracle = readOracleCounts(ROOT);
const lint = lintSpec(parseSpec(readFileSync(specPath, 'utf8'), specPath));
const manifest = JSON.parse(
  readFileSync(join(ROOT, 'fixtures', 'manifest.json'), 'utf8'),
) as { specRevision?: number };
const revision = manifest.specRevision ?? 0;

const published = [
  'README.md',
  join('docs', 'marketing', 'README.md'),
  join('docs', 'marketing', 'RUNTIME.md'),
  join('docs', 'marketing', 'POSITIONING.md'),
];

/** A number a document publishes, and what it has to be. */
interface Claim {
  /** The pattern that finds the number in the document. */
  readonly pattern: RegExp;
  /** What the number must be. */
  readonly expected: number;
  /** What the number counts, in words a reader would use. */
  readonly what: string;
}

const claims: readonly { readonly path: string; readonly claims: readonly Claim[] }[] = [
  {
    path: join('docs', 'marketing', 'README.md'),
    claims: [
      { pattern: /\b(\d+)\s+rows across all \w+ sections\b/g, expected: suiteRows, what: 'rows of the suite' },
    ],
  },
  {
    path: join('docs', 'marketing', 'RUNTIME.md'),
    claims: [
      { pattern: /\bthe (\d+)\s+rows of §18\b/g, expected: suiteRows, what: 'rows of the suite' },
      { pattern: /\b(\d+)\s+documents of the oracle\b/g, expected: oracle.documents, what: 'documents of the oracle' },
      { pattern: /\ball (\d+)\s+documents\b/g, expected: oracle.documents, what: 'documents of the oracle' },
      {
        pattern: /\b(\d+)\s+converted from the corpus\b/g,
        expected: oracle.converted,
        what: 'documents converted from the corpus',
      },
      {
        pattern: /\b(\d+)\s+written for the oracle\b/g,
        expected: oracle.written,
        what: 'documents written for the oracle',
      },
      {
        pattern: /pinned revision\*\*\s+—\s+r(\d+)\s+—/g,
        expected: revision,
        what: 'the revision the fixtures are pinned to',
      },
    ],
  },
  {
    path: join('docs', 'marketing', 'POSITIONING.md'),
    claims: [
      { pattern: /\b(\d+)\s+executed rows\b/g, expected: suiteRows, what: 'rows of the suite' },
    ],
  },
];

for (const document of claims) {
  const source = readFileSync(join(ROOT, document.path), 'utf8');
  for (const claim of document.claims) {
    const found = [...source.matchAll(claim.pattern)];
    expect_(found.length > 0, `${document.path}: it does not say how many ${claim.what} there are`);
    for (const match of found) {
      expect_(
        Number(match[1]) === claim.expected,
        `${document.path}: it says ${match[1]} ${claim.what}, and there are ${claim.expected}`,
      );
    }
  }
}

for (const path of published) {
  const source = readFileSync(join(ROOT, path), 'utf8');
  for (const match of source.matchAll(/\b(\d+)\s+errors, (\d+)\s+warnings, (\d+)\s+notes\b/g)) {
    expect_(
      Number(match[1]) === lint.errorCount &&
        Number(match[2]) === lint.warningCount &&
        Number(match[3]) === lint.infoCount,
      `${path}: it says ${match[1]} errors, ${match[2]} warnings and ${match[3]} notes, and the linter says ${lint.errorCount}, ${lint.warningCount} and ${lint.infoCount}`,
    );
  }
}

// The per-section counts, which the runtime document states one row at a time.
const sectionRows: Record<string, number> = {
  '18.1': suite.mustParse.length,
  '18.2': suite.mustReject.length,
  '18.3': suite.evaluation.length,
  '18.4': suite.mustCompile.length,
  '18.5': suite.flagship === null ? 0 : 1,
  '18.7': suite.multiDocument.length,
};
for (const path of published) {
  const source = readFileSync(join(ROOT, path), 'utf8');
  for (const match of source.matchAll(/§18\.(\d)[^|]*\|\s*(\d+) of \d+\s*\|/g)) {
    const section = `18.${match[1]}`;
    expect_(
      Number(match[2]) === sectionRows[section],
      `${path}: it says §${section} has ${match[2]} rows, and the specification has ${sectionRows[section]}`,
    );
  }
}

// The number of sections the suite has, which the documents state in words.
const sections = ['18.1', '18.2', '18.3', '18.4', '18.5', '18.7'];
const sectionWords: Record<number, string> = {
  1: 'one',
  2: 'two',
  3: 'three',
  4: 'four',
  5: 'five',
  6: 'six',
  7: 'seven',
};
for (const path of published) {
  const source = readFileSync(join(ROOT, path), 'utf8');
  for (const match of source.matchAll(/all (\w+) sections of §18/g)) {
    expect_(
      match[1] === sectionWords[sections.length],
      `${path}: it says ${match[1]} sections of §18, and the suite has ${sections.length}`,
    );
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`FAIL ${problem}`);
  console.error(`docs: ${problems.length} of ${checks} checks failed`);
  process.exit(1);
}
console.log(
  `docs: ${checks} checks passed — ${packages().length} packages, and the documents that describe them`,
);
