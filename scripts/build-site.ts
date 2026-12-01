import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { Marked } from 'marked';
import hljs from 'highlight.js';
import { markedHighlight } from 'marked-highlight';
import { readSuite, runSuite } from '@formscript/conformance';
import { ERROR_CODES } from '@formscript/errors';
import { BUILTIN_NAMES } from '@formscript/evaluator';
import { propertiesFor } from '@formscript/property';
import { parseSpec, lintSpec } from '@formscript/spec-lint';
import { Engine } from '@formscript/engine';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { renderFormHtml } from '@formscript/render-html';
import {
  type PackageInfo,
  type SpecEntry,
  type Campaign,
  CAMPAIGNS,
  countTests,
  countTestFiles,
  countCorpusSources,
  countZeroLossForms,
  countConvertedForms,
  readPackages,
  readSpecMap,
  readApiSurface,
  readExamples,
  readFrontMatter,
  countCorpusDocuments,
  readFixturePin,
  readOracleCounts,
  type ApiSymbol,
  type Example,
} from './site-data.js';
import { renderRows, renderTable } from './site-render.js';
import {
  layout,
  type Page,
  type SearchEntry,
  type TutorialSection,
  docsSidebarHtml,
  tutorialSidebarHtml,
  tocFromHtml,
  escapeHtml,
} from './site-layout.js';

const ROOT = process.cwd();
const SITE = join(ROOT, 'site');
const OUT = join(SITE, 'dist');
const CANONICAL = 'https://formscript.trugraph.io';

/** The pages that live under /reference/ rather than /guide/. */
const REFERENCE_SLUGS: Readonly<Record<string, string>> = {
  conformance: '/reference/conformance/',
  integrations: '/reference/integrations/',
  renderers: '/reference/renderers/',
  runtimes: '/reference/runtimes/',
  'server-rendering': '/reference/server-rendering/',
};

const counts = {
  packages: 0,
  tests: 0,
  testFiles: 0,
  statements: 0,
  conformanceRows: 0,
  errorCodes: 0,
  builtins: 0,
  revisionRows: 0,
  properties: 0,
  corpusSources: 0,
  xformsSources: 0,
  corpusZeroLoss: 0,
  xformsZeroLoss: 0,
  corpusConverted: 0,
  xformsConverted: 0,
  corpusDocuments: 0,
  specRevision: 0,
  specSha: '',
  manifestSha: '',
  specErrors: 0,
  specWarnings: 0,
  specNotes: 0,
  oracleDocuments: 0,
  oracleConverted: 0,
  oracleWritten: 0,
  oracleRuns: 0,
  rows: { '18.1': 0, '18.2': 0, '18.3': 0, '18.4': 0, '18.5': 0, '18.7': 0 },
};
const searchIndex: SearchEntry[] = [];
/** The form the server-side renderer wrote, shown on the server-rendering page. */
let serverForm = '';
/** The list of the tutorial's sections, for the index page. */
let tutorialSections = '';
/** The address of the first section, for the index page. */
let tutorialFirstUrl = '';

function fill(text: string): string {
  return text
    .replace(/<!--server-form-->/g, serverForm)
    .replace(/\{\{tutorialSections\}\}/g, tutorialSections)
    .replace(/\{\{tutorialFirstUrl\}\}/g, tutorialFirstUrl)
    .replace(/\{\{packages\}\}/g, String(counts.packages))
    .replace(/\{\{tests\}\}/g, String(counts.tests))
    .replace(/\{\{testFiles\}\}/g, String(counts.testFiles))
    .replace(/\{\{statements\}\}/g, String(counts.statements))
    .replace(/\{\{conformanceRows\}\}/g, String(counts.conformanceRows))
    .replace(/\{\{errorCodes\}\}/g, String(counts.errorCodes))
    .replace(/\{\{builtins\}\}/g, String(counts.builtins))
    .replace(/\{\{revisionRows\}\}/g, String(counts.revisionRows))
    .replace(/\{\{properties\}\}/g, String(counts.properties))
    .replace(/\{\{corpusSources\}\}/g, String(counts.corpusSources))
    .replace(/\{\{xformsSources\}\}/g, String(counts.xformsSources))
    .replace(/\{\{corpusZeroLoss\}\}/g, String(counts.corpusZeroLoss))
    .replace(/\{\{xformsZeroLoss\}\}/g, String(counts.xformsZeroLoss))
    .replace(/\{\{corpusConverted\}\}/g, String(counts.corpusConverted))
    .replace(/\{\{xformsConverted\}\}/g, String(counts.xformsConverted))
    .replace(/\{\{corpusDocuments\}\}/g, String(counts.corpusDocuments))
    .replace(/\{\{specRevision\}\}/g, String(counts.specRevision))
    .replace(/\{\{specSha\}\}/g, counts.specSha)
    .replace(/\{\{manifestSha\}\}/g, counts.manifestSha)
    .replace(/\{\{specErrors\}\}/g, String(counts.specErrors))
    .replace(/\{\{specWarnings\}\}/g, String(counts.specWarnings))
    .replace(/\{\{specNotes\}\}/g, String(counts.specNotes))
    .replace(/\{\{oracleDocuments\}\}/g, String(counts.oracleDocuments))
    .replace(/\{\{oracleConverted\}\}/g, String(counts.oracleConverted))
    .replace(/\{\{oracleWritten\}\}/g, String(counts.oracleWritten))
    .replace(/\{\{oracleRuns\}\}/g, String(counts.oracleRuns))
    .replace(/\{\{rows(18\.\d)\}\}/g, (_match, section: string) => String(counts.rows[section as keyof typeof counts.rows]));
}

hljs.registerLanguage('forms', () => ({
  name: 'FormScript',
  aliases: ['formscript', 'forms-fragment', 'forms-invalid'],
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
  return `<div class="code-block"><div class="code-toolbar"><span class="code-lang">${escapeHtml(language)}</span><button type="button" class="copy-code" data-copy>Copy</button></div><pre tabindex="0"><code class="hljs language-${escapeHtml(language)}">${highlighted}</code></pre></div>`;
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

/** Markdown for a fragment that sits inside another element. */
function renderInline(markdown: string): string {
  return marked.parseInline(markdown, { async: false }) as string;
}

function wrapTables(html: string): string {
  return html.replace(
    /<table(\s[^>]*)?>([\s\S]*?)<\/table>/g,
    '<div class="table-scroll" tabindex="0"><table$1>$2</table></div>',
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

  const markdown = `# The packages

The reference implementation is {{packages}} packages, one concern each. The dependency
direction is strictly downward, so every package can be read on its own.

Each page carries the package's own documentation, the specification sections it
implements, its dependencies, and its complete public API.

${sections}
${orphanHtml}
`;
  return {
    slug: '/reference/packages/',
    title: 'The packages — FormScript reference',
    description: fill(
      'The {{packages}} packages of the FormScript reference implementation, with the specification sections each one implements.',
    ),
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
${render(item.body)}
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

function campaignFor(slug: string): Campaign {
  const found = CAMPAIGNS.find((campaign) => campaign.slug === slug);
  if (found) return found;
  return {
    slug,
    href: `/${slug}/`,
    title: slug,
    kicker: 'FormScript',
    text: '',
    accent: '#4f46e5',
    claims: [],
  };
}

function examplesPage(examples: readonly Example[]): Page {
  const blocks = examples
    .map((example, index) => {
      searchIndex.push({
        id: `example:${example.id}`,
        title: example.title,
        url: `/guide/examples/#${example.id}`,
        group: 'examples',
        text: example.description,
      });
      const highlighted = highlightForms(example.source);
      const tags =
        example.tags.length > 0
          ? `<p class="studio-tags">${example.tags
              .map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`)
              .join('')}</p>`
          : '';
      const searchText = `${example.title} ${example.description} ${example.tags.join(' ')}`.toLowerCase();
      return `<article class="studio" id="${example.id}" data-example="${example.id}" data-search="${escapeHtml(searchText)}">
<header class="studio-head">
  <span class="studio-num" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
  <div class="studio-copy">
    <h2><a class="anchor" href="#${example.id}">${escapeHtml(example.title)}</a></h2>
    <p>${escapeHtml(example.description)}</p>
    ${tags}
    <p><a class="button small ghost" href="/playground/#${example.id}">Edit in playground</a></p>
  </div>
</header>
<div class="studio-stage">
  <div class="studio-source">${codeBlock(highlighted, 'forms')}</div>
  <div class="studio-form">
    <div class="pane">
      <h3>Live form</h3>
      <div class="body example-form" data-source-id="${example.id}"></div>
    </div>
  </div>
</div>
</article>`;
    })
    .join('\n');

  const railItems = examples
    .map(
      (example, index) => `<li data-search="${escapeHtml(
        `${example.title} ${example.description} ${example.tags.join(' ')}`.toLowerCase(),
      )}"><a href="#${example.id}">
<span class="rail-num">${String(index + 1).padStart(2, '0')}</span>
<span class="rail-label">${escapeHtml(example.title)}</span>
${
  example.tags.length > 0
    ? `<span class="rail-tags">${example.tags
        .map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`)
        .join('')}</span>`
    : ''
}
</a></li>`,
    )
    .join('\n');

  const rail = `<aside class="rail" aria-label="Examples">
<div class="rail-head">
  <p class="rail-title">All examples</p>
  <div class="rail-filter">
    <label class="sr-only" for="example-filter">Filter examples</label>
    <input type="search" id="example-filter" placeholder="Filter by name or tag…" autocomplete="off">
  </div>
  <p class="rail-count" id="example-count">${examples.length} examples</p>
</div>
<ul class="rail-list">
${railItems}
</ul>
<p class="rail-empty" id="example-empty" hidden>No example matches that.</p>
</aside>`;

  const html = `<header class="ex-head">
<h1>Examples</h1>
<p class="lede">Seven complete documents, each one running here in the browser, in the playground, and in the
conformance suite. Filter the list, or jump straight to one.</p>
</header>
<div class="studio-list">
${blocks}
</div>
<script type="module" src="/assets/examples-live.js"></script>`;

  return {
    slug: '/guide/examples/',
    title: 'Examples — FormScript documents you can run in the browser',
    description:
      'Seven complete FormScript documents you can run in the browser: the loan application, repeats, choices, every constraint kind, i18n and exact decimal arithmetic.',
    html,
    group: 'guide',
    rail,
  };
}

function playgroundPage(): Page {
  const body = `<div class="pg-app" id="playground">
  <h1 class="sr-only">The FormScript playground</h1>
  <header class="pg-bar">
    <label class="pg-pick">
      <span>Example</span>
      <select id="example" aria-label="Load an example"></select>
    </label>
    <div class="pg-bar-actions">
      <button class="button" type="button" id="run">Run</button>
      <button class="button ghost" type="button" id="reset">Reset</button>
      <label class="pg-live-toggle"><input type="checkbox" id="live-toggle" checked> Live</label>
    </div>
    <p class="pg-bar-note">Lexer, parser, analyser, engine — the same binary the suite runs.</p>
  </header>
  <div class="pg-work">
    <section class="pg-col pg-source">
      <div class="pg-col-head">Source</div>
      <div id="editor" class="cm-host" aria-label="FormScript source"></div>
      <textarea id="source" class="sr-only" spellcheck="false" aria-hidden="true" tabindex="-1"></textarea>
      <details class="assignments-panel">
        <summary>Seed assignments</summary>
        <p class="muted">One per line: <code>name=Ada</code>. The engine applies §5.16 coercions.</p>
        <textarea id="assignments" spellcheck="false" aria-label="Assignments">applicant.first_name=Ada
applicant.annual_income=25000</textarea>
      </details>
    </section>
    <section class="pg-col pg-live">
      <div class="pane">
        <h2>Live form</h2>
        <div class="body" id="live-form"></div>
      </div>
    </section>
    <section class="pg-col pg-results">
      <div class="pane">
        <h2>Document</h2>
        <div class="body" id="diagnostics"></div>
      </div>
      <div class="pane">
        <h2>Validation</h2>
        <div class="body" id="validation"><p class="muted">No validation messages yet.</p></div>
      </div>
      <div class="pane pane-grow">
        <h2>Output</h2>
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

/**
 * The form the server-side renderer writes, shown on the server-rendering page.
 *
 * The build runs on the server, so the markup on that page is the markup a
 * server produces: no browser took part in writing it.
 */
function renderServerForm(): string {
  const source = readFileSync(join(SITE, 'examples', 'loan-application.forms'), 'utf8');
  const lexed = tokenize(source, { file: 'loan-application.forms' });
  const parsed = parse(lexed.tokens, { file: 'loan-application.forms' });
  if (parsed.document === null) throw new Error('the loan application did not parse');
  const engine = new Engine(parsed.document);
  const html = renderFormHtml({
    document: parsed.document,
    engine,
    method: 'get',
    submitLabel: 'Put the answers in the address bar',
    summaryTitle: 'The form still needs attention',
  });
  return `<div class="fs-demo">${html}</div>`;
}

function productHome(): Page {
  const heroSource = highlightForms(
    readFileSync(join(SITE, 'examples', 'loan-application.forms'), 'utf8')
      .split(/\r?\n/)
      .filter((line) => !line.trimStart().startsWith('//'))
      .slice(0, 24)
      .join('\n'),
  );

  const painCards = CAMPAIGNS.slice(0, 6)
    .map(
      (campaign) => `<a class="pain-card" href="${campaign.href}" style="--pain: ${campaign.accent}">
<span class="pain-kicker">${escapeHtml(campaign.kicker)}</span>
<span class="pain-title">${escapeHtml(campaign.title)}</span>
<p class="pain-text">${escapeHtml(campaign.text)}</p>
<span class="pain-cta">Read the page</span>
</a>`,
    )
    .join('\n');

  const html = `<section class="band band-hero">
<div class="wrap">
<div class="hero-grid">
<div class="hero-copy">
<p class="hero-kicker">Specification 1.0 · for regulated forms</p>
<h1>The rules belong to the form, not to the screen.</h1>
<p class="lede">A regulated form has one data model and several presentations: web, phone, API, PDF, email.
In practice they drift. FormScript puts the rule in one document, so every conforming runtime returns
the same values, the same validity, the same error codes and the same output.</p>
<div class="cta">
  <a class="button" href="/playground/">Open the playground</a>
  <a class="button ghost" href="/docs/">Read the docs</a>
</div>
</div>
<div class="hero-panel">
<div class="hero-panel-head">
<span class="hero-dots"><span></span><span></span><span></span></span>
<p class="hero-panel-title">loan_application.forms</p>
</div>
<div class="code-block">
<pre tabindex="0"><code class="hljs language-forms">${heroSource}</code></pre>
</div>
<div class="hero-panel-foot">
<span><b>One file</b></span>
<span><b>Reviewed</b> like code</span>
<span><b>Runs</b> on every platform</span>
</div>
</div>
</div>
</div>
</section>

<section class="band band-facts band-facts-top">
<div class="wrap">
<div class="facts-row">
  <div><strong>One rule</strong><span>not four copies of it</span></div>
  <div><strong>Same answer</strong><span>on web, mobile and API</span></div>
  <div><strong>Auditable</strong><span>the rule is readable text</span></div>
  <div><strong>Exact money</strong><span>decimal, never floating point</span></div>
  <div><strong>Accessible</strong><span>checked by construction</span></div>
</div>
<p class="facts-sentence">Every claim on this page is checked by a command you can run — see the
<a href="/reference/corpus/">corpus</a> and the <a href="/reference/conformance/">conformance report</a>.</p>
</div>
</section>

<section class="band band-proof" id="proof">
<div class="wrap wrap-wide">
<h2>One document. Watch the guarantor leave.</h2>
<p class="band-lead">Change the income. The live form, the output JSON, and a second evaluation of the same engine move together.</p>
<div class="proof-grid" id="home-proof">
  <div class="pane pane-dark"><h3>Document</h3><div class="body"><pre class="proof-source" id="proof-source" tabindex="0"></pre></div></div>
  <div class="pane pane-paper"><h3>Live form</h3><div class="body" id="proof-form"></div></div>
  <div class="pane pane-out"><h3>Output</h3><div class="body" id="proof-output"></div></div>
</div>
<p class="band-foot">Second execution: the same TypeScript engine. The independent runtime is the Kotlin one — level 4 is claimed.</p>
</div>
</section>

<section class="band band-split">
<div class="wrap">
<h2>What FormScript gives the team</h2>
<p class="band-lede">Three things stop being duplicated the moment the rule lives in the document.</p>
<div class="feature-grid">
<article class="feature-card">
<span class="feature-icon" aria-hidden="true">§</span>
<h3>The rule is the document</h3>
<p>Validation, applicability, derived values, locale and accessibility live in one file that diffs in review and can be read by legal.</p>
<span class="feature-meta">Spec-7 → Spec-13</span>
</article>
<article class="feature-card">
<span class="feature-icon" aria-hidden="true">⇄</span>
<h3>Two runtimes, one answer</h3>
<p>The browser and the server evaluate the same document. Same values, same validity, same error codes — so a disagreement is a bug, not a design.</p>
<span class="feature-meta">Spec-15.1</span>
</article>
<article class="feature-card">
<span class="feature-icon" aria-hidden="true">⚑</span>
<h3>Errors that mean something</h3>
<p>Stable diagnostic codes, a fixed catalogue, typed values with honest absence, and decimal arithmetic that does not drift by a cent.</p>
<span class="feature-meta">Spec-10 · Spec-14</span>
</article>
</div>
</div>
</section>

<section class="band band-split band-steps">
<div class="wrap">
<details class="home-fold">
<summary><h2>How it fits in</h2></summary>
<p class="band-lede">Three steps from a blank repository to a form two runtimes agree on.</p>
<div class="steps">
<article class="step">
<h3>Write the document</h3>
<p>A form, its fields, its types, its rules and its output block. Plain text, reviewed like code.</p>
</article>
<article class="step">
<h3>Render it anywhere</h3>
<p>The document emits render intents; a renderer turns them into controls. The same intents drive web, phone and PDF.</p>
</article>
<article class="step">
<h3>Prove it</h3>
<p>The conformance suite runs the document against every normative statement and reports the level it reaches.</p>
</article>
</div>
</details>
</div>
</section>

<section class="band band-pains" id="problems">
<div class="wrap">
<h2>Start from a problem you already have</h2>
<p class="band-lead">Every page below starts with a failure you already know, then shows the promise and the boundary.</p>
<div class="pain-grid">
${painCards}
</div>
<div class="cta">
  <a class="button ghost" href="/why/">All eleven problems</a>
</div>
</div>
</section>

<section class="band">
<div class="wrap">
<div class="cta-band">
<h2>Run the real engine in your browser</h2>
<p>The playground is the same lexer, parser, analyser and engine the conformance suite runs — with a live form beside it.</p>
<div class="cta">
  <a class="button" href="/playground/">Open the playground</a>
  <a class="button ghost" href="/docs/">Start the guide</a>
</div>
</div>
</div>
</section>
<script type="module" src="/assets/home-proof.js"></script>`;

  return {
    slug: '/',
    title: 'FormScript — one language for forms on every platform',
    description:
      'Write the rule once, not twice. FormScript returns the same values, validity, error codes and output on every conforming runtime — web, API, phone and PDF.',
    html: fill(html),
    group: 'product',
  };
}

interface MarketingCopy {
  readonly title: string;
  readonly lede: string;
  readonly body: string;
}

/**
 * Splits a campaign page into its headline, its standfirst and its body.
 *
 * The first paragraph is the pain the page is about, so it belongs in the
 * hero rather than in the body that follows it.
 */
function splitMarketingCopy(markdown: string): MarketingCopy {
  const lines = markdown.split(/\r?\n/);
  let index = 0;
  let title = '';

  while (index < lines.length) {
    const line = (lines[index] ?? '').trim();
    if (line.length === 0) {
      index += 1;
      continue;
    }
    const heading = /^#\s+(.+)$/.exec(line);
    if (heading) {
      title = (heading[1] ?? '').trim();
      index += 1;
    }
    break;
  }

  const paragraph: string[] = [];
  for (; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (line.trim().length === 0) {
      if (paragraph.length > 0) break;
      continue;
    }
    if (line.startsWith('#') || line.startsWith('```') || line.startsWith('<')) break;
    paragraph.push(line.trim());
  }

  return {
    title,
    lede: paragraph.join(' ').trim(),
    body: lines.slice(index).join('\n'),
  };
}

/** Pulls the promise and the boundary out of the prose so they can be styled. */
function stylePromises(html: string): string {
  return html
    .replace(
      /<p>\s*<strong>Promise\.<\/strong>([\s\S]*?)<\/p>/g,
      '<div class="mk-promise"><p><strong>Promise.</strong>$1</p></div>',
    )
    .replace(
      /<p>\s*<strong>Today\.<\/strong>([\s\S]*?)<\/p>/g,
      '<div class="mk-promise mk-today"><p><strong>Today.</strong>$1</p></div>',
    );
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
    const campaign = campaignFor(name);
    const copy = splitMarketingCopy(front.body);
    const title = copy.title.length > 0 ? copy.title : campaign.title;
    const lede = front.lede ?? (copy.lede.length > 0 ? copy.lede : campaign.text);
    const body = stylePromises(render(copy.body));

    const next = CAMPAIGNS.filter((entry) => entry.slug !== name)
      .slice(0, 3)
      .map(
        (entry) => `<a href="${entry.href}" style="--pain: ${entry.accent}">
<span class="next-label">${escapeHtml(entry.kicker)}</span>
<span class="next-title">${escapeHtml(entry.title)}</span>
</a>`,
      )
      .join('\n');

    const html = `<div class="mk-page" style="--page-accent: ${campaign.accent}">
<section class="mk-hero">
<div class="wrap">
<div class="hero-grid">
<div class="hero-copy">
<p class="mk-kicker">${escapeHtml(front.kicker ?? campaign.kicker)}</p>
<h1>${escapeHtml(title)}</h1>
<p class="mk-lede">${renderInline(lede)}</p>
<div class="cta">
  <a class="button" href="/playground/">Run it in the playground</a>
  <a class="button ghost" href="/docs/">Read the docs</a>
</div>
</div>
${
  campaign.claims.length > 0
    ? `<div class="hero-panel">
<div class="hero-panel-head">
<span class="hero-dots"><span></span><span></span><span></span></span>
<p class="hero-panel-title">what this buys you</p>
</div>
<ul class="claim-list">
${campaign.claims
  .map(
    (claim) => `<li><span class="claim-tick" aria-hidden="true">✓</span><span>${escapeHtml(claim)}</span></li>`,
  )
  .join('\n')}
</ul>
<div class="hero-panel-foot">
<span>Language specification <b>1.0</b></span>
</div>
</div>`
    : ''
}
</div>
</div>
</section>
<article class="mk-body">
${body}
</article>
<div class="wrap">
<div class="mk-next">
${next}
</div>
</div>
</div>`;

    pages.push({
      slug: campaign.href,
      title: front.title ?? `${title} — FormScript`,
      description: fill(front.description ?? ''),
      html,
      group: 'product',
    });
  }
  return pages;
}

/** The index of the campaign pages — the way into them. */
function painsIndex(): Page {
  const cards = CAMPAIGNS.map(
    (campaign) => `<a class="pain-card" href="${campaign.href}" style="--pain: ${campaign.accent}">
<span class="pain-kicker">${escapeHtml(campaign.kicker)}</span>
<span class="pain-title">${escapeHtml(campaign.title)}</span>
<p class="pain-text">${escapeHtml(campaign.text)}</p>
<span class="pain-cta">Read the page</span>
</a>`,
  ).join('\n');

  const html = `<section class="band band-hero">
<div class="wrap">
<div class="hero-grid">
<div class="hero-copy">
<p class="hero-kicker">Start from a problem you already have</p>
<h1>Pick the failure you already have.</h1>
<p class="lede">FormScript is not a product category. It is a claim that the rule of a regulated form belongs in the
document, and that every runtime should be able to read it. Each page below starts from one failure that
teams actually have.</p>
<div class="cta">
  <a class="button" href="/playground/">Try it in the playground</a>
  <a class="button ghost" href="/compare/">See the honest comparison</a>
</div>
</div>
<div class="hero-panel">
<div class="hero-panel-head">
<span class="hero-dots"><span></span><span></span><span></span></span>
<p class="hero-panel-title">the claim</p>
</div>
<p class="claim-statement">The rule is the document, and two runtimes must agree.</p>
<ul class="claim-list">
<li><span class="claim-tick" aria-hidden="true">✓</span><span>Same <b>values</b></span></li>
<li><span class="claim-tick" aria-hidden="true">✓</span><span>Same <b>validity</b></span></li>
<li><span class="claim-tick" aria-hidden="true">✓</span><span>Same <b>error codes</b></span></li>
<li><span class="claim-tick" aria-hidden="true">✓</span><span>Same <b>output</b></span></li>
</ul>
<div class="hero-panel-foot">
<span>Language specification <b>1.0</b></span>
</div>
</div>
</div>
</div>
</section>

<section class="band">
<div class="wrap">
<div class="pain-grid">
${cards}
</div>
</div>
</section>`;

  return {
    slug: '/why/',
    title: 'Start from a problem you already have — FormScript for regulated form rules',
    description:
      'Eleven failures FormScript is built against: duplicated rules, ambiguous payloads, drifting money, an unmaintainable stack, and forms nobody can audit.',
    html,
    group: 'product',
  };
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

/** The rows of the specification's revision history. */
function countRevisionRows(specPath: string): number {
  const lines = readFileSync(specPath, 'utf8').split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith('## Revision history'));
  if (start < 0) return 0;
  let rows = 0;
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (line.startsWith('## ')) break;
    if (/^\|\s*\d+\s*\|/.test(line)) rows += 1;
  }
  return rows;
}

/**
 * The corpus page — the generated report, published as it stands.
 *
 * The report is written by `npm run corpus:report`, which re-reads every
 * converted document and runs it through the lexer, the parser, the analyser
 * and the engine before writing a word of it. The page renders that file, so
 * the site cannot drift from the measurement.
 */
function corpusPage(): Page {
  const path = join(ROOT, 'corpus', 'reports', 'corpus-report.md');
  if (!existsSync(path)) {
    throw new Error('the corpus report is missing; run `npm run corpus:report`');
  }
  const markdown = readFileSync(path, 'utf8');
  return {
    slug: '/reference/corpus/',
    title: 'The corpus — FormScript reference',
    description:
      'Real questionnaires published by health organisations, converted to FormScript and checked: the rejects, the gaps, and the answers a clinician really gave.',
    html: render(markdown),
    group: 'reference',
  };
}

/**
 * The second corpus page — XForms, the generality probe.
 *
 * The first corpus asked what FormScript cannot say about FHIR. This one
 * asks the same question of a different source language, and says plainly
 * that it is a probe rather than a census.
 */
function xformsCorpusPage(): Page {
  const path = join(ROOT, 'corpus', 'reports', 'xforms-report.md');
  if (!existsSync(path)) {
    throw new Error('the XForms corpus report is missing; run `npm run corpus:xreport`');
  }
  const markdown = readFileSync(path, 'utf8');
  return {
    slug: '/reference/corpus/xforms/',
    title: 'The second corpus: XForms — FormScript reference',
    description:
      'Real XForms from Enketo, Dimagi Vellum and ODK, converted to FormScript and checked: the rejects, the gaps, and where a language built for FHIR stops.',
    html: render(markdown),
    group: 'reference',
  };
}

/** One section of the tutorial, as the content directory holds it. */
interface TutorialSectionFile {
  readonly number: string;
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly description: string;
  readonly html: string;
}

/**
 * The tutorial: a course of numbered sections, read in order.
 *
 * The files are named `01-what-is-formscript.md`, so the order of the course is
 * in the directory and the number of each section is in its name.
 */
function readTutorialSections(): readonly TutorialSectionFile[] {
  const directory = join(SITE, 'content', 'tutorial');
  if (!existsSync(directory)) return [];
  const found: TutorialSectionFile[] = [];
  for (const file of readdirSync(directory).sort()) {
    if (!file.endsWith('.md') || file === 'index.md') continue;
    const number = String(Number.parseInt(file.slice(0, 2), 10));
    const name = file.replace(/^\d\d-/, '').replace(/\.md$/, '');
    const front = readFrontMatter(readFileSync(join(directory, file), 'utf8'));
    found.push({
      number,
      slug: `/guide/tutorial/${name}/`,
      title: front.title ?? name,
      summary: front.summary ?? front.description ?? '',
      description: front.description ?? '',
      html: fill(render(front.body)),
    });
  }
  return found;
}

/** The pages of the tutorial: the index, and every section in order. */
function tutorialPages(): readonly Page[] {
  const sections = readTutorialSections();
  if (sections.length === 0) return [];

  const list: TutorialSection[] = sections.map((section) => ({
    number: section.number,
    href: section.slug,
    label: section.title,
    summary: section.summary,
  }));

  tutorialSections = `<ul class="tutorial-index">
${list
  .map(
    (section) =>
      `<li><a href="${section.href}"><span class="tutorial-num">${section.number}</span><span class="tutorial-index-body"><span class="tutorial-label">${escapeHtml(section.label)}</span><span class="tutorial-summary">${escapeHtml(section.summary)}</span></span></a></li>`,
  )
  .join('\n')}
</ul>`;

  const pages: Page[] = [];
  const indexSource = readFileSync(join(SITE, 'content', 'tutorial', 'index.md'), 'utf8');
  const indexFront = readFrontMatter(indexSource);
  const first = sections[0];
  tutorialFirstUrl = first?.slug ?? '';
  pages.push({
    slug: '/guide/tutorial/',
    title: indexFront.title ?? 'The FormScript tutorial',
    description: indexFront.description ?? '',
    html: fill(render(indexFront.body)),
    group: 'tutorial',
    sidebar: tutorialSidebarHtml(list, '/guide/tutorial/'),
    next: first === undefined ? undefined : { href: first.slug, label: first.title },
  });

  sections.forEach((section, index) => {
    const previous = index > 0 ? sections[index - 1] : undefined;
    const next = index + 1 < sections.length ? sections[index + 1] : undefined;
    pages.push({
      slug: section.slug,
      title: `${section.number}. ${section.title}`,
      description: section.description,
      html: section.html,
      group: 'tutorial',
      sidebar: tutorialSidebarHtml(list, section.slug),
      toc: tocFromHtml(section.html),
      previous: previous === undefined ? undefined : { href: previous.slug, label: previous.title },
      next: next === undefined ? undefined : { href: next.slug, label: next.title },
    });
  });

  return pages;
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
  const suite = readSuite(join(ROOT, 'FormScript-Language-Specification.md'));
  // The §18.7 rows name directories of documents, and they live beside the
  // specification they belong to.
  const report = runSuite(suite, { fixtures: join(ROOT, 'fixtures', 'includes') });
  if (report.failures.length > 0) {
    const first = report.failures[0];
    if (first) {
      throw new Error(
        `the conformance suite has ${report.failures.length} failing row(s); the first is ${first.section} ` +
          `"${first.case}": expected ${first.expected}, got ${first.actual}`,
      );
    }
    throw new Error(`the conformance suite has ${report.failures.length} failing row(s)`);
  }
  counts.conformanceRows = report.passed;
  for (const section of ['18.1', '18.2', '18.3', '18.4', '18.5', '18.7'] as const) {
    counts.rows[section] = report.totals[section]?.passed ?? 0;
  }
  counts.errorCodes = ERROR_CODES.length;
  counts.builtins = BUILTIN_NAMES.length;
  counts.revisionRows = countRevisionRows(join(ROOT, 'FormScript-Language-Specification.md'));
  counts.properties = propertiesFor(join(ROOT, 'FormScript-Language-Specification.md')).length;
  counts.corpusSources = countCorpusSources(ROOT, 'fhir');
  counts.xformsSources = countCorpusSources(ROOT, 'xforms');
  counts.corpusZeroLoss = countZeroLossForms(ROOT, 'fhir');
  counts.xformsZeroLoss = countZeroLossForms(ROOT, 'xforms');
  counts.corpusConverted = countConvertedForms(ROOT, 'fhir');
  counts.xformsConverted = countConvertedForms(ROOT, 'xforms');
  counts.corpusDocuments = countCorpusDocuments(ROOT);
  const pin = readFixturePin(ROOT);
  counts.specRevision = pin.specRevision;
  counts.specSha = pin.specSha256;
  counts.manifestSha = pin.manifestSha256;
  const lint = lintSpec(
    parseSpec(
      readFileSync(join(ROOT, 'FormScript-Language-Specification.md'), 'utf8'),
      join(ROOT, 'FormScript-Language-Specification.md'),
    ),
  );
  counts.specErrors = lint.errorCount;
  counts.specWarnings = lint.warningCount;
  counts.specNotes = lint.infoCount;
  const oracle = readOracleCounts(ROOT);
  counts.oracleDocuments = oracle.documents;
  counts.oracleConverted = oracle.converted;
  counts.oracleWritten = oracle.written;
  counts.oracleRuns = oracle.runs;
  serverForm = renderServerForm();

  const pages: Page[] = [];
  pages.push(productHome());
  pages.push(painsIndex());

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
    const reference = REFERENCE_SLUGS[name];
    if (reference !== undefined) {
      slug = reference;
      group = 'reference';
    }

    pages.push({
      slug,
      title: front.title ?? name,
      description: fill(front.description ?? ''),
      html: fill(render(front.body)),
      group,
    });
  }

  pages.push(...readProductPages());
  pages.push(...tutorialPages());
  pages.push(playgroundPage());
  pages.push(packageIndex(packages));
  pages.push(specPage(spec.entries));
  pages.push(corpusPage());
  pages.push(xformsCorpusPage());
  for (const info of packages) {
    pages.push(packagePage(info, readApiSurface(join(ROOT, 'packages', info.directory, 'src'))));
  }
  pages.push(examplesPage(examples));

  for (const entry of pages) {
    const chrome =
      entry.group === 'product' || entry.slug === '/playground/'
        ? entry
        : entry.sidebar !== undefined
          ? { ...entry, toc: entry.toc ?? tocFromHtml(entry.html) }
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
