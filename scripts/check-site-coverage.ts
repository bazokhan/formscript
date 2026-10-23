import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { readApiSurface, readExamples, readPackages, readSpecMap } from './site-data.js';

/**
 * Checks that the built site documents everything the repository contains.
 *
 * The claim "every package and every feature is documented" is only worth
 * something if it is checked. This script compares the built pages against
 * the source: every package must have a page, every exported symbol of every
 * package must appear on it, every normative statement of the specification
 * must appear on the specification page, and every example must appear on the
 * examples page.
 */

const ROOT = process.cwd();
const OUT = join(ROOT, 'site', 'dist');

const problems: string[] = [];
let checks = 0;

function page(path: string): string | null {
  try {
    return readFileSync(join(OUT, path), 'utf8');
  } catch {
    return null;
  }
}

function expect_(condition: boolean, message: string): void {
  checks += 1;
  if (!condition) problems.push(message);
}

const packages = readPackages(ROOT);
expect_(packages.length > 0, 'no packages found');

for (const info of packages) {
  const html = page(`reference/package/${info.directory}/index.html`);
  if (html === null) {
    problems.push(`package page missing: ${info.name} (${info.directory})`);
    continue;
  }

  const api = readApiSurface(join(ROOT, 'packages', info.directory, 'src'));
  expect_(api.size > 0, `${info.name}: no exported symbols found in src/`);

  for (const [name] of api) {
    expect_(
      html.includes(`<code>${name}</code>`),
      `${info.name}: exported symbol "${name}" is not on its page`,
    );
  }

  expect_(
    html.includes(info.name),
    `${info.name}: its own package name is not on its page`,
  );
}

const specPage = page('reference/specification/index.html');
if (specPage === null) {
  problems.push('the specification page is missing');
} else {
  const spec = readSpecMap(ROOT);
  for (const entry of spec.entries) {
    expect_(specPage.includes(`<code>${entry.id}</code>`), `statement ${entry.id} is not on the specification page`);
  }
}

const examplesPage = page('guide/examples/index.html');
if (examplesPage === null) {
  problems.push('the examples page is missing');
} else {
  for (const example of readExamples(ROOT)) {
    expect_(examplesPage.includes(example.title), `example "${example.title}" is not on the examples page`);
  }
}

const packagesPage = page('reference/packages/index.html');
if (packagesPage === null) {
  problems.push('the packages index is missing');
} else {
  for (const info of packages) {
    expect_(packagesPage.includes(info.name), `${info.name} is not on the packages index`);
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`FAIL ${problem}`);
  console.error(`site coverage: ${problems.length} of ${checks} checks failed`);
  process.exit(1);
}

console.log(
  `site coverage: ${checks} checks passed — ${packages.length} packages, every exported symbol, every example, and every normative statement are documented`,
);
