import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const packagesDir = join(root, 'packages');

interface PackageJson {
  name: string;
  dependencies?: Record<string, string>;
}

const packageDirs = readdirSync(packagesDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

/** A package with no sources yet is not part of the build. */
function hasSources(dir: string): boolean {
  const src = join(packagesDir, dir, 'src');
  try {
    return readdirSync(src).some((entry) => entry.endsWith('.ts'));
  } catch {
    return false;
  }
}

const nameToDir = new Map<string, string>();
for (const dir of packageDirs) {
  const json = JSON.parse(readFileSync(join(packagesDir, dir, 'package.json'), 'utf8')) as PackageJson;
  nameToDir.set(json.name, dir);
}

for (const dir of packageDirs) {
  const json = JSON.parse(
    readFileSync(join(packagesDir, dir, 'package.json'), 'utf8'),
  ) as PackageJson;
  const deps = Object.keys(json.dependencies ?? {}).filter((name) => nameToDir.has(name));
  const references = deps.map((name) => ({ path: `../${nameToDir.get(name)}` }));

  const tsconfigPath = join(packagesDir, dir, 'tsconfig.json');
  const tsconfig = JSON.parse(readFileSync(tsconfigPath, 'utf8')) as Record<string, unknown>;
  if (references.length > 0) tsconfig.references = references;
  else delete tsconfig.references;

  writeFileSync(tsconfigPath, `${JSON.stringify(tsconfig, null, 2)}\n`, 'utf8');
}

const buildable = packageDirs.filter(hasSources);

writeFileSync(
  join(root, 'tsconfig.json'),
  `${JSON.stringify(
    {
      files: [],
      references: buildable.map((dir) => ({ path: `./packages/${dir}` })),
    },
    null,
    2,
  )}\n`,
  'utf8',
);

const aliases = packageDirs
  .map((dir) => {
    const json = JSON.parse(
      readFileSync(join(packagesDir, dir, 'package.json'), 'utf8'),
    ) as PackageJson;
    const scope = json.name.replace('@formscript/', '');
    return `      { find: /^@formscript\\/${scope}$/, replacement: pkgSrc('${dir.replace('formscript-', '')}') },`;
  })
  .join('\n');

writeFileSync(
  join(root, 'vitest.config.ts'),
  `import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const pkgSrc = (name: string): string =>
  fileURLToPath(new URL(\`./packages/formscript-\${name}/src/index.ts\`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
${aliases}
    ],
  },
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    environment: 'node',
    globals: false,
    reporters: ['default'],
    // One heavy Node process at a time: this box OOMs when several tsc/eslint/vitest
    // copies run concurrently. Raise with --maxWorkers when the machine allows.
    maxWorkers: 2,
    minWorkers: 1,
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      exclude: ['packages/*/src/**/*.d.ts', 'packages/*/src/**/index.ts'],
      reporter: ['text-summary', 'lcov'],
    },
  },
});
`,
  'utf8',
);

console.log(`synced ${packageDirs.length} packages`);
