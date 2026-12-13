import { describe, expect, it } from 'vitest';
import {
  buildActionRequest,
  executeAction,
  OfflineQueue,
  submittableRefusal,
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

  async send(request: TransportRequest): Promise<TransportResponse> {
    this.requests.push(request);
    return { status: 200 };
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

describe('a submission the form does not allow', () => {
  it('is refused before anything is built or sent', async () => {
    const transport = new RecordingTransport();
    const execution = await executeAction(action(), {
      transport,
      clock: new FakeClock(),
      submittable: false,
    });
    expect(execution.status).toBe('error');
    expect(execution.attempts).toBe(0);
    expect(execution.conflict).toBe(false);
    expect(execution.request).toBeUndefined();
    expect(transport.requests).toHaveLength(0);
    expect(execution.diagnostics[0]?.message).toContain('not submittable');
  });

  it('goes when the host opts in explicitly', async () => {
    const transport = new RecordingTransport();
    const execution = await executeAction(action(), {
      transport,
      clock: new FakeClock(),
      submittable: false,
      allowUnsubmittable: true,
    });
    expect(execution.status).toBe('success');
    expect(transport.requests).toHaveLength(1);
  });

  it('goes when the form is submittable', async () => {
    const transport = new RecordingTransport();
    const execution = await executeAction(action(), {
      transport,
      clock: new FakeClock(),
      submittable: true,
    });
    expect(execution.status).toBe('success');
    expect(transport.requests).toHaveLength(1);
  });

  it('goes when the host did not ask for the check at all', async () => {
    const transport = new RecordingTransport();
    const execution = await executeAction(action(), { transport, clock: new FakeClock() });
    expect(execution.status).toBe('success');
    expect(transport.requests).toHaveLength(1);
  });

  it('is refused by the same rule in the queue', async () => {
    const store = new MemoryStore();
    const queue = new OfflineQueue(store, new FakeClock());
    const built = buildActionRequest(action());
    if (!built.ok) throw new Error('the request did not build');
    const queued = await queue.enqueue(action(), built.request, { submittable: false });
    expect(queued.ok).toBe(false);
    expect(await queue.list()).toHaveLength(0);
  });

  it('is queued when the host opts in', async () => {
    const store = new MemoryStore();
    const queue = new OfflineQueue(store, new FakeClock());
    const built = buildActionRequest(action());
    if (!built.ok) throw new Error('the request did not build');
    const queued = await queue.enqueue(action(), built.request, {
      submittable: false,
      allowUnsubmittable: true,
    });
    expect(queued.ok).toBe(true);
    expect(await queue.list()).toHaveLength(1);
  });

  it('produces one diagnostic shape from one function', () => {
    expect(submittableRefusal('a', true, false)).toBeNull();
    expect(submittableRefusal('a', undefined, undefined)).toBeNull();
    expect(submittableRefusal('a', false, true)).toBeNull();
    const refusal = submittableRefusal('a', false, undefined);
    expect(refusal?.code).toBe('E-STATE-02');
    expect(refusal?.message).toContain("'a'");
  });
});

describe('a submission body is the whole output document', () => {
  it('carries every applicable field, not just the one that changed', () => {
    const output = { name: 'Ada', age: null };
    const built = buildActionRequest(action(), { formOutput: output });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(JSON.parse(built.request.body ?? 'null')).toEqual({ name: 'Ada', age: null });
  });

  it('is a replace, so a host that wants a patch has to merge it itself', () => {
    const first = buildActionRequest(action(), { formOutput: { name: 'Ada', age: 41 } });
    const second = buildActionRequest(action(), { formOutput: { name: 'Grace', age: 41 } });
    if (!first.ok || !second.ok) throw new Error('the requests did not build');
    expect(JSON.parse(second.request.body ?? 'null')).toEqual({ name: 'Grace', age: 41 });
    expect(JSON.parse(first.request.body ?? 'null')).toEqual({ name: 'Ada', age: 41 });
  });
});
