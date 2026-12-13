import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { Engine, verifyJournal } from '@formscript/engine';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';

/**
 * The published journal, against the engine that published it.
 *
 * The fixture is the contract a second implementation is held to byte for byte
 * (Spec-9.16, Spec-9.17), so it has to be the journal this engine produces
 * today: a journal that changed shape without the fixture being republished
 * would be a contract nobody renewed.
 */

interface JournalFixture {
  readonly now: string;
  readonly document: string;
  readonly journal: unknown;
}

const FIXTURE = JSON.parse(
  readFileSync(join(process.cwd(), 'fixtures', 'journal.json'), 'utf8'),
) as JournalFixture;

function replay(): Engine {
  const tokens = tokenize(FIXTURE.document, { file: 'journal.forms' });
  const parsed = parse(tokens.tokens, { file: 'journal.forms' });
  if (!parsed.document) throw new Error('the fixture document did not parse');
  let acting: string | null = null;
  const engine = new Engine(parsed.document, {
    now: () => new Date(FIXTURE.now),
    journal: true,
    actor: () => acting,
  });
  acting = 'clerk@example.org';
  engine.applyInput([{ path: ['name'], value: 'Ada' }]);
  engine.mutateRepeat(['household'], { op: 'add' });
  acting = null;
  engine.applyInput([{ path: ['household', '0', 'member'], value: 'Bob' }]);
  acting = 'clerk@example.org';
  engine.applyInput([{ path: ['hasNickname'], value: true }]);
  engine.applyInput([{ path: ['nickname'], value: 'Ada' }]);
  engine.applyInput([{ path: ['hasNickname'], value: false }]);
  return engine;
}

function record(): unknown {
  return replay().exportJournal();
}

describe('the published journal', () => {
  it('is the journal this engine records for the same script', () => {
    expect(record()).toEqual(FIXTURE.journal);
  });

  it('verifies against its own chain', () => {
    const verification = verifyJournal(FIXTURE.journal as never);
    expect(verification.ok).toBe(true);
  });

  it('records a transaction nobody was named for as a null actor', () => {
    const entries = (FIXTURE.journal as { entries: { actor: string | null }[] }).entries;
    expect(entries.map((entry) => entry.actor)).toEqual([
      'clerk@example.org',
      'clerk@example.org',
      null,
      'clerk@example.org',
      'clerk@example.org',
      'clerk@example.org',
    ]);
  });

  it('keeps the value of a field that became inapplicable, and the script ends with one', () => {
    const snapshot = replay().exportSnapshot();
    const nickname = snapshot.fields.find((field) => field.path === 'nickname');
    expect(nickname?.applicability).toBe('inapplicable');
    // The question is no longer asked, and the answer is still in the state: a
    // field that is hidden and shown again shows what was typed. Both runtimes
    // have to write that member the same way for the digests to agree (FORM-74).
    expect(nickname?.value).toBe('Ada');
  });
});
