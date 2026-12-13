import { describe, expect, it } from 'vitest';
import {
  buildActionRequest,
  DEFAULT_PRECONDITION_HEADER,
  executeAction,
  isPreconditionFailure,
  OfflineQueue,
  withVersionPrecondition,
  type ActionDeclaration,
  type Clock,
  type OfflineStore,
  type QueuedSubmission,
  type Transport,
  type TransportRequest,
  type TransportResponse,
} from '../src/index.js';

class FakeClock implements Clock {
  time = 0;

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
    name: 'save_draft',
    method: 'PUT',
    url: 'https://api.example.com/forms/1',
    params: {},
    headers: {},
    retry: 3,
    conflict: 'skip',
    conflictDeclared: false,
    ...overrides,
  };
}

function headerOf(request: TransportRequest, name = DEFAULT_PRECONDITION_HEADER): string | undefined {
  const wanted = name.toLowerCase();
  const key = Object.keys(request.headers).find((header) => header.toLowerCase() === wanted);
  return key === undefined ? undefined : request.headers[key];
}

describe('the version a write was based on', () => {
  it('travels in If-Match by default', () => {
    const built = buildActionRequest(action(), { precondition: 'v7' });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.request.precondition).toBe('v7');
    expect(headerOf(built.request)).toBe('v7');
  });

  it('is absent when the host supplied no version', () => {
    const built = buildActionRequest(action());
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.request.precondition).toBeUndefined();
    expect(headerOf(built.request)).toBeUndefined();
  });

  it('never overwrites a header the host set itself', () => {
    const built = buildActionRequest(action({ headers: { 'if-match': 'host-owned' } }), {
      precondition: 'v7',
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(headerOf(built.request)).toBe('host-owned');
    expect(built.request.precondition).toBe('v7');
  });

  it('travels in a header the host names', () => {
    const built = buildActionRequest(action(), {
      precondition: 'v7',
      preconditionHeader: 'X-Record-Version',
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(headerOf(built.request, 'X-Record-Version')).toBe('v7');
    expect(headerOf(built.request)).toBeUndefined();
  });

  it('carries the identity and the version together', () => {
    const built = buildActionRequest(action(), { submissionId: 's-1', precondition: 'v7' });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.request.submissionId).toBe('s-1');
    expect(built.request.precondition).toBe('v7');
  });

  it('is not added twice', () => {
    const request = { method: 'PUT' as const, url: 'https://api.example.com/x', headers: {} };
    const once = withVersionPrecondition(request, 'v7');
    expect(withVersionPrecondition(once, 'v7')).toEqual(once);
  });
});

describe('a write the server refused because the record moved', () => {
  it('is reported as a conflict, not as a generic failure', async () => {
    const transport = new RecordingTransport([{ status: 412 }]);
    const execution = await executeAction(action(), {
      transport,
      clock: new FakeClock(),
      precondition: 'v7',
    });
    expect(execution.status).toBe('error');
    expect(execution.conflict).toBe(true);
    expect(execution.response?.status).toBe(412);
    expect(execution.diagnostics[0]?.code).toBe('E-IO-05');
    expect(headerOf(transport.requests[0]!)).toBe('v7');
  });

  it('is not retried, even when the action allows retries', async () => {
    const transport = new RecordingTransport([{ status: 409 }, { status: 200 }]);
    const execution = await executeAction(action({ retry: 5 }), {
      transport,
      clock: new FakeClock(),
      precondition: 'v7',
    });
    expect(execution.attempts).toBe(1);
    expect(transport.requests).toHaveLength(1);
    expect(execution.conflict).toBe(true);
  });

  it('leaves an ordinary server error as an ordinary failure', async () => {
    const transport = new RecordingTransport([{ status: 500 }, { status: 200 }]);
    const execution = await executeAction(action({ retry: 1 }), {
      transport,
      clock: new FakeClock(),
      precondition: 'v7',
    });
    expect(execution.conflict).toBe(false);
    expect(execution.status).toBe('success');
    expect(transport.requests).toHaveLength(2);
  });

  it('treats 409 and 412 as the two conflict statuses and nothing else', () => {
    expect(isPreconditionFailure(409)).toBe(true);
    expect(isPreconditionFailure(412)).toBe(true);
    expect(isPreconditionFailure(400)).toBe(false);
    expect(isPreconditionFailure(428)).toBe(false);
    expect(isPreconditionFailure(500)).toBe(false);
  });
});

describe('a queued submission the server refuses', () => {
  it('is kept, reported as conflicted, and stops the replay', async () => {
    const store = new MemoryStore();
    const queue = new OfflineQueue(store, new FakeClock());
    const first = buildActionRequest(action({ url: 'https://api.example.com/one' }));
    const second = buildActionRequest(action({ url: 'https://api.example.com/two' }));
    if (!first.ok || !second.ok) throw new Error('the requests did not build');
    const replayable = { conflict: 'retry' as const };
    await queue.enqueue(action({ url: 'https://api.example.com/one', ...replayable }), first.request);
    await queue.enqueue(action({ url: 'https://api.example.com/two', ...replayable }), second.request);

    const transport = new RecordingTransport([{ status: 412 }, { status: 200 }]);
    const outcomes = await queue.replay(transport);

    expect(outcomes.map((outcome) => outcome.outcome)).toEqual(['conflicted']);
    expect(transport.requests).toHaveLength(1);
    expect(await queue.list()).toHaveLength(2);
  });

  it('still replays when the server accepts the write', async () => {
    const store = new MemoryStore();
    const queue = new OfflineQueue(store, new FakeClock());
    const built = buildActionRequest(action());
    if (!built.ok) throw new Error('the request did not build');
    await queue.enqueue(action({ conflict: 'retry' }), built.request);

    const outcomes = await queue.replay(new RecordingTransport([{ status: 200 }]));
    expect(outcomes.map((outcome) => outcome.outcome)).toEqual(['replayed']);
    expect(await queue.list()).toHaveLength(0);
  });
});
