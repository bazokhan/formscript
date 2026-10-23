import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { Marked } from 'marked';
import hljs from 'highlight.js';
import { markedHighlight } from 'marked-highlight';
import {
  type PackageInfo,
  type SpecEntry,
  countTests,
  countTestFiles,
  readPackages,
  readSpecMap,
  readApiSurface,
  readExamples,
  readFrontMatter,
  type Example,
} from './site-data.js';
import { renderRows, renderTable } from './site-render.js';
import { layout, type Page, navHtml, footerHtml } from './site-layout.js';

const ROOT = process.cwd();
const SITE = join(ROOT, 'site');
const OUT = join(SITE, 'dist');
const CANONICAL = 'https://formscript.trugraph.io';

/** The numbers the site quotes; they are filled in when the site is built. */
const counts = { packages: 0, tests: 0, testFiles: 0, statements: 0 };

/** Replaces the placeholders with the real numbers, so the site cannot drift. */
function fill(text: string): string {
  return text
    .replace(/\{\{packages\}\}/g, String(counts.packages))
    .replace(/\{\{tests\}\}/g, String(counts.tests))
    .replace(/\{\{testFiles\}\}/g, String(counts.testFiles))
    .replace(/\{\{statements\}\}/g, String(counts.statements));
}

hljs.registerLanguage('forms', () => ({
  name: 'FormScript',
  aliases: ['formscript'],
  keywords: {
    keyword:
      'form field group repeat choice section page state action source namespace relation text include import when validate output const let if else for each in all any none sum map filter count min max now today',
    literal: 'true false null unknown inapplicable',
    built_in:
      'toString toNumber toBoolean toDate typeOf isEmpty isUnknown isInapplicable isAbsent isKnown len graphemeLen lower upper trim contains startsWith endsWith replace substring indexOf split join matches slugify abs ceil floor round min max avg clamp pmt now today dateAdd dateDiff year month day weekday isBefore isAfter age first last sort unique flatten take skip minOf maxOf count sum filledFields isActive shadow isOverridden t formatDate formatMoney coalesce ifNull iif orDefault',
  },
  contains: [
    { className: 'comment', begin: '//', end: '$' },
    { className: 'string', begin: '"', end: '"' },
    { className: 'number', begin: '\\b\\d+(\\.\\d+)?([eE][+-]?\\d+)?\\b' },
    { className: 'meta', begin: '\\b(version|label|default|type|value|options|optionsFrom|max|min|required|render|inline)\\b(?=\\s*=)' },
    { className: 'keyword', begin: '\\b(?:form|field|group|repeat|choice|section|page|state|action|source|namespace|relation|text|output|validate|when|import|include)\\b' },
  ],
}));

const marked = new Marked(
  markedHighlight({
    langPrefix: 'hljs language-',
    highlight(code, language) {
      if (language && hljs.getLanguage(language)) {
        return hljs.highlight(code, { language, ignoreIllegals: true }).value;
      }
      return hljs.highlightAuto(code).value;
    },
  }),
);

marked.use({
  renderer: {
    heading(
      this: { parser: { parseInline(tokens: unknown[]): string } },
      token: { tokens: unknown[]; depth: number },
    ): string {
      const text = this.parser.parseInline(token.tokens);
      const slug = text
        .toLowerCase()
        .replace(/<[^>]*>/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      return `<h${token.depth} id="${slug}"><a class="anchor" href="#${slug}">${text}</a></h${token.depth}>`;
    },
  },
});

function render(markdown: string): string {
  const html = marked.parse(markdown, { async: false }) as string;
  return wrapTables(fill(html.replace('{{RENDER_TABLE}}', renderTable(renderRows(DEMO_FORM)))));
}

/** Puts every table in a box that scrolls, so a wide table never pushes the page sideways. */
function wrapTables(html: string): string {
  return html.replace(
    /<table(\s[^>]*)?>([\s\S]*?)<\/table>/g,
    '<div class="table-scroll"><table$1>$2</table></div>',
  );
}

/** The document whose render intents are shown in the language guide. */
const DEMO_FORM = readFileSync(
  join(process.cwd(), 'site', 'examples', 'loan-application.forms'),
  'utf8',
)
  .split(/\r?\n/)
  .filter((line) => !line.trimStart().startsWith('//'))
  .join('\n');

function writePage(page: Page): void {
  const directory = page.slug === '/' ? OUT : join(OUT, page.slug.replace(/^\/|\/$/g, ''));
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'index.html'), layout(page, CANONICAL), 'utf8');
}

function page(
  slug: string,
  title: string,
  description: string,
  markdown: string,
  group: Page['group'],
): Page {
  return { slug, title, description, html: render(markdown), group };
}

function packagePage(info: PackageInfo, api: Map<string, string>): Page {
  const readme = readFileSync(join(ROOT, 'packages', info.directory, 'README.md'), 'utf8');
  const sections = info.sections.length > 0 ? info.sections.join(', ') : '—';

  const facts = `<table class="facts">
<tbody>
<tr><th>Package</th><td><code>${info.name}</code></td></tr>
<tr><th>Specification</th><td>${sections}</td></tr>
<tr><th>Depends on</th><td>${
    info.dependencies.length > 0
      ? info.dependencies.map((name) => `<code>${name}</code>`).join(', ')
      : 'nothing — it is a leaf'
  }</td></tr>
</tbody>
</table>`;

  const apiList =
    api.size === 0
      ? ''
      : `<h2 id="api">Public API</h2>
<table class="api">
<thead><tr><th>Symbol</th><th>Kind</th></tr></thead>
<tbody>
${[...api]
  .sort((a, b) => a[0].localeCompare(b[0]))
  .map(([name, kind]) => `<tr><td><code>${name}</code></td><td>${kind}</td></tr>`)
  .join('\n')}
</tbody>
</table>`;

  const markdown = `${facts}\n\n${readme}\n\n${apiList}\n`;
  return {
    slug: `/reference/package/${info.directory}/`,
    title: `${info.name} — FormScript reference`,
    description: info.description,
    html: render(markdown),
    group: 'packages',
  };
}

function specPage(entries: readonly SpecEntry[]): Page {
  const byChapter = new Map<string, SpecEntry[]>();
  for (const entry of entries) {
    const bucket = byChapter.get(entry.chapter);
    if (bucket) bucket.push(entry);
    else byChapter.set(entry.chapter, [entry]);
  }

  const body = [...byChapter]
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([chapter, items]) => {
      const rows = items
        .map(
          (item) =>
            `<tr><td><code>${item.id}</code></td><td>${item.title}</td><td>${item.text}</td></tr>`,
        )
        .join('\n');
      return `<h2 id="chapter-${chapter}">Chapter ${chapter} — ${chapterTitle(chapter)}</h2>
<table class="spec">
<thead><tr><th>Statement</th><th>Subject</th><th>Normative text</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>`;
    })
    .join('\n\n');

  const markdown = `Every normative statement of the **FormScript Language Specification
v2.0.0 (Draft r7)**, with the text that binds an implementation. A statement is
the unit the reference implementation is written against: each decision in each
package cites one.

${body}
`;
  return {
    slug: '/reference/specification/',
    title: 'The specification, statement by statement — FormScript reference',
    description:
      'Every normative statement of the FormScript Language Specification v2.0.0, with the text that binds an implementation.',
    html: render(markdown),
    group: 'reference',
  };
}

const CHAPTERS: Record<string, string> = {
  '1': 'Purpose and scope',
  '2': 'Design goals and the static-error commitment',
  '3': 'Lexical structure',
  '4': 'Syntactic structure',
  '5': 'Types, coercion and the profile',
  '6': 'Expressions',
  '7': 'Forms, groups, repeats and choices',
  '8': 'The property table',
  '9': 'The engine',
  '10': 'Validation',
  '11': 'Sources, actions and offline behaviour',
  '12': 'Internationalization',
  '13': 'Accessibility',
  '14': 'The error catalogue',
  '15': 'Rendering and conformance levels',
  '16': 'Versioning and extensions',
  '17': 'A worked example',
  '18': 'The conformance suite',
  '19': 'Reserved words',
  '20': 'Bibliography',
};

function chapterTitle(chapter: string): string {
  return CHAPTERS[chapter] ?? 'Specification';
}

function packageIndex(packages: readonly PackageInfo[]): Page {
  const rows = packages
    .map(
      (info) => `<tr>
<td><a href="/reference/package/${info.directory}/"><code>${info.name}</code></a></td>
<td>${info.description}</td>
<td>${info.sections.join(', ') || '—'}</td>
</tr>`,
    )
    .join('\n');

  const markdown = `The reference implementation is {{packages}} packages, one concern each. The dependency
direction is strictly downward, so every package can be read on its own.

| Package | Owns | Specification |
|---|---|---|
${rows}

Each page carries the package's own documentation, the specification sections it
implements, its dependencies, and its complete public API.
`;
  return {
    slug: '/reference/packages/',
    title: 'The packages — FormScript reference',
    description:
      'The {{packages}} packages of the FormScript reference implementation, with the specification sections each one implements.',
    html: render(markdown),
    group: 'reference',
  };
}

function examplesPage(examples: readonly Example[]): Page {
  const blocks = examples
    .map(
      (example) => `<article class="example">
<h3 id="${example.id}"><a class="anchor" href="#${example.id}">${example.title}</a></h3>
<p>${example.description}</p>
<pre><code class="language-forms">${escapeHtml(example.source)}</code></pre>
<p><a class="play" href="/playground/#${example.id}">Run it in the playground</a></p>
</article>`,
    )
    .join('\n');

  const markdown = `Every example below is a complete, valid FormScript document. Each one runs in the
playground, and each one is checked by the conformance suite.

${blocks}
`;
  return {
    slug: '/guide/examples/',
    title: 'Examples — FormScript',
    description:
      'Complete FormScript documents: the loan application, a repeat, a choice, validation, internationalization, and more.',
    html: render(markdown),
    group: 'guide',
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function playgroundPage(): Page {
  const body = `<h1>Playground</h1>
<p>This is the reference implementation itself — the same lexer, parser, analyser and
engine that the conformance suite runs, compiled from the repository to JavaScript and
loaded in this page as a native ES module. Type a form and it is lexed, parsed, analysed
and executed here.</p>

<p>The <strong>live form</strong> is the point of it: your document becomes real inputs.
Type in a field and the engine recomputes the derived values, the conditions open and
close, the validation messages appear at the field, and the output document changes as
you type. That is the whole language in one pane.</p>

<div class="playground" id="playground">
  <section class="pg-col pg-source">
    <div class="toolbar">
      <select id="example" aria-label="Load an example"></select>
      <button class="button" type="button" id="run">Run</button>
      <button class="button ghost" type="button" id="reset">Reset</button>
      <label class="muted"><input type="checkbox" id="live-toggle" checked> live</label>
    </div>
    <textarea id="source" spellcheck="false" aria-label="FormScript source"></textarea>
    <p class="muted">Assignments, one per line: <code>name=Ada</code>. The value is raw
    text, so the engine applies the coercions of §5.16 to it rather than to a
    JavaScript value.</p>
    <textarea id="assignments" spellcheck="false" style="min-height:6rem" aria-label="Assignments">applicant.first_name=Ada
applicant.annual_income=25000</textarea>
  </section>
  <section class="pg-col pg-live">
    <div class="pane">
      <h4>Live form</h4>
      <div class="body" id="live-form"></div>
    </div>
  </section>
  <section class="pg-col pg-results">
    <div class="pane">
      <h4>Diagnostics</h4>
      <div class="body" id="diagnostics"></div>
    </div>
    <div class="pane" style="margin-top:1rem">
      <h4>Output document</h4>
      <div class="body" id="output"></div>
    </div>
  </section>
</div>

<p>The output document shows numbers as JSON strings, because the engine returns a
value tree rather than JSON text and a JSON number cannot carry a canonical decimal
(Spec-4.36).</p>
`;
  return {
    slug: '/playground/',
    title: 'Playground — FormScript 2.0',
    description:
      'Run FormScript in your browser: the real lexer, parser, analyser and engine, compiled from the reference implementation.',
    html: body,
    group: 'guide',
  };
}

function main(): void {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });

  const packages = readPackages(ROOT);
  const spec = readSpecMap(ROOT);
  const examples = readExamples(ROOT);
  counts.packages = packages.length;
  counts.tests = countTests(ROOT);
  counts.testFiles = countTestFiles(ROOT);
  counts.statements = spec.entries.length;

  const pages: Page[] = [];

  for (const file of readdirSync(join(SITE, 'content')).sort()) {
    if (!file.endsWith('.md')) continue;
    const name = file.replace(/\.md$/, '');
    const source = readFileSync(join(SITE, 'content', file), 'utf8');
    const front = readFrontMatter(source);

    let slug = `/guide/${name}/`;
    let group: Page['group'] = 'guide';
    if (name === 'home') slug = '/';
    if (name === 'conformance') {
      slug = '/reference/conformance/';
      group = 'reference';
    }

    pages.push({
      slug,
      title: front.title ?? name,
      description: fill(front.description ?? ''),
      html: render(front.body),
      group,
    });
  }

  pages.push(playgroundPage());
  pages.push(packageIndex(packages));
  pages.push(specPage(spec.entries));
  for (const info of packages) {
    pages.push(packagePage(info, readApiSurface(join(ROOT, 'packages', info.directory, 'src'))));
  }
  pages.push(examplesPage(examples));

  for (const entry of pages) writePage(entry);
  cpSync(join(SITE, 'static'), join(OUT, 'assets'), { recursive: true });
  cpSync(join(SITE, 'build', 'js'), join(OUT, 'assets', 'js'), { recursive: true });
  rewriteBareSpecifiers(join(OUT, 'assets'));

  writeFileSync(
    join(OUT, 'assets', 'js', 'examples.js'),
    `export const EXAMPLES = ${JSON.stringify(examples, null, 2)};\n`,
    'utf8',
  );

  writeFileSync(
    join(OUT, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages
  .map((entry) => `  <url><loc>${CANONICAL}${entry.slug}</loc></url>`)
  .join('\n')}
</urlset>
`,
    'utf8',
  );

  writeFileSync(
    join(OUT, 'robots.txt'),
    `User-agent: *
Allow: /

Sitemap: ${CANONICAL}/sitemap.xml
`,
    'utf8',
  );

  writeFileSync(
    join(OUT, '404.html'),
    layout(page('/404', 'Not found', '', 'Not found.', 'guide'), CANONICAL),
    'utf8',
  );

  process.stdout.write(
    `built ${pages.length} pages into ${OUT}\n`,
  );
}

/**
 * Rewrites the bare `@formscript/*` specifiers into relative paths.
 *
 * The browser bundle keeps the packages' own module boundaries, so the
 * cross-package specifiers have to be resolved. An import map would do it,
 * but import maps are not available everywhere, and a relative path is.
 */
function rewriteBareSpecifiers(assetsRoot: string): void {
  const files: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.js')) files.push(path);
    }
  };
  walk(assetsRoot);

  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const rewritten = source.replace(
      /(['"])@formscript\/([a-z0-9-]+)\1/g,
      (_match, quote: string, name: string) => {
        const target = join(assetsRoot, 'js', `formscript-${name}`, 'src', 'index.js');
        let specifier = relative(dirname(file), target).replace(/\\/g, '/');
        if (!specifier.startsWith('.')) specifier = `./${specifier}`;
        return `${quote}${specifier}${quote}`;
      },
    );
    if (rewritten !== source) writeFileSync(file, rewritten, 'utf8');
  }
}

export { navHtml, footerHtml };

main();
