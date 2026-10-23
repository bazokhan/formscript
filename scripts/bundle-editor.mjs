import * as esbuild from 'esbuild';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outfile = join(root, 'site', 'static', 'editor-bundle.js');
mkdirSync(dirname(outfile), { recursive: true });

await esbuild.build({
  entryPoints: [join(root, 'scripts', 'editor-entry.mjs')],
  bundle: true,
  format: 'esm',
  outfile,
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  logLevel: 'info',
});

console.log('wrote', outfile);
