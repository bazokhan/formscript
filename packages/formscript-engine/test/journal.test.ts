import { describe, expect, it } from 'vitest';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import {
  Engine,
  sha256Hex,
  stateDigest,
  verifyJournal,
  type JournalDocument,
} from '../src/index.js';
import { INAPPLICABLE } from '@formscript/types';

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
  field name { type = string }
  field age { type = integer }
  output { name: string, age: integer }
}
`;

const AT = new Date('2026-12-12T12:00:00.000Z');

function engineOf(options: { journal?: boolean; actor?: () => string | null } = {}): Engine {
  return new Engine(documentOf(FORM), {
    now: () => AT,
    ...(options.journal === undefined ? {} : { journal: options.journal }),
    ...(options.actor === undefined ? {} : { actor: options.actor }),
  });
}

describe('a snapshot records an absence as null', () => {
  const SOURCE = `
form absences version = "1.0" {
  field hasNickname { type = boolean }
  field nickname { type = string, when = hasNickname }
  field nicknameMirror { type = string, value = nickname }
  output { hasNickname: boolean, nickname: string, nicknameMirror: string }
}
`;

  function snapshotEngine(): Engine {
    const parsed = documentOf(SOURCE);
    return new Engine(parsed, { now: () => AT });
  }

  it('writes the inapplicable absence as null, not as a missing member', () => {
    const engine = snapshotEngine();
    // The guard is unknown, so the question is not asked, and a derived field
    // that reads it holds the inapplicable absence (Spec-5.8, Spec-5.22).
    expect(engine.valueOf(['nickname'])).toBe(INAPPLICABLE);
    expect(engine.valueOf(['nicknameMirror'])).toBe(INAPPLICABLE);

    const snapshot = engine.exportSnapshot();
    const mirror = snapshot.fields.find((field) => field.path === 'nicknameMirror');
    expect(mirror).toBeDefined();
    expect(mirror?.content).toBe('empty');
    expect(mirror?.applicability).toBe('applicable');
    // The member is there and it is null. A snapshot that left it out would be
    // a different document from the one a runtime that writes JSON from a typed
    // value produces, and the two would digest differently (Spec-8.26).
    expect('value' in (mirror as object)).toBe(true);
    expect(mirror?.value).toBeNull();
    expect(JSON.stringify(snapshot)).toContain('"value":null');
  });

  it('restores a derived field to the absence it read, by recomputing it', () => {
    const engine = snapshotEngine();
    const snapshot = engine.exportSnapshot();
    const restored = new Engine(documentOf(SOURCE), { now: () => AT });
    const result = restored.restore(snapshot);
    expect(result.committed).toBe(true);
    // The restore writes what the snapshot holds and then recomputes the
    // derived value in the same transaction (Spec-8.28), so the form reads the
    // absence it read before the snapshot was taken.
    expect(restored.valueOf(['nicknameMirror'])).toBe(INAPPLICABLE);
    expect(stateDigest(restored.exportSnapshot())).toBe(stateDigest(snapshot));
  });
});

describe('the transaction journal records who changed what', () => {
  it('is off unless the host asks for it', () => {
    const engine = engineOf();
    engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(engine.journalEntries).toEqual([]);
    expect(engine.exportJournal()).toBeNull();
  });

  it('appends one entry per committed transaction, in order', () => {
    const engine = engineOf({ journal: true, actor: () => 'reviewer@example.com' });
    engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    engine.applyInput([{ path: ['age'], value: '41' }]);

    const entries = engine.journalEntries;
    expect(entries).toHaveLength(2);
    expect(entries.map((entry) => entry.sequence)).toEqual([1, 2]);
    expect(entries.map((entry) => entry.operation)).toEqual(['input', 'input']);
    expect(entries.map((entry) => entry.actor)).toEqual([
      'reviewer@example.com',
      'reviewer@example.com',
    ]);
    expect(entries[0]?.at).toBe(AT.toISOString());
    expect(entries[0]?.assignments).toEqual([{ path: 'name', value: 'Ada' }]);
    expect(entries[1]?.assignments).toEqual([{ path: 'age', value: '41' }]);
  });

  it('never invents an actor', () => {
    const engine = engineOf({ journal: true });
    engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(engine.journalEntries[0]?.actor).toBeNull();
  });

  it('chains each entry to the one before it', () => {
    const engine = engineOf({ journal: true });
    engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    engine.applyInput([{ path: ['name'], value: 'Grace' }]);
    const [first, second] = engine.journalEntries;
    expect(first?.previous).toBeNull();
    expect(second?.previous).toBe(first?.hash);
    expect(second?.before).toBe(first?.after);
    expect(first?.after).not.toBe(first?.before);
  });

  it('records nothing for a transaction the engine refuses', () => {
    const engine = engineOf({ journal: true });
    const refused = engine.mutateRepeat(['nothing'], { op: 'add' });
    expect(refused.committed).toBe(false);
    expect(engine.journalEntries).toEqual([]);
  });

  it('records a submission as an event, even when it changes nothing', () => {
    const engine = engineOf({ journal: true, actor: () => 'applicant' });
    const submitted = engine.submit();
    expect(submitted.committed).toBe(true);
    const [entry] = engine.journalEntries;
    expect(entry?.operation).toBe('submit');
    expect(entry?.actor).toBe('applicant');
    expect(entry?.before).toBe(entry?.after);
  });

  it('records a structural change to a repeat with what it did', () => {
    const engine = new Engine(
      documentOf(`
form demo version = "1.0" {
  repeat household max = 2 {
    field name { type = string }
  }
  output { household: list of object { name: string } }
}
`),
      { now: () => AT, journal: true },
    );
    engine.mutateRepeat(['household'], { op: 'add' });
    const [entry] = engine.journalEntries;
    expect(entry?.operation).toBe('repeat');
    expect(entry?.detail).toBe('add');
  });

  it('leaves the output document exactly as it was', () => {
    const withJournal = engineOf({ journal: true });
    const withoutJournal = engineOf();
    withJournal.applyInput([{ path: ['name'], value: 'Ada' }]);
    withoutJournal.applyInput([{ path: ['name'], value: 'Ada' }]);
    expect(withJournal.output).toEqual(withoutJournal.output);
    expect(Object.keys(withJournal.output ?? {})).toEqual(['name', 'age']);
    expect(JSON.stringify(withJournal.output)).not.toContain('journal');
  });

  it('exports a document that verifies and round-trips byte for byte', () => {
    const engine = engineOf({ journal: true, actor: () => 'reviewer' });
    engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    engine.applyInput([{ path: ['age'], value: '41' }]);

    const exported = engine.exportJournal();
    expect(exported).not.toBeNull();
    if (exported === null) return;
    const stored = JSON.stringify(exported);
    const reloaded = JSON.parse(stored) as JournalDocument;
    expect(JSON.stringify(reloaded)).toBe(stored);

    const verified = verifyJournal(reloaded);
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.entries).toEqual(exported.entries);
  });

  it('names the entry that does not add up when the journal is tampered with', () => {
    const engine = engineOf({ journal: true });
    engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    engine.applyInput([{ path: ['age'], value: '41' }]);
    const exported = engine.exportJournal();
    if (exported === null) throw new Error('the journal was not recorded');

    const rewritten: JournalDocument = {
      ...exported,
      entries: exported.entries.map((entry, index) =>
        index === 1 ? { ...entry, actor: 'someone-else' } : entry,
      ),
    };
    const verified = verifyJournal(rewritten);
    expect(verified.ok).toBe(false);
    if (verified.ok) return;
    expect(verified.sequence).toBe(2);
  });

  it('detects a dropped entry', () => {
    const engine = engineOf({ journal: true });
    engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    engine.applyInput([{ path: ['age'], value: '41' }]);
    const exported = engine.exportJournal();
    if (exported === null) throw new Error('the journal was not recorded');
    const shortened: JournalDocument = { ...exported, entries: [exported.entries[1]!] };
    const verified = verifyJournal(shortened);
    expect(verified.ok).toBe(false);
    if (verified.ok) return;
    expect(verified.sequence).toBe(1);
  });
});

describe('the digest the journal chains on', () => {
  it('is SHA-256 of the UTF-8 text', () => {
    expect(sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sha256Hex('The quick brown fox jumps over the lazy dog')).toBe(
      'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592',
    );
  });

  it('hashes a message longer than one 64-byte block', () => {
    expect(sha256Hex('a'.repeat(64))).toBe(
      'ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb',
    );
    expect(sha256Hex('a'.repeat(1000))).toBe(
      '41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3',
    );
  });
});
