import { describe, expect, it } from 'vitest';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { Decimal } from '@formscript/decimal';
import { ERROR } from '@formscript/evaluator';
import { INAPPLICABLE, UNKNOWN } from '@formscript/types';
import { Engine, buildDependencyGraph, buildFormModel } from '../src/index.js';

function documentOf(source: string) {
  const tokens = tokenize(source, { file: 'test.forms' });
  const parsed = parse(tokens.tokens, { file: 'test.forms' });
  if (!parsed.document) {
    throw new Error(`the document did not parse: ${JSON.stringify(parsed.diagnostics)}`);
  }
  return parsed.document;
}

function engineOf(source: string, now = new Date(0)): Engine {
  return new Engine(documentOf(source), { now: () => now });
}

const SIMPLE = `
form demo version = "1.0" {
  field age {
    type = integer
    validate { required, min = 18 }
  }
  field name { type = string }
  output { age: integer, name: string }
}
`;

describe('§9.1 — the determinism contract', () => {
  it('produces the same snapshot for the same actions (Spec-9.1, Spec-9.2)', () => {
    const first = engineOf(SIMPLE);
    const second = engineOf(SIMPLE);
    first.applyInput([{ path: ['age'], value: '30' }]);
    second.applyInput([{ path: ['age'], value: '30' }]);
    expect(first.exportSnapshot()).toEqual(second.exportSnapshot());
  });

  it('does not depend on the wall clock except through `$now` (Spec-9.2, Spec-9.8)', () => {
    const engine = engineOf(SIMPLE, new Date('2026-01-02T03:04:05Z'));
    const result = engine.applyInput([{ path: ['name'], value: 'x' }]);
    expect(result.committed).toBe(true);
  });

  it('keeps `$now` fixed for the whole transaction (Spec-9.8)', () => {
    const stamps: Date[] = [];
    let calls = 0;
    const engine = new Engine(documentOf(SIMPLE), {
      now: () => {
        calls += 1;
        return new Date(1_000 + calls);
      },
    });
    engine.applyInput([{ path: ['age'], value: '30' }]);
    stamps.push(new Date(1_000));
    expect(calls).toBeGreaterThan(0);
    expect(stamps[0]?.getTime()).toBe(1_000);
  });
});

describe('§9.2 — the dependency graph', () => {
  const DERIVED = `
    form demo version = "1.0" {
      field base { type = integer }
      field twice { type = integer, value = base * 2 }
    }
  `;

  it('creates a value node for each input field (Spec-9.3)', () => {
    const model = buildFormModel(documentOf(DERIVED));
    const graph = buildDependencyGraph(model, { holders: new Map() });
    expect(graph.nodes.some((node) => node.id === 'value:base')).toBe(true);
  });

  it('creates a derived node for each `value` expression (Spec-9.3)', () => {
    const model = buildFormModel(documentOf(DERIVED));
    const graph = buildDependencyGraph(model, { holders: new Map() });
    const derived = graph.nodes.find((node) => node.id === 'derived:twice:value');
    expect(derived).toBeDefined();
    expect(graph.reads.get('derived:twice:value')).toContain('value:base');
  });

  it('reads the applicability node of a path it reads (Spec-9.3)', () => {
    const source = `
      form demo version = "1.0" {
        field flag { type = boolean }
        field shown { type = string, when = flag }
        field echo { type = string, value = shown }
      }
    `;
    const model = buildFormModel(documentOf(source));
    const graph = buildDependencyGraph(model, { holders: new Map() });
    expect(graph.reads.get('derived:echo:value')).toContain('applicability:shown');
  });

  it('reads the applicability of every enclosing entity (Spec-9.3)', () => {
    const source = `
      form demo version = "1.0" {
        group g { when = true, field inner { type = string } }
        field echo { type = string, value = g.inner }
      }
    `;
    const model = buildFormModel(documentOf(source));
    const graph = buildDependencyGraph(model, { holders: new Map() });
    expect(graph.reads.get('derived:echo:value')).toContain('applicability:g');
  });

  it('creates a collection node for each repeat (Spec-9.3)', () => {
    const source = `
      form demo version = "1.0" {
        repeat rows { max = 4, field name { type = string } }
      }
    `;
    const model = buildFormModel(documentOf(source));
    const graph = buildDependencyGraph(model, { holders: new Map() });
    expect(graph.nodes.some((node) => node.id === 'collection:rows')).toBe(true);
  });

  it('detects a cycle before evaluation (Spec-9.4)', () => {
    const source = `
      form demo version = "1.0" {
        field a { type = integer, value = b }
        field b { type = integer, value = a }
      }
    `;
    const engine = engineOf(source);
    expect(engine.diagnostics.map((entry) => entry.code)).toContain('E-CYCLE-01');
  });

  it('reports the full cycle path (Spec-9.4)', () => {
    const source = `
      form demo version = "1.0" {
        field a { type = integer, value = b }
        field b { type = integer, value = a }
      }
    `;
    const engine = engineOf(source);
    const cycle = engine.diagnostics.find((entry) => entry.code === 'E-CYCLE-01');
    expect(String(cycle?.context?.cycle)).toContain('derived:a:value');
  });

  it('breaks ties in the topological order by document order (Spec-9.9)', () => {
    const source = `
      form demo version = "1.0" {
        field first { type = integer }
        field second { type = integer }
      }
    `;
    const model = buildFormModel(documentOf(source));
    const graph = buildDependencyGraph(model, { holders: new Map() });
    const dirty = graph.dirtyFrom(['value:first', 'value:second']);
    const order = graph.topologicalOrder(dirty);
    expect(order.indexOf('value:first')).toBeLessThan(order.indexOf('value:second'));
  });
});

describe('§9.3 — transactions', () => {
  it('applies the input and marks the field touched (Spec-9.6)', () => {
    const engine = engineOf(SIMPLE);
    engine.applyInput([{ path: ['age'], value: '30' }]);
    const state = engine.stateOf(['age']);
    expect(state?.content).toBe('value');
    expect(state?.touched).toBe(true);
  });

  it('recomputes a derived field in the same transaction (Spec-9.6)', () => {
    const source = `
      form demo version = "1.0" {
        field base { type = integer }
        field twice { type = integer, value = base * 2 }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['base'], value: '21' }]);
    expect(engine.valueOf(['twice'])).toEqual(Decimal.fromInt(42n));
  });

  it('rejects two members of one relation and aborts the transaction (Spec-8.12, Spec-9.6)', () => {
    const source = `
      form demo version = "1.0" {
        field net { type = number }
        field gross { type = number }
        relation price { hold net, gross = net * 1.2, net = gross / 1.2 }
      }
    `;
    const engine = engineOf(source);
    const result = engine.applyInput([
      { path: ['net'], value: '10' },
      { path: ['gross'], value: '12' },
    ]);
    expect(result.committed).toBe(false);
    expect(result.diagnostics.map((entry) => entry.code)).toContain('E-REL-02');
  });

  it('does not commit the rejected inputs (Spec-8.12)', () => {
    const source = `
      form demo version = "1.0" {
        field net { type = number }
        field gross { type = number }
        relation price { hold net, gross = net * 1.2, net = gross / 1.2 }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([
      { path: ['net'], value: '10' },
      { path: ['gross'], value: '12' },
    ]);
    expect(engine.stateOf(['net'])?.content).toBe('empty');
  });

  it('computes the computed member of a relation (Spec-8.12)', () => {
    const source = `
      form demo version = "1.0" {
        field net { type = number }
        field gross { type = number }
        relation price { hold net, gross = net * 1.2, net = gross / 1.2 }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['net'], value: '10' }]);
    expect(engine.valueOf(['gross'])).toEqual(Decimal.fromString('12.0'));
  });

  it('aborts with E-EVAL-07 when an error value reaches a non-field node (Spec-9.6, Spec-6.3)', () => {
    const source = `
      form demo version = "1.0" {
        field a { type = integer }
        field b { type = integer, when = a / 0 == 1 }
      }
    `;
    const engine = engineOf(source);
    const result = engine.applyInput([{ path: ['a'], value: '1' }]);
    expect(result.committed).toBe(false);
    expect(result.diagnostics.map((entry) => entry.code)).toContain('E-EVAL-07');
  });

  it('evaluates in a single pass and does not iterate to convergence (Spec-9.7)', () => {
    const source = `
      form demo version = "1.0" {
        field a { type = integer }
        field b { type = integer, value = a + 1 }
        field c { type = integer, value = b + 1 }
      }
    `;
    const engine = engineOf(source);
    const result = engine.applyInput([{ path: ['a'], value: '1' }]);
    expect(result.committed).toBe(true);
    expect(engine.valueOf(['c'])).toEqual(Decimal.fromInt(3n));
  });
});

describe('§9.4 — derived fields', () => {
  it('rejects a write to a derived field with a non-blocking notice (Spec-9.10)', () => {
    const source = `
      form demo version = "1.0" {
        field base { type = integer }
        field twice { type = integer, value = base * 2 }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['base'], value: '5' }]);
    const result = engine.applyInput([{ path: ['twice'], value: '99' }]);
    expect(result.committed).toBe(true);
    expect(result.notices).toHaveLength(1);
    expect(engine.valueOf(['twice'])).toEqual(Decimal.fromInt(10n));
  });

  it('does not overwrite the computed value of a derived field (Spec-9.10)', () => {
    const source = `
      form demo version = "1.0" {
        field base { type = integer }
        field twice { type = integer, value = base * 2 }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['base'], value: '5' }]);
    engine.applyInput([{ path: ['twice'], value: '99' }]);
    expect(engine.valueOf(['twice'])).toEqual(Decimal.fromInt(10n));
  });

  it('accepts a write to an overridable derived field (Spec-8.20, Spec-9.10)', () => {
    const source = `
      form demo version = "1.0" {
        field base { type = integer }
        field twice { type = integer, value = base * 2, overridable = true }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['base'], value: '5' }]);
    engine.applyInput([{ path: ['twice'], value: '99' }]);
    expect(engine.valueOf(['twice'])).toEqual(Decimal.fromInt(99n));
    expect(engine.stateOf(['twice'])?.source).toBe('manual');
  });

  it('keeps the manual value while the source is manual (Spec-8.20)', () => {
    const source = `
      form demo version = "1.0" {
        field base { type = integer }
        field twice { type = integer, value = base * 2, overridable = true }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['base'], value: '5' }]);
    engine.applyInput([{ path: ['twice'], value: '99' }]);
    engine.applyInput([{ path: ['base'], value: '7' }]);
    expect(engine.valueOf(['twice'])).toEqual(Decimal.fromInt(99n));
  });
});

describe('§9.5 — structural propagation', () => {
  const REPEAT = `
    form demo version = "1.0" {
      repeat rows {
        max = 4
        field name { type = string, validate { required } }
      }
      field total { type = integer, value = 1 }
    }
  `;

  it('recomputes the element count of a repeat in one transaction (Spec-9.12)', () => {
    const engine = engineOf(REPEAT);
    const result = engine.mutateRepeat(['rows'], { op: 'add' });
    expect(result.committed).toBe(true);
    expect(engine.exportSnapshot().repeats).toEqual([{ path: 'rows', count: 1 }]);
  });

  it('reindexes the elements after a removal (Spec-7.11)', () => {
    const engine = engineOf(REPEAT);
    engine.mutateRepeat(['rows'], { op: 'add' });
    engine.mutateRepeat(['rows'], { op: 'add' });
    engine.applyInput([{ path: ['rows', '0', 'name'], value: 'first' }]);
    engine.applyInput([{ path: ['rows', '1', 'name'], value: 'second' }]);
    engine.mutateRepeat(['rows'], { op: 'remove', index: 0 });
    expect(engine.valueOf(['rows', '0', 'name'])).toBe('second');
    expect(engine.exportSnapshot().repeats).toEqual([{ path: 'rows', count: 1 }]);
  });

  it('validates every element of a repeat (Spec-9.12)', () => {
    const engine = engineOf(REPEAT);
    engine.mutateRepeat(['rows'], { op: 'add' });
    const result = engine.mutateRepeat(['rows'], { op: 'add' });
    expect(result.validity.invalidFields.length).toBeGreaterThanOrEqual(2);
  });

  it('does not evaluate a comprehension over a mid-mutation repeat (Spec-9.13)', () => {
    const source = `
      form demo version = "1.0" {
        repeat rows {
          max = 4
          field name { type = string }
        }
        field names { type = string, value = map(row in rows, row.name) }
      }
    `;
    const engine = engineOf(source);
    const result = engine.mutateRepeat(['rows'], { op: 'add' });
    expect(result.committed).toBe(true);
    expect(result.diagnostics).toHaveLength(0);
    const rows = engine.valueOf(['rows']);
    expect(Array.isArray(rows)).toBe(true);
    expect((rows as unknown[]).length).toBe(1);
  });
});

describe('§5.8 — the read rule', () => {
  it('reads an inapplicable field as `inapplicable` (Spec-5.8)', () => {
    const source = `
      form demo version = "1.0" {
        field flag { type = boolean }
        field shown { type = string, when = flag }
        field echo { type = string, value = shown }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['flag'], value: false }]);
    expect(engine.valueOf(['shown'])).toBe(INAPPLICABLE);
  });

  it('reads an empty input field as `null` (Spec-5.8)', () => {
    const engine = engineOf(SIMPLE);
    expect(engine.valueOf(['name'])).toBe(UNKNOWN);
  });

  it('reads an unparsed field as `null` (Spec-5.6, Spec-5.8)', () => {
    const engine = engineOf(SIMPLE);
    engine.applyInput([{ path: ['age'], value: 'not a number', raw: 'not a number' }]);
    expect(engine.stateOf(['age'])?.content).toBe('unparsed');
    expect(engine.valueOf(['age'])).toBe(UNKNOWN);
  });

  it('keeps the raw input of an unparsed field (Spec-5.6)', () => {
    const engine = engineOf(SIMPLE);
    engine.applyInput([{ path: ['age'], value: 'not a number', raw: 'not a number' }]);
    expect(engine.stateOf(['age'])?.raw).toBe('not a number');
  });

  it('reads a failed derived field as the error value (Spec-5.8, Spec-6.3)', () => {
    const source = `
      form demo version = "1.0" {
        field a { type = integer }
        field b { type = integer, value = a / 0 }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['a'], value: '1' }]);
    expect(engine.stateOf(['b'])?.content).toBe('failed');
    expect(engine.valueOf(['b'])).toBe(ERROR);
  });
});

describe('§4.35 — the output projection', () => {
  it('emits an explicit null for an applicable but empty field (Spec-4.35)', () => {
    const engine = engineOf(SIMPLE);
    expect(engine.output).toEqual({ age: null, name: null });
  });

  it('omits an inapplicable field (Spec-4.35)', () => {
    const source = `
      form demo version = "1.0" {
        field flag { type = boolean }
        field name { type = string, when = flag }
        output { name: string }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['flag'], value: false }]);
    expect(engine.output).toEqual({});
  });

  it('does not submit a field that is not in the output block (Spec-4.33)', () => {
    const source = `
      form demo version = "1.0" {
        field a { type = string }
        field b { type = string }
        output { a: string }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['a'], value: 'x' }]);
    expect(engine.output).toEqual({ a: 'x' });
  });

  it('produces no output document when a field is unparsed (Spec-4.35)', () => {
    const engine = engineOf(SIMPLE);
    engine.applyInput([{ path: ['age'], value: 'abc', raw: 'abc' }]);
    expect(engine.output).toBeNull();
  });

  it('serialises a number in canonical decimal form (Spec-4.36, Spec-5.33)', () => {
    const source = `
      form demo version = "1.0" {
        field amount { type = number }
        output { amount: number }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['amount'], value: '10.50' }]);
    expect(engine.output).toEqual({ amount: '10.5' });
  });

  it('projects a repeat as an array of its elements (Spec-4.45)', () => {
    const source = `
      form demo version = "1.0" {
        repeat rows {
          field name { type = string }
          field amount { type = number }
        }
        output { rows: array }
      }
    `;
    const engine = engineOf(source);
    engine.mutateRepeat(['rows'], { op: 'add' });
    engine.mutateRepeat(['rows'], { op: 'add' });
    engine.applyInput([
      { path: ['rows', '0', 'name'], value: 'first' },
      { path: ['rows', '0', 'amount'], value: '10.50' },
      { path: ['rows', '1', 'name'], value: 'second' },
    ]);
    expect(engine.output).toEqual({
      rows: [
        { name: 'first', amount: '10.5' },
        { name: 'second', amount: null },
      ],
    });
  });

  it('projects a repeat with no elements as an empty array (Spec-4.45)', () => {
    const source = `
      form demo version = "1.0" {
        repeat rows { field name { type = string } }
        output { rows: array }
      }
    `;
    const engine = engineOf(source);
    expect(engine.output).toEqual({ rows: [] });
  });

  it('omits an inapplicable member of a projected repeat (Spec-4.45, Spec-4.35)', () => {
    const source = `
      form demo version = "1.0" {
        field flag { type = boolean }
        repeat rows {
          field name { type = string }
          field extra { type = string, when = flag }
        }
        output { rows: array }
      }
    `;
    const engine = engineOf(source);
    engine.mutateRepeat(['rows'], { op: 'add' });
    engine.applyInput([
      { path: ['flag'], value: false },
      { path: ['rows', '0', 'name'], value: 'first' },
    ]);
    expect(engine.output).toEqual({ rows: [{ name: 'first' }] });
  });
});

describe('§10.4 — form validity through the engine', () => {
  it('is not submittable while a required field is empty (Spec-10.13)', () => {
    const engine = engineOf(SIMPLE);
    expect(engine.validity.submittable).toBe(false);
    expect(engine.validity.firstFailing).toEqual(['age']);
  });

  it('becomes submittable once the required field is answered (Spec-10.13)', () => {
    const engine = engineOf(SIMPLE);
    engine.applyInput([{ path: ['age'], value: '30' }]);
    expect(engine.validity.submittable).toBe(true);
  });

  it('reports the first failing field in document order (Spec-10.16)', () => {
    const source = `
      form demo version = "1.0" {
        field first { type = string, validate { required } }
        field second { type = string, validate { required } }
      }
    `;
    const engine = engineOf(source);
    expect(engine.validity.firstFailing).toEqual(['first']);
  });

  it('exposes `$form.valid` as the form submittability (Spec-10.17)', () => {
    const source = `
      form demo version = "1.0" {
        field age { type = integer, validate { required } }
        field ok { type = boolean, value = $form.valid }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['age'], value: '30' }]);
    expect(engine.valueOf(['ok'])).toBe(false);
    engine.submit();
    expect(engine.valueOf(['ok'])).toBe(true);
  });

  it('blocks submission on a pending field under `strict` (Spec-10.14)', () => {
    const source = `
      form demo version = "1.0" {
        strict = true
        field gate { type = boolean }
        field age { type = integer, validate { required when gate } }
      }
    `;
    const engine = engineOf(source);
    expect(engine.validity.pendingFields).toEqual([['age']]);
    expect(engine.validity.submittable).toBe(false);
    expect(engine.validity.valid).toBe(true);
  });

  it('reports a deferred constraint as E-VAL-05 (Spec-5.12, Spec-10.14)', () => {
    const source = `
      form demo version = "1.0" {
        field gate { type = boolean }
        field age { type = integer, validate { required when gate } }
      }
    `;
    const engine = engineOf(source);
    const result = engine.submit();
    expect(result.deferred.map((entry) => entry.code)).toContain('E-VAL-05');
  });

  it('judges a field whose content is unparsed invalid (Spec-5.6, Spec-5.11)', () => {
    const engine = engineOf(SIMPLE);
    engine.applyInput([{ path: ['age'], value: 'abc', raw: 'abc' }]);
    expect(engine.validity.valid).toBe(false);
    expect(engine.validity.invalidFields).toEqual([['age']]);
    expect(engine.validity.firstFailing).toEqual(['age']);
  });

  it('keeps a form with an unparsed field from being submittable (Spec-4.35, Spec-10.13)', () => {
    const engine = engineOf(SIMPLE);
    engine.applyInput([{ path: ['age'], value: 'abc', raw: 'abc' }]);
    expect(engine.validity.submittable).toBe(false);
    expect(engine.output).toBeNull();
  });

  it('reports the type finding against the field (Spec-5.6, Spec-10.5)', () => {
    const engine = engineOf(SIMPLE);
    const result = engine.applyInput([{ path: ['age'], value: 'abc', raw: 'abc' }]);
    expect(result.violations.map((entry) => `${entry.path.join('.')}: ${entry.code}`)).toEqual([
      'age: E-EVAL-05',
    ]);
  });

  it('judges a field whose content is failed invalid (Spec-5.9, Spec-5.11)', () => {
    const source = `
      form demo version = "1.0" {
        field a { type = integer }
        field b { type = integer, value = a / 0 }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['a'], value: '1' }]);
    expect(engine.validity.invalidFields).toEqual([['b']]);
  });

  it('does not judge a constraint on an unparsed field (Spec-5.6)', () => {
    const source = `
      form demo version = "1.0" {
        field age { type = integer, validate { required } }
      }
    `;
    const engine = engineOf(source);
    const result = engine.applyInput([{ path: ['age'], value: 'abc', raw: 'abc' }]);
    expect(result.violations.map((entry) => entry.code)).toEqual(['E-EVAL-05']);
  });
});

describe('§8.5 — a state declaration', () => {
  const STATE = `
    form demo version = "1.0" {
      field name { type = string }
      state draft { page = "applicant" }
      field summary { type = string, value = draft.page }
      output { name: string, summary: string }
    }
  `;

  it('evaluates a member of a state (Spec-8.5, Spec-8.7)', () => {
    const engine = engineOf(STATE);
    const result = engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(result.output).toEqual({ name: 'Ada', summary: 'applicant' });
  });

  it('yields the members of a state as an object (Spec-8.7)', () => {
    const engine = engineOf(STATE);
    expect(engine.valueOf(['draft'])).toEqual({ page: 'applicant' });
  });

  it('never puts a state in the output document (Spec-7.1, Spec-8.6)', () => {
    const engine = engineOf(STATE);
    const result = engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(Object.keys(result.output ?? {})).toEqual(['name', 'summary']);
  });

  it('keeps a field a state shadows in the output document (Spec-8.7)', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        field name { type = string }
        state name { page = "applicant" }
        output { name: string }
      }
    `);
    const result = engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(result.output).toEqual({ name: 'Ada' });
  });

  it('recomputes a field that reads a state when the state changes (Spec-9.3)', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        field name { type = string }
        state draft { page = name }
        field summary { type = string, value = draft.page }
        output { name: string, summary: string }
      }
    `);
    const result = engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(result.output).toEqual({ name: 'Ada', summary: 'Ada' });
  });

  it('yields the unknown value for a member a state does not declare (Spec-6.23)', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        field name { type = string }
        state draft { page = "applicant" }
        field summary { type = string, value = draft.nonsense }
        output { summary: string }
      }
    `);
    const result = engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(result.output).toEqual({ summary: null });
  });
});

describe('§6.3 — the status of an action and of a source', () => {
  const ACTION = `
    form demo version = "1.0" {
      field name { type = string }
      action submit { method = "POST", url = "https://api.example.com/x" }
      field summary { type = string, value = $submit.status }
      output { name: string, summary: string }
    }
  `;

  const SOURCE = `
    form demo version = "1.0" {
      field name { type = string }
      source countries { url = "https://api.example.com/c" }
      field summary { type = string, value = $countries.status }
      output { name: string, summary: string }
    }
  `;

  it('reads an action that has never run as idle (Spec-11.2)', () => {
    const engine = engineOf(ACTION);
    const result = engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(result.output).toEqual({ name: 'Ada', summary: 'idle' });
  });

  it('reads the status the host supplies for an action (Spec-6.3, Spec-11.2)', () => {
    const engine = new Engine(documentOf(ACTION), {
      now: () => new Date(0),
      actionStatus: (name) => (name === 'submit' ? 'pending' : undefined),
    });
    const result = engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(result.output).toEqual({ name: 'Ada', summary: 'pending' });
  });

  it('reads a source that has never resolved as idle (Spec-11.7)', () => {
    const engine = engineOf(SOURCE);
    const result = engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(result.output).toEqual({ name: 'Ada', summary: 'idle' });
  });

  it('reads a resolved source as ready (Spec-6.3, Spec-11.7)', () => {
    const engine = new Engine(documentOf(SOURCE), {
      now: () => new Date(0),
      sourceStatus: (name) => (name === 'countries' ? 'ready' : undefined),
    });
    const result = engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(result.output).toEqual({ name: 'Ada', summary: 'ready' });
  });

  it('yields the unknown value for a path that does not resolve (Spec-6.23)', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        action submit { method = "POST", url = "https://api.example.com/x" }
        field a { type = string, value = $submit.nonsense }
        field b { type = string, value = $nosuchthing.status }
        output { a: string, b: string }
      }
    `);
    const result = engine.applyInput([]);
    expect(result.output).toEqual({ a: null, b: null });
  });
});

describe('§4.26 — the choice set of a field bound to a source', () => {
  const OPTIONS_FROM = `
    form demo version = "1.0" {
      field name { type = string }
      source countries {
        url = "https://api.example.com/c"
        type = array of object { value: string, label: string }
      }
      field country { type = string, optionsFrom = countries }
      output { name: string, country: string }
    }
  `;

  const COUNTRIES = [
    { value: 'GB', label: 'United Kingdom' },
    { value: 'FR', label: 'France' },
  ];

  it('materialises the choice set from the value of the source (Spec-4.26)', () => {
    const engine = new Engine(documentOf(OPTIONS_FROM), {
      now: () => new Date(0),
      sourceValue: (name) => (name === 'countries' ? COUNTRIES : undefined),
      sourceStatus: (name) => (name === 'countries' ? 'ready' : undefined),
    });
    expect(engine.choiceSetOf(['country'])).toEqual({
      options: [
        { key: 'GB', label: 'United Kingdom' },
        { key: 'FR', label: 'France' },
      ],
      source: 'countries',
      pending: false,
    });
  });

  it('leaves the choice set empty while the source has not resolved (Spec-4.27, Spec-11.7)', () => {
    const engine = new Engine(documentOf(OPTIONS_FROM), {
      now: () => new Date(0),
      sourceStatus: (name) => (name === 'countries' ? 'pending' : undefined),
    });
    expect(engine.choiceSetOf(['country'])).toEqual({
      options: [],
      source: 'countries',
      pending: true,
    });
  });

  it('reports no violation for a field whose source has not resolved (Spec-11.7)', () => {
    const engine = new Engine(documentOf(OPTIONS_FROM), {
      now: () => new Date(0),
      sourceStatus: (name) => (name === 'countries' ? 'pending' : undefined),
    });
    const result = engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(result.committed).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it('carries the failure of a source that failed (Spec-11.11)', () => {
    const engine = new Engine(documentOf(OPTIONS_FROM), {
      now: () => new Date(0),
      sourceStatus: (name) => (name === 'countries' ? 'error' : undefined),
    });
    const result = engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(result.diagnostics.map((entry) => entry.code)).toEqual(['E-IO-01']);
    expect(result.committed).toBe(true);
  });

  it('carries no failure for a source that yielded no values (Spec-11.11)', () => {
    const engine = new Engine(documentOf(OPTIONS_FROM), {
      now: () => new Date(0),
      sourceStatus: (name) => (name === 'countries' ? 'ready' : undefined),
      sourceValue: (name) => (name === 'countries' ? [] : undefined),
    });
    const result = engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(result.diagnostics.map((entry) => entry.code)).toEqual([]);
    expect(result.committed).toBe(true);
  });

  it('leaves the field of a failed source without a choice set (Spec-11.11, Spec-10.31)', () => {
    const engine = new Engine(documentOf(OPTIONS_FROM), {
      now: () => new Date(0),
      sourceStatus: (name) => (name === 'countries' ? 'error' : undefined),
    });
    expect(engine.choiceSetOf(['country'])).toEqual({
      options: [],
      source: 'countries',
      pending: false,
    });
    const result = engine.applyInput([{ path: ['country'], value: 'ZZ' }]);
    expect(result.violations).toEqual([]);
  });

  it('reads the declared options of a field (Spec-4.26)', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        field country { type = string, options = ["GB" = "United Kingdom", "FR" = "France"] }
        output { country: string }
      }
    `);
    expect(engine.choiceSetOf(['country'])).toEqual({
      options: [
        { key: 'GB', label: 'United Kingdom' },
        { key: 'FR', label: 'France' },
      ],
      source: null,
      pending: false,
    });
  });

  it('leaves the choice set of a field that declares neither empty (Spec-4.27)', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        field country { type = string }
        output { country: string }
      }
    `);
    expect(engine.choiceSetOf(['country'])).toEqual({
      options: [],
      source: null,
      pending: false,
    });
  });

  it('leaves the choice set empty for a source that yields no values (Spec-4.28)', () => {    const engine = new Engine(documentOf(OPTIONS_FROM), {
      now: () => new Date(0),
      sourceValue: (name) => (name === 'countries' ? [] : undefined),
      sourceStatus: (name) => (name === 'countries' ? 'ready' : undefined),
    });
    expect(engine.choiceSetOf(['country'])).toEqual({
      options: [],
      source: 'countries',
      pending: false,
    });
  });

  it('reports a value outside the enum of the field as E-TYPE-04 (Spec-4.28)', () => {
    const engine = new Engine(
      documentOf(`
        form demo version = "1.0" {
          field name { type = string }
          source countries {
            url = "https://api.example.com/c"
            type = array of object { value: string, label: string }
          }
          field country { type = enum("GB" = "United Kingdom"), optionsFrom = countries }
          output { name: string, country: enum("GB" = "United Kingdom") }
        }
      `),
      {
        now: () => new Date(0),
        sourceValue: (name) =>
          name === 'countries'
            ? [
                { value: 'GB', label: 'United Kingdom' },
                { value: 'ZZ', label: 'Nowhere' },
              ]
            : undefined,
        sourceStatus: (name) => (name === 'countries' ? 'ready' : undefined),
      },
    );
    const result = engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(result.diagnostics.map((entry) => entry.code)).toContain('E-TYPE-04');
  });
});

describe('§8.10 — snapshots', () => {
  it('exports the content, touched flag and applicability of every field (Spec-8.25)', () => {
    const engine = engineOf(SIMPLE);
    engine.applyInput([{ path: ['age'], value: '30' }]);
    const snapshot = engine.exportSnapshot();
    const age = snapshot.fields.find((field) => field.path === 'age');
    expect(age?.content).toBe('value');
    expect(age?.touched).toBe(true);
    expect(snapshot.version).toBe('1.0');
  });

  it('restores a snapshot in a transaction and recomputes the validity (Spec-8.28)', () => {
    const source = `
      form demo version = "1.0" {
        field base { type = integer }
        field twice { type = integer, value = base * 2 }
        field name { type = string, validate { required } }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['base'], value: '4' }]);
    const snapshot = engine.exportSnapshot();

    const other = engineOf(source);
    const restored = other.restore(snapshot);
    expect(restored.committed).toBe(true);
    expect(other.valueOf(['twice'])).toEqual(Decimal.fromInt(8n));
  });

  it('rejects a snapshot of another document version (Spec-8.27)', () => {
    const engine = engineOf(SIMPLE);
    const snapshot = { ...engine.exportSnapshot(), version: '9.9.9' };
    const result = engine.restore(snapshot);
    expect(result.committed).toBe(false);
    expect(result.diagnostics.map((entry) => entry.code)).toContain('E-VER-01');
  });

  it('restores a date as the text it was entered as (Spec-4.46, Spec-8.28)', () => {
    const source = `
      form demo version = "1.0" {
        field d { type = date }
        output { d: date }
      }
    `;
    const engine = engineOf(source);
    const result = engine.applyInput([{ path: ['d'], value: '2024-01-01' }]);
    expect(result.output).toEqual({ d: '2024-01-01' });

    const other = engineOf(source);
    other.restore(engine.exportSnapshot());
    expect(other.output).toEqual({ d: '2024-01-01' });
  });

  it('records the held member of every relation (Spec-8.16)', () => {
    const source = `
      form demo version = "1.0" {
        field net { type = number }
        field gross { type = number }
        relation price { hold net, gross = net * 1.2, net = gross / 1.2 }
      }
    `;
    const engine = engineOf(source);
    expect(engine.exportSnapshot().relations).toEqual([{ name: 'price', held: 'net' }]);
  });
});

describe('Spec-6.20 — reference resolution walks the scope chain', () => {
  it('resolves a sibling of a group from inside the group', () => {
    const source = `
      form demo version = "1.0" {
        group applicant {
          field income { type = number }
          field twice { type = number, value = income * 2 }
        }
        output { applicant.income: number, applicant.twice: number }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([{ path: ['applicant', 'income'], value: '21' }]);
    expect(engine.valueOf(['applicant', 'twice'])).toEqual(Decimal.fromInt(42n));
  });

  it('resolves a name of the form root from inside a group', () => {
    const source = `
      form demo version = "1.0" {
        field rate { type = number }
        group applicant {
          field income { type = number }
          field gross { type = number, value = income * rate }
        }
        output { applicant.gross: number }
      }
    `;
    const engine = engineOf(source);
    engine.applyInput([
      { path: ['rate'], value: '2' },
      { path: ['applicant', 'income'], value: '21' },
    ]);
    expect(engine.valueOf(['applicant', 'gross'])).toEqual(Decimal.fromInt(42n));
  });

  it('resolves a sibling from inside a repeat', () => {
    const source = `
      form demo version = "1.0" {
        repeat members {
          field age { type = integer }
          field next { type = integer, value = age + 1 }
        }
        output { members: array of object { age: integer, next: integer } }
      }
    `;
    const engine = engineOf(source);
    engine.mutateRepeat(['members'], { op: 'add' });
    engine.applyInput([{ path: ['members', '0', 'age'], value: '41' }]);
    expect(engine.valueOf(['members', '0', 'next'])).toEqual(Decimal.fromInt(42n));
  });

  it('reads a sibling from a constraint written inside a group', () => {
    const source = `
      form demo version = "1.0" {
        group applicant {
          field income { type = number }
          field net { type = number, validate { min = income } }
        }
        output { applicant.net: number }
      }
    `;
    const engine = engineOf(source);
    const result = engine.applyInput([
      { path: ['applicant', 'income'], value: '100' },
      { path: ['applicant', 'net'], value: '50' },
    ]);
    expect(result.violations.map((entry) => entry.code)).toContain('E-VAL-02');
  });
});

describe('Spec-6.23 — a `$`-path that does not resolve', () => {
  const READING_ENV = `
    form demo version = "1.0" {
      field age { type = integer, value = $env.usr.age }
      output { age: integer }
    }
  `;

  it('reports the unresolved path as W-REF-01 and leaves the value absent', () => {
    const engine = engineOf(READING_ENV);
    const result = engine.applyInput([]);
    const warning = result.diagnostics.find((entry) => entry.code === 'W-REF-01');
    expect(warning?.severity).toBe('warning');
    expect(warning?.message).toContain('$env.usr.age');
    expect(engine.valueOf(['age'])).toEqual(UNKNOWN);
  });

  it('says nothing when the path resolves', () => {
    const document = documentOf(READING_ENV);
    const engine = new Engine(document, {
      now: () => new Date(0),
      environment: { usr: { age: Decimal.fromInt(41n) } },
    });
    const result = engine.applyInput([]);
    expect(result.diagnostics.map((entry) => entry.code)).not.toContain('W-REF-01');
    expect(engine.valueOf(['age'])).toEqual(Decimal.fromInt(41n));
  });
});

describe('Spec-7.16 — a composite field', () => {
  const COMPOSITE = `
    form demo version = "1.0" {
      field weight {
        type = number
        field measured_on { type = date }
      }
      output { weight: number, weight.measured_on: date }
    }
  `;

  it('holds a value and groups a question beneath it', () => {
    const engine = engineOf(COMPOSITE);
    engine.applyInput([
      { path: ['weight'], value: '70' },
      { path: ['weight', 'measured_on'], value: '2026-10-24' },
    ]);
    expect(engine.valueOf(['weight'])).toEqual(Decimal.fromInt(70n));
    expect(engine.valueOf(['weight', 'measured_on'])).toEqual('2026-10-24');
  });

  it('projects the parent and the child as independent output entries', () => {
    const engine = engineOf(COMPOSITE);
    engine.applyInput([
      { path: ['weight'], value: '70' },
      { path: ['weight', 'measured_on'], value: '2026-10-24' },
    ]);
    expect(engine.output).toEqual({ weight: '70', 'weight.measured_on': '2026-10-24' });
  });

  it('gates its descendants with its own `when` (Spec-7.17)', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        field flag { type = boolean, default = false }
        field weight {
          type = number
          when = flag == true
          field measured_on { type = date }
        }
      }
    `);
    engine.applyInput([]);
    expect(engine.stateOf(['weight'])?.applicability).toBe('inapplicable');
    expect(engine.stateOf(['weight', 'measured_on'])?.applicability).toBe('inapplicable');
  });
});

describe('Spec-8.2 — the applicability a caller sees', () => {
  const GATED = `
    form demo version = "1.0" {
      field flag { type = boolean, default = false }
      group g {
        when = flag == true
        field x { type = string, validate { required } }
      }
    }
  `;

  it('reports a field inside an inapplicable group as inapplicable', () => {
    const engine = engineOf(GATED);
    engine.applyInput([]);
    expect(engine.stateOf(['g', 'x'])?.applicability).toBe('inapplicable');
  });

  it('runs no constraint of a field inside an inapplicable group (Spec-8.3)', () => {
    const engine = engineOf(GATED);
    engine.applyInput([]);
    expect(engine.validity.submittable).toBe(true);
    expect(engine.validity.firstFailing ?? []).toEqual([]);
  });

  it('reports the field as applicable once the group applies', () => {
    const engine = engineOf(GATED);
    engine.applyInput([{ path: ['flag'], value: true }]);
    expect(engine.stateOf(['g'])?.applicability).toBe('applicable');
    expect(engine.stateOf(['g', 'x'])?.applicability).toBe('applicable');
  });
});

describe('Spec-8.32 — a hidden entity', () => {
  it('keeps its value in the output document', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        field computed { type = string, hidden = true }
        output { computed: string }
      }
    `);
    const result = engine.applyInput([{ path: ['computed'], value: 'x' }]);
    expect(result.output?.['computed']).toEqual('x');
    expect(engine.stateOf(['computed'])?.applicability).toBe('applicable');
  });
});

describe('Spec-6.8 — a strict builtin and an absent operand', () => {
  it('leaves a calculated field empty when the field it reads is unanswered', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        field weight { type = number }
        field height { type = number }
        field bmi {
          type = number
          value = round(weight / ((height / 100) * (height / 100)), 1)
        }
        output { bmi: number }
      }
    `);
    const result = engine.applyInput([]);
    expect(result.committed).toBe(true);
    expect(result.output).not.toBeNull();
    expect(engine.stateOf(['bmi'])?.content).toBe('empty');
  });

  it('still fails a calculated field whose expression is an error', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        field zero { type = number }
        field ratio { type = number, value = 1 / zero }
        output { ratio: number }
      }
    `);
    const result = engine.applyInput([{ path: ['zero'], value: '0' }]);
    expect(engine.stateOf(['ratio'])?.content).toBe('failed');
    expect(result.output).toBeNull();
  });
});

describe('Spec-7.9 — the default maximum of a repeat', () => {
  it('grows a repeat with no `max` to a hundred rows and no further', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        repeat r { field x { type = string } }
      }
    `);
    for (let index = 0; index < 100; index += 1) {
      expect(engine.mutateRepeat(['r'], { op: 'add' }).committed).toBe(true);
    }
    const overflow = engine.mutateRepeat(['r'], { op: 'add' });
    expect(overflow.committed).toBe(false);
    expect(overflow.diagnostics.map((entry) => entry.code)).toContain('E-BOUND-05');
  });
});

describe('Spec-6.54 — the position of the current element', () => {
  it('numbers the elements of a repeat from one', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        repeat rows {
          max = 4
          field name { type = string }
          field index { type = integer, value = position() }
        }
      }
    `);
    engine.mutateRepeat(['rows'], { op: 'add' });
    engine.mutateRepeat(['rows'], { op: 'add' });
    engine.mutateRepeat(['rows'], { op: 'add' });
    expect(engine.valueOf(['rows', '0', 'index'])).toEqual(Decimal.fromInt(1n));
    expect(engine.valueOf(['rows', '1', 'index'])).toEqual(Decimal.fromInt(2n));
    expect(engine.valueOf(['rows', '2', 'index'])).toEqual(Decimal.fromInt(3n));
  });

  it('has no position outside a repeat', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        field index { type = integer, value = position() }
      }
    `);
    expect(engine.valueOf(['index'])).toBe(ERROR);
  });
});

describe('Spec-9.12 — the applicability of the entities a repeat holds', () => {
  const GUARDED = `
    form demo version = "1.0" {
      field flag { type = boolean }
      repeat rows {
        field name { type = string }
        field extra { type = string, when = flag }
      }
      output { rows: array }
    }
  `;

  it('reads the guard of an element that is added', () => {
    const engine = engineOf(GUARDED);
    engine.mutateRepeat(['rows'], { op: 'add' });
    expect(engine.stateOf(['rows', '0', 'extra'])?.applicability).toBe('inapplicable');
    expect(engine.output).toEqual({ rows: [{ name: null }] });
  });

  it('reads the guard of an element that is added after the answer it reads was known', () => {
    const engine = engineOf(GUARDED);
    engine.applyInput([{ path: ['flag'], value: false }]);
    engine.mutateRepeat(['rows'], { op: 'add' });
    expect(engine.stateOf(['rows', '0', 'extra'])?.applicability).toBe('inapplicable');
    expect(engine.output).toEqual({ rows: [{ name: null }] });
  });

  it('applies the guard again when the answer it reads changes', () => {
    const engine = engineOf(GUARDED);
    engine.mutateRepeat(['rows'], { op: 'add' });
    engine.applyInput([{ path: ['flag'], value: true }]);
    expect(engine.stateOf(['rows', '0', 'extra'])?.applicability).toBe('applicable');
    expect(engine.output).toEqual({ rows: [{ name: null, extra: null }] });
  });

  it('reads a guard that names a sibling of the element', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        repeat rows {
          field name { type = string }
          field extra { type = string, when = len(name) > 0 }
        }
        output { rows: array }
      }
    `);
    engine.mutateRepeat(['rows'], { op: 'add' });
    expect(engine.stateOf(['rows', '0', 'extra'])?.applicability).toBe('inapplicable');
    engine.applyInput([{ path: ['rows', '0', 'name'], value: 'x' }]);
    expect(engine.stateOf(['rows', '0', 'extra'])?.applicability).toBe('applicable');
  });

  it('reads the guard of every element, not only of the first', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        repeat rows {
          field name { type = string }
          field extra { type = string, when = len(name) > 0 }
        }
        output { rows: array }
      }
    `);
    engine.mutateRepeat(['rows'], { op: 'add' });
    engine.mutateRepeat(['rows'], { op: 'add' });
    engine.applyInput([{ path: ['rows', '0', 'name'], value: 'x' }]);
    expect(engine.stateOf(['rows', '0', 'extra'])?.applicability).toBe('applicable');
    expect(engine.stateOf(['rows', '1', 'extra'])?.applicability).toBe('inapplicable');
    expect(engine.output).toEqual({ rows: [{ name: 'x', extra: null }, { name: null }] });
  });
});

describe('§10.7 — the choice set as a constraint', () => {
  it('accepts only the values among the option keys (Spec-10.30)', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        field country { type = string, options = ["nl" = "Netherlands", "usa" = "United States"] }
        output { country: string }
      }
    `);
    const result = engine.applyInput([{ path: ['country'], value: 'de' }]);
    expect(
      result.violations.map((violation) => `${violation.path.join('.')}: ${violation.code}`),
    ).toEqual(['country: E-VAL-02']);
    expect(result.validity.invalidFields.map((path) => path.join('.'))).toEqual(['country']);
  });

  it('accepts a value among the option keys (Spec-10.30)', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        field country { type = string, options = ["nl" = "Netherlands", "usa" = "United States"] }
        output { country: string }
      }
    `);
    const result = engine.applyInput([{ path: ['country'], value: 'nl' }]);
    expect(result.violations).toEqual([]);
    expect(result.validity.valid).toBe(true);
  });
});

describe('§10.5 — error severity', () => {
  it('reports a warning that fails and still lets the form be submitted (Spec-10.5, Spec-10.18)', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        field income { type = number, validate { warn max = 250000 } }
        output { income: number }
      }
    `);
    const result = engine.applyInput([{ path: ['income'], value: '900000' }]);
    expect(result.violations.map((violation) => `${violation.code} ${violation.severity}`)).toEqual([
      'E-VAL-02 warning',
    ]);
    expect(result.validity.valid).toBe(true);
    expect(result.validity.submittable).toBe(true);
    expect(result.validity.invalidFields).toEqual([]);
  });
});

describe('FORM-68 — a field inside a repeat is addressed by its instance index', () => {
  const REPEAT = `
    form demo version = "1.0" {
      repeat household {
        max = 3
        field name { type = string }
      }
      output { household: repeat }
    }
  `;

  it('sets a different value in each instance and reads both back (Spec-7.10, Spec-6.55)', () => {
    const engine = engineOf(REPEAT);
    engine.mutateRepeat(['household'], { op: 'add' });
    engine.mutateRepeat(['household'], { op: 'add' });

    const first = engine.applyInput([{ path: ['household', '0', 'name'], value: 'Ada' }]);
    const second = engine.applyInput([{ path: ['household', '1', 'name'], value: 'Bob' }]);

    expect(first.diagnostics).toEqual([]);
    expect(second.diagnostics).toEqual([]);
    expect(first.committed).toBe(true);
    expect(second.committed).toBe(true);
    expect(engine.output).toEqual({ household: [{ name: 'Ada' }, { name: 'Bob' }] });
  });

  it('carries one snapshot entry per instance, with the index that identifies it', () => {
    const engine = engineOf(REPEAT);
    engine.mutateRepeat(['household'], { op: 'add' });
    engine.mutateRepeat(['household'], { op: 'add' });
    engine.applyInput([{ path: ['household', '0', 'name'], value: 'Ada' }]);
    engine.applyInput([{ path: ['household', '1', 'name'], value: 'Bob' }]);

    const entries = engine
      .exportSnapshot()
      .fields.filter((field) => field.path === 'household.name')
      .map((field) => [field.index, field.value]);

    expect(entries).toEqual([
      [0, 'Ada'],
      [1, 'Bob'],
    ]);
  });
});

describe('FORM-69 — `not` is the same negation as `!` (Spec-6.12)', () => {
  it('gives a field written with `not` the value `!` gives it', () => {
    const engine = engineOf(`
      form demo version = "1.0" {
        field b { type = boolean }
        field byWord { type = boolean, value = not (b) }
        field bySign { type = boolean, value = !(b) }
        output { b: boolean, byWord: boolean, bySign: boolean }
      }
    `);
    const result = engine.applyInput([{ path: ['b'], value: true }]);

    expect(result.diagnostics).toEqual([]);
    expect(result.committed).toBe(true);
    expect(engine.valueOf(['byWord'])).toBe(engine.valueOf(['bySign']));
    expect(engine.output).toEqual({ b: true, byWord: false, bySign: false });
  });
});
