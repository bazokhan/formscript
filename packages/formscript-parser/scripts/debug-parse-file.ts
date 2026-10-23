import { readFileSync } from 'node:fs';
import { tokenize } from '@formscript/lexer';
import { parse } from '../src/index.js';

const path = process.argv[2];
if (path === undefined) {
  console.error('usage: tsx debug-parse-file.ts <file>');
  process.exit(2);
}

const source = readFileSync(path, 'utf8');
const lexed = tokenize(source, { file: path });
console.log('LEX DIAGS:', lexed.diagnostics.map((d) => `${d.code} ${d.message}`));

const result = parse(lexed.tokens, { file: path });
console.log('PARSE DIAGS:', result.diagnostics.map((d) => `${d.code} ${d.message}`));
console.log('DOCUMENT:', result.document ? 'parsed' : 'null');
