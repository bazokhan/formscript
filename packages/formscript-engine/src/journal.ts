/**
 * The transaction journal: who changed what, in which order, and what the form
 * looked like before and after (an audit trail, not a state document).
 *
 * A snapshot records state; a journal records history. The journal is a chain:
 * every entry carries the hash of the entry before it, and its own hash over
 * everything it says, so removing or rewriting an entry breaks the chain and
 * `verifyJournal` names the first entry that does not add up.
 *
 * The engine never invents an actor. When the host supplies none, the entry
 * says `null` and the journal is still true: it records that nobody was named.
 */

/** What produced the transaction a journal entry describes. */
export type JournalOperation = 'input' | 'repeat' | 'submit' | 'restore';

/** One value the host applied, with the path it was applied to. */
export interface JournalAssignment {
  readonly path: string;
  /** The value as the output document would carry it (Spec-4.35). */
  readonly value: unknown;
}

export interface JournalEntry {
  /** 1 for the first entry of the journal, then 2, 3, ... */
  readonly sequence: number;
  readonly operation: JournalOperation;
  /** The actor the host named for this transaction, or `null` when it named none. */
  readonly actor: string | null;
  /** The transaction timestamp (`$now`), fixed for the transaction (Spec-9.8). */
  readonly at: string;
  /** The values applied; empty for every operation but `input`. */
  readonly assignments: readonly JournalAssignment[];
  /** What a structural change did, for a `repeat` operation. */
  readonly detail: string | null;
  /** The state nodes the transaction reports as changed. */
  readonly changed: readonly string[];
  /** The digest of the form before the transaction. */
  readonly before: string;
  /** The digest of the form after the transaction. */
  readonly after: string;
  /** The hash of the entry before this one; `null` for the first entry. */
  readonly previous: string | null;
  /** The hash of this entry over everything above. */
  readonly hash: string;
}

/** The journal as a document a host can store, export or hand to an auditor. */
export interface JournalDocument {
  readonly version: string;
  readonly profile: string;
  /** The digest of the form the journal starts from. */
  readonly initial: string;
  readonly entries: readonly JournalEntry[];
}

/** Everything an entry says except the fields the journal itself derives. */
export interface JournalAppend {
  readonly operation: JournalOperation;
  readonly actor: string | null;
  readonly at: string;
  readonly assignments: readonly JournalAssignment[];
  readonly detail: string | null;
  readonly changed: readonly string[];
  /** The digest of the form after the transaction. */
  readonly after: string;
}

/* ---------------------------------------------------------------- *
 * SHA-256
 * ---------------------------------------------------------------- */

const ROUND_CONSTANTS = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const INITIAL_STATE = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

function rotateRight(value: number, by: number): number {
  return (value >>> by) | (value << (32 - by));
}

/**
 * The SHA-256 digest of a string's UTF-8 bytes, as lower-case hex.
 *
 * Written here rather than imported because the engine runs in the browser and
 * on the server, and a journal that hashes differently in the two would be a
 * second source of truth for the same history.
 */
export function sha256Hex(text: string): string {
  const message = new TextEncoder().encode(text);
  const byteLength = message.length;
  const padded = new Uint8Array((((byteLength + 9) >> 6) + 1) << 6);
  padded.set(message);
  padded[byteLength] = 0x80;
  const view = new DataView(padded.buffer);
  const bitLength = byteLength * 8;
  view.setUint32(padded.length - 8, Math.floor(bitLength / 0x100000000), false);
  view.setUint32(padded.length - 4, bitLength >>> 0, false);

  const state = INITIAL_STATE.slice();
  const schedule = new Uint32Array(64);

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) schedule[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i += 1) {
      const s0 =
        rotateRight(schedule[i - 15]!, 7) ^
        rotateRight(schedule[i - 15]!, 18) ^
        (schedule[i - 15]! >>> 3);
      const s1 =
        rotateRight(schedule[i - 2]!, 17) ^
        rotateRight(schedule[i - 2]!, 19) ^
        (schedule[i - 2]! >>> 10);
      schedule[i] = (schedule[i - 16]! + s0 + schedule[i - 7]! + s1) >>> 0;
    }

    let a = state[0]!;
    let b = state[1]!;
    let c = state[2]!;
    let d = state[3]!;
    let e = state[4]!;
    let f = state[5]!;
    let g = state[6]!;
    let h = state[7]!;

    for (let i = 0; i < 64; i += 1) {
      const s1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const choose = (e & f) ^ (~e & g);
      const t1 = (h + s1 + choose + ROUND_CONSTANTS[i]! + schedule[i]!) >>> 0;
      const s0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + majority) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }

    state[0] = (state[0]! + a) >>> 0;
    state[1] = (state[1]! + b) >>> 0;
    state[2] = (state[2]! + c) >>> 0;
    state[3] = (state[3]! + d) >>> 0;
    state[4] = (state[4]! + e) >>> 0;
    state[5] = (state[5]! + f) >>> 0;
    state[6] = (state[6]! + g) >>> 0;
    state[7] = (state[7]! + h) >>> 0;
  }

  let hex = '';
  for (const word of state) hex += word.toString(16).padStart(8, '0');
  return hex;
}

/** The digest of a state document: the same state always digests the same way. */
export function stateDigest(stateDocument: unknown): string {
  return sha256Hex(JSON.stringify(stateDocument));
}

/* ---------------------------------------------------------------- *
 * The chain
 * ---------------------------------------------------------------- */

function entryHash(entry: Omit<JournalEntry, 'hash'>): string {
  return sha256Hex(
    JSON.stringify([
      entry.sequence,
      entry.operation,
      entry.actor,
      entry.at,
      entry.assignments,
      entry.detail,
      entry.changed,
      entry.before,
      entry.after,
      entry.previous,
    ]),
  );
}

/** Appends entries to a chain, deriving the fields an entry cannot know itself. */
export class TransactionJournal {
  private readonly list: JournalEntry[] = [];

  constructor(
    private readonly version: string,
    private readonly profile: string,
    /** The digest of the form the journal starts from. */
    readonly initial: string,
  ) {}

  get entries(): readonly JournalEntry[] {
    return this.list;
  }

  /** The digest of the state the next entry starts from. */
  get digest(): string {
    const last = this.list[this.list.length - 1];
    return last ? last.after : this.initial;
  }

  append(append: JournalAppend): JournalEntry {
    const last = this.list[this.list.length - 1];
    const withoutHash: Omit<JournalEntry, 'hash'> = {
      sequence: this.list.length + 1,
      operation: append.operation,
      actor: append.actor,
      at: append.at,
      assignments: append.assignments,
      detail: append.detail,
      changed: append.changed,
      before: this.digest,
      after: append.after,
      previous: last ? last.hash : null,
    };
    const entry: JournalEntry = { ...withoutHash, hash: entryHash(withoutHash) };
    this.list.push(entry);
    return entry;
  }

  export(): JournalDocument {
    return {
      version: this.version,
      profile: this.profile,
      initial: this.initial,
      entries: this.list,
    };
  }
}

export type JournalVerification =
  | { readonly ok: true; readonly entries: readonly JournalEntry[] }
  | { readonly ok: false; readonly reason: string; readonly sequence: number };

/**
 * Checks a journal document against its own chain.
 *
 * The first entry that does not add up is named by its sequence number: either
 * its `before` is not the previous entry's `after`, its `previous` is not the
 * previous entry's hash, or its hash is not the hash of what it says.
 */
export function verifyJournal(document: JournalDocument): JournalVerification {
  let expected = document.initial;
  let previous: string | null = null;
  for (const [index, entry] of document.entries.entries()) {
    const position = index + 1;
    if (entry.sequence !== position) {
      return { ok: false, reason: 'the sequence number does not match its position', sequence: position };
    }
    if (entry.previous !== previous) {
      return { ok: false, reason: 'the entry does not chain to the entry before it', sequence: position };
    }
    if (entry.before !== expected) {
      return { ok: false, reason: 'the state before the entry is not the state the previous entry left', sequence: position };
    }
    const { hash, ...rest } = entry;
    if (entryHash(rest) !== hash) {
      return { ok: false, reason: 'the entry does not hash to the hash it carries', sequence: position };
    }
    expected = entry.after;
    previous = hash;
  }
  return { ok: true, entries: document.entries };
}
