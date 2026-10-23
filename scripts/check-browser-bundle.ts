import { JSDOM } from 'jsdom';
import type { Engine as PackageEngine } from '@formscript/engine';
import { tokenize } from '../site/build/js/formscript-lexer/src/index.js';
import { parse } from '../site/build/js/formscript-parser/src/index.js';
import { analyze } from '../site/build/js/formscript-analyzer/src/index.js';
import { Engine } from '../site/build/js/formscript-engine/src/index.js';
import { renderForm } from '../site/build/js/formscript-render-dom/src/index.js';

const DOCUMENT = `form demo version = "1.0" {
  field name { type = string }
  field age { type = integer }
  field greeting { type = string, value = "Hello, " + name }
  output { name: string, age: integer, greeting: string }
}
`;

const checks: { name: string; ok: boolean; detail: string }[] = [];

const lexed = tokenize(DOCUMENT);
checks.push({ name: 'lex', ok: lexed.diagnostics.length === 0, detail: `${lexed.tokens.length} tokens` });

const parsed = parse(lexed.tokens);
checks.push({
  name: 'parse',
  ok: parsed.diagnostics.length === 0 && parsed.document !== null,
  detail: `${parsed.diagnostics.length} diagnostics`,
});

if (parsed.document !== null) {
  const analysis = analyze(parsed.document);
  checks.push({
    name: 'analyze',
    ok: analysis.ok,
    detail: `${analysis.errors.length} errors, ${analysis.warnings.length} warnings`,
  });

  const engine = new Engine(parsed.document, { now: () => new Date(0) }) as unknown as PackageEngine;
  const result = engine.applyInput([{ path: ['name'], value: 'Ada', raw: 'Ada' }]);
  const output = result.output as Record<string, unknown> | null;
  checks.push({
    name: 'evaluate',
    ok: output?.greeting === 'Hello, Ada',
    detail: JSON.stringify(output),
  });

  const dom = new JSDOM('<!doctype html><html><body><div id="live"></div></body></html>');
  const container = dom.window.document.getElementById('live');
  renderForm({
    container: container as unknown as HTMLElement,
    document: parsed.document,
    engine,
  });

  const controls = dom.window.document.querySelectorAll('input');
  checks.push({
    name: 'render',
    ok: controls.length === 3,
    detail: `${controls.length} controls, ${dom.window.document.querySelectorAll('label').length} labels`,
  });

  const name = dom.window.document.querySelector('input') as HTMLInputElement;
  name.value = 'Grace';
  name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  const rendered = engine.output as Record<string, unknown> | null;
  checks.push({
    name: 'render-input',
    ok: rendered?.greeting === 'Hello, Grace',
    detail: JSON.stringify(rendered),
  });

  const required = `form required version = "1.0" {
    field name { type = string, required = true }
    output { name: string }
  }
  `;
  const requiredDoc = parse(tokenize(required).tokens).document;
  if (requiredDoc !== null) {
    const requiredEngine = new Engine(requiredDoc, { now: () => new Date(0) }) as unknown as PackageEngine;
    const holder = dom.window.document.createElement('div');
    dom.window.document.body.append(holder);
    const requiredForm = renderForm({
      container: holder as unknown as HTMLElement,
      document: requiredDoc,
      engine: requiredEngine,
    });
    requiredForm.submit();
    const summary = holder.querySelector('#error-summary') as HTMLElement | null;
    const entries = summary?.querySelectorAll('a').length ?? 0;
    checks.push({
      name: 'render-summary',
      ok: summary !== null && summary.hidden === false && entries === 1,
      detail: `${entries} entries`,
    });
  }
}

let failed = 0;
for (const check of checks) {
  console.log(`${check.ok ? 'ok  ' : 'FAIL'} ${check.name}: ${check.detail}`);
  if (!check.ok) failed += 1;
}

if (failed > 0) {
  console.error(`browser bundle: ${failed} checks failed`);
  process.exit(1);
}

console.log('browser bundle: all checks passed');
