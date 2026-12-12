import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { generateIntegerCase, type GenExpr, type StructuredCase } from '@formscript/conformance';
import { Engine } from '../src/index.js';

/**
 * Generated documents against the verified oracle.
 *
 * The generator says what a document *is*; `specs/core/Expr.dfy` says what it
 * *means*, and it is machine-checked. This test runs each generated case through
 * the TypeScript engine and through the core, and compares the output document.
 *
 * What it covers, stated so it is not mistaken for more: integer and boolean
 * fields, `value` expressions over them with +, -, *, comparisons, and/or, not,
 * and a script that sets every field. Validity is compared as "the transaction
 * committed and raised no error", which is a real surface of Spec-15.6 but a thin
 * one here, because these documents have no constraints to violate. Numbers,
 * strings, repeats, relations and states are not compared, because the oracle has
 * no model of them yet.
 */

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = join(HERE, '../../..');
const DAFNY = process.env['DAFNY'] ?? 'dafny';

function dafnyAvailable(): boolean {
  try {
    execFileSync(DAFNY, ['--version'], { encoding: 'utf8', timeout: 60_000 });
    return true;
  } catch {
    return false;
  }
}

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

function renderDafnyExpr(expr: GenExpr): string {
  switch (expr.kind) {
    case 'lit':
      return `Lit(${expr.value})`;
    case 'ref':
      return `Ref(${expr.index})`;
    case 'not':
      return `Not(${renderDafnyExpr(expr.inner)})`;
    case 'add':
      return `Add(${renderDafnyExpr(expr.left)}, ${renderDafnyExpr(expr.right)})`;
    case 'sub':
      return `Sub(${renderDafnyExpr(expr.left)}, ${renderDafnyExpr(expr.right)})`;
    case 'mul':
      return `Mul(${renderDafnyExpr(expr.left)}, ${renderDafnyExpr(expr.right)})`;
    case 'lt':
      return `Lt(${renderDafnyExpr(expr.left)}, ${renderDafnyExpr(expr.right)})`;
    case 'gt':
      return `Gt(${renderDafnyExpr(expr.left)}, ${renderDafnyExpr(expr.right)})`;
    case 'eq':
      return `Eq(${renderDafnyExpr(expr.left)}, ${renderDafnyExpr(expr.right)})`;
    case 'and':
      return `And(${renderDafnyExpr(expr.left)}, ${renderDafnyExpr(expr.right)})`;
    case 'or':
      return `Or(${renderDafnyExpr(expr.left)}, ${renderDafnyExpr(expr.right)})`;
  }
}

function caseToDafny(entry: StructuredCase): string {
  const deps: string[] = [];
  const exprs: string[] = [];
  for (const field of entry.fields) {
    deps.push('{}');
    exprs.push(`Lit(${field.value})`);
  }
  for (const derived of entry.derived) {
    const refs = [...new Set(refsOf(derived.expr))].sort((a, b) => a - b);
    deps.push(`{${refs.join(', ')}}`);
    exprs.push(renderDafnyExpr(derived.expr));
  }
  const count = deps.length;
  const order = Array.from({ length: count }, (_, index) => index).join(', ');
  const state = Array.from({ length: count }, () => '0').join(', ');
  const prints = entry.derived
    .map((_, index) => `out[${entry.fields.length + index}]`)
    .join(', " ", ');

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

function oracleOf(cases: readonly StructuredCase[]): Map<number, number[]> {
  const directory = mkdtempSync(join(tmpdir(), 'formscript-oracle-'));
  const file = join(directory, 'cases.dfy');
  const source = `include "${join(ROOT, 'specs/core/Order.dfy')}"
include "${join(ROOT, 'specs/core/Expr.dfy')}"

module Oracle {
  import opened Order
  import opened Expr

  method Main() {
${cases.map(caseToDafny).join('\n')}
  }
}
`;
  writeFileSync(file, source, 'utf8');
  execFileSync(
    DAFNY,
    ['translate', 'js', '--no-verify', '--include-runtime', '--output', join(directory, 'cases'), file],
    { encoding: 'utf8', timeout: 600_000 },
  );
  const output = execFileSync(process.execPath, [join(directory, 'cases.js')], {
    encoding: 'utf8',
    timeout: 600_000,
    env: { ...process.env, NODE_PATH: join(ROOT, 'node_modules') },
  });
  const answers = new Map<number, number[]>();
  for (const line of output.split('\n')) {
    const match = /^case (\d+) (.+)$/.exec(line.trim());
    if (!match) continue;
    answers.set(Number(match[1]), (match[2] as string).split(' ').map(Number));
  }
  return answers;
}

const describeIfDafny = dafnyAvailable() ? describe : describe.skip;

describeIfDafny('generated documents agree with the verified oracle', () => {
  it('computes the same output document for every generated case', { timeout: 600_000 }, () => {
    const cases: StructuredCase[] = [];
    for (let seed = 1; seed <= 60; seed += 1) cases.push(generateIntegerCase(seed));

    const expected = oracleOf(cases);
    expect(expected.size).toBe(cases.length);

    const failures: string[] = [];
    for (const entry of cases) {
      const lexed = tokenize(entry.source, { file: `oracle-${entry.seed}` });
      const parsed = parse(lexed.tokens, { file: `oracle-${entry.seed}` });
      if (!parsed.document) {
        failures.push(`seed ${entry.seed}: did not parse`);
        continue;
      }
      const engine = new Engine(parsed.document, { now: () => new Date(0) });
      const result = engine.applyInput(entry.assignments.map((item) => ({ ...item })) as never);
      if (!result.committed) {
        failures.push(`seed ${entry.seed}: the transaction did not commit`);
        continue;
      }

      const oracle = expected.get(entry.seed);
      if (!oracle) {
        failures.push(`seed ${entry.seed}: the oracle produced no answer`);
        continue;
      }

      entry.derived.forEach((derived, index) => {
        const actual = engine.valueOf([derived.name]);
        const asNumber =
          typeof actual === 'boolean'
            ? actual
              ? 1
              : 0
            : typeof actual === 'number'
              ? actual
              : Number(String(actual));
        if (asNumber !== oracle[index]) {
          failures.push(
            `seed ${entry.seed}: ${derived.name}: the engine says ${String(actual)}, the oracle says ${oracle[index]}`,
          );
        }
      });
    }

    expect(failures).toEqual([]);
  });
});
