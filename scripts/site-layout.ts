export interface Page {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly html: string;
  readonly group: 'guide' | 'reference' | 'packages';
}

interface NavItem {
  readonly href: string;
  readonly label: string;
}

const NAV: readonly { readonly group: string; readonly items: readonly NavItem[] }[] = [
  {
    group: 'Guide',
    items: [
      { href: '/', label: 'Home' },
      { href: '/guide/getting-started/', label: 'Getting started' },
      { href: '/guide/language/', label: 'The language' },
      { href: '/guide/examples/', label: 'Examples' },
      { href: '/playground/', label: 'Playground' },
    ],
  },
  {
    group: 'Reference',
    items: [
      { href: '/reference/packages/', label: 'The packages' },
      { href: '/reference/specification/', label: 'The specification' },
      { href: '/reference/conformance/', label: 'Conformance' },
    ],
  },
];

export function navHtml(current: string): string {
  const groups = NAV.map((group) => {
    const items = group.items
      .map((item) => {
        const active = item.href === current ? ' class="active"' : '';
        return `<li><a href="${item.href}"${active}>${item.label}</a></li>`;
      })
      .join('\n');
    return `<div class="nav-group"><p class="nav-title">${group.group}</p><ul>${items}</ul></div>`;
  }).join('\n');

  return `<button class="nav-toggle" type="button" aria-label="Toggle navigation" aria-expanded="false" aria-controls="site-nav">Menu</button>
<nav class="nav" id="site-nav" aria-label="Main">
${groups}
</nav>`;
}

export function footerHtml(): string {
  return `<footer class="footer">
<p><strong>FormScript 2.0</strong> — a specification-first language for building forms.
The reference implementation, the specification and the conformance suite are one repository.</p>
<p class="muted">Built from <a href="/reference/specification/">FormScript Language Specification v2.0.0 (Draft r7)</a>.
Conformance level 3 of §15.1.</p>
</footer>`;
}

export function layout(page: Page, canonicalOrigin: string): string {
  const canonical = `${canonicalOrigin}${page.slug}`;
  const description =
    page.description.length > 0
      ? page.description
      : 'FormScript 2.0 — a specification-first language for building forms.';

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
<meta property="og:site_name" content="FormScript">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/styles.css">
<script type="module" src="/assets/site.js"></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="masthead">
<a class="brand" href="/"><span class="mark">FS</span> FormScript <span class="version">2.0</span></a>
${navHtml(page.slug)}
</header>
<main id="main">
${page.html}
</main>
${footerHtml()}
</body>
</html>
`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
