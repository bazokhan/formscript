import { tokenize } from '/assets/js/formscript-lexer/src/index.js';
import { parse } from '/assets/js/formscript-parser/src/index.js';
import { analyze } from '/assets/js/formscript-analyzer/src/index.js';
import { Engine } from '/assets/js/formscript-engine/src/index.js';
import { renderForm } from '/assets/js/formscript-render-dom/src/index.js';
import { EXAMPLES } from '/assets/js/examples.js';

const sourceNode = document.getElementById('proof-source');
const formNode = document.getElementById('proof-form');
const outputNode = document.getElementById('proof-output');
if (!sourceNode || !formNode || !outputNode) {
  /* not the home page */
} else {
  const example =
    EXAMPLES.find((entry) => entry.id === 'loan-application') ?? EXAMPLES[0];
  if (!example) {
    formNode.innerHTML = '<p class="muted">No example loaded.</p>';
  } else {
    sourceNode.textContent = example.source;
    const lexed = tokenize(example.source, { file: 'proof' });
    const parsed = parse(lexed.tokens, { file: 'proof' });
    const analysis = analyze(parsed.document, { file: 'proof' });
    if (parsed.document === null || !analysis.ok) {
      formNode.innerHTML = '<p class="muted">The proof form did not compile.</p>';
    } else {
      const engine = new Engine(parsed.document, { now: () => new Date(0) });
      const paint = (result) => {
        outputNode.innerHTML = `<pre class="output-json" tabindex="0">${JSON.stringify(result.output, null, 2)}</pre>`;
      };
      /* Seed the same answers the playground starts with, so the output pane
         shows a committed document rather than a null transaction. */
      const seeded = engine.applyInput([
        { path: ['applicant', 'first_name'], value: 'Ada', raw: 'Ada' },
        { path: ['applicant', 'last_name'], value: 'Lovelace', raw: 'Lovelace' },
        { path: ['applicant', 'annual_income'], value: '25000', raw: '25000' },
        { path: ['applicant', 'loan_amount'], value: '20000', raw: '20000' },
        { path: ['applicant', 'term'], value: '60', raw: '60' },
      ]);
      renderForm({
        container: formNode,
        document: parsed.document,
        engine,
        onTransaction: paint,
      });
      paint(seeded);
    }
  }
}
