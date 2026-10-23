import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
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
  type ApiSymbol,
  type Example,
} from './site-data.js';
import { renderRows, renderTable } from './site-render.js';
import {
  layout,
  type Page,
  type SearchEntry,
  docsSidebarHtml,
  tocFromHtml,
  escapeHtml,
} from './site-layout.js';

const ROOT = process.cwd();
const SITE = join(ROOT, 'site');
const OUT = join(SITE, 'dist');
const CANONICAL = 'https://formscript.trugraph.io';

const counts = { packages: 0, tests: 0, testFiles: 0, statements: 0 };
const searchIndex: SearchEntry[] = [];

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
    {
      className: 'meta',
      begin:
        '\\b(version|label|default|type|value|options|optionsFrom|max|min|required|render|inline)\\b(?=\\s*=)',
    },
    {
      className: 'keyword',
      begin:
        '\\b(?:form|field|group|repeat|choice|section|page|state|action|source|namespace|relation|text|output|validate|when|import|include)\\b',
    },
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

function codeBlock(highlighted: string, language: string): string {
  return `<div class="code-block"><div class="code-toolbar"><span class="code-lang">${escapeHtml(language)}</span><button type="button" class="copy-code" data-copy>Copy</button></div><pre><code class="hljs language-${escapeHtml(language)}">${highlighted}</code></pre></div>`;
}

/** Wraps highlighted <pre><code> blocks with a language label and copy button. */
function wrapCodeBlocks(html: string): string {
  return html.replace(
    /<pre><code class="hljs language-([^"]+)">([\s\S]*?)<\/code><\/pre>/g,
    (_match, language: string, body: string) =>
      codeBlock(body, language),
  );
}

function highlightForms(source: string): string {
  return hljs.highlight(source, { language: 'forms', ignoreIllegals: true }).value;
}

function render(markdown: string): string {
  const html = marked.parse(markdown, { async: false }) as string;
  return wrapTables(
    wrapCodeBlocks(fill(html.replace('{{RENDER_TABLE}}', renderTable(renderRows(DEMO_FORM))))),
  );
}

function wrapTables(html: string): string {
  return html.replace(
    /<table(\s[^>]*)?>([\s\S]*?)<\/table>/g,
    '<div class="table-scroll"><table$1>$2</table></div>',
  );
}

const DEMO_FORM = readFileSync(join(SITE, 'examples', 'loan-application.forms'), 'utf8')
  .split(/\r?\n/)
  .filter((line) => !line.trimStart().startsWith('//'))
  .join('\n');

function writePage(page: Page): void {
  const directory = page.slug === '/' ? OUT : join(OUT, page.slug.replace(/^\/|\/$/g, ''));
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'index.html'), layout(page, CANONICAL), 'utf8');
}

function withDocsChrome(
  page: Page,
  packages: readonly PackageInfo[],
): Page {
  const packageLinks = packages.map((info) => ({
    href: `/reference/package/${info.directory}/`,
    label: info.name.replace('@formscript/', ''),
  }));
  return {
    ...page,
    sidebar: docsSidebarHtml(page.slug, packageLinks),
    toc: tocFromHtml(page.html),
  };
}

function indexPage(page: Page): void {
  searchIndex.push({
    id: page.slug,
    title: page.title,
    url: page.slug,
    group: page.group,
    text: page.description,
  });
}

const PACKAGE_GROUPS: readonly { readonly title: string; readonly match: (name: string) => boolean }[] = [
  {
    title: 'Lex, parse, AST',
    match: (name) =>
      ['errors', 'ast', 'lexer', 'parser', 'spec-lint'].some((part) => name.endsWith(part)),
  },
  {
    title: 'Types and analysis',
    match: (name) =>
      ['types', 'scope', 'decimal', 'profile', 'cost', 'evaluator', 'analyzer'].some((part) =>
        name.endsWith(part),
      ),
  },
  {
    title: 'Engine and validation',
    match: (name) => ['validation', 'engine'].some((part) => name.endsWith(part)),
  },
  {
    title: 'Render and runtime',
    match: (name) =>
      ['i18n', 'a11y', 'render', 'render-dom', 'runtime'].some((part) => name.endsWith(part)),
  },
  {
    title: 'Tooling',
    match: (name) => ['conformance', 'cli'].some((part) => name.endsWith(part)),
  },
];

function packagePage(info: PackageInfo, api: Map<string, ApiSymbol>): Page {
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
<p class="muted">${api.size} exported symbols.</p>
<nav class="api-nav" aria-label="API symbols">
${[...api.keys()]
  .sort((a, b) => a.localeCompare(b))
  .map((name) => `<a href="#api-${escapeHtml(name)}"><code>${escapeHtml(name)}</code></a>`)
  .join('\n')}
</nav>
<div class="api-list">
${[...api]
  .sort((a, b) => a[0].localeCompare(b[0]))
  .map(([name, symbol]) => {
    const doc = symbol.doc.length > 0 ? `<p class="api-doc">${escapeHtml(symbol.doc)}</p>` : '';
    return `<article class="api-symbol" id="api-${escapeHtml(name)}">
<code>${escapeHtml(name)}</code>
<span class="api-kind">${escapeHtml(symbol.kind)}</span>
${doc}
</article>`;
  })
  .join('\n')}
</div>`;

  const html = render(`${facts}\n\n${readme}\n\n${apiList}\n`);
  for (const [name, symbol] of api) {
    searchIndex.push({
      id: `${info.name}:${name}`,
      title: `${name} — ${info.name}`,
      url: `/reference/package/${info.directory}/#api-${name}`,
      group: 'api',
      text: `${symbol.kind} in ${info.name}${symbol.doc ? `: ${symbol.doc}` : ''}`,
    });
  }

  return {
    slug: `/reference/package/${info.directory}/`,
    title: `${info.name} — FormScript reference`,
    description: info.description,
    html,
    group: 'packages',
  };
}

function packageIndex(packages: readonly PackageInfo[]): Page {
  const used = new Set<string>();
  const sections = PACKAGE_GROUPS.map((group) => {
    const rows = packages
      .filter((info) => group.match(info.name) && !used.has(info.name))
      .map((info) => {
        used.add(info.name);
        return `<a class="package-card" href="/reference/package/${info.directory}/">
<span class="package-name"><code>${info.name}</code></span>
<span class="package-desc">${escapeHtml(info.description)}</span>
<span class="package-spec muted">${info.sections.join(', ') || '—'}</span>
</a>`;
      })
      .join('\n');
    return rows.length > 0 ? `<h2 id="${group.title.toLowerCase().replace(/\s+/g, '-')}">${group.title}</h2>\n<div class="package-grid">${rows}</div>` : '';
  }).join('\n');

  const orphan = packages.filter((info) => !used.has(info.name));
  const orphanHtml =
    orphan.length === 0
      ? ''
      : `<h2 id="other">Other</h2><div class="package-grid">${orphan
          .map(
            (info) => `<a class="package-card" href="/reference/package/${info.directory}/">
<span class="package-name"><code>${info.name}</code></span>
<span class="package-desc">${escapeHtml(info.description)}</span>
</a>`,
          )
          .join('\n')}</div>`;

  const markdown = `The reference implementation is {{packages}} packages, one concern each. The dependency
direction is strictly downward, so every package can be read on its own.

Each page carries the package's own documentation, the specification sections it
implements, its dependencies, and its complete public API.

${sections}
${orphanHtml}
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
  '19': 'Migration from the legacy form format',
  '20': 'Reserved words',
};

function chapterTitle(chapter: string): string {
  return CHAPTERS[chapter] ?? 'Specification';
}

function specPage(entries: readonly SpecEntry[]): Page {
  const byChapter = new Map<string, SpecEntry[]>();
  for (const entry of entries) {
    const bucket = byChapter.get(entry.chapter);
    if (bucket) bucket.push(entry);
    else byChapter.set(entry.chapter, [entry]);
  }

  const nav = [...byChapter.keys()]
    .sort((a, b) => Number(a) - Number(b))
    .map(
      (chapter) =>
        `<li><a href="#chapter-${chapter}">§${chapter} ${escapeHtml(chapterTitle(chapter))}</a></li>`,
    )
    .join('\n');

  const body = [...byChapter]
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([chapter, items]) => {
      const cards = items
        .map((item) => {
          searchIndex.push({
            id: item.id,
            title: item.id,
            url: `/reference/specification/#${item.id}`,
            group: 'spec',
            text: `${item.title} ${item.text}`.slice(0, 240),
          });
          return `<article class="spec-card" id="${item.id}">
<header><code>${item.id}</code><span class="spec-subject">${escapeHtml(item.title)}</span></header>
<p>${escapeHtml(item.text)}</p>
</article>`;
        })
        .join('\n');
      return `<section class="spec-chapter" id="chapter-${chapter}">
<h2>Chapter ${chapter} — ${escapeHtml(chapterTitle(chapter))}</h2>
${cards}
</section>`;
    })
    .join('\n\n');

  const html = `<h1>The specification</h1>
<p>Every normative statement of the <strong>FormScript Language Specification 1.0.0</strong>,
with the text that binds an implementation.</p>
<div class="spec-toolbar">
<label class="sr-only" for="spec-filter">Filter statements</label>
<input type="search" id="spec-filter" placeholder="Filter by id or text…" autocomplete="off">
</div>
<div class="spec-layout">
<nav class="spec-nav" aria-label="Chapters"><ul>${nav}</ul></nav>
<div class="spec-body">${body}</div>
</div>`;

  return {
    slug: '/reference/specification/',
    title: 'The specification, statement by statement — FormScript reference',
    description:
      'Every normative statement of the FormScript Language Specification 1.0.0, with the text that binds an implementation.',
    html,
    group: 'reference',
  };
}

function examplesPage(examples: readonly Example[]): Page {
  const blocks = examples
    .map((example) => {
      searchIndex.push({
        id: `example:${example.id}`,
        title: example.title,
        url: `/guide/examples/#${example.id}`,
        group: 'examples',
        text: example.description,
      });
      const highlighted = highlightForms(example.source);
      return `<article class="studio" id="${example.id}" data-example="${example.id}">
<header class="studio-copy">
<h2><a class="anchor" href="#${example.id}">${escapeHtml(example.title)}</a></h2>
<p>${escapeHtml(example.description)}</p>
<p><a class="button ghost" href="/playground/#${example.id}">Edit in playground</a></p>
</header>
<div class="studio-stage">
  <div class="studio-source">${codeBlock(highlighted, 'forms')}</div>
  <div class="studio-form">
    <div class="pane">
      <h4>Live form</h4>
      <div class="body example-form" data-source-id="${example.id}"></div>
    </div>
  </div>
</div>
</article>`;
    })
    .join('\n');

  const html = `<header class="studio-intro">
<h1>Examples</h1>
<p>Complete documents. Each one runs here, in the playground, and in the conformance suite.</p>
</header>
<div class="studio-list">
${blocks}
</div>
<script type="module" src="/assets/examples-live.js"></script>`;

  return {
    slug: '/guide/examples/',
    title: 'Examples — FormScript',
    description:
      'Complete FormScript documents: the loan application, a repeat, a choice, validation, internationalization, and more.',
    html,
    group: 'guide',
  };
}

function playgroundPage(): Page {
  const body = `<div class="pg-app" id="playground">
  <header class="pg-bar">
    <label class="pg-pick">
      <span>Example</span>
      <select id="example" aria-label="Load an example"></select>
    </label>
    <div class="pg-bar-actions">
      <button class="button" type="button" id="run">Run</button>
      <button class="button ghost" type="button" id="reset">Reset</button>
      <label class="pg-live"><input type="checkbox" id="live-toggle" checked> Live</label>
    </div>
    <p class="pg-bar-note">Lexer, parser, analyser, engine — the same binary the suite runs.</p>
  </header>
  <div class="pg-work">
    <section class="pg-col pg-source">
      <div class="pg-col-head">Source</div>
      <div id="editor" class="cm-host" aria-label="FormScript source"></div>
      <textarea id="source" class="sr-only" spellcheck="false" aria-hidden="true"></textarea>
      <details class="assignments-panel">
        <summary>Seed assignments</summary>
        <p class="muted">One per line: <code>name=Ada</code>. The engine applies §5.16 coercions.</p>
        <textarea id="assignments" spellcheck="false" aria-label="Assignments">applicant.first_name=Ada
applicant.annual_income=25000</textarea>
      </details>
    </section>
    <section class="pg-col pg-live">
      <div class="pane">
        <h4>Live form</h4>
        <div class="body" id="live-form"></div>
      </div>
    </section>
    <section class="pg-col pg-results">
      <div class="pane">
        <h4>Document</h4>
        <div class="body" id="diagnostics"></div>
      </div>
      <div class="pane">
        <h4>Validation</h4>
        <div class="body" id="validation"><p class="muted">No validation messages yet.</p></div>
      </div>
      <div class="pane pane-grow">
        <h4>Output</h4>
        <div class="body" id="output"></div>
      </div>
    </section>
  </div>
</div>
<script type="module" src="/assets/playground-boot.js"></script>`;

  return {
    slug: '/playground/',
    title: 'Playground — FormScript',
    description:
      'Run FormScript in your browser: the real lexer, parser, analyser and engine, with a live form.',
    html: body,
    group: 'guide',
  };
}

function productHome(): Page {
  const html = `<section class="band band-hero">
<div class="wrap">
<p class="hero-kicker">Specification 1.0</p>
<h1>The rules belong to the form, not to the screen.</h1>
<p class="lede">A regulated form has one data model and several presentations: web, phone, API, PDF, email.
In practice they drift. FormScript puts the rule in one document. Every conforming runtime returns
the same values, the same validity, the same error codes, and the same output.</p>
<div class="cta">
  <a class="button" href="/playground/">Open the playground</a>
  <a class="button ghost" href="/docs/">Read the docs</a>
</div>
</div>
</section>

<section class="band band-proof" id="proof">
<div class="wrap wrap-wide">
<h2>One document. Watch the guarantor leave.</h2>
<p class="band-lead">Change the income. The live form, the output JSON, and a second evaluation of the same engine move together.</p>
<div class="proof-grid" id="home-proof">
  <div class="pane pane-dark"><h4>Document</h4><div class="body"><pre class="proof-source" id="proof-source"></pre></div></div>
  <div class="pane pane-paper"><h4>Live form</h4><div class="body" id="proof-form"></div></div>
  <div class="pane pane-out"><h4>Output</h4><div class="body" id="proof-output"></div></div>
</div>
<p class="band-foot">Second execution: the same TypeScript engine. Level 4 needs an independent runtime — not claimed yet.</p>
</div>
</section>

<section class="band band-split">
<div class="wrap split">
  <div>
    <h2>Who it is for</h2>
    <p>Teams that already have the same regulated form on a website and an API, with a phone or a signed document next. Lending, insurance, onboarding, clinical intake.</p>
  </div>
  <div>
    <h2>What it is not</h2>
    <p>Not a form builder. Not a UI kit. Not a place to write arbitrary code. Expressions are total, pure, and bounded.</p>
  </div>
</div>
</section>

<section class="band band-facts">
<div class="wrap">
<div class="facts-row">
  <div><strong>{{packages}}</strong><span>packages</span></div>
  <div><strong>{{statements}}</strong><span>statements</span></div>
  <div><strong>{{tests}}</strong><span>tests</span></div>
  <div><strong>101</strong><span>conformance rows</span></div>
  <div><strong>3 / 5</strong><span>level claimed</span></div>
</div>
<p class="facts-sentence">{{packages}} packages · {{statements}} statements · {{tests}} tests · {{tests}} over {{testFiles}} files · 101 conformance rows · level 3 of 5</p>
</div>
</section>

<section class="band band-pains">
<div class="wrap">
<h2>Start from a pain</h2>
<nav class="pain-index" aria-label="Campaign pages">
<a href="/one-rule/"><span>One rule, web and API</span><span>Stop writing the same validation twice.</span></a>
<a href="/payload/"><span>The payload is the contract</span><span>Omitted means not asked. null means asked blank.</span></a>
<a href="/money/"><span>Money that matches</span><span>0.1 + 0.2 == 0.3. Decimal128, pinned.</span></a>
<a href="/stack/"><span>Stop maintaining the form stack</span><span>One document instead of five libraries.</span></a>
<a href="/a11y/"><span>Accessible by construction</span><span>Error summary, labels, focus — required.</span></a>
<a href="/compare/"><span>Compared honestly</span><span>What adjacent tools still own.</span></a>
</nav>
</div>
</section>
<script type="module" src="/assets/home-proof.js"></script>`;

  return {
    slug: '/',
    title: 'FormScript — the rules belong to the form',
    description:
      'A specification-first language for forms. One document yields the same data, validity, and error codes on every conforming runtime.',
    html: fill(html),
    group: 'product',
  };
}

function readProductPages(): Page[] {
  const directory = join(SITE, 'content', 'product');
  if (!existsSync(directory)) return [];
  const pages: Page[] = [];
  for (const file of readdirSync(directory).sort()) {
    if (!file.endsWith('.md')) continue;
    const name = file.replace(/\.md$/, '');
    const source = readFileSync(join(directory, file), 'utf8');
    const front = readFrontMatter(source);
    const slug = name === 'compare' ? '/compare/' : `/${name}/`;
    pages.push({
      slug,
      title: front.title ?? name,
      description: fill(front.description ?? ''),
      html: `<article class="market">${render(front.body)}</article>`,
      group: 'product',
    });
  }
  return pages;
}

function llmsTxt(pages: readonly Page[]): string {
  const lines = [
    '# FormScript',
    '',
    '> A specification-first language for forms that behave the same on every platform.',
    '',
    '## Docs',
    '',
  ];
  for (const page of pages) {
    lines.push(`- [${page.title}](${CANONICAL}${page.slug}): ${page.description || page.title}`);
  }
  lines.push('', '## Specification', '');
  for (const entry of searchIndex.filter((item) => item.group === 'spec')) {
    lines.push(`- [${entry.id}](${CANONICAL}${entry.url}): ${entry.text.replace(/\s+/g, ' ').slice(0, 160)}`);
  }
  lines.push('');
  return lines.join('\n');
}

function main(): void {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  searchIndex.length = 0;

  const packages = readPackages(ROOT);
  const spec = readSpecMap(ROOT);
  const examples = readExamples(ROOT);
  counts.packages = packages.length;
  counts.tests = countTests(ROOT);
  counts.testFiles = countTestFiles(ROOT);
  counts.statements = spec.entries.length;

  const pages: Page[] = [];
  pages.push(productHome());

  for (const file of readdirSync(join(SITE, 'content')).sort()) {
    if (!file.endsWith('.md')) continue;
    const name = file.replace(/\.md$/, '');
    if (name === 'home') continue;
    const source = readFileSync(join(SITE, 'content', file), 'utf8');
    const front = readFrontMatter(source);

    let slug = `/guide/${name}/`;
    let group: Page['group'] = 'guide';
    if (name === 'docs') {
      slug = '/docs/';
      group = 'guide';
    }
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

  pages.push(...readProductPages());
  pages.push(playgroundPage());
  pages.push(packageIndex(packages));
  pages.push(specPage(spec.entries));
  for (const info of packages) {
    pages.push(packagePage(info, readApiSurface(join(ROOT, 'packages', info.directory, 'src'))));
  }
  pages.push(examplesPage(examples));

  for (const entry of pages) {
    const chrome =
      entry.group === 'product' || entry.slug === '/playground/'
        ? entry
        : withDocsChrome(entry, packages);
    indexPage(chrome);
    writePage(chrome);
  }

  cpSync(join(SITE, 'static'), join(OUT, 'assets'), { recursive: true });
  if (existsSync(join(SITE, 'build', 'js'))) {
    cpSync(join(SITE, 'build', 'js'), join(OUT, 'assets', 'js'), { recursive: true });
  }
  rewriteBareSpecifiers(join(OUT, 'assets'));

  writeFileSync(
    join(OUT, 'assets', 'js', 'examples.js'),
    `export const EXAMPLES = ${JSON.stringify(examples, null, 2)};\n`,
    'utf8',
  );
  writeFileSync(join(OUT, 'assets', 'search-index.json'), JSON.stringify(searchIndex, null, 2), 'utf8');
  writeFileSync(join(OUT, 'llms.txt'), llmsTxt(pages), 'utf8');
  writeFileSync(
    join(OUT, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((entry) => `  <url><loc>${CANONICAL}${entry.slug}</loc></url>`).join('\n')}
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
    layout(
      {
        slug: '/404',
        title: 'Not found — FormScript',
        description: 'Page not found.',
        html: '<h1>Not found</h1><p><a href="/">Home</a> · <a href="/docs/">Docs</a></p>',
        group: 'product',
      },
      CANONICAL,
    ),
    'utf8',
  );

  process.stdout.write(`built ${pages.length} pages into ${OUT}\n`);
}

function rewriteBareSpecifiers(assetsRoot: string): void {
  const files: string[] = [];
  const walk = (directory: string): void => {
    if (!existsSync(directory)) return;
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

main();
