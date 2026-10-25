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
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { BUILTIN_NAMES } from '@formscript/evaluator';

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

if (problems.length > 0) {
  for (const problem of problems) console.error(`FAIL ${problem}`);
  console.error(`docs: ${problems.length} of ${checks} checks failed`);
  process.exit(1);
}

console.log(
  `docs: ${checks} checks passed — ${packages().length} packages, and the documents that describe them`,
);
