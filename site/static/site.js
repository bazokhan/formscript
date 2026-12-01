const toggle = document.querySelector('.nav-toggle');
const panel = document.getElementById('mobile-panel');

/* ---------- the colour theme ---------- */

const themeToggle = document.getElementById('theme-toggle');
const themeRoot = document.documentElement;

function currentTheme() {
  return themeRoot.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function labelTheme() {
  if (!themeToggle) return;
  const dark = currentTheme() === 'dark';
  themeToggle.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  themeToggle.setAttribute('title', dark ? 'Switch to light theme' : 'Switch to dark theme');
}

if (themeToggle) {
  labelTheme();
  themeToggle.addEventListener('click', () => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    themeRoot.setAttribute('data-theme', next);
    try {
      localStorage.setItem('formscript-theme', next);
    } catch {
      /* private mode — the choice lasts for this page only */
    }
    labelTheme();
  });

  const scheme = window.matchMedia('(prefers-color-scheme: dark)');
  scheme.addEventListener('change', (event) => {
    let stored = null;
    try {
      stored = localStorage.getItem('formscript-theme');
    } catch {
      stored = null;
    }
    if (stored === 'light' || stored === 'dark') return;
    themeRoot.setAttribute('data-theme', event.matches ? 'dark' : 'light');
    labelTheme();
  });
}

/* ---------- the menu of a narrow screen ---------- */

if (toggle && panel) {
  const setOpen = (open) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  toggle.addEventListener('click', () => {
    setOpen(panel.hidden);
  });

  panel.addEventListener('click', (event) => {
    if (event.target instanceof HTMLAnchorElement) setOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });

  // A wide screen has the navigation in the header, so the panel has to go.
  const wide = window.matchMedia('(min-width: 901px)');
  wide.addEventListener('change', (event) => {
    if (event.matches) setOpen(false);
  });
}

document.querySelectorAll('[data-copy]').forEach((button) => {
  button.addEventListener('click', async () => {
    const block = button.closest('.code-block');
    const code = block?.querySelector('code');
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code.textContent ?? '');
      button.textContent = 'Copied';
      window.setTimeout(() => {
        button.textContent = 'Copy';
      }, 1200);
    } catch {
      button.textContent = 'Failed';
    }
  });
});

const specFilter = document.getElementById('spec-filter');
if (specFilter) {
  specFilter.addEventListener('input', () => {
    const query = specFilter.value.trim().toLowerCase();
    document.querySelectorAll('.spec-card').forEach((card) => {
      const hay = (card.textContent ?? '').toLowerCase();
      card.hidden = query.length > 0 && !hay.includes(query);
    });
  });
}

/* ---------- the examples gallery ---------- */

const exampleFilter = document.getElementById('example-filter');
if (exampleFilter) {
  const studios = [...document.querySelectorAll('.studio')];
  const railItems = [...document.querySelectorAll('.rail-list li')];
  const counter = document.getElementById('example-count');
  const empty = document.getElementById('example-empty');

  const apply = () => {
    const query = exampleFilter.value.trim().toLowerCase();
    let visible = 0;
    for (const studio of studios) {
      const hay = studio.getAttribute('data-search') ?? '';
      const show = query.length === 0 || hay.includes(query);
      studio.hidden = !show;
      if (show) visible += 1;
    }
    for (const item of railItems) {
      const hay = item.getAttribute('data-search') ?? '';
      item.hidden = !(query.length === 0 || hay.includes(query));
    }
    if (counter) counter.textContent = `${visible} example${visible === 1 ? '' : 's'}`;
    if (empty) empty.hidden = visible > 0;
  };

  exampleFilter.addEventListener('input', apply);
  apply();

  /* Mark the example the reader is actually looking at. */
  const links = new Map();
  for (const item of railItems) {
    const anchor = item.querySelector('a');
    const id = anchor ? anchor.getAttribute('href') : null;
    if (id) links.set(id.slice(1), anchor);
  }

  const spy = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        for (const anchor of links.values()) anchor.classList.remove('current');
        const current = links.get(entry.target.id);
        if (current) current.classList.add('current');
      }
    },
    { rootMargin: '-20% 0px -70% 0px' },
  );

  for (const studio of studios) spy.observe(studio);
}

const dialog = document.getElementById('search-dialog');
const openSearch = document.getElementById('search-open');
const searchInput = document.getElementById('search-input');
const searchResults = document.getElementById('search-results');
let searchEntries = [];

async function loadSearch() {
  if (searchEntries.length > 0) return;
  try {
    const response = await fetch('/assets/search-index.json');
    searchEntries = await response.json();
  } catch {
    searchEntries = [];
  }
}

function renderSearch(query) {
  if (!searchResults) return;
  const q = query.trim().toLowerCase();
  if (q.length === 0) {
    searchResults.innerHTML = '<p class="muted">Type to search guides, packages, symbols, and Spec- ids.</p>';
    return;
  }
  const hits = searchEntries
    .filter((entry) => {
      const hay = `${entry.title} ${entry.text} ${entry.id}`.toLowerCase();
      return hay.includes(q);
    })
    .slice(0, 40);

  if (hits.length === 0) {
    searchResults.innerHTML = '<p class="muted">No results.</p>';
    return;
  }

  const groups = new Map();
  for (const hit of hits) {
    const list = groups.get(hit.group) ?? [];
    list.push(hit);
    groups.set(hit.group, list);
  }

  searchResults.innerHTML = [...groups]
    .map(([group, items]) => {
      const rows = items
        .map(
          (item) =>
            `<a class="search-hit" role="option" href="${item.url}"><strong>${item.title}</strong><span>${item.text}</span></a>`,
        )
        .join('');
      return `<section class="search-group"><h3>${group}</h3>${rows}</section>`;
    })
    .join('');
}

function showSearch() {
  if (!dialog) return;
  loadSearch().then(() => {
    dialog.showModal();
    searchInput?.focus();
    renderSearch(searchInput?.value ?? '');
  });
}

/**
 * Escape closes the search in one press.
 *
 * A browser spends the first Escape on clearing a filled search box, so the
 * modal would otherwise need two presses to dismiss.
 */
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !dialog?.open) return;
  event.preventDefault();
  dialog.close();
  if (searchInput) searchInput.value = '';
  renderSearch('');
});

openSearch?.addEventListener('click', showSearch);
searchInput?.addEventListener('input', () => renderSearch(searchInput.value));

document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    showSearch();
  }
});

const params = new URLSearchParams(window.location.search);
const q = params.get('q');
if (q && searchInput) {
  showSearch();
  searchInput.value = q;
  renderSearch(q);
}

const playground = document.getElementById('playground');
if (playground && !document.querySelector('script[src="/assets/playground-boot.js"]')) {
  import('/assets/playground.js').catch((error) => {
    const node = document.getElementById('diagnostics');
    if (node) {
      node.innerHTML = `<p class="muted">The playground could not load the implementation:<br><code>${String(error)}</code></p>`;
    }
  });
}

/* ---------- folded sections on long pages ---------- */

function openFoldFor(target) {
  for (let node = target; node; node = node.parentElement) {
    if (node.tagName === 'DETAILS' && node.classList.contains('fold')) node.open = true;
  }
}

function openFoldForHash() {
  const id = decodeURIComponent(window.location.hash.slice(1));
  if (!id) return;
  const target = document.getElementById(id);
  if (target) {
    openFoldFor(target);
    target.scrollIntoView();
  }
}

if (document.querySelector('details.fold')) {
  openFoldForHash();
  window.addEventListener('hashchange', openFoldForHash);
  document.querySelectorAll('.fold-all').forEach((button) => {
    button.addEventListener('click', () => {
      const open = button.getAttribute('data-fold') === 'open';
      document.querySelectorAll('details.fold').forEach((item) => {
        item.open = open;
      });
    });
  });
  const restore = [];
  window.addEventListener('beforeprint', () => {
    document.querySelectorAll('details.fold:not([open])').forEach((item) => {
      item.open = true;
      restore.push(item);
    });
  });
  window.addEventListener('afterprint', () => {
    while (restore.length > 0) restore.pop().open = false;
  });
}
