import { readFileSync } from 'node:fs';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { analyze } from '@formscript/analyzer';
import { Engine } from '@formscript/engine';

const path = process.argv[2];
if (path === undefined) {
  console.error('usage: tsx run.ts <file> [path=value ...]');
  process.exit(2);
}

const source = readFileSync(path, 'utf8');
const lexed = tokenize(source, { file: path });
const parsed = parse(lexed.tokens, { file: path });
if (parsed.document === null) {
  console.log('the document did not parse');
  process.exit(1);
}

const analysis = analyze(parsed.document, { file: path });
if (!analysis.ok) {
  for (const entry of analysis.errors) console.log(`${entry.code}  ${entry.path ?? '-'}  ${entry.message}`);
  process.exit(1);
}

const assignments = process.argv.slice(3).map((entry) => {
  const index = entry.indexOf('=');
  // The raw text, as a user would type it.
  return { path: entry.slice(0, index).split('.'), value: entry.slice(index + 1) };
});

const engine = new Engine(parsed.document, { now: () => new Date(0) });
const result = engine.applyInput(assignments);

console.log('committed:', result.committed);
for (const entry of result.diagnostics) console.log(`  ${entry.code}  ${entry.message}`);
for (const violation of result.violations) {
  console.log(`  violation  ${violation.path.join('.')}  ${violation.code}  ${violation.message}`);
}
for (const entity of engine.model.entities) {
  const state = engine.stateOf(entity.path);
  if (!state) continue;
  console.log(
    `  ${entity.path.join('.')}  ${state.content}/${state.touched ? 'touched' : 'untouched'}/${state.applicability}`,
  );
}
console.log('output:', JSON.stringify(result.output, null, 2));
