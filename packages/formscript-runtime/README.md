# `@formscript/runtime`

Remote data and actions, per [§11](../FormScript-Language-Specification.md)
of the specification: `action` (§11.1), `source` (§11.2) and offline behaviour
(§11.3).

An action or a source is **data, not code** (Spec-11.1): the runtime owns
transport, auth and serialisation, and the document contributes values. This
package models the declarations, builds the requests, and drives the transport
the host supplies.

## The declarations

```ts
import { readActionProperties, resolveAction } from '@formscript/runtime';

const properties = readActionProperties(actionStatement);
const action = resolveAction(properties, { url: 'https://api.example.com/applications' });

action.method;   // 'POST' — the default of §8.7
action.conflict; // 'skip' — the default of Spec-11.10
```

`readActionProperties` and `readSourceProperties` read the document-level
properties of an `action` or a `source` block and keep the expressions that
need evaluation (`url`, `params`, `body`, `when`). `resolveAction` and
`resolveSource` turn them into the runtime declarations.

## The request

`buildSourceRequest` and `buildActionRequest` are pure: they take a
declaration and the evaluated values, and they return a request description.
No network, no clock, no randomness.

```ts
const built = buildSourceRequest(source, { params: { region: 'GB' } });
built.request.method; // 'GET'
built.request.url;    // 'https://api.example.com/countries?region=GB'
```

The body of an action is `$form.output` — the projected output document
(§4.10) — unless the action declares its own `body` (Spec-11.4).

### The parameter mapping

| Mapped value | Outcome |
|---|---|
| a value | bound; the parameter is sent |
| absent (`null`, unknown) | bound to an empty value — asked, not answered (Spec-4.35) |
| inapplicable | omitted — not asked (Spec-8.3) |
| the error value | the mapping fails and the request is not built (Spec-6.3, `E-EVAL-07`) |

An array is sent as repeated fields of the same name.

## Running an action

```ts
import { executeAction } from '@formscript/runtime';

const execution = await executeAction(action, { transport, clock });
execution.status; // 'idle' | 'pending' | 'success' | 'error' (Spec-11.2)
```

The status is a normal derived value, so a form can branch on it
(`match $submit_application.status`). `ActionStatusStore` holds the status of
every action for a host that wants to read it.

`retry` uses exponential backoff with jitter and is capped at the declared
value; a 4xx response is never retried (Spec-11.3).

## Resolving a source

```ts
import { SourceResolver } from '@formscript/runtime';

const resolver = new SourceResolver({ transport, clock, sources });
resolver.status('countries'); // 'idle' — nothing is fetched until it is referenced (Spec-11.5)
await resolver.resolve('countries');
resolver.status('countries'); // 'ready' — the source produced its value (Spec-6.3)
```

A source is lazily evaluated and cached (Spec-11.5). Its cache lifetime is
`none`, `5m`, `1h`, `24h`, `7d` or an explicit duration (Spec-11.6); an
explicit duration is calendar-relative (Spec-3.12). A field whose `options`
come from a source renders in a pending state until the source resolves
(Spec-11.7).

### The identity of a submission

Spec-11.12 puts the identity of a submission on the runtime that sends it, not
on the document: a form that mints its own identity cannot keep it stable
across a retry, and two runtimes evaluating the same document would mint two
different identities for one submission.

The runtime puts that identity on the request — in `Idempotency-Key` unless the
host names another header — and reuses it on every attempt of the same
submission. A retry therefore carries the identity of the attempt it retries,
and two submissions never share one.

```ts
const execution = await executeAction(action, {
  transport,
  clock,
  submissionId: 'invoice-2026-12-0012', // the host may supply its own
});

execution.request?.submissionId;                  // 'invoice-2026-12-0012'
execution.request?.headers['Idempotency-Key'];    // the same, on every attempt
```

Three rules follow, and they are the host's side of the contract:

- **A receiver must treat two requests carrying the same identity as one
  submission.** Without that the identity is a header nobody reads, and a
  timeout followed by a retry still creates two records.
- **The host supplies the identity when it has to survive a restart.** With no
  `submissionId`, the runtime mints one from the clock and a counter for the
  process — and a counter that restarts with the process can repeat one.
- **A header the host already set is never overwritten**, whatever its case, so
  a host that owns its wire format keeps it.

The offline queue mints the identity when a submission is queued and stores it
on the request, so a replay sends the identity a first attempt would have sent
(Spec-11.9, Spec-11.12).

### The version a write was based on

A write that carries no version overwrites whatever the server holds. The
runtime therefore takes the version of the record the host read, sends it as
`If-Match`, and reports the server's refusal as a conflict instead of folding it
into a generic failure.

```ts
const execution = await executeAction(action, {
  transport,
  clock,
  precondition: record.version, // the version the host read
});

execution.conflict; // true when the server refused: the record moved on
```

Three rules follow, and they are the host's side of this contract:

- **A conflict is never retried.** Re-sending a write that was refused for a
  stale version is refused again, so the runtime stops and says `conflict`.
- **A queued submission that conflicts is kept, not dropped.** The replay
  reports `conflicted` and stops there, so the host resolves it rather than
  losing it.
- **`If-Match` means something only if the server enforces it.** A server that
  ignores the header turns every write back into a silent overwrite.

### The host store contract

The runtime cannot make a store safe; it can only say what a safe store must do.
A store behind FormScript has to satisfy three things, and a store that misses
any of them turns two concurrent writers into one lost update:

1. **Compare-and-swap on the record version.** The write applies only if the
   stored version equals the `If-Match` the request carried; otherwise it changes
   nothing and answers 409 or 412.
2. **The version moves with the write, in the same transaction as the data.** A
   version written after the data, or in a second round trip, leaves a window in
   which two writes both see the same version and one of them is lost.
3. **The submission identity is stored with the record.** A receiver that keeps
   the `Idempotency-Key` beside the record it created can answer a retry with the
   record it already has, which is what makes Spec-11.12 true at the boundary
   rather than only inside the runtime.

The protocol these rules describe is model-checked in
[`specs/submission`](../../specs/submission): `NoDoubleSubmit` and
`NoLostUpdate` hold for every interleaving of the bounded model, and the two
configurations that delete one mechanism each are rejected by TLC.

### A submission the form does not allow

`submittable` is the engine's judgement of whether the form may be submitted
(Spec-10.13). The runtime refuses to send a form that is not submittable unless
the host says otherwise explicitly, and the refusal happens before a request is
built, so nothing is minted, sent or queued.

```ts
const execution = await executeAction(action, {
  transport,
  clock,
  submittable: engine.validity.submittable,
  // allowUnsubmittable: true, // only for a host with a reason of its own
});
```

The default is the safe one: a host that does not pass `submittable` keeps the
old behaviour, and a host that passes `false` gets a refusal instead of a
submission the form itself calls invalid. The offline queue applies the same rule
through the same function, so the two paths cannot drift apart.

The refusal is `E-STATE-02` (Spec-11.16), and a write the server refused for a
stale version is `E-IO-05` (Spec-11.14). Both used to arrive as `E-IO-02`,
"action failed", which is the code for a request that did not work: a host
could tell a conflict from a failure only by reading the message, and a
submission the form itself forbade looked like a network problem.

### A submission body is the whole document

The body of an action is the entire `$form.output` (Spec-11.4), so a submission
is a **replace**, never a patch: every applicable field travels every time, and a
field that is applicable but unanswered travels as `null` (Spec-4.35). A host
that wants to patch a record has to read it, merge, and send the result. The
runtime will not send a delta, because a delta and a document are different
things and a receiver that treats one as the other loses data.

## Offline behaviour

```ts
import { OfflineQueue } from '@formscript/runtime';

const queue = new OfflineQueue(store, clock);
await queue.enqueue(action, request);
const outcomes = await queue.replay(transport);
```

A runtime operating offline must preserve unsent submissions in a durable
queue and replay them on reconnect, in submission order (Spec-11.9). The store
is the host's, because durability is the host's business. Each submission
follows the conflict policy of its action (Spec-11.10): `retry` sends it
again, `skip` leaves it alone, and `fail` stops the replay. A submission the
server refuses for a stale version is reported as `conflicted` whatever the
policy says: it is kept in the queue and the replay stops, because re-sending it
would be refused again. The default is
`skip`, so an action that declares no policy is never re-sent. Every outcome is
reported, so a replay is never silent.

## The host interfaces

```ts
interface Transport {
  send(request: TransportRequest): Promise<TransportResponse>;
}

interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}
```

`Transport` is the network the runtime does not own (Spec-11.1). `Clock`
supplies the time and the wait the backoff needs (Spec-11.3). A test supplies
its own, which is why nothing in this package opens a socket.

## Judgement calls

- **The action's request target is its `url`.** §8.7 gives an action a `url`,
  a `method`, a `body`, a `when`, a `timeout`, a `retry` and a `conflict`, and
  no `target` and no `params`: `params` belongs to `source`. The model accepts
  a host-supplied parameter map and headers on both declarations, and a
  document that declares `params` on an action is reported by the analyzer as
  `E-PROP-02`.
- **The parameter mapping is an extension by analogy.** §11.1 states no
  mapping rules, so the rules above extend the two absences of the language:
  an absent value is asked-but-not-answered (Spec-4.35) and an inapplicable
  value is not-asked (Spec-8.3).
- **The retry cap is a cap on the number of retries.** "retry MUST use
  exponential backoff with jitter and MUST cap at the declared value"
  (Spec-11.3) is read as: at most `retry` retries, so `retry + 1` attempts.
- **The backoff shape is not specified.** The first delay is 1000 ms, the
  delay doubles with every attempt, and the jitter is half the exponential
  delay. The source of the jitter is injected, so a test is deterministic.
- **The headers are the host's.** §8.7 lists no `headers` property and
  Spec-11.1 gives auth to the runtime, so the headers of a declaration are
  host-supplied rather than document-declared. The runtime adds
  `content-type: application/json` when it sends a body and the host has not
  set one.
- **The source status has its own vocabulary.** Spec-6.3 names it:
  `idle | pending | ready | error`. A source that has produced its value is
  `ready`, which is what `fieldReadAfterSource` tests for; the runtime declares
  the vocabulary itself, because the engine declares the same one and the
  dependency must not run from the engine to the runtime (Spec-6.3, Spec-11.7).
- **A failed source leaves the field unknown.** The diagnostic is `E-IO-01`
  ("source fetch failed"). The field keeps its content, so it reads `null`
  (Spec-5.8); it does not become inapplicable, because the question was asked,
  and it does not take the error value, which would poison the data plane
  (Spec-5.3).
- **A source that fails is not retried.** Spec-11.3 gives the retry policy to
  actions only.
- **The queue removes a skipped submission and keeps a failed one.** A
  `skip` submission is deliberately not sent, so it leaves the queue; a `fail`
  submission stays queued and stops the replay, so that the submission order
  of Spec-11.9 is preserved.

## Ambiguities in the specification

- Spec-11.3's "MUST cap at the declared value" does not say whether the cap is
  on the number of retries or on the delay.
- Spec-11.10 does not say how a runtime reports an action whose conflict policy
  was not chosen explicitly. The runtime records it as `conflictDeclared` and
  leaves the reporting to the host.

Two ambiguities that earlier revisions of this package listed here have been
repaired in the specification itself: §11.3 now says what an unreachable
`source` does (Spec-11.11), and Spec-11.10 now states the default conflict
policy and that it MUST NOT be `retry`.
