import { readFileSync } from 'node:fs';
import { parseSpec, stripProse, stripTerminals } from '../src/parse.js';

const source = readFileSync(process.argv[2] ?? 'FormScript-Language-Specification-v2_0_0-r5.md', 'utf8');
const model = parseSpec(source, 'debug');
const byName = new Map(model.productions.map((p) => [p.name, p]));

const refsOf = (name: string): string[] => {
  const p = byName.get(name);
  if (!p) return [];
  const cleaned = stripProse(stripTerminals(p.text));
  return (cleaned.match(/[a-z][a-zA-Z0-9_]*/g) ?? []).filter((i) => i !== name);
};

const reachable = new Set<string>();
const queue = ['document'];
while (queue.length > 0) {
  const name = queue.shift();
  if (name === undefined || reachable.has(name)) continue;
  reachable.add(name);
  for (const ref of refsOf(name)) {
    if (byName.has(ref) && !reachable.has(ref)) queue.push(ref);
  }
}

console.log(`reachable: ${reachable.size}/${model.productions.length}`);
console.log(`unreachable: ${model.productions.filter((p) => !reachable.has(p.name)).map((p) => p.name).join(', ')}`);

for (const name of ['string_literal', 'literal', 'primary', 'postfix', 'unary', 'multiplicative', 'additive', 'relational', 'equality', 'logical_and', 'logical_or', 'null_coalesce', 'ternary_expr', 'expression', 'attribute', 'block', 'form_def', 'document']) {
  console.log(`${name.padEnd(18)} reachable=${String(reachable.has(name)).padEnd(5)} refs=[${refsOf(name).join(', ')}]`);
}
