const toggle = document.querySelector('.nav-toggle');
const sidebar = document.querySelector('.docs-sidebar');

if (toggle && sidebar) {
  const setOpen = (open) => {
    sidebar.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  toggle.addEventListener('click', () => {
    setOpen(!sidebar.classList.contains('open'));
  });

  sidebar.addEventListener('click', (event) => {
    if (event.target instanceof HTMLAnchorElement) setOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && sidebar.classList.contains('open')) {
      setOpen(false);
      toggle.focus();
    }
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
