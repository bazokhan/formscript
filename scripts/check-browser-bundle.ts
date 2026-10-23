import { tokenize } from '../site/build/js/formscript-lexer/src/index.js';
import { parse } from '../site/build/js/formscript-parser/src/index.js';
import { analyze } from '../site/build/js/formscript-analyzer/src/index.js';
import { Engine } from '../site/build/js/formscript-engine/src/index.js';

const DOCUMENT = `form demo version = "2.0" {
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

  const engine = new Engine(parsed.document, { now: () => new Date(0) });
  const result = engine.applyInput([{ path: ['name'], value: 'Ada', raw: 'Ada' }]);
  const output = result.output as Record<string, unknown> | null;
  checks.push({
    name: 'evaluate',
    ok: output?.greeting === 'Hello, Ada',
    detail: JSON.stringify(output),
  });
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
