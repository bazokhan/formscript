const toggle = document.querySelector('.nav-toggle');

if (toggle) {
  toggle.addEventListener('click', () => {
    const nav = document.querySelector('.nav');
    if (!nav) return;
    const open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
}

const playground = document.getElementById('playground');
if (playground) {
  import('/assets/playground.js').catch((error) => {
    const node = document.getElementById('diagnostics');
    if (node) {
      node.innerHTML = `<p class="muted">The playground could not load the implementation:<br><code>${String(error)}</code></p>`;
    }
  });
}
