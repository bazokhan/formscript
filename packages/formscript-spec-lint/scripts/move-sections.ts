import { readFileSync, writeFileSync } from 'node:fs';

const path = process.argv[2] ?? 'FormScript-Language-Specification-v2_0_0-r5.md';
const source = readFileSync(path, 'utf8');
const lines = source.split(/\r?\n/);

const indexOfHeading = (text: string): number => lines.findIndex((l) => l.startsWith(text));

const start = indexOfHeading('### 8.10 ');
const end = indexOfHeading('### 8.4 Effects');
const target = indexOfHeading('## 9. ');

if (start === -1 || end === -1 || target === -1) {
  console.error('anchor not found', { start, end, target });
  process.exit(1);
}

const block = lines.slice(start, end);
const rest = [...lines.slice(0, start), ...lines.slice(end, target), ...lines.slice(target)];

// Insert the block immediately before chapter 9, after a blank line.
const insertAt = rest.findIndex((l) => l.startsWith('## 9. '));
const before = rest.slice(0, insertAt);
while (before.length > 0 && before[before.length - 1] === '') before.pop();
const after = rest.slice(insertAt);

const output = [...before, '', ...block, '', ...after].join('\n');
writeFileSync(path, output, 'utf8');
console.log(`moved ${block.length} lines from ${start + 1} to before chapter 9`);
