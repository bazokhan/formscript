import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { Engine, type TracePlan, type TraceStep } from '../src/index.js';

/**
 * The verified checker, run over real engine traces.
 *
 * The check is `specs/core/Trace.dfy`, compiled by Dafny and run — not a port of
 * it. Each case is written into one generated Dafny program that calls
 * `TraceCoversThePlan` and prints the verdict, so a disagreement is the
 * checker's own verdict rather than this file's opinion.
 *
 * The checker is handed the plan the engine reported *before* it evaluated (the
 * order and the dependency edges) and the trace it reported *while* evaluating.
 * Those are two separate accounts of one transaction, so a mutated trace cannot
 * agree with itself and pass.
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

interface Run {
  readonly plan: TracePlan;
  readonly trace: readonly TraceStep[];
  /** Whether the transaction committed; an aborted one stops partway. */
  readonly committed: boolean;
}

function runOf(source: string, inputs: readonly { path: string[]; value: unknown }[]): Run {
  const steps: TraceStep[] = [];
  let plan: TracePlan | null = null;
  const engine = new Engine(documentOf(source), {
    now: () => new Date('2026-12-12T12:00:00.000Z'),
    trace: (step) => steps.push(step),
    tracePlan: (reported) => {
      // A plan announces a transaction; the steps that follow belong to it, so
      // the trace under test is the last transaction's, not the whole run's.
      plan = reported;
      steps.length = 0;
    },
  });
  const result = engine.applyInput(
    inputs.map((input) => ({ path: input.path, value: input.value })) as never,
  );
  if (!plan) throw new Error('the engine reported no plan');
  return { plan, trace: steps, committed: result.committed };
}

/**
 * One case as a Dafny program fragment: node ids become indices in the plan's
 * order, values become small integers in the order they were first seen. The
 * encoding is injective within a case, so an equality the checker accepts is an
 * equality of the engine's own values.
 */
function caseToDafny(name: string, run: Run, wrongInitial = false): string {
  const nodeIndex = new Map<string, number>();
  for (const node of run.plan.order) nodeIndex.set(node, nodeIndex.size);
  // A step may read a node the transaction did not evaluate — a value that was
  // already correct and so never dirtied. It is still a node of the model, and the
  // checker needs a name for it: the order is a subsequence, not a permutation.
  for (const edge of run.plan.edges) {
    for (const read of edge.reads) if (!nodeIndex.has(read)) nodeIndex.set(read, nodeIndex.size);
  }
  for (const step of run.trace) {
    for (const read of step.reads) if (!nodeIndex.has(read.node)) nodeIndex.set(read.node, nodeIndex.size);
  }
  const indexOf = (id: string): number => {
    const found = nodeIndex.get(id);
    if (found === undefined) throw new Error(`a node outside the plan: ${id}`);
    return found;
  };

  const valueIndex = new Map<string, number>();
  let nextValue = 1;
  const valueOf = (value: unknown): number => {
    if (value === undefined || value === null) return 0;
    const key =
      JSON.stringify(value, (_key, item) =>
        typeof item === 'bigint' ? `bigint:${item.toString()}` : item,
      ) ?? 'null';
    const found = valueIndex.get(key);
    if (found !== undefined) return found;
    const index = nextValue;
    nextValue += 1;
    valueIndex.set(key, index);
    return index;
  };

  const deps: string[] = [];
  for (let index = 0; index < nodeIndex.size; index += 1) deps.push('{}');
  for (const edge of run.plan.edges) {
    deps[indexOf(edge.node)] = `{${edge.reads.map(indexOf).sort((a, b) => a - b).join(', ')}}`;
  }

  // The state a transaction starts from is not part of the plan, so it is taken
  // from the first read of each node that had not been written yet; everything
  // else starts at 0. The order and the edges are the plan's, never the trace's.
  const initial = new Array<number>(nodeIndex.size).fill(0);
  const written = new Set<number>();
  const seen = new Set<number>();
  for (const step of run.trace) {
    for (const read of step.reads) {
      const node = indexOf(read.node);
      if (!written.has(node) && !seen.has(node)) {
        initial[node] = valueOf(read.value);
        seen.add(node);
      }
    }
    written.add(indexOf(step.node));
  }

  if (wrongInitial) for (let index = 0; index < initial.length; index += 1) initial[index] = (initial[index] ?? 0) + 1000;

  const order = run.plan.order.map(indexOf).join(', ');
  const state = initial.join(', ');
  const trace = run.trace
    .map((step) => {
      const values = step.reads.map((read) => `${indexOf(read.node)} := ${valueOf(read.value)}`);
      return `Step(${indexOf(step.node)}, map[${values.join(', ')}], ${valueOf(step.value)})`;
    })
    .join(', ');

  return `
  // ${name}
  {
    var deps: seq<set<nat>> := [${deps.join(', ')}];
    var order: seq<nat> := [${order}];
    var state: seq<int> := [${state}];
    var trace: seq<Step> := [${trace}];
    if (${run.committed ? 'TraceCoversThePlan' : 'TraceFollowsThePlan'}(deps, order, state, trace)) {
      accepted := accepted + 1;
    } else {
      print "rejected: ${name}\\n";
      rejected := rejected + 1;
    }
  }`;
}

function runChecker(
  cases: readonly { name: string; run: Run; wrongInitial?: boolean }[],
): { accepted: number; rejected: number } {
  const directory = mkdtempSync(join(tmpdir(), 'formscript-trace-'));
  const file = join(directory, 'cases.dfy');
  const body = cases.map((entry) => caseToDafny(entry.name, entry.run, entry.wrongInitial)).join('\n');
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
  execFileSync(
    DAFNY,
    ['translate', 'js', '--no-verify', '--include-runtime', '--output', join(directory, 'cases'), file],
    { encoding: 'utf8', timeout: 300_000 },
  );
  const output = execFileSync(process.execPath, [join(directory, 'cases.js')], {
    encoding: 'utf8',
    timeout: 300_000,
    env: { ...process.env, NODE_PATH: join(ROOT, 'node_modules') },
  });
  const match = /accepted (\d+) rejected (\d+)/.exec(output);
  if (!match) throw new Error(`the checker printed no verdict: ${output}`);
  return { accepted: Number(match[1]), rejected: Number(match[2]) };
}

const INPUTS = [
  { path: ['price'], value: 10 },
  { path: ['quantity'], value: 2 },
];

const describeIfDafny = dafnyAvailable() ? describe : describe.skip;

describeIfDafny('the verified checker judges real engine traces', () => {
  it('accepts a trace that matches the plan the engine reported', () => {
    const run = runOf(FORM, INPUTS);
    expect(run.committed).toBe(true);
    expect(run.trace.length).toBeGreaterThan(0);
    const verdict = runChecker([{ name: 'honest', run }]);
    expect(verdict.rejected).toBe(0);
    expect(verdict.accepted).toBe(1);
  });

  it('rejects a step out of order', () => {
    const run = runOf(FORM, INPUTS);
    const trace = [...run.trace];
    [trace[0], trace[1]] = [trace[1] as TraceStep, trace[0] as TraceStep];
    expect(runChecker([{ name: 'order', run: { plan: run.plan, trace, committed: run.committed } }]).rejected).toBe(1);
  });

  it('rejects a missing step', () => {
    const run = runOf(FORM, INPUTS);
    expect(runChecker([{ name: 'missing', run: { plan: run.plan, trace: run.trace.slice(0, -1), committed: run.committed } }]).rejected).toBe(1);
  });

  it('rejects a repeated step', () => {
    const run = runOf(FORM, INPUTS);
    const trace = [run.trace[0] as TraceStep, ...run.trace];
    expect(runChecker([{ name: 'repeated', run: { plan: run.plan, trace, committed: run.committed } }]).rejected).toBe(1);
  });

  it('rejects a stale read', () => {
    const run = runOf(FORM, INPUTS);
    const index = run.trace.findIndex((step) => step.reads.length > 0);
    const trace = run.trace.map((step, at) =>
      at !== index ? step : { ...step, reads: step.reads.map((read) => ({ ...read, value: 'stale' })) },
    );
    expect(runChecker([{ name: 'stale', run: { plan: run.plan, trace, committed: run.committed } }]).rejected).toBe(1);
  });

  it('rejects a write recorded against the wrong node', () => {
    const run = runOf(FORM, INPUTS);
    const index = run.trace.findIndex((step) => step.reads.length > 0);
    const trace = run.trace.map((step, at) => (at !== index ? step : { ...step, value: 'wrong' }));
    expect(runChecker([{ name: 'wrong-write', run: { plan: run.plan, trace, committed: run.committed } }]).rejected).toBe(1);
  });


  it('would show a harness that got the initial state wrong', () => {
    // The one thing the harness takes from the trace rather than the plan is the
    // state a transaction starts from. This form makes that state matter: setting
    // `quantity` dirties `total`, which reads `price` — a node this transaction
    // never writes. A harness that guessed `price`'s initial value would be caught
    // here rather than passing quietly, which is what the second call checks.
    const CONTROL = `
form control version = "1.0" {
  field price { type = decimal }
  field quantity { type = integer }
  field total { type = decimal, value = price * quantity }
  output { total: decimal }
}
`;
    const run = runOf(CONTROL, [{ path: ['quantity'], value: 4 }]);
    expect(runChecker([{ name: 'control', run }]).rejected).toBe(0);
    expect(runChecker([{ name: 'control-wrong-initial', run, wrongInitial: true }]).rejected).toBe(1);
  });
});

interface CorpusDocument {
  readonly id: string;
  readonly corpus: string;
  readonly path: string;
  readonly filled: {
    readonly assignments: readonly { readonly path: readonly string[]; readonly value: unknown }[];
  };
}

interface Corpus {
  readonly documents: readonly CorpusDocument[];
}

const corpus = JSON.parse(readFileSync(join(ROOT, 'fixtures', 'corpus.json'), 'utf8')) as Corpus;

describeIfDafny('the verified checker accepts every corpus trace', () => {
  it('runs the corpus through the checker and accepts all of it', { timeout: 600_000 }, () => {
    const failures: string[] = [];
    let accepted = 0;
    const batch: { name: string; run: Run }[] = [];

    const flush = () => {
      if (batch.length === 0) return;
      const verdict = runChecker(batch);
      accepted += verdict.accepted;
      if (verdict.rejected > 0) {
        failures.push(`${verdict.rejected} of ${batch.length} traces rejected in this batch`);
      }
      batch.length = 0;
    };

    for (const document of corpus.documents) {
      const source = readFileSync(
        join(ROOT, 'corpus', 'forms', document.corpus, basename(document.path)),
        'utf8',
      );
      let run: Run;
      try {
        run = runOf(source, document.filled.assignments as never);
      } catch (error) {
        failures.push(`${document.id}: no trace: ${(error as Error).message}`);
        continue;
      }
      batch.push({ name: document.id.replace(/[^A-Za-z0-9-]/g, '-'), run });
      if (batch.length >= 40) flush();
    }
    flush();

    expect(failures).toEqual([]);
    expect(accepted).toBe(corpus.documents.length);
  });
});
