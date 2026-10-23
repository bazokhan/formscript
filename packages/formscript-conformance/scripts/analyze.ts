import { readFileSync } from 'node:fs';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { analyze } from '@formscript/analyzer';

const path = process.argv[2];
if (path === undefined) {
  console.error('usage: tsx analyze.ts <file>');
  process.exit(2);
}

const source = readFileSync(path, 'utf8');
const lexed = tokenize(source, { file: path });
if (lexed.diagnostics.length > 0) {
  for (const entry of lexed.diagnostics) console.log(`${entry.code}  ${entry.message}`);
  process.exit(1);
}

const parsed = parse(lexed.tokens, { file: path });
if (parsed.diagnostics.length > 0) {
  for (const entry of parsed.diagnostics) console.log(`${entry.code}  ${entry.message}`);
  process.exit(1);
}
if (parsed.document === null) {
  console.log('no document');
  process.exit(1);
}

const result = analyze(parsed.document, { file: path });
for (const entry of result.diagnostics) {
  const where = entry.location ? `${entry.location.line}:${entry.location.column}` : '-';
  console.log(`${entry.code}  ${entry.path ?? '-'}  ${where}  ${entry.message}`);
}
console.log(`${result.errors.length} errors, ${result.warnings.length} warnings`);
process.exit(result.ok ? 0 : 1);
