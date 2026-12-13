/**
 * Publishes the transaction journal a second implementation has to reproduce.
 *
 * A journal is only worth keeping if it can be checked by someone who did not
 * write it, and the chain is what makes it checkable: every entry hashes what it
 * says and the entry before it, so a runtime that records the same transactions
 * in a different shape produces a different history. This fixture is the shape,
 * published from one runtime so the other can be held to it byte for byte
 * (Spec-9.16, Spec-9.17).
 *
 *   npm run fixture:journal
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { Engine, verifyJournal } from '../packages/formscript-engine/src/index.js';
import { tokenize } from '../packages/formscript-lexer/src/index.js';
import { parse } from '../packages/formscript-parser/src/index.js';

const ROOT = process.cwd();
const NOW = new Date('2026-03-04T05:06:07.890Z');

const DOCUMENT = `form journal version = "1.0" {
  field name { type = string }
  field age { type = integer, value = 30 }
  field hasNickname { type = boolean }
  field nickname { type = string, when = hasNickname }
  field nicknameMirror { type = string, value = nickname }
  repeat household {
    max = 3
    field member { type = string }
  }
  output { name: string, age: integer, hasNickname: boolean, nickname: string, household: array }
}`;

/** The script of transactions, each with the actor the host named for it. */
const SCRIPT: readonly { readonly actor: string | null; readonly run: (engine: Engine) => void }[] = [
  { actor: 'clerk@example.org', run: (engine) => { engine.applyInput([{ path: ['name'], value: 'Ada' }]); } },
  { actor: 'clerk@example.org', run: (engine) => { engine.mutateRepeat(['household'], { op: 'add' }); } },
  { actor: null, run: (engine) => { engine.applyInput([{ path: ['household', '0', 'member'], value: 'Bob' }]); } },
  // A field that becomes inapplicable: the state document has no value for a
  // question that is not asked, and both runtimes have to write it the same way
  // for the digests to agree.
  { actor: 'clerk@example.org', run: (engine) => { engine.applyInput([{ path: ['hasNickname'], value: true }]); } },
  { actor: 'clerk@example.org', run: (engine) => { engine.applyInput([{ path: ['nickname'], value: 'Ada' }]); } },
  { actor: 'clerk@example.org', run: (engine) => { engine.applyInput([{ path: ['hasNickname'], value: false }]); } },
];

const tokens = tokenize(DOCUMENT, { file: 'journal.forms' });
const parsed = parse(tokens.tokens, { file: 'journal.forms' });
if (!parsed.document) {
  throw new Error(`the fixture document did not parse: ${JSON.stringify(parsed.diagnostics)}`);
}

let acting: string | null = null;
const engine = new Engine(parsed.document, { now: () => NOW, journal: true, actor: () => acting });

const outcomes: { readonly actor: string | null; readonly committed: boolean; readonly diagnostics: readonly string[] }[] = [];
for (const step of SCRIPT) {
  acting = step.actor;
  const before = engine.journalEntries.length;
  step.run(engine);
  const last = engine.journalEntries[engine.journalEntries.length - 1];
  outcomes.push({
    actor: step.actor,
    committed: engine.journalEntries.length > before && last !== undefined,
    diagnostics: [],
  });
}
acting = null;

const journal = engine.exportJournal();
if (journal === null) throw new Error('the engine recorded no journal');
const verification = verifyJournal(journal);
if (!verification.ok) {
  throw new Error(`the journal does not verify at entry ${verification.sequence}: ${verification.reason}`);
}

const fixture = {
  description:
    'The transaction journal of one script of transactions, with the actor the host named for each, ' +
    'published by the first implementation. A second implementation records the same script and has to ' +
    'produce the same entries, in the same order, with the same hashes (Spec-9.16, Spec-9.17).',
  specRevision: 29,
  now: NOW.toISOString(),
  document: DOCUMENT,
  script: SCRIPT.map((step) => step.actor),
  journal,
};

writeFileSync(join(ROOT, 'fixtures', 'journal.json'), `${JSON.stringify(fixture, null, 2)}\n`, 'utf8');
process.stdout.write(
  `journal: ${journal.entries.length} entries, the chain verifies\n`,
);
