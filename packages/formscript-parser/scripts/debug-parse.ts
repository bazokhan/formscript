import { tokenize } from '@formscript/lexer';
import { parse } from '../src/index.js';

const source = process.argv[2] ?? 'form a version = "1.0" { field x { type = string } }';
const lexed = tokenize(source);
console.log('TOKENS:');
for (const token of lexed.tokens) {
  console.log(`  ${token.kind.padEnd(12)} ${JSON.stringify(token.text)}`);
}
console.log('LEX DIAGS:', lexed.diagnostics.map((d) => `${d.code} ${d.message}`));

const result = parse(lexed.tokens);
console.log('PARSE DIAGS:', result.diagnostics.map((d) => `${d.code} ${d.message}`));
console.log('DOCUMENT:', result.document ? 'parsed' : 'null');
