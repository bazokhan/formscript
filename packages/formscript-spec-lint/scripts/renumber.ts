import { readFileSync, writeFileSync } from 'node:fs';

const path =
  process.argv[2] ?? 'FormScript-Language-Specification-v2_0_0-r7.md';
const source = readFileSync(path, 'utf8');
const lines = source.split(/\r?\n/);

const DEF_RE = /^\*\*Spec-(\d+)\.(\d+[a-z]?)(?:\s*\([^)]*\))?\.?\*\*/;
const ANY_RE = /\bSpec-(\d+)\.(\d+[a-z]?)\b/g;

const counters = new Map<number, number>();
const mapping = new Map<string, string>();

for (const line of lines) {
  const def = DEF_RE.exec(line);
  if (!def) continue;
  const chapter = Number.parseInt(def[1] ?? '0', 10);
  const oldId = `Spec-${def[1]}.${def[2]}`;
  if (mapping.has(oldId)) continue;
  const next = (counters.get(chapter) ?? 0) + 1;
  counters.set(chapter, next);
  mapping.set(oldId, `Spec-${chapter}.${next}`);
}

const changed: string[] = [];
const output = lines.map((line) =>
  line.replace(ANY_RE, (match, chapter: string, seq: string) => {
    const oldId = `Spec-${chapter}.${seq}`;
    const newId = mapping.get(oldId);
    if (!newId) return match;
    if (newId !== oldId) changed.push(`${oldId} -> ${newId}`);
    return newId;
  }),
);

writeFileSync(path, output.join('\n'), 'utf8');

console.log(`renumbered ${mapping.size} statements, ${changed.length} textual substitutions`);
const byChapter = new Map<number, number>();
for (const [, value] of mapping) {
  const chapter = Number.parseInt(value.split('.')[0]?.replace('Spec-', '') ?? '0', 10);
  byChapter.set(chapter, (byChapter.get(chapter) ?? 0) + 1);
}
for (const [chapter, count] of [...byChapter].sort((a, b) => a[0] - b[0])) {
  console.log(`  chapter ${chapter}: ${count} statements`);
}
