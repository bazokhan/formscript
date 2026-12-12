import { describe, expect, it } from 'vitest';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { Engine, migrateSnapshot } from '../src/index.js';

function documentOf(source: string) {
  const tokens = tokenize(source, { file: 'test.forms' });
  const parsed = parse(tokens.tokens, { file: 'test.forms' });
  if (!parsed.document) {
    throw new Error(`the document did not parse: ${JSON.stringify(parsed.diagnostics)}`);
  }
  return parsed.document;
}

const V1 = `
form demo version = "1.0" {
  field name { type = string }
  field age { type = integer }
  output { name: string, age: integer }
}
`;

const V2_REMOVED_AGE = `
form demo version = "2.0" {
  field name { type = string }
  field email { type = string }
  output { name: string, email: string }
}
`;

const V2_AGE_IS_TEXT = `
form demo version = "2.0" {
  field name { type = string }
  field age { type = string }
  output { name: string, age: string }
}
`;

const REPEAT_V1 = `
form demo version = "1.0" {
  repeat household max = 3 {
    field name { type = string }
  }
  output { household: list of object { name: string } }
}
`;

const REPEAT_V2_ONE_SLOT = `
form demo version = "2.0" {
  repeat household max = 1 {
    field name { type = string }
  }
  output { household: list of object { name: string } }
}
`;


function filledV1(): Engine {
  const engine = new Engine(documentOf(V1), { now: () => new Date(0) });
  engine.applyInput([
    { path: ['name'], value: 'Ada' },
    { path: ['age'], value: '41' },
  ]);
  return engine;
}

describe('migrating stored answers to the next revision', () => {
  it('carries every answer when the document did not change', () => {
    const source = filledV1();
    const migration = migrateSnapshot(source.exportSnapshot(), documentOf(V1), documentOf(V1));
    expect(migration.losses).toEqual([]);
    expect(migration.refusal).toBeNull();
    const target = new Engine(documentOf(V1));
    expect(target.restore(migration.snapshot).committed).toBe(true);
    // The migration carries the answer exactly as a snapshot round trip does.
    const direct = new Engine(documentOf(V1));
    direct.restore(source.exportSnapshot());
    expect(target.output).toEqual(direct.output);
  });

  it('keeps what the new revision still declares and reports what it dropped', () => {
    const source = filledV1();
    const migration = migrateSnapshot(
      source.exportSnapshot(),
      documentOf(V1),
      documentOf(V2_REMOVED_AGE),
    );
    expect(migration.losses.map((loss) => [loss.path, loss.reason])).toEqual([['age', 'removed']]);
    expect(migration.to.version).toBe('2.0');
    const target = new Engine(documentOf(V2_REMOVED_AGE));
    expect(target.restore(migration.snapshot).committed).toBe(true);
    expect(target.output).toEqual({ name: 'Ada', email: null });
  });

  it('leaves a field the new revision added empty, without calling it a loss', () => {
    const source = filledV1();
    const migration = migrateSnapshot(
      source.exportSnapshot(),
      documentOf(V1),
      documentOf(V2_REMOVED_AGE),
    );
    expect(migration.losses.some((loss) => loss.path === 'email')).toBe(false);
  });

  it('refuses to carry an answer whose type changed', () => {
    const source = filledV1();
    const migration = migrateSnapshot(
      source.exportSnapshot(),
      documentOf(V1),
      documentOf(V2_AGE_IS_TEXT),
    );
    expect(migration.losses.map((loss) => [loss.path, loss.reason])).toEqual([
      ['age', 'type-changed'],
    ]);
    const target = new Engine(documentOf(V2_AGE_IS_TEXT));
    expect(target.restore(migration.snapshot).committed).toBe(true);
    expect(target.output).toEqual({ name: 'Ada', age: null });
  });

  it('refuses rather than guess when an answer lived inside a repeat', () => {
    const source = new Engine(documentOf(REPEAT_V1));
    source.mutateRepeat(['household'], { op: 'add' });
    const migration = migrateSnapshot(
      source.exportSnapshot(),
      documentOf(REPEAT_V1),
      documentOf(REPEAT_V2_ONE_SLOT),
    );
    expect(migration.refusal).toContain('repeat');
    // The source snapshot comes back unchanged: a refused migration moves nothing.
    expect(migration.snapshot).toEqual(source.exportSnapshot());
    expect(migration.losses).toEqual([]);
  });

  it('reports the versions it moved between, so the migration can be recorded', () => {
    const source = filledV1();
    const migration = migrateSnapshot(
      source.exportSnapshot(),
      documentOf(V1),
      documentOf(V2_REMOVED_AGE),
    );
    expect(migration.from).toEqual({ version: '1.0', profile: source.exportSnapshot().profile });
    expect(migration.to).toEqual({ version: '2.0', profile: migration.snapshot.profile });
  });

  it('is machine-readable: the losses serialise as they are', () => {
    const source = filledV1();
    const migration = migrateSnapshot(
      source.exportSnapshot(),
      documentOf(V1),
      documentOf(V2_AGE_IS_TEXT),
    );
    const stored = JSON.stringify({ from: migration.from, to: migration.to, losses: migration.losses });
    expect(JSON.parse(stored).losses[0]).toEqual({
      path: 'age',
      index: 0,
      reason: 'type-changed',
      detail: expect.stringContaining('integer'),
    });
  });
});
