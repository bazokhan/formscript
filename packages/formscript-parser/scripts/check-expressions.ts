import { tokenize } from '@formscript/lexer';
import { parse } from '../src/index.js';

const EXPRESSIONS = [
  'any(i in [], true)',
  'all(i in [], true)',
  'map(i in [], i)',
  'count(i in [], i)',
  'sum(i in [], i.x)',
  'filter(i in [], i)',
  'reduce(i in [], i, 0)',
  '"abc" matches "^a"',
  'matches("abc", "^a")',
  'x is known',
  'x is between 18 and 75',
  '1 + 1',
];

for (const expression of EXPRESSIONS) {
  const source = `form a version = "2.0" { field probe { type = any, value = ${expression} } }`;
  const lexed = tokenize(source);
  const codes = lexed.diagnostics.map((entry) => entry.code);
  if (codes.length > 0) {
    console.log(`LEX  ${expression}  ${codes.join(', ')}`);
    continue;
  }
  const parsed = parse(lexed.tokens);
  const parseCodes = parsed.diagnostics.map((entry) => entry.code);
  console.log(`${parseCodes.length === 0 ? 'OK  ' : 'FAIL'} ${expression}  ${parseCodes.join(', ')}`);
}
