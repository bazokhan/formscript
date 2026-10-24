import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const pkgSrc = (name: string): string =>
  fileURLToPath(new URL(`./packages/formscript-${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@formscript\/a11y$/, replacement: pkgSrc('a11y') },
      { find: /^@formscript\/analyzer$/, replacement: pkgSrc('analyzer') },
      { find: /^@formscript\/ast$/, replacement: pkgSrc('ast') },
      { find: /^@formscript\/cli$/, replacement: pkgSrc('cli') },
      { find: /^@formscript\/conformance$/, replacement: pkgSrc('conformance') },
      { find: /^@formscript\/cost$/, replacement: pkgSrc('cost') },
      { find: /^@formscript\/decimal$/, replacement: pkgSrc('decimal') },
      { find: /^@formscript\/engine$/, replacement: pkgSrc('engine') },
      { find: /^@formscript\/errors$/, replacement: pkgSrc('errors') },
      { find: /^@formscript\/evaluator$/, replacement: pkgSrc('evaluator') },
      { find: /^@formscript\/i18n$/, replacement: pkgSrc('i18n') },
      { find: /^@formscript\/lexer$/, replacement: pkgSrc('lexer') },
      { find: /^@formscript\/parser$/, replacement: pkgSrc('parser') },
      { find: /^@formscript\/profile$/, replacement: pkgSrc('profile') },
      { find: /^@formscript\/render$/, replacement: pkgSrc('render') },
      { find: /^@formscript\/render-dom$/, replacement: pkgSrc('render-dom') },
      { find: /^@formscript\/runtime$/, replacement: pkgSrc('runtime') },
      { find: /^@formscript\/scope$/, replacement: pkgSrc('scope') },
      { find: /^@formscript\/spec-lint$/, replacement: pkgSrc('spec-lint') },
      { find: /^@formscript\/types$/, replacement: pkgSrc('types') },
      { find: /^@formscript\/validation$/, replacement: pkgSrc('validation') },
    ],
  },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'scripts/*/test/**/*.test.ts'],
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
