import { FACE_SPRITE, face, faceForSlug } from './site-faces.js';

export type PageGroup = 'product' | 'guide' | 'reference' | 'packages' | 'tutorial';

/** A link to another page of a course. */
export interface PageLink {
  readonly href: string;
  readonly label: string;
}

/** One section of the tutorial, as the sidebar lists it. */
export interface TutorialSection {
  /** The number the section carries, as a string. */
  readonly number: string;
  readonly href: string;
  readonly label: string;
  /** The one line the index page shows for the section. */
  readonly summary: string;
}

export interface Page {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly html: string;
  readonly group: PageGroup;
  /** When set, the docs shell shows this sidebar HTML. */
  readonly sidebar?: string;
  /** Optional on-this-page TOC HTML. */
  readonly toc?: string;
  /** Optional left rail HTML, rendered next to the page body. */
  readonly rail?: string;
  /** The pages either side of this one in a course. */
  readonly previous?: PageLink;
  readonly next?: PageLink;
}

export interface SearchEntry {
  readonly id: string;
  readonly title: string;
  readonly url: string;
  readonly group: string;
  readonly text: string;
}

const DOCS_SIDEBAR: readonly { readonly title: string; readonly items: readonly { readonly href: string; readonly label: string }[] }[] = [
  {
    title: 'Guide',
    items: [
      { href: '/docs/', label: 'Docs home' },
      { href: '/guide/tutorial/', label: 'The tutorial' },
      { href: '/guide/getting-started/', label: 'Getting started' },
      { href: '/guide/language/', label: 'The language' },
      { href: '/guide/shorthand/', label: 'Shorthand forms' },
      { href: '/guide/examples/', label: 'Examples' },
      { href: '/playground/', label: 'Playground' },
    ],
  },
  {
    title: 'Reference',
    items: [
      { href: '/reference/packages/', label: 'The packages' },
      { href: '/reference/specification/', label: 'The specification' },
      { href: '/reference/conformance/', label: 'Conformance' },
      { href: '/reference/runtimes/', label: 'Runtimes' },
      { href: '/reference/renderers/', label: 'Renderers' },
      { href: '/reference/integrations/', label: 'Integrations' },
      { href: '/reference/corpus/', label: 'The corpus' },
      { href: '/reference/corpus/xforms/', label: 'The corpus: XForms' },
    ],
  },
];

const PRODUCT_LINKS: readonly { readonly href: string; readonly label: string }[] = [
  { href: '/one-rule/', label: 'One rule' },
  { href: '/payload/', label: 'Payload' },
  { href: '/money/', label: 'Money' },
  { href: '/stack/', label: 'Stack' },
  { href: '/audit/', label: 'Audit' },
  { href: '/a11y/', label: 'Accessibility' },
  { href: '/i18n/', label: 'Locale' },
  { href: '/offline/', label: 'Offline' },
  { href: '/sandbox/', label: 'Sandbox' },
  { href: '/drafts/', label: 'Drafts' },
  { href: '/compare/', label: 'Compare' },
];

export function docsSidebarHtml(current: string, packageLinks: readonly { readonly href: string; readonly label: string }[] = []): string {
  const groups = [
    ...DOCS_SIDEBAR,
    ...(packageLinks.length > 0
      ? [{ title: 'Packages', items: packageLinks }]
      : []),
  ];

  const body = groups
    .map((group) => {
      const items = group.items
        .map((item) => {
          const active = item.href === current ? ' class="active"' : '';
          return `<li><a href="${item.href}"${active}>${item.label}</a></li>`;
        })
        .join('\n');
      return `<div class="side-group"><p class="side-title">${group.title}</p><ul>${items}</ul></div>`;
    })
    .join('\n');

  return `<aside class="docs-sidebar" aria-label="Documentation">
${body}
</aside>`;
}

/**
 * The sidebar of the tutorial.
 *
 * The tutorial is a course, so its index is the list of the sections in the
 * order they are meant to be read, with the number each section carries.
 */
export function tutorialSidebarHtml(sections: readonly TutorialSection[], current: string): string {
  const items = sections
    .map((section) => {
      const active = section.href === current ? ' class="active"' : '';
      return `<li><a href="${section.href}"${active}><span class="tutorial-num">${escapeHtml(section.number)}</span><span class="tutorial-label">${escapeHtml(section.label)}</span></a></li>`;
    })
    .join('\n');

  return `<aside class="docs-sidebar" aria-label="The tutorial">
<div class="side-group">
<p class="side-title">The tutorial</p>
<ul class="tutorial-list">
${items}
</ul>
</div>
</aside>`;
}

/** The links of the primary navigation, shared by the header bar and the mobile panel. */
function navLinksHtml(current: string): string {
  const link = (href: string, label: string) => {
    const active =
      href === '/'
        ? current === '/'
        : current === href || current.startsWith(href);
    return `<a href="${href}"${active ? ' class="active"' : ''}>${label}</a>`;
  };

  return [
    link('/', 'Product'),
    link('/why/', 'Why'),
    link('/docs/', 'Docs'),
    link('/playground/', 'Playground'),
    link('/compare/', 'Compare'),
    '<a href="https://github.com/bazokhan/formscript" class="nav-source" rel="noopener">GitHub</a>',
  ].join('\n');
}

export function topNavHtml(current: string): string {
  return `<nav class="top-nav" aria-label="Primary">
${navLinksHtml(current)}
<button type="button" class="theme-toggle" id="theme-toggle" aria-label="Switch to dark theme" title="Switch theme">
  <svg class="icon-sun" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/></svg>
  <svg class="icon-moon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 14.2A8.4 8.4 0 0 1 9.8 4a8.4 8.4 0 1 0 10.2 10.2z"/></svg>
</button>
<button type="button" class="search-trigger" id="search-open" aria-haspopup="dialog" aria-controls="search-dialog">
  <svg class="icon-search" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.6"/><path d="M15.8 15.8 20.6 20.6"/></svg>
  <span>Search</span>
  <kbd>Ctrl K</kbd>
</button>
</nav>`;
}

/**
 * The panel the Menu button opens on a narrow screen.
 *
 * It carries the primary navigation and, on a documentation page, the
 * documentation index — the two sidebars the wide layout puts in columns.
 */
function mobilePanelHtml(current: string, sidebar: string): string {
  return `<div class="mobile-panel" id="mobile-panel" hidden>
<nav class="mm-links" aria-label="Primary">
${navLinksHtml(current)}
</nav>
${sidebar ? `<div class="mm-docs">${sidebar}</div>` : ''}
</div>`;
}

export function footerHtml(): string {
  const campaign = PRODUCT_LINKS.map((item) => `<a href="${item.href}">${item.label}</a>`).join('');
  return `<footer class="footer">
<div class="footer-grid">
  <div>
    <p class="footer-brand">FormScript</p>
    <p>The rule is the document. Two runtimes, one specification; level 4 is claimed, and checked.</p>
  </div>
  <div>
    <p class="footer-label">Product</p>
    <a href="/">Home</a>
    <a href="/why/">Why FormScript</a>
    <a href="/compare/">Compare</a>
    <a href="/playground/">Playground</a>
  </div>
  <div>
    <p class="footer-label">Docs</p>
    <a href="/docs/">Start here</a>
    <a href="/guide/tutorial/">The tutorial</a>
    <a href="/guide/examples/">Examples</a>
    <a href="/reference/specification/">Specification 1.0</a>
    <a href="/reference/conformance/">Conformance</a>
    <a href="/reference/runtimes/">Runtimes</a>
    <a href="/reference/renderers/">Renderers</a>
    <a href="/reference/integrations/">Integrations</a>
    <a href="/reference/corpus/">The corpus</a>
  </div>
  <div>
    <p class="footer-label">Source</p>
    <a href="https://github.com/bazokhan/formscript" rel="noopener">formscript on GitHub</a>
    <a href="https://github.com/bazokhan/formscript-kotlin" rel="noopener">formscript-kotlin on GitHub</a>
    <a href="https://github.com/bazokhan/formscript/blob/master/LICENSE" rel="noopener">AGPL-3.0 licence</a>
    <a href="https://github.com/bazokhan/formscript/blob/master/LICENSING.md" rel="noopener">Licensing and corpus attribution</a>
  </div>
  <div>
    <p class="footer-label">Problems</p>
    <div class="footer-pains">${campaign}</div>
  </div>
</div>
<p class="footer-meta">Language specification 1.0.0</p>
</footer>`;
}

export function searchDialogHtml(): string {
  return `<dialog class="search-dialog" id="search-dialog" aria-label="Search the documentation">
<form method="dialog" class="search-form">
  <input type="search" id="search-input" placeholder="Search the guides, the language, the reference…" autocomplete="off" aria-label="Search">
  <button type="submit" class="button ghost" value="cancel">Close</button>
</form>
<div class="search-results" id="search-results" role="listbox" aria-label="Search results"></div>
</dialog>`;
}

/**
 * Resolves the colour theme before the first paint.
 *
 * The choice is the visitor's own: a stored preference wins, otherwise the
 * operating system decides. Running it inline keeps the page from flashing
 * the wrong theme while the stylesheet loads.
 */
/**
 * The analytics script, when the person building the site asks for one.
 *
 * It is off unless both FORMSCRIPT_ANALYTICS_SCRIPT_URL (an https URL) and
 * FORMSCRIPT_ANALYTICS_WEBSITE_ID are set when the site is built, so a copy of
 * this repository never reports to anyone else's analytics.
 */
export function analyticsHtml(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const src = env.FORMSCRIPT_ANALYTICS_SCRIPT_URL ?? '';
  const id = env.FORMSCRIPT_ANALYTICS_WEBSITE_ID ?? '';
  if (!/^https:\/\/[^\s"'<>]+$/.test(src) || !/^[A-Za-z0-9-]{1,64}$/.test(id)) return '';
  return `<script defer src="${src}" data-website-id="${id}"></script>`;
}

function themeBootstrapHtml(): string {
  return `<script>
(function () {
  var theme;
  try {
    var stored = localStorage.getItem('formscript-theme');
    theme =
      stored === 'light' || stored === 'dark'
        ? stored
        : window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
  } catch (error) {
    theme = 'light';
  }
  document.documentElement.setAttribute('data-theme', theme);
})();
</script>`;
}

function jsonLd(canonicalOrigin: string): string {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'FormScript',
    url: canonicalOrigin,
    description: 'A specification-first language for forms that behave the same on every platform.',
    potentialAction: {
      '@type': 'SearchAction',
      target: `${canonicalOrigin}/docs/?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
  return `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
}

/**
 * The links either side of a page of a course.
 *
 * A course is read in order, so the page under the body says what comes next.
 */
function courseNavHtml(page: Page): string {
  if (page.previous === undefined && page.next === undefined) return '';
  const link = (target: PageLink | undefined, className: string, kind: string): string =>
    target === undefined
      ? '<span class="course-nav-empty"></span>'
      : `<a class="course-nav-link ${className}" href="${target.href}" rel="${className === 'prev' ? 'prev' : 'next'}"><span class="course-nav-kind">${kind}</span><span class="course-nav-label">${escapeHtml(target.label)}</span></a>`;
  return `<nav class="course-nav" aria-label="The tutorial">
${link(page.previous, 'prev', 'Previous')}
${link(page.next, 'next', 'Next')}
</nav>`;
}


const DISCLOSURE_MIN_WORDS = 800;
const ALWAYS_OPEN = new Set(['/guide/getting-started/', '/guide/tutorial/', '/guide/examples/', '/playground/']);

/**
 * Long pages put their first sections in view and fold the rest.
 *
 * Every section stays in the page: each `<h2>` and what follows it up to the next `<h2>`
 * becomes a native `<details>` block, so find-in-page, print and screen readers reach it
 * all. Reference pages open only the first section; guide pages open the first two.
 */
export function discloseSections(html: string, slug: string): string {
  if (ALWAYS_OPEN.has(slug)) return html;
  const words = html.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  if (words < DISCLOSURE_MIN_WORDS) return html;
  const parts = html.split(/(?=<h2 id=")/);
  if (parts.length < 3) return html;
  const openCount = slug.startsWith('/reference/') ? 1 : 2;
  const head = parts[0] ?? '';
  const sections = parts.slice(1).map((part, index) => {
    const heading = /^<h2 id="([^"]+)"[\s\S]*?<\/h2>/.exec(part);
    if (heading === null) return part;
    const rest = part.slice(heading[0].length);
    const plainHeading = heading[0].replace(/<a class="anchor"[^>]*>([\s\S]*?)<\/a>/, '$1');
    const open = index < openCount ? ' open' : '';
    return `<details class="fold" id="fold-${heading[1] ?? ''}"${open}><summary>${plainHeading}</summary><div class="fold-body">${rest}</div></details>\n`;
  });
  const controls =
    '<p class="fold-controls"><button type="button" class="fold-all" data-fold="open">Expand all sections</button> <button type="button" class="fold-all" data-fold="close">Collapse all sections</button></p>\n';
  return head + controls + sections.join('');
}

const GROUP_LABEL: Readonly<Record<PageGroup, string>> = {
  product: 'FormScript',
  guide: 'Guide',
  reference: 'Reference',
  packages: 'Packages',
  tutorial: 'Tutorial',
};

export function layout(page: Page, canonicalOrigin: string): string {
  const canonical = `${canonicalOrigin}${page.slug}`;
  const description =
    page.description.length > 0
      ? page.description
      : 'FormScript — a specification-first language for forms that behave the same on every platform.';
  const ogImage = `${canonicalOrigin}/assets/og.png`;
  const isPlayground = page.slug === '/playground/';
  const isExamples = page.slug === '/guide/examples/';
  const isDocs =
    (page.group === 'guide' ||
      page.group === 'reference' ||
      page.group === 'packages' ||
      page.group === 'tutorial') &&
    !isPlayground &&
    !isExamples;
  const shellClass = [
    'shell',
    isDocs ? 'docs-shell' : 'product-shell',
    isPlayground ? 'pg-page' : '',
    isExamples ? 'examples-page' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const sidebar = page.sidebar ?? '';
  const toc =
    page.toc && page.toc.length > 0
      ? `<aside class="docs-toc" aria-label="On this page">${page.toc}</aside>`
      : '';

  const mainInner = isDocs
    ? `<div class="docs-layout">
${sidebar}
<div class="docs-main">
<p class="page-eyebrow">${face(faceForSlug(page.slug), 'face page-face')}<span>${GROUP_LABEL[page.group]}</span></p>
${discloseSections(page.html, page.slug)}
${courseNavHtml(page)}
</div>
${toc}
</div>`
    : page.rail
      ? `<div class="rail-layout">
${page.rail}
<div class="rail-main">
${page.html}
</div>
</div>`
      : page.html;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(page.title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="website">
<meta property="og:title" content="${escapeHtml(page.title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${ogImage}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="FormScript: the rules belong to the form, not to the screen.">
<meta property="og:site_name" content="FormScript">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(page.title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<meta name="twitter:image" content="${ogImage}">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
${themeBootstrapHtml()}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/styles.css">
${jsonLd(canonicalOrigin)}
${analyticsHtml()}
<script type="module" src="/assets/site.js"></script>
</head>
<body class="${shellClass}">
${FACE_SPRITE}
<a class="skip" href="#main">Skip to content</a>
<header class="masthead">
<a class="brand" href="/"><svg class="mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect x="3" y="3" width="58" height="58" fill="none" stroke="var(--brand)" stroke-width="4.5"/><path d="M8 24H56M8 40H56" stroke="var(--brand)" stroke-opacity=".6" stroke-width="3"/><path d="M12 12H30V18H18V29H27V35H18V52H12Z" fill="var(--brand)"/><path d="M34 12H52V18H40V29H52V52H34V46H46V35H34Z" fill="var(--accent)"/></svg> FormScript</a>
${topNavHtml(page.slug)}
<button class="nav-toggle" type="button" aria-label="Toggle the menu" aria-expanded="false" aria-controls="mobile-panel">Menu</button>
${mobilePanelHtml(page.slug, isDocs ? sidebar : '')}
</header>
<main id="main">
${mainInner}
</main>
${footerHtml()}
${searchDialogHtml()}
</body>
</html>
`;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function tocFromHtml(html: string): string {
  const headings = [...html.matchAll(/<h([23]) id="([^"]+)"[^>]*>[\s\S]*?<a class="anchor"[^>]*>([\s\S]*?)<\/a>/g)];
  if (headings.length === 0) return '';
  const items = headings
    .map((match) => {
      const level = match[1] ?? '2';
      const id = match[2] ?? '';
      const text = (match[3] ?? '').replace(/<[^>]+>/g, '').trim();
      return `<li class="toc-h${level}"><a href="#${id}">${text}</a></li>`;
    })
    .join('\n');
  return `<p class="toc-title">On this page</p><ul>${items}</ul>`;
}

/** Kept for scripts that still import the old name. */
export function navHtml(current: string): string {
  return topNavHtml(current);
}
