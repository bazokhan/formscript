import { EditorView, basicSetup } from '/assets/editor-bundle.js';
import { formsLanguage, formsHighlight } from '/assets/forms-language.js';

const source = document.getElementById('source');
const host = document.getElementById('editor');

let view = null;

if (source && host) {
  view = new EditorView({
    doc: source.value,
    extensions: [
      basicSetup,
      formsLanguage(),
      formsHighlight(),
      EditorView.contentAttributes.of({ 'aria-label': 'The FormScript document' }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          source.value = update.state.doc.toString();
          source.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }),
    ],
    parent: host,
  });

  const sync = () => {
    if (!view) return;
    const next = source.value;
    if (view.state.doc.toString() !== next) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: next },
      });
    }
  };

  source.addEventListener('change', sync);
  const picker = document.getElementById('example');
  picker?.addEventListener('change', () => window.setTimeout(sync, 0));
  document.getElementById('reset')?.addEventListener('click', () => window.setTimeout(sync, 0));
}

import('/assets/playground.js').catch((error) => {
  const node = document.getElementById('diagnostics');
  if (node) {
    node.innerHTML = `<p class="muted">The playground could not load:<br><code>${String(error)}</code></p>`;
  }
});
