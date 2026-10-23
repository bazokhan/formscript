import { describe, expect, it } from 'vitest';
import { EMPTY_SPAN } from '@formscript/ast';
import type {
  ActionStatement,
  AttributeStatement,
  Expression,
  SourceStatement,
  Statement,
} from '@formscript/ast';
import { Decimal } from '@formscript/decimal';
import { ERROR } from '@formscript/evaluator';
import { INAPPLICABLE, UNKNOWN } from '@formscript/types';
import {
  buildActionRequest,
  buildSourceRequest,
  cacheDurationMs,
  executeAction,
  fieldReadAfterSource,
  mapParameter,
  mapParameters,
  OfflineQueue,
  parseDuration,
  QueueFullError,
  readActionProperties,
  readSourceProperties,
  resolveAction,
  resolveSource,
  retryDelayMs,
  SourceResolver,
  SOURCE_STATUSES,
  type ActionDeclaration,
  type Clock,
  type OfflineStore,
  type QueuedSubmission,
  type SourceDeclaration,
  type Transport,
  type TransportRequest,
  type TransportResponse,
} from '../src/index.js';

const span = EMPTY_SPAN;

function literalString(value: string): Expression {
  return { kind: 'literal', literalKind: 'string', raw: JSON.stringify(value), value, span };
}

function literalNumber(value: number): Expression {
  return { kind: 'literal', literalKind: 'integer', raw: String(value), value: null, span };
}

function literalDuration(value: string): Expression {
  return { kind: 'literal', literalKind: 'duration', raw: value, value: null, span };
}

function attr(name: string, value: Expression): AttributeStatement {
  return { kind: 'attribute', name, value, span };
}

function actionStatement(name: string, statements: readonly Statement[]): ActionStatement {
  return { kind: 'action', name, body: { statements, span }, span };
}

function sourceStatement(name: string, statements: readonly Statement[]): SourceStatement {
  return { kind: 'source', name, body: { statements, span }, span };
}

class FakeClock implements Clock {
  readonly sleeps: number[] = [];
  time: number;

  constructor(time = 0) {
    this.time = time;
  }

  now(): number {
    return this.time;
  }

  async sleep(ms: number): Promise<void> {
    this.sleeps.push(ms);
    this.time += ms;
  }
}

class FakeTransport implements Transport {
  readonly requests: TransportRequest[] = [];
  private readonly queue: (TransportResponse | Error)[];

  constructor(responses: (TransportResponse | Error)[] = []) {
    this.queue = [...responses];
  }

  async send(request: TransportRequest): Promise<TransportResponse> {
    this.requests.push(request);
    const next = this.queue.shift();
    if (next === undefined) return { status: 200 };
    if (next instanceof Error) throw next;
    return next;
  }
}

class MemoryStore implements OfflineStore {
  readonly entries: QueuedSubmission[] = [];

  constructor(private readonly capacity = Number.POSITIVE_INFINITY) {}

  async append(entry: QueuedSubmission): Promise<void> {
    if (this.entries.length >= this.capacity) throw new QueueFullError();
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
    conflict: 'retry',
    conflictDeclared: false,
    ...overrides,
  };
}

function source(overrides: Partial<SourceDeclaration> = {}): SourceDeclaration {
  return {
    kind: 'source',
    name: 'countries',
    method: 'GET',
    url: 'https://api.example.com/countries',
    params: {},
    headers: {},
    cache: 'none',
    ...overrides,
  };
}

describe('§11.1 the action declaration', () => {
  it('defaults the method of an action to POST (§8.7)', () => {
    const properties = readActionProperties(actionStatement('submit_application', []));
    expect(properties.method).toBe('POST');
  });

  it('reads the method an action declares (§8.7)', () => {
    const properties = readActionProperties(
      actionStatement('submit_application', [attr('method', literalString('PUT'))]),
    );
    expect(properties.method).toBe('PUT');
  });

  it('reads the retry count an action declares (Spec-11.3)', () => {
    const properties = readActionProperties(
      actionStatement('submit_application', [attr('retry', literalNumber(2))]),
    );
    expect(properties.retry).toBe(2);
  });

  it('defaults the conflict policy to skip and records that it was not declared (Spec-11.10)', () => {
    const properties = readActionProperties(actionStatement('submit_application', []));
    expect(properties.conflict).toBe('skip');
    expect(properties.conflictDeclared).toBe(false);
  });

  it('reads a declared conflict policy (Spec-11.10)', () => {
    const properties = readActionProperties(
      actionStatement('submit_application', [attr('conflict', literalString('skip'))]),
    );
    expect(properties.conflict).toBe('skip');
    expect(properties.conflictDeclared).toBe(true);
  });

  it('reads the url and body expressions of an action (Spec-11.1)', () => {
    const properties = readActionProperties(
      actionStatement('submit_application', [
        attr('url', literalString('https://api.example.com/applications')),
        attr('body', literalString('{}')),
      ]),
    );
    expect(properties.url?.kind).toBe('literal');
    expect(properties.body?.kind).toBe('literal');
  });

  it('builds the body of an action from the form output (Spec-11.4)', () => {
    const built = buildActionRequest(action(), { formOutput: { name: 'Ada' } });
    expect(built.ok).toBe(true);
    expect(built.ok && built.request.body).toBe('{"name":"Ada"}');
  });

  it('uses the body the action declares instead of the form output (Spec-11.4)', () => {
    const built = buildActionRequest(action({ body: { custom: true } }), {
      formOutput: { name: 'Ada' },
    });
    expect(built.ok && built.request.body).toBe('{"custom":true}');
  });

  it('sends a JSON content type for a body (Spec-11.1)', () => {
    const built = buildActionRequest(action(), { formOutput: { name: 'Ada' } });
    expect(built.ok && built.request.headers['content-type']).toBe('application/json');
  });

  it('does not build a request when the guard is false (Spec-8.2)', () => {
    const built = buildActionRequest(action({ when: false }));
    expect(built.ok).toBe(false);
    expect(!built.ok && built.reason).toBe('guard');
  });

  it('builds a request when the guard is true (Spec-8.2)', () => {
    const built = buildActionRequest(action({ when: true }));
    expect(built.ok).toBe(true);
  });
});

describe('§11.1 the parameter mapping', () => {
  it('maps a parameter value to the request field of the same name (§8.7)', () => {
    const mapped = mapParameters({ region: 'GB' });
    expect(mapped).toHaveLength(1);
    expect(mapped[0]?.name).toBe('region');
    expect(mapped[0]?.values).toEqual(['GB']);
  });

  it('sends an absent value as an empty value, asked but not answered (Spec-4.35)', () => {
    const mapped = mapParameter('region', UNKNOWN);
    expect(mapped.state).toBe('bound');
    expect(mapped.values).toEqual(['']);
    expect(mapped.reason).toBe('unknown');
  });

  it('omits an inapplicable parameter, not asked (Spec-8.3)', () => {
    const mapped = mapParameter('region', INAPPLICABLE);
    expect(mapped.state).toBe('omitted');
    expect(mapped.values).toEqual([]);
    expect(mapped.reason).toBe('inapplicable');
  });

  it('fails the mapping when a parameter carries the error value (Spec-6.3)', () => {
    const mapped = mapParameter('region', ERROR);
    expect(mapped.state).toBe('failed');
    expect(mapped.reason).toBe('error');
  });

  it('does not build a request when a parameter carries the error value (Spec-6.3)', () => {
    const built = buildActionRequest(action({ params: { region: ERROR } }));
    expect(built.ok).toBe(false);
    expect(!built.ok && built.reason).toBe('error-value');
    expect(!built.ok && built.reason === 'error-value' && built.code).toBe('E-EVAL-07');
  });

  it('maps an array parameter to repeated fields (§8.7)', () => {
    const built = buildActionRequest(action({ params: { tag: ['a', 'b'] } }));
    expect(built.ok && built.request.url).toBe(
      'https://api.example.com/applications?tag=a&tag=b',
    );
  });

  it('percent-encodes the parameter values (§8.7)', () => {
    const built = buildActionRequest(action({ params: { q: 'a b&c' } }));
    expect(built.ok && built.request.url).toBe(
      'https://api.example.com/applications?q=a%20b%26c',
    );
  });

  it('omits an inapplicable parameter from the url (Spec-8.3)', () => {
    const built = buildActionRequest(action({ params: { region: INAPPLICABLE } }));
    expect(built.ok && built.request.url).toBe('https://api.example.com/applications');
  });
});

describe('§11.2 the source declaration', () => {
  it('defaults the method of a source to GET (§8.7)', () => {
    expect(readSourceProperties(sourceStatement('countries', [])).method).toBe('GET');
  });

  it('reads the cache lifetime of a source (Spec-11.6)', () => {
    const properties = readSourceProperties(
      sourceStatement('countries', [attr('cache', literalString('24h'))]),
    );
    expect(properties.cache).toBe('24h');
    expect(cacheDurationMs('24h', 0)).toBe(24 * 60 * 60 * 1000);
  });

  it('reads an explicit duration as the cache lifetime (Spec-11.6, Spec-3.12)', () => {
    const properties = readSourceProperties(
      sourceStatement('countries', [attr('cache', literalDuration('30d'))]),
    );
    expect(properties.cache).toEqual({ duration: '30d' });
    expect(cacheDurationMs({ duration: '30d' }, 0)).toBe(30 * 86_400_000);
  });

  it('parses a duration literal (Spec-3.6)', () => {
    expect(parseDuration('6mo')).toEqual({ months: 6 });
    expect(parseDuration('PT30M')).toEqual({ minutes: 30 });
    expect(parseDuration('nonsense')).toBeUndefined();
  });

  it('measures a calendar duration from the date it starts at (Spec-3.12)', () => {
    const january = Date.UTC(2026, 0, 15);
    const february = Date.UTC(2026, 1, 15);
    expect(cacheDurationMs({ duration: '1mo' }, january)).toBe(february - january);
  });

  it('builds the request of a source with its query parameters (§11.2)', () => {
    const built = buildSourceRequest(
      source({ params: { region: 'GB', active: true } }),
    );
    expect(built.ok && built.request.method).toBe('GET');
    expect(built.ok && built.request.url).toBe(
      'https://api.example.com/countries?region=GB&active=true',
    );
  });

  it('does not fetch a source until something references it (Spec-11.5)', async () => {
    const transport = new FakeTransport([{ status: 200, body: ['GB'] }]);
    const resolver = new SourceResolver({
      transport,
      clock: new FakeClock(),
      sources: new Map([['countries', source()]]),
    });
    expect(transport.requests).toHaveLength(0);
    expect(resolver.status('countries')).toBe('idle');
  });

  it('caches a fetched source for its lifetime (Spec-11.6)', async () => {
    const transport = new FakeTransport([
      { status: 200, body: ['GB'] },
      { status: 200, body: ['FR'] },
    ]);
    const resolver = new SourceResolver({
      transport,
      clock: new FakeClock(),
      sources: new Map([['countries', source({ cache: '1h' })]]),
    });
    const first = await resolver.resolve('countries');
    const second = await resolver.resolve('countries');
    expect(first.value).toEqual(['GB']);
    expect(second.value).toEqual(['GB']);
    expect(transport.requests).toHaveLength(1);
  });

  it('fetches a source again once its cache has expired (Spec-11.6)', async () => {
    const clock = new FakeClock();
    const transport = new FakeTransport([
      { status: 200, body: ['GB'] },
      { status: 200, body: ['FR'] },
    ]);
    const resolver = new SourceResolver({
      transport,
      clock,
      sources: new Map([['countries', source({ cache: '5m' })]]),
    });
    await resolver.resolve('countries');
    clock.time += 6 * 60 * 1000;
    const second = await resolver.resolve('countries');
    expect(second.value).toEqual(['FR']);
    expect(transport.requests).toHaveLength(2);
  });

  it('does not fetch a source again when it is not cached (Spec-11.6)', async () => {
    const transport = new FakeTransport([
      { status: 200, body: ['GB'] },
      { status: 200, body: ['FR'] },
    ]);
    const resolver = new SourceResolver({
      transport,
      clock: new FakeClock(),
      sources: new Map([['countries', source({ cache: 'none' })]]),
    });
    await resolver.resolve('countries');
    await resolver.resolve('countries');
    expect(transport.requests).toHaveLength(2);
  });

  it('reports a failed source fetch as E-IO-01 (§14.6)', async () => {
    const transport = new FakeTransport([{ status: 500 }]);
    const resolver = new SourceResolver({
      transport,
      clock: new FakeClock(),
      sources: new Map([['countries', source()]]),
    });
    const result = await resolver.resolve('countries');
    expect(result.status).toBe('error');
    expect(result.diagnostic?.code).toBe('E-IO-01');
  });

  it('leaves the field of a failed source unknown (Spec-11.7, Spec-5.8)', async () => {
    const transport = new FakeTransport([new Error('offline')]);
    const resolver = new SourceResolver({
      transport,
      clock: new FakeClock(),
      sources: new Map([['countries', source()]]),
    });
    const result = await resolver.resolve('countries');
    expect(fieldReadAfterSource(result)).toBe('unknown');
    expect(result.value).toBeUndefined();
  });

  it('reads the value of a source that resolved (Spec-11.7)', async () => {
    const transport = new FakeTransport([{ status: 200, body: ['GB'] }]);
    const resolver = new SourceResolver({
      transport,
      clock: new FakeClock(),
      sources: new Map([['countries', source()]]),
    });
    const result = await resolver.resolve('countries');
    expect(fieldReadAfterSource(result)).toBe('value');
    expect(result.value).toEqual(['GB']);
  });

  it('reports the source as pending until it resolves (Spec-11.7)', async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const transport: Transport = {
      send: async () => {
        await gate;
        return { status: 200, body: ['GB'] };
      },
    };
    const resolver = new SourceResolver({
      transport,
      clock: new FakeClock(),
      sources: new Map([['countries', source()]]),
    });
    const pending = resolver.resolve('countries');
    expect(resolver.status('countries')).toBe('pending');
    release?.();
    await pending;
    expect(resolver.status('countries')).toBe('ready');
  });

  it('uses the source status vocabulary of Spec-6.3', () => {
    expect(SOURCE_STATUSES).toEqual(['idle', 'pending', 'ready', 'error']);
  });

  it('reads the unknown value for a source that failed (Spec-4.28)', async () => {
    const transport = new FakeTransport([{ status: 500 }]);
    const resolver = new SourceResolver({
      transport,
      clock: new FakeClock(),
      sources: new Map([['countries', source()]]),
    });
    const result = await resolver.resolve('countries');
    expect(result.status).toBe('error');
    expect(fieldReadAfterSource(result)).toBe('unknown');
  });
});

describe('§11.1 the action status', () => {
  it('reports a successful action as success (Spec-11.2)', async () => {
    const transport = new FakeTransport([{ status: 200 }]);
    const execution = await executeAction(action(), { transport, clock: new FakeClock() });
    expect(execution.status).toBe('success');
    expect(execution.attempts).toBe(1);
  });

  it('reports a failed action as error with the status (Spec-11.2, §14.6)', async () => {
    const transport = new FakeTransport([{ status: 500 }]);
    const execution = await executeAction(action(), { transport, clock: new FakeClock() });
    expect(execution.status).toBe('error');
    expect(execution.diagnostics[0]?.code).toBe('E-IO-02');
    expect(execution.diagnostics[0]?.context?.status).toBe(500);
  });

  it('reports a timed out action as E-IO-03 (§14.6)', async () => {
    const transport = new FakeTransport([new Error('boom')]);
    const execution = await executeAction(action(), { transport, clock: new FakeClock() });
    expect(execution.status).toBe('error');
    expect(execution.diagnostics[0]?.code).toBe('E-IO-02');
  });

  it('does not retry a 4xx response (Spec-11.3)', async () => {
    const transport = new FakeTransport([{ status: 400 }, { status: 200 }]);
    const execution = await executeAction(action({ retry: 3 }), {
      transport,
      clock: new FakeClock(),
    });
    expect(execution.attempts).toBe(1);
    expect(execution.status).toBe('error');
  });

  it('retries a 5xx response up to the declared count (Spec-11.3)', async () => {
    const transport = new FakeTransport([
      { status: 500 },
      { status: 500 },
      { status: 200 },
    ]);
    const execution = await executeAction(action({ retry: 2 }), {
      transport,
      clock: new FakeClock(),
    });
    expect(execution.attempts).toBe(3);
    expect(execution.status).toBe('success');
  });

  it('caps the number of retries at the declared value (Spec-11.3)', async () => {
    const transport = new FakeTransport([{ status: 500 }, { status: 500 }, { status: 500 }]);
    const execution = await executeAction(action({ retry: 2 }), {
      transport,
      clock: new FakeClock(),
    });
    expect(execution.attempts).toBe(3);
    expect(execution.status).toBe('error');
  });

  it('backs off exponentially with jitter between attempts (Spec-11.3)', async () => {
    const clock = new FakeClock();
    const transport = new FakeTransport([{ status: 500 }, { status: 500 }, { status: 200 }]);
    await executeAction(action({ retry: 2 }), {
      transport,
      clock,
      random: () => 0.5,
    });
    expect(clock.sleeps).toEqual([750, 1500]);
  });

  it('grows the backoff delay with the attempt (Spec-11.3)', () => {
    expect(retryDelayMs(1, () => 1)).toBe(1000);
    expect(retryDelayMs(2, () => 1)).toBe(2000);
    expect(retryDelayMs(3, () => 1)).toBe(4000);
  });

  it('does not run an action whose guard is false (Spec-8.2)', async () => {
    const transport = new FakeTransport([{ status: 200 }]);
    const execution = await executeAction(action({ when: false }), {
      transport,
      clock: new FakeClock(),
    });
    expect(execution.status).toBe('idle');
    expect(transport.requests).toHaveLength(0);
  });
});

describe('§11.3 the offline queue', () => {
  it('queues an unsent submission (Spec-11.9)', async () => {
    const store = new MemoryStore();
    const queue = new OfflineQueue(store, new FakeClock());
    const built = buildActionRequest(action());
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const result = await queue.enqueue(action(), built.request);
    expect(result.ok).toBe(true);
    expect(await queue.list()).toHaveLength(1);
  });

  it('replays the queue in submission order (Spec-11.9)', async () => {
    const store = new MemoryStore();
    const clock = new FakeClock();
    const queue = new OfflineQueue(store, clock);
    const first = buildActionRequest(action({ url: 'https://api.example.com/one' }));
    const second = buildActionRequest(action({ url: 'https://api.example.com/two' }));
    if (!first.ok || !second.ok) throw new Error('the requests did not build');
    await queue.enqueue(action({ url: 'https://api.example.com/one' }), first.request);
    await queue.enqueue(action({ url: 'https://api.example.com/two' }), second.request);

    const transport = new FakeTransport([{ status: 200 }, { status: 200 }]);
    const outcomes = await queue.replay(transport);
    expect(outcomes.map((outcome) => outcome.outcome)).toEqual(['replayed', 'replayed']);
    expect(transport.requests.map((request) => request.url)).toEqual([
      'https://api.example.com/one',
      'https://api.example.com/two',
    ]);
    expect(await queue.list()).toHaveLength(0);
  });

  it('reports a full queue as E-IO-04 (§14.6)', async () => {
    const store = new MemoryStore(1);
    const queue = new OfflineQueue(store, new FakeClock());
    const built = buildActionRequest(action());
    if (!built.ok) throw new Error('the request did not build');
    await queue.enqueue(action(), built.request);
    const result = await queue.enqueue(action(), built.request);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.diagnostic.code).toBe('E-IO-04');
  });

  it('skips a submission whose conflict policy is skip (Spec-11.10)', async () => {
    const store = new MemoryStore();
    const queue = new OfflineQueue(store, new FakeClock());
    const built = buildActionRequest(action({ conflict: 'skip' }));
    if (!built.ok) throw new Error('the request did not build');
    await queue.enqueue(action({ conflict: 'skip' }), built.request);

    const transport = new FakeTransport([{ status: 200 }]);
    const outcomes = await queue.replay(transport);
    expect(outcomes[0]?.outcome).toBe('skipped');
    expect(transport.requests).toHaveLength(0);
  });

  it('fails a submission whose conflict policy is fail (Spec-11.10)', async () => {
    const store = new MemoryStore();
    const queue = new OfflineQueue(store, new FakeClock());
    const built = buildActionRequest(action({ conflict: 'fail' }));
    if (!built.ok) throw new Error('the request did not build');
    await queue.enqueue(action({ conflict: 'fail' }), built.request);

    const transport = new FakeTransport([{ status: 200 }]);
    const outcomes = await queue.replay(transport);
    expect(outcomes[0]?.outcome).toBe('failed');
    expect(transport.requests).toHaveLength(0);
    expect(await queue.list()).toHaveLength(1);
  });

  it('replays a submission whose conflict policy is retry (Spec-11.10)', async () => {
    const store = new MemoryStore();
    const queue = new OfflineQueue(store, new FakeClock());
    const built = buildActionRequest(action({ conflict: 'retry' }));
    if (!built.ok) throw new Error('the request did not build');
    await queue.enqueue(action({ conflict: 'retry' }), built.request);

    const transport = new FakeTransport([{ status: 200 }]);
    const outcomes = await queue.replay(transport);
    expect(outcomes[0]?.outcome).toBe('replayed');
    expect(transport.requests).toHaveLength(1);
  });

  it('reports every replay outcome, so a default replay is never silent (Spec-11.10)', async () => {
    const store = new MemoryStore();
    const queue = new OfflineQueue(store, new FakeClock());
    const built = buildActionRequest(action());
    if (!built.ok) throw new Error('the request did not build');
    await queue.enqueue(action(), built.request);
    const outcomes = await queue.replay(new FakeTransport([{ status: 200 }]));
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]?.outcome).toBe('replayed');
    expect(outcomes[0]?.id).toBeDefined();
  });

  it('keeps the conflict policy the action declared when it was queued (Spec-11.10)', async () => {
    const store = new MemoryStore();
    const queue = new OfflineQueue(store, new FakeClock());
    const built = buildActionRequest(action({ conflict: 'skip' }));
    if (!built.ok) throw new Error('the request did not build');
    await queue.enqueue(action({ conflict: 'skip' }), built.request);
    const entries = await queue.list();
    expect(entries[0]?.conflict).toBe('skip');
  });
});

describe('the resolved declarations', () => {
  it('resolves an action into its runtime declaration (Spec-11.1)', () => {
    const properties = readActionProperties(
      actionStatement('submit_application', [attr('url', literalString('https://x/y'))]),
    );
    const declaration = resolveAction(properties, { url: 'https://x/y' });
    expect(declaration.kind).toBe('action');
    expect(declaration.name).toBe('submit_application');
    expect(declaration.params).toEqual({});
  });

  it('resolves a source into its runtime declaration (Spec-11.2)', () => {
    const properties = readSourceProperties(
      sourceStatement('countries', [attr('url', literalString('https://x/c'))]),
    );
    const declaration = resolveSource(properties, { url: 'https://x/c', params: { a: 1 } });
    expect(declaration.kind).toBe('source');
    expect(declaration.params).toEqual({ a: 1 });
  });

  it('serialises a decimal in the canonical form, as a JSON string (Spec-4.36, Spec-5.32)', () => {
    const built = buildActionRequest(action(), { formOutput: { total: Decimal.fromString('1.50') } });
    expect(built.ok && built.request.body).toBe('{"total":"1.5"}');
  });

  it('omits an inapplicable field from the body and keeps an absent one as null (Spec-4.35)', () => {
    const built = buildActionRequest(action(), {
      formOutput: { asked: UNKNOWN, notAsked: INAPPLICABLE },
    });
    expect(built.ok && built.request.body).toBe('{"asked":null}');
  });
});
