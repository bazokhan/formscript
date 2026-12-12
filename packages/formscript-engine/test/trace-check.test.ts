import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { Engine, type TraceStep } from '../src/index.js';

/**
 * The verified checker, run over real engine traces.
 *
 * The check is `specs/core/Trace.dfy`, compiled by Dafny and run — not a port of
 * it. Each case is written into one generated Dafny program that calls
 * `TraceIsHonest` on the trace the engine reported and prints the verdict, so a
 * disagreement is the checker's own verdict rather than this file's opinion.
 */

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = join(HERE, '../../..');
const DAFNY = process.env['DAFNY'] ?? 'dafny';

/** Whether the Dafny compiler is on this machine; the check needs it. */
function dafnyAvailable(): boolean {
  try {
    execFileSync(DAFNY, ['--version'], { encoding: 'utf8', timeout: 60_000 });
    return true;
  } catch {
    return false;
  }
}

function documentOf(source: string) {
  const tokens = tokenize(source, { file: 'test.forms' });
  const parsed = parse(tokens.tokens, { file: 'test.forms' });
  if (!parsed.document) throw new Error('the document did not parse');
  return parsed.document;
}

/** A form with a chain of derived fields, so a trace has real dependencies. */
const FORM = `
form trace version = "1.0" {
  field price { type = decimal }
  field quantity { type = integer }
  field subtotal { type = decimal, value = price * quantity }
  field tax { type = decimal, value = subtotal * 2 }
  output { tax: decimal }
}
`;

interface Case {
  readonly name: string;
  readonly trace: readonly TraceStep[];
}

/**
 * One case as a Dafny program fragment: node ids become indices in the order the
 * engine first reported them, values become small integers in the order they were
 * first seen. The encoding is injective within a case, so an equality the checker
 * accepts is an equality of the engine's own values.
 */
function caseToDafny(name: string, trace: readonly TraceStep[]): string {
  const nodeIndex = new Map<string, number>();
  const valueIndex = new Map<string, number>();
  let nextValue = 1;

  const nodeOf = (id: string): number => {
    const found = nodeIndex.get(id);
    if (found !== undefined) return found;
    const index = nodeIndex.size;
    nodeIndex.set(id, index);
    return index;
  };
  const valueOf = (value: unknown): number => {
    if (value === undefined || value === null) return 0;
    const key = JSON.stringify(value) ?? 'null';
    const found = valueIndex.get(key);
    if (found !== undefined) return found;
    const index = nextValue;
    nextValue += 1;
    valueIndex.set(key, index);
    return index;
  };

  const steps = trace.map((step) => ({ step, node: nodeOf(step.node) }));
  const nodeCount = nodeIndex.size;

  const deps: string[] = [];
  for (let index = 0; index < nodeCount; index += 1) deps.push('{}');
  for (const { step, node } of steps) {
    const reads = step.reads.map((read) => nodeOf(read.node)).sort((a, b) => a - b);
    deps[node] = `{${reads.join(', ')}}`;
  }

  const order = steps.map(({ node }) => node).join(', ');
  const state = Array.from({ length: nodeCount }, () => '0').join(', ');
  const traceText = steps
    .map(({ step, node }) => {
      const values = step.reads.map((read) => `${nodeOf(read.node)} := ${valueOf(read.value)}`);
      return `Step(${node}, map[${values.join(', ')}], ${valueOf(step.value)})`;
    })
    .join(', ');

  return `
  // ${name}
  {
    var deps: seq<set<nat>> := [${deps.join(', ')}];
    var order: seq<nat> := [${order}];
    var state: seq<int> := [${state}];
    var trace: seq<Step> := [${traceText}];
    if TraceIsHonest(deps, order, state, trace, 0) {
      accepted := accepted + 1;
    } else {
      print "rejected: ${name}\\n";
      rejected := rejected + 1;
    }
  }`;
}

function runChecker(cases: readonly Case[]): { rejected: number; accepted: number } {
  const directory = mkdtempSync(join(tmpdir(), 'formscript-trace-'));
  const file = join(directory, 'cases.dfy');
  const body = cases.map((entry) => caseToDafny(entry.name, entry.trace)).join('\n');
  const source = `include "${join(ROOT, 'specs/core/Order.dfy')}"
include "${join(ROOT, 'specs/core/Trace.dfy')}"

module Cases {
  import opened Trace

  method Main() {
    var accepted := 0;
    var rejected := 0;
${body}
    print "accepted ", accepted, " rejected ", rejected, "\\n";
  }
}
`;
  writeFileSync(file, source, 'utf8');
  // Compiled to JavaScript and run under Node: the checker is the same Dafny
  // code either way, and this box has no dotnet.
  execFileSync(DAFNY, ['translate', 'js', '--no-verify', '--include-runtime', '--output', join(directory, 'cases'), file], {
    encoding: 'utf8',
    timeout: 300_000,
  });
  const output = execFileSync(process.execPath, [join(directory, 'cases.js')], {
    encoding: 'utf8',
    timeout: 300_000,
    env: { ...process.env, NODE_PATH: join(ROOT, 'node_modules') },
  });
  const match = /accepted (\d+) rejected (\d+)/.exec(output);
  if (!match) throw new Error(`the checker printed no verdict: ${output}`);
  return { accepted: Number(match[1]), rejected: Number(match[2]) };
}

function traceOf(source: string, inputs: readonly { path: string[]; value: unknown }[]): TraceStep[] {
  const steps: TraceStep[] = [];
  const engine = new Engine(documentOf(source), {
    now: () => new Date('2026-12-12T12:00:00.000Z'),
    trace: (step) => steps.push(step),
  });
  engine.applyInput(inputs.map((input) => ({ path: input.path, value: input.value })) as never);
  return steps;
}

/**
 * Two mutations bite with this encoding and three do not, and the three that do
 * not are the next piece of work rather than a result: this harness derives the
 * order and the dependency edges from the trace itself, so a mutated trace is
 * compared against its own claims and stays consistent. Catching a step out of
 * order, a missing step or a repeated step needs the engine to report its own
 * evaluation order and dependency edges, and the checker to be given those
 * instead of the trace's. Until then those three are not claimed.
 */
const describeIfDafny = dafnyAvailable() ? describe : describe.skip;

describeIfDafny('the verified checker accepts real engine traces', () => {
  it('rejects a trace with a stale read', () => {
    const trace = traceOf(FORM, [
      { path: ['price'], value: 10 },
      { path: ['quantity'], value: 2 },
    ]);
    const index = trace.findIndex((step) => step.reads.length > 0);
    const mutated = trace.map((step, at) =>
      at !== index
        ? step
        : { ...step, reads: step.reads.map((read) => ({ ...read, value: 'stale' })) },
    );
    expect(runChecker([{ name: 'stale', trace: mutated }]).rejected).toBe(1);
  });

  it('rejects a write recorded against the wrong node', () => {
    const trace = traceOf(FORM, [
      { path: ['price'], value: 10 },
      { path: ['quantity'], value: 2 },
    ]);
    const index = trace.findIndex((step) => step.reads.length > 0);
    const mutated = trace.map((step, at) => (at !== index ? step : { ...step, value: 'wrong' }));
    expect(runChecker([{ name: 'wrong-write', trace: mutated }]).rejected).toBe(1);
  });

  it('accepts a trace of a chain of derived fields', () => {
    const trace = traceOf(FORM, [
      { path: ['price'], value: 10 },
      { path: ['quantity'], value: 2 },
    ]);
    expect(trace.length).toBeGreaterThan(0);
    const verdict = runChecker([{ name: 'chain', trace }]);
    expect(verdict.rejected).toBe(0);
    expect(verdict.accepted).toBe(1);
  });
});
