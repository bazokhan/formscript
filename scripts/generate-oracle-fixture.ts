/**
 * Writes `fixtures/generated-oracle.json`: generated cases with the values the
 * verified core computes for them.
 *
 * The fixture is deliberately narrow. The verified core in `specs/core` models
 * field values and the output document; it has no model of validity, error codes,
 * `content`, `applicability` or `touched`. So the fixture constrains the two
 * surfaces the oracle can derive and says, in the file itself, that the rest are
 * unconstrained. A fixture that filled the others in would be asserting them from
 * the engine that produced the case.
 *
 *   npm run fixture:oracle
 *
 * Needs Dafny on the path, like the trace and oracle tests.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { generateIntegerCase, type GenExpr, type StructuredCase } from '@formscript/conformance';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DAFNY = process.env['DAFNY'] ?? 'dafny';
const SEEDS = 40;

function refsOf(expr: GenExpr): number[] {
  switch (expr.kind) {
    case 'lit':
      return [];
    case 'ref':
      return [expr.index];
    case 'not':
      return refsOf(expr.inner);
    default:
      return [...refsOf(expr.left), ...refsOf(expr.right)];
  }
}

function dafnyExpr(expr: GenExpr): string {
  switch (expr.kind) {
    case 'lit':
      return `Lit(${expr.value})`;
    case 'ref':
      return `Ref(${expr.index})`;
    case 'not':
      return `Not(${dafnyExpr(expr.inner)})`;
    case 'add':
      return `Add(${dafnyExpr(expr.left)}, ${dafnyExpr(expr.right)})`;
    case 'sub':
      return `Sub(${dafnyExpr(expr.left)}, ${dafnyExpr(expr.right)})`;
    case 'mul':
      return `Mul(${dafnyExpr(expr.left)}, ${dafnyExpr(expr.right)})`;
    case 'lt':
      return `Lt(${dafnyExpr(expr.left)}, ${dafnyExpr(expr.right)})`;
    case 'gt':
      return `Gt(${dafnyExpr(expr.left)}, ${dafnyExpr(expr.right)})`;
    case 'eq':
      return `Eq(${dafnyExpr(expr.left)}, ${dafnyExpr(expr.right)})`;
    case 'and':
      return `And(${dafnyExpr(expr.left)}, ${dafnyExpr(expr.right)})`;
    case 'or':
      return `Or(${dafnyExpr(expr.left)}, ${dafnyExpr(expr.right)})`;
  }
}

function caseBlock(entry: StructuredCase): string {
  const deps: string[] = [];
  const exprs: string[] = [];
  for (const field of entry.fields) {
    deps.push('{}');
    exprs.push(`Lit(${field.value})`);
  }
  for (const derived of entry.derived) {
    const refs = [...new Set(refsOf(derived.expr))].sort((a, b) => a - b);
    deps.push(`{${refs.join(', ')}}`);
    exprs.push(dafnyExpr(derived.expr));
  }
  const count = deps.length;
  const order = Array.from({ length: count }, (_, index) => index).join(', ');
  const state = Array.from({ length: count }, () => '0').join(', ');
  const separator = ', " ", ';
  const prints = entry.derived.map((_, index) => `out[${entry.fields.length + index}]`).join(separator);
  return `
  {
    var deps: seq<set<nat>> := [${deps.join(', ')}];
    var exprs: seq<Expr> := [${exprs.join(', ')}];
    var order: seq<nat> := [${order}];
    var state: seq<int> := [${state}];
    var out := Eval(DocOf(deps, exprs), order, state, 0);
    print "case ${entry.seed} ", ${prints}, "\\n";
  }`;
}

const cases: StructuredCase[] = [];
for (let seed = 1; seed <= SEEDS; seed += 1) cases.push(generateIntegerCase(seed));

const directory = mkdtempSync(join(tmpdir(), 'formscript-fixture-'));
const file = join(directory, 'cases.dfy');
writeFileSync(
  file,
  `include "${join(ROOT, 'specs/core/Order.dfy')}"
include "${join(ROOT, 'specs/core/Expr.dfy')}"

module Fixture {
  import opened Order
  import opened Expr

  method Main() {
${cases.map(caseBlock).join('\n')}
  }
}
`,
  'utf8',
);

execFileSync(DAFNY, ['translate', 'js', '--no-verify', '--include-runtime', '--output', join(directory, 'cases'), file], {
  encoding: 'utf8',
  timeout: 600_000,
});
const output = execFileSync(process.execPath, [join(directory, 'cases.js')], {
  encoding: 'utf8',
  timeout: 600_000,
  env: { ...process.env, NODE_PATH: join(ROOT, 'node_modules') },
});

const answers = new Map<number, number[]>();
for (const line of output.split('\n')) {
  const match = /^case (\d+) (.+)$/.exec(line.trim());
  if (match) answers.set(Number(match[1]), (match[2] as string).split(' ').map(Number));
}
if (answers.size !== cases.length) {
  throw new Error(`the oracle answered ${answers.size} of ${cases.length} cases`);
}

const documents = cases.map((entry) => {
  const values = answers.get(entry.seed) as number[];
  const outputDocument: Record<string, unknown> = {};
  entry.derived.forEach((derived, index) => {
    const value = values[index] as number;
    outputDocument[derived.name] = derived.type === 'boolean' ? value === 1 : value;
  });
  return {
    id: `generated-${entry.seed}`,
    seed: entry.seed,
    source: entry.source,
    runs: [
      {
        name: 'the generated script',
        assignments: entry.assignments.map((assignment) => ({
          path: assignment.path,
          value: assignment.value,
        })),
        // The two surfaces the verified core can derive.
        output: outputDocument,
        fields: entry.derived.map((derived, index) => ({
          path: derived.name,
          value: derived.type === 'boolean' ? values[index] === 1 : values[index],
        })),
      },
    ],
  };
});

// A fixture that constrains nothing would pass every runtime. Refuse to write one.
const constrained = documents.some(
  (document) => document.runs.some((run) => Object.keys(run.output).length > 0 || run.fields.length > 0),
);
if (!constrained) throw new Error('the generated fixture constrains no surface; refusing to write it');

const fixture = {
  description:
    'Generated cases with the values the verified core computes. Only the field values and the output document are constrained; validity, error codes, diagnostics, content, applicability and touched are unconstrained because the core has no model of them, and a runtime must not be judged on them from this file.',
  specRevision: 28,
  now: '2026-03-04T05:06:07.890Z',
  surfaces: ['fieldValues', 'output'],
  unconstrained: ['validity', 'codes', 'diagnostics', 'content', 'applicability', 'touched'],
  documents,
};

const target = join(ROOT, 'fixtures', 'generated-oracle.json');
writeFileSync(target, `${JSON.stringify(fixture, null, 2)}\n`, 'utf8');
process.stdout.write(`wrote ${target} with ${documents.length} documents\n`);
