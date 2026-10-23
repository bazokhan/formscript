import { tokenize } from '/assets/js/formscript-lexer/src/index.js';
import { parse } from '/assets/js/formscript-parser/src/index.js';
import { analyze } from '/assets/js/formscript-analyzer/src/index.js';
import { Engine } from '/assets/js/formscript-engine/src/index.js';
import { renderForm } from '/assets/js/formscript-render-dom/src/index.js';
import { EXAMPLES } from '/assets/js/examples.js';

const mounts = document.querySelectorAll('.example-form');
if (mounts.length === 0) {
  /* nothing */
} else {
  const byId = new Map(EXAMPLES.map((example) => [example.id, example]));

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const node = entry.target;
        observer.unobserve(node);
        const id = node.getAttribute('data-source-id');
        const example = byId.get(id ?? '');
        if (!example) {
          node.innerHTML = '<p class="muted">Example not found.</p>';
          continue;
        }
        try {
          const lexed = tokenize(example.source, { file: example.id });
          const parsed = parse(lexed.tokens, { file: example.id });
          if (parsed.document === null) throw new Error('parse failed');
          const analysis = analyze(parsed.document, { file: example.id });
          if (!analysis.ok) throw new Error(analysis.errors[0]?.message ?? 'analysis failed');
          const engine = new Engine(parsed.document, { now: () => new Date(0) });
          renderForm({ container: node, document: parsed.document, engine });
        } catch (error) {
          node.innerHTML = `<p class="muted">Could not render: <code>${String(error)}</code></p>`;
        }
      }
    },
    { rootMargin: '120px' },
  );

  for (const node of mounts) observer.observe(node);
}
