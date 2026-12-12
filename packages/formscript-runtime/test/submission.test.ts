import { describe, expect, it } from 'vitest';
import {
  buildActionRequest,
  DEFAULT_SUBMISSION_HEADER,
  executeAction,
  OfflineQueue,
  submissionId,
  withSubmissionIdentity,
  type ActionDeclaration,
  type Clock,
  type OfflineStore,
  type QueuedSubmission,
  type Transport,
  type TransportRequest,
  type TransportResponse,
} from '../src/index.js';

class FakeClock implements Clock {
  time: number;

  constructor(time = 0) {
    this.time = time;
  }

  now(): number {
    return this.time;
  }

  async sleep(ms: number): Promise<void> {
    this.time += ms;
  }
}

class RecordingTransport implements Transport {
  readonly requests: TransportRequest[] = [];
  private readonly responses: (TransportResponse | Error)[];

  constructor(responses: (TransportResponse | Error)[] = []) {
    this.responses = [...responses];
  }

  async send(request: TransportRequest): Promise<TransportResponse> {
    this.requests.push(request);
    const next = this.responses.shift();
    if (next === undefined) return { status: 200 };
    if (next instanceof Error) throw next;
    return next;
  }
}

class MemoryStore implements OfflineStore {
  readonly entries: QueuedSubmission[] = [];

  async append(entry: QueuedSubmission): Promise<void> {
    this.entries.push(entry);
  }

  async list(): Promise<readonly QueuedSubmission[]> {
    return [...this.entries];
  }

  async remove(id: string): Promise<void> {
    const index = this.entries.findIndex((entry) => entry.id === id);
    if (index >= 0) this.entries.splice(index, 1);
  }
}

function action(overrides: Partial<ActionDeclaration> = {}): ActionDeclaration {
  return {
    kind: 'action',
    name: 'submit_application',
    method: 'POST',
    url: 'https://api.example.com/applications',
    params: {},
    headers: {},
    retry: 0,
    conflict: 'skip',
    conflictDeclared: false,
    ...overrides,
  };
}

function headerOf(request: TransportRequest, name = DEFAULT_SUBMISSION_HEADER): string | undefined {
  const wanted = name.toLowerCase();
  const key = Object.keys(request.headers).find((header) => header.toLowerCase() === wanted);
  return key === undefined ? undefined : request.headers[key];
}

describe('Spec-11.12 — the identity of a submission travels with it', () => {
  it('puts the identity on the request, in the default header', () => {
    const built = buildActionRequest(action(), { submissionId: '17-1' });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.request.submissionId).toBe('17-1');
    expect(headerOf(built.request)).toBe('17-1');
  });

  it('leaves the identity off when the host supplied none', () => {
    const built = buildActionRequest(action());
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.request.submissionId).toBeUndefined();
    expect(headerOf(built.request)).toBeUndefined();
  });

  it('never overwrites a header the host set itself, whatever its case', () => {
    const built = buildActionRequest(action({ headers: { 'idempotency-key': 'host-owned' } }), {
      submissionId: '17-2',
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(headerOf(built.request)).toBe('host-owned');
    expect(built.request.submissionId).toBe('17-2');
  });

  it('carries the identity in a header the host names', () => {
    const built = buildActionRequest(action(), {
      submissionId: '17-3',
      submissionHeader: 'X-Submission',
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(headerOf(built.request, 'X-Submission')).toBe('17-3');
    expect(headerOf(built.request)).toBeUndefined();
  });

  it('is the same identity on every attempt of one submission', async () => {
    const transport = new RecordingTransport([new Error('the connection dropped'), { status: 201 }]);
    const execution = await executeAction(action({ retry: 2 }), {
      transport,
      clock: new FakeClock(500),
      submissionId: '17-4',
    });
    expect(execution.status).toBe('success');
    expect(transport.requests).toHaveLength(2);
    expect(transport.requests.map((request) => headerOf(request))).toEqual(['17-4', '17-4']);
  });

  it('mints a different identity for each submission', async () => {
    const transport = new RecordingTransport();
    const clock = new FakeClock(900);
    await executeAction(action(), { transport, clock });
    await executeAction(action(), { transport, clock });
    const [first, second] = transport.requests.map((request) => headerOf(request));
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(first).not.toBe(second);
  });

  it('gives the queue the identity it will replay with', async () => {
    const queue = new OfflineQueue(new MemoryStore(), new FakeClock(1_000));
    const built = buildActionRequest(action());
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const enqueued = await queue.enqueue(action(), built.request);
    expect(enqueued.ok).toBe(true);
    const [entry] = await queue.list();
    expect(entry?.request.submissionId).toBe(entry?.id);
    expect(headerOf({ method: 'POST', url: '', headers: entry?.request.headers ?? {} })).toBe(
      entry?.id,
    );
  });

  it('replays each queued submission under its own identity', async () => {
    const queue = new OfflineQueue(new MemoryStore(), new FakeClock(2_000));
    const first = buildActionRequest(action({ url: 'https://api.example.com/one' }));
    const second = buildActionRequest(action({ url: 'https://api.example.com/two' }));
    if (!first.ok || !second.ok) throw new Error('the requests did not build');
    const replayed = { conflict: 'retry' as const };
    await queue.enqueue(action({ url: 'https://api.example.com/one', ...replayed }), first.request);
    await queue.enqueue(action({ url: 'https://api.example.com/two', ...replayed }), second.request);
    const queued = await queue.list();

    const transport = new RecordingTransport();
    await queue.replay(transport);

    const sent = transport.requests.map((request) => headerOf(request));
    expect(sent).toEqual(queued.map((entry) => entry.id));
    expect(new Set(sent).size).toBe(2);
  });

  it('mints an identity that is unique per (time, sequence) pair', () => {
    expect(submissionId(5, 1)).toBe('5-1');
    expect(submissionId(5, 1)).toBe(submissionId(5, 1));
    expect(submissionId(5, 1)).not.toBe(submissionId(5, 2));
  });

  it('leaves a request untouched when the identity is added twice', () => {
    const request = { method: 'POST' as const, url: 'https://api.example.com/x', headers: {} };
    const once = withSubmissionIdentity(request, 'a-1');
    const twice = withSubmissionIdentity(once, 'a-1');
    expect(twice).toEqual(once);
  });
});
