export type PageGroup = 'product' | 'guide' | 'reference' | 'packages';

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
      { href: '/guide/getting-started/', label: 'Getting started' },
      { href: '/guide/language/', label: 'The language' },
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

export function topNavHtml(current: string): string {
  const link = (href: string, label: string) => {
    const active =
      href === '/'
        ? current === '/'
        : current === href || current.startsWith(href);
    return `<a href="${href}"${active ? ' class="active"' : ''}>${label}</a>`;
  };

  return `<nav class="top-nav" aria-label="Primary">
${link('/', 'Product')}
${link('/docs/', 'Docs')}
${link('/playground/', 'Playground')}
${link('/compare/', 'Compare')}
<button type="button" class="search-trigger" id="search-open" aria-haspopup="dialog" aria-controls="search-dialog">
  <span>Search</span>
  <kbd>Ctrl K</kbd>
</button>
</nav>`;
}

export function footerHtml(): string {
  const campaign = PRODUCT_LINKS.map((item) => `<a href="${item.href}">${item.label}</a>`).join('');
  return `<footer class="footer">
<div class="footer-grid">
  <div>
    <p class="footer-brand">FormScript</p>
    <p>The rule is the document. One runtime today; a second is not claimed.</p>
  </div>
  <div>
    <p class="footer-label">Product</p>
    <a href="/">Home</a>
    <a href="/compare/">Compare</a>
    <a href="/playground/">Playground</a>
  </div>
  <div>
    <p class="footer-label">Docs</p>
    <a href="/docs/">Start here</a>
    <a href="/guide/examples/">Examples</a>
    <a href="/reference/specification/">Specification 1.0</a>
    <a href="/reference/conformance/">Conformance</a>
  </div>
  <div>
    <p class="footer-label">Pains</p>
    <div class="footer-pains">${campaign}</div>
  </div>
</div>
<p class="footer-meta">Language specification 1.0.0 · level 3 of §15.1</p>
</footer>`;
}

export function searchDialogHtml(): string {
  return `<dialog class="search-dialog" id="search-dialog" aria-label="Search the documentation">
<form method="dialog" class="search-form">
  <input type="search" id="search-input" placeholder="Search guides, packages, symbols, Spec-…" autocomplete="off" aria-label="Search">
  <button type="submit" class="button ghost" value="cancel">Close</button>
</form>
<div class="search-results" id="search-results" role="listbox" aria-label="Search results"></div>
</dialog>`;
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

export function layout(page: Page, canonicalOrigin: string): string {
  const canonical = `${canonicalOrigin}${page.slug}`;
  const description =
    page.description.length > 0
      ? page.description
      : 'FormScript — a specification-first language for forms that behave the same on every platform.';
  const ogImage = `${canonicalOrigin}/assets/og.svg`;
  const isPlayground = page.slug === '/playground/';
  const isExamples = page.slug === '/guide/examples/';
  const isDocs =
    (page.group === 'guide' || page.group === 'reference' || page.group === 'packages') &&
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
${page.html}
</div>
${toc}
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
<meta property="og:site_name" content="FormScript">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(page.title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<meta name="twitter:image" content="${ogImage}">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Literata:ital,opsz,wght@0,7..72,500;0,7..72,650;1,7..72,500&family=Source+Sans+3:ital,wght@0,400;0,600;0,700;1,400&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/styles.css">
${jsonLd(canonicalOrigin)}
<script defer src="https://analytics.trugraph.io/script.js" data-website-id="247dd907-fc31-44d0-81ff-af00c3dcc7ec"></script>
<script type="module" src="/assets/site.js"></script>
</head>
<body class="${shellClass}">
<a class="skip" href="#main">Skip to content</a>
<header class="masthead">
<a class="brand" href="/"><span class="mark">FS</span> FormScript</a>
${topNavHtml(page.slug)}
<button class="nav-toggle" type="button" aria-label="Toggle documentation menu" aria-expanded="false" aria-controls="docs-sidebar">Menu</button>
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
      return `<li class="toc-h${level}"><a href="#${id}">${escapeHtml(text)}</a></li>`;
    })
    .join('\n');
  return `<p class="toc-title">On this page</p><ul>${items}</ul>`;
}

/** Kept for scripts that still import the old name. */
export function navHtml(current: string): string {
  return topNavHtml(current);
}
