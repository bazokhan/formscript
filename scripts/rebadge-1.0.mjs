/**
 * Rebadge FormScript from "2.0 / the published specification" to specification 1.0.
 * Leaves decimal literals (e.g. 12.0, 0.2) alone.
 * Keeps docs/PROGRESS.md revision-history wording (r5–r7) intact.
 */
import { readFileSync, writeFileSync, renameSync, existsSync, readdirSync } from 'node:fs';
import { join, extname, relative } from 'node:path';

const ROOT = process.cwd();
const OLD_SPEC = 'FormScript-Language-Specification.md';
const NEW_SPEC = 'FormScript-Language-Specification.md';

const TEXT_EXTS = new Set(['.md', '.ts', '.tsx', '.js', '.mjs', '.json', '.forms', '.css', '.html']);
const SKIP_DIR_NAMES = new Set(['node_modules', 'dist', 'build', '.git', 'coverage']);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIR_NAMES.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
      continue;
    }
    if (!TEXT_EXTS.has(extname(entry.name))) continue;
    out.push(full);
  }
  return out;
}

function rebadge(text, fileRelative) {
  const isProgress = fileRelative.replace(/\\/g, '/') === 'docs/PROGRESS.md';
  let next = text;
  next = next.replaceAll(OLD_SPEC, NEW_SPEC);
  next = next.replaceAll('version = "1.0"', 'version = "1.0"');
  next = next.replaceAll("version = '1.0'", "version = '1.0'");
  next = next.replaceAll('version = "1.0"', 'version = "1.0"');
  next = next.replaceAll("version = '1.0'", "version = '1.0'");
  next = next.replaceAll('form name version = "1.0"', 'form name version = "1.0"');
  next = next.replaceAll('**Version 1.0.0**', '**Version 1.0.0**');
  next = next.replaceAll('FormScript Language Specification 1.0.0', 'FormScript Language Specification 1.0.0');
  next = next.replaceAll('FormScript Language Specification 1.0.0', 'FormScript Language Specification 1.0.0');
  next = next.replaceAll('Specification 1.0.0', 'Specification 1.0.0');
  next = next.replaceAll('Specification 1.0.0', 'Specification 1.0.0');
  next = next.replaceAll('1.0.0', '1.0.0');
  next = next.replaceAll('FormScript', 'FormScript');
  // Branding "2.0" chips / titles, but not "the published specification" history in PROGRESS.
  if (!isProgress) {
    next = next.replaceAll('1.0.0', '1.0.0');
    next = next.replaceAll('', '');
    next = next.replaceAll('the published specification', 'the published specification');
  } else {
    next = next.replaceAll(OLD_SPEC, NEW_SPEC);
  }

  next = next.replaceAll('## 19. Migration from the legacy form format', '## 19. Migration from the legacy form format');
  next = next.replaceAll(
    '[Migration from the legacy form format](#19-migration-from-the-legacy-form-format)',
    '[Migration from the legacy form format](#19-migration-from-the-legacy-form-format)',
  );
  next = next.replaceAll('| Legacy | FormScript 1.0 | Note |', '| Legacy | FormScript 1.0 | Note |');
  next = next.replaceAll(
    'the legacy format did not tie requiredness to visibility; FormScript 1.0 does',
    'the legacy format did not tie requiredness to visibility; FormScript 1.0 does',
  );
  next = next.replaceAll('because FormScript 1.0 identifiers may not', 'because FormScript 1.0 identifiers may not');
  next = next.replaceAll(
    'For anyone holding a document from the pre-language JSON editor.',
    'For anyone holding a document from the pre-language JSON editor.',
  );
  next = next.replaceAll("The legacy editor's `computed(from", "The legacy editor's `computed(from");
  next = next.replaceAll('detect the 1.x\n`computed(from', 'detect the legacy\n`computed(from');
  next = next.replaceAll('when a legacy identifier', 'when a legacy identifier');
  next = next.replaceAll("The legacy editor had", 'The legacy editor had');
  next = next.replaceAll("The legacy editor's", "The legacy editor's");
  return next;
}

const oldPath = join(ROOT, OLD_SPEC);
const newPath = join(ROOT, NEW_SPEC);
if (existsSync(oldPath) && !existsSync(newPath)) {
  renameSync(oldPath, newPath);
  console.log('renamed', OLD_SPEC, '->', NEW_SPEC);
} else if (existsSync(oldPath) && existsSync(newPath)) {
  renameSync(oldPath, join(ROOT, `${OLD_SPEC}.obsolete`));
  console.log('moved duplicate old spec aside');
}

const files = walk(ROOT).filter((file) => {
  const rel = relative(ROOT, file).replace(/\\/g, '/');
  return !rel.startsWith('site/dist/') && !rel.startsWith('site/build/');
});

let changed = 0;
for (const file of files) {
  const rel = relative(ROOT, file);
  const before = readFileSync(file, 'utf8');
  const after = rebadge(before, rel);
  if (after !== before) {
    writeFileSync(file, after, 'utf8');
    changed += 1;
    console.log('updated', rel);
  }
}

// Status line at the top of PROGRESS.
const progressPath = join(ROOT, 'docs', 'PROGRESS.md');
if (existsSync(progressPath)) {
  let progress = readFileSync(progressPath, 'utf8');
  if (!progress.includes('Published specification: **1.0.0**')) {
    progress = progress.replace(
      /^# FormScript[^\n]*\n/,
      (heading) =>
        `${heading.replace(/2\.0/g, '').replace(/\s+—/, ' —')}\n\n**Published specification: 1.0.0.** The r5–r7 rows below are the repair history that produced it.\n`,
    );
    writeFileSync(progressPath, progress, 'utf8');
    console.log('updated docs/PROGRESS.md status line');
  }
}

console.log(`rebadge complete: ${changed} files updated`);
