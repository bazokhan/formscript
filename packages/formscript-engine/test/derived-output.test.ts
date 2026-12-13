import { describe, expect, it } from 'vitest';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { ANY } from '@formscript/types';
import { buildFormModel } from '../src/index.js';

function modelOf(source: string) {
  const tokens = tokenize(source, { file: 'test.forms' });
  const parsed = parse(tokens.tokens, { file: 'test.forms' });
  if (!parsed.document) {
    throw new Error(`the document did not parse: ${JSON.stringify(parsed.diagnostics)}`);
  }
  return buildFormModel(parsed.document);
}

describe('§4.17 — derived output (Spec-4.67)', () => {
  it('projects every field, choice, and repeat when the form has no output block', () => {
    const model = modelOf(`
form demo version = "1.0" {
  field age { type = integer }
  field name { type = string }
  choice plan { type = enum("a", "b") }
  repeat items { field qty { type = integer } }
}
`);
    // Spec-4.45 projects a repeat's members inside each element, named by their
    // own names, so the derived projection lists the repeat and not its fields:
    // an entry of its own for a field inside a repeat projected one value twice,
    // the second time under a dotted key the document does not have.
    expect(model.output.map((entry) => entry.path.join('.'))).toEqual([
      'age',
      'name',
      'plan',
      'items',
    ]);
    expect(model.output.map((entry) => entry.type)).toEqual([
      { name: 'integer' },
      { name: 'string' },
      { name: 'enum', options: ['a', 'b'] },
      { name: 'array', element: ANY },
    ]);
  });

  it('uses the declared output block when one is present', () => {
    const model = modelOf(`
form demo version = "1.0" {
  field age { type = integer }
  field name { type = string }
  output { name: string }
}
`);
    expect(model.output.map((entry) => entry.path.join('.'))).toEqual(['name']);
  });

  it('keeps section and page wrappers out of the projection but keeps their fields', () => {
    const model = modelOf(`
form demo version = "1.0" {
  page one {
    section basics {
      field email { type = string }
    }
  }
}
`);
    expect(model.output.map((entry) => entry.path.join('.'))).toEqual(['email']);
  });
});
