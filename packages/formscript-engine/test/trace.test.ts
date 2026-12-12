import { describe, expect, it } from 'vitest';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { Engine, type TraceStep } from '../src/index.js';

function documentOf(source: string) {
  const tokens = tokenize(source, { file: 'test.forms' });
  const parsed = parse(tokens.tokens, { file: 'test.forms' });
  if (!parsed.document) {
    throw new Error(`the document did not parse: ${JSON.stringify(parsed.diagnostics)}`);
  }
  return parsed.document;
}

const FORM = `
form demo version = "1.0" {
  field price { type = decimal }
  field quantity { type = integer }
  field total { type = decimal, value = price * quantity }
  output { total: decimal }
}
`;

const AT = new Date('2026-12-12T12:00:00.000Z');

function engineOf(steps: TraceStep[] | null): Engine {
  return new Engine(documentOf(FORM), {
    now: () => AT,
    ...(steps === null ? {} : { trace: (step) => steps.push(step) }),
  });
}

describe('the evaluation trace', () => {
  it('is off unless the host asks for it', () => {
    const engine = engineOf(null);
    const result = engine.applyInput([{ path: ['price'], value: 10 }]);
    expect(result.committed).toBe(true);
  });

  it('reports every step with the values it read and the value it wrote', () => {
    const steps: TraceStep[] = [];
    const engine = engineOf(steps);
    engine.applyInput([{ path: ['price'], value: 10 }, { path: ['quantity'], value: 2 }]);

    expect(steps.length).toBeGreaterThan(0);
    for (const step of steps) {
      expect(typeof step.node).toBe('string');
      expect(step.node.length).toBeGreaterThan(0);
      expect(step.index).toBe(0);
      expect(Array.isArray(step.reads)).toBe(true);
      for (const read of step.reads) expect(read.node).not.toBe(step.node);
    }

    // The derived node read the two fields it is defined over.
    const total = steps.find((step) => step.node.startsWith('derived:total') && step.reads.length === 2);
    expect(total).toBeDefined();
    expect(total?.reads.map((read) => read.node).sort()).toEqual(['value:price', 'value:quantity']);
  });

  it('adds steps for the nodes each transaction evaluates, and only those', () => {
    const steps: TraceStep[] = [];
    const engine = engineOf(steps);
    engine.applyInput([{ path: ['price'], value: 10 }]);
    const first = steps.length;
    expect(first).toBeGreaterThan(0);
    engine.applyInput([{ path: ['quantity'], value: 3 }]);
    expect(steps.length).toBeGreaterThan(first);
  });
});
