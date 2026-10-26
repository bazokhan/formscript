import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { BUILTIN_NAMES } from '@formscript/evaluator';
import { RENDER_INTENT_KINDS } from '@formscript/render';

import { readApiSurface, countTests, countTestFiles, readExamples, readPackages, readSpecMap } from './site-data.js';

/** Every built HTML page of the site. */
function collectHtmlFiles(directory: string): readonly string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) files.push(...collectHtmlFiles(path));
    else if (entry.endsWith('.html')) files.push(path);
  }
  return files;
}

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

/**
 * The language page has to name every builtin.
 *
 * The list of builtins is the implementation's, and the page quotes it — so a
 * builtin that is added without being written down is a gap in the
 * documentation, and a name on the page that no longer exists is a gap in the
 * implementation.
 */
const languagePage = page('guide/language/index.html');
if (languagePage === null) {
  problems.push('the language page is missing');
} else {
  for (const name of BUILTIN_NAMES) {
    expect_(
      languagePage.includes(`<code>${name}</code>`),
      `the language page does not list the builtin "${name}"`,
    );
  }
}

/** The tutorial is a course, and every section of it has to be there. */
const tutorialDirectory = join(ROOT, 'site', 'content', 'tutorial');
const tutorialIndex = page('guide/tutorial/index.html');
if (tutorialIndex === null) {
  problems.push('the tutorial index is missing');
} else {
  for (const file of readdirSync(tutorialDirectory).sort()) {
    if (!file.endsWith('.md') || file === 'index.md') continue;
    const name = file.replace(/^\d\d-/, '').replace(/\.md$/, '');
    expect_(
      tutorialIndex.includes(`/guide/tutorial/${name}/`),
      `the tutorial index does not link to the section "${name}"`,
    );
    expect_(
      page(`guide/tutorial/${name}/index.html`) !== null,
      `the tutorial section "${name}" was not built`,
    );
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

/**
 * The landscape pages — the runtimes, the renderers and the integrations —
 * have to be there, reachable, and true.
 *
 * A page that lists what exists is a page that can rot, so the lists are read
 * back out of the code: the renderers page has to name every intent the
 * renderer package defines, and the pages have to be linked from the docs
 * home, which is where a reader lands.
 */
const landscapePages = ['runtimes', 'renderers', 'integrations'] as const;
const docsHome = page('docs/index.html');
for (const name of landscapePages) {
  const built = page(`reference/${name}/index.html`);
  expect_(built !== null, `the reference/${name}/ page was not built`);
  expect_(
    docsHome !== null && docsHome.includes(`/reference/${name}/`),
    `the docs home does not link to /reference/${name}/`,
  );
}

const renderersPage = page('reference/renderers/index.html');
if (renderersPage === null) {
  problems.push('the renderers page is missing');
} else {
  for (const kind of RENDER_INTENT_KINDS) {
    expect_(
      renderersPage.includes(kind),
      `the renderers page does not list the intent "${kind}"`,
    );
  }
}

const homePage = page('index.html');
if (homePage === null) {
  problems.push('the home page is missing');
} else {
  const tests = countTests(ROOT);
  // The landing page is for buyers. The numbers behind the claim live on the
  // conformance page, where they are explained.
  expect_(
    !homePage.includes(`${packages.length} packages`),
    'the home page states the number of packages',
  );
  expect_(!homePage.includes(`${tests} tests`), 'the home page states the number of tests');
}

const conformancePage = page('reference/conformance/index.html');
if (conformancePage === null) {
  problems.push('the conformance page is missing');
} else {
  const tests = countTests(ROOT);
  const files = countTestFiles(ROOT);
  expect_(
    conformancePage.includes(`${packages.length} packages`),
    'the conformance page does not state the number of packages',
  );
  expect_(
    conformancePage.includes(`${tests} over ${files} files`),
    'the conformance page does not state the number of tests',
  );
}

const corpusPage = page('reference/corpus/index.html');
if (corpusPage === null) {
  problems.push('the corpus page is missing');
} else {
  for (const heading of ['The rejects', 'What could not be carried over', 'A real answer set, replayed']) {
    expect_(corpusPage.includes(heading), `the corpus page does not carry "${heading}"`);
  }
}

const xformsCorpusPage = page('reference/corpus/xforms/index.html');
if (xformsCorpusPage === null) {
  problems.push('the second corpus page is missing');
} else {
  for (const heading of ['The rejects', 'What could not be carried over', 'The three findings']) {
    expect_(
      xformsCorpusPage.includes(heading),
      `the second corpus page does not carry "${heading}"`,
    );
  }
  expect_(
    xformsCorpusPage.includes('probe, not a census'),
    'the second corpus page does not say what it is',
  );
}

/**
 * Every element id of every page must be unique.
 *
 * A repeated id is not a cosmetic fault: `getElementById` returns the first
 * one, so a control that reaches for an id can land on the wrong element.
 */
const pageDirectory = join(OUT);
const pages = collectHtmlFiles(pageDirectory);
expect_(pages.length > 0, 'no built pages found');
for (const file of pages) {
  const html = readFileSync(file, 'utf8');
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const match of html.matchAll(/\sid="([^"]+)"/g)) {
    const id = match[1];
    if (id === undefined) continue;
    if (seen.has(id)) repeated.add(id);
    seen.add(id);
  }
  for (const id of repeated) {
    expect_(false, `${relative(OUT, file)}: the id "${id}" is used more than once`);
  }
  // A placeholder that was never filled is a hole in a published page: the
  // reader sees the name of a number instead of the number. The name is not
  // always an identifier — `{{rows18.1}}` has a dot in it — so every shape is
  // caught, not only the ones that look like a word.
  for (const match of html.matchAll(/\{\{([^}]{1,64})\}\}/g)) {
    expect_(false, `${relative(OUT, file)}: the placeholder {{${match[1]}}} was never filled`);
  }
}

/**
 * A count that is published must not be zero, because a count of zero means
 * the thing it counts was not there to be counted.
 *
 * The build runs inside the image, from a context that carries its own set of
 * files. A fixture the build reads and the image does not carry does not make
 * the build fail — it makes it publish zeroes. The suite's rows and the
 * oracle's documents are never zero, so a page that says they are is wrong.
 */
const runtimesPage = page('reference/runtimes/index.html');
if (runtimesPage === null) {
  problems.push('the runtimes page is missing');
} else {
  for (const [what, pattern] of [
    ['rows of the suite', /<strong>The §18 suite<\/strong><\/td>\s*<td>(\d+) rows/],
    ['documents of the oracle', /<strong>The oracle<\/strong><\/td>\s*<td>(\d+) documents/],
  ] as const) {
    const match = pattern.exec(runtimesPage);
    expect_(match !== null, `the runtimes page does not publish the ${what}`);
    if (match !== null) {
      expect_(
        Number(match[1]) > 0,
        `the runtimes page publishes ${match[1]} ${what}, and there is no such thing as none of them`,
      );
    }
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
