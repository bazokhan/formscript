import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();

interface PackageSpec {
  dir: string;
  name: string;
  description: string;
}

const packages: PackageSpec[] = [
  {
    dir: 'formscript-errors',
    name: '@formscript/errors',
    description: 'FormScript error catalogue (specification §14): stable codes, severities and diagnostic objects.',
  },
  {
    dir: 'formscript-ast',
    name: '@formscript/ast',
    description: 'FormScript abstract syntax tree (specification §4): node definitions for every grammar production.',
  },
  {
    dir: 'formscript-lexer',
    name: '@formscript/lexer',
    description: 'FormScript lexer (specification §3): source text to tokens.',
  },
  {
    dir: 'formscript-parser',
    name: '@formscript/parser',
    description: 'FormScript parser (specification §4): tokens to abstract syntax tree.',
  },
  {
    dir: 'formscript-types',
    name: '@formscript/types',
    description: 'FormScript type system (specification §5): type lattice, type references, absence and field state.',
  },
  {
    dir: 'formscript-scope',
    name: '@formscript/scope',
    description: 'FormScript symbol table and lexical scoping (specification §3.4, §6.3).',
  },
  {
    dir: 'formscript-decimal',
    name: '@formscript/decimal',
    description: 'Exact decimal128 arithmetic with round-half-even (specification §5.6).',
  },
  {
    dir: 'formscript-cost',
    name: '@formscript/cost',
    description: 'FormScript static cost model and budgets (specification §6.6).',
  },
  {
    dir: 'formscript-evaluator',
    name: '@formscript/evaluator',
    description: 'FormScript expression evaluator (specification §6).',
  },
  {
    dir: 'formscript-analyzer',
    name: '@formscript/analyzer',
    description: 'FormScript static analyzer (specification §2.3, §9.4).',
  },
  {
    dir: 'formscript-validation',
    name: '@formscript/validation',
    description: 'FormScript validation model (specification §10).',
  },
  {
    dir: 'formscript-engine',
    name: '@formscript/engine',
    description: 'FormScript reactive evaluation engine (specification §9).',
  },
  {
    dir: 'formscript-i18n',
    name: '@formscript/i18n',
    description: 'FormScript internationalization (specification §12).',
  },
  {
    dir: 'formscript-a11y',
    name: '@formscript/a11y',
    description: 'FormScript accessibility metadata (specification §13).',
  },
  {
    dir: 'formscript-render',
    name: '@formscript/render',
    description: 'FormScript render intents (specification §15.2).',
  },
  {
    dir: 'formscript-profile',
    name: '@formscript/profile',
    description: 'FormScript profile pinning (specification §5.6).',
  },
  {
    dir: 'formscript-runtime',
    name: '@formscript/runtime',
    description: 'FormScript sources, actions and offline queue (specification §11).',
  },
  {
    dir: 'formscript-conformance',
    name: '@formscript/conformance',
    description: 'FormScript conformance suite and runner (specification §18).',
  },
  {
    dir: 'formscript-cli',
    name: '@formscript/cli',
    description: 'FormScript command-line interface.',
  },
];

for (const pkg of packages) {
  const dir = join(root, 'packages', pkg.dir);
  mkdirSync(join(dir, 'src'), { recursive: true });
  mkdirSync(join(dir, 'test'), { recursive: true });

  writeFileSync(
    join(dir, 'package.json'),
    `${JSON.stringify(
      {
        name: pkg.name,
        version: '0.1.0',
        private: true,
        type: 'module',
        description: pkg.description,
        main: './dist/index.js',
        types: './dist/index.d.ts',
        exports: {
          '.': { types: './dist/index.d.ts', default: './dist/index.js' },
        },
        files: ['dist', 'README.md'],
        scripts: { build: 'tsc -b', test: 'vitest run' },
        devDependencies: {
          '@types/node': '^22.10.0',
          typescript: '~5.7.2',
          vitest: '^3.0.5',
        },
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  writeFileSync(
    join(dir, 'tsconfig.json'),
    `${JSON.stringify(
      {
        extends: '../../tsconfig.base.json',
        compilerOptions: {
          rootDir: './src',
          outDir: './dist',
          tsBuildInfoFile: './dist/.tsbuildinfo',
        },
        include: ['src/**/*.ts'],
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
}

console.log(`scaffolded ${packages.length} packages`);
