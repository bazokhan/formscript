# @formscript/engine

The reactive evaluation engine of the **FormScript Language Specification
1.0.0, §9**.

The engine owns the runtime state of a form and evaluates it. A transaction is
the only way the state changes, and the eight steps of Spec-9.6 are executed
literally and in order:

1. fix `$now` for the whole transaction (Spec-9.8),
2. apply the inputs — content, touched flag, override source, relation holder —
   and abort with `E-REL-02` when two members of one relation are assigned
   (Spec-8.12),
3. take the transitive closure of the changed nodes over the dependency graph,
4. topologically sort the dirty set, breaking ties by document order
   (Spec-9.9),
5. evaluate the dirty nodes in one pass (Spec-9.7); an error value that reaches
   a non-field node aborts with `E-EVAL-07`,
6. judge the validity of every field (Spec-10.13),
7. project the output document through the `output` block (Spec-4.35),
8. commit, then apply the effects (Spec-8.8).

## Specification sections implemented

| Section | What this package implements |
|---|---|
| §9.1 | The determinism contract: one snapshot sequence per (document, profile, environment, action sequence) |
| §9.2 | The dependency graph, its node kinds and the cycle check (Spec-9.3, Spec-9.4) |
| §9.3 | Transactions, dirty closure, topological order, single evaluation pass |
| §9.4 | Derived fields, overridable fields (Spec-9.10, Spec-9.11) |
| §9.5 | Structural propagation of a `repeat` (Spec-9.12, Spec-9.13) |
| §5.2, §5.5, §5.8 | The three axes of a field and the read rule |
| §6.1 | The error value |
| §4.35 | The output projection |
| §7.11 | Repeat element identity and reindexing |
| §8.3, §8.8, §8.9, §8.10 | Applicability, effects, overridable fields, snapshots |
| §8.5, §8.6, §8.7 | `state` declarations: the members of a state, the root scope they live in |
| §6.3 | `$action_name.status` and `$source_name.status` |
| §4.26, §4.27, §4.28 | The choice set of a field, declared or taken from a source |

Validation itself lives in `@formscript/validation`; this package calls it and
owns the transaction around it.

## Public API

```ts
class Engine {
  constructor(document: Document, options?: EngineOptions);

  readonly model: FormModel;
  readonly diagnostics: Diagnostic[];      // static diagnostics, including cycle detection

  get validity(): FormValidationResult;
  get output(): Record<string, unknown> | null;

  valueOf(path: readonly string[]): unknown;
  stateOf(path: readonly string[]): FieldRuntime | null;
  choiceSetOf(path: readonly string[]): ChoiceSet | null;

  applyInput(assignments: readonly Assignment[]): TransactionResult;
  mutateRepeat(path: readonly string[], mutation: RepeatMutation): TransactionResult;
  submit(): TransactionResult;

  exportSnapshot(): FormSnapshot;
  restore(snapshot: FormSnapshot): TransactionResult;

  readonly journalEntries: readonly JournalEntry[];   // empty unless the host asked
  exportJournal(): JournalDocument | null;
}
```

Also exported: `buildFormModel`, `buildDependencyGraph`, `RuntimeState`,
`pathOfExpression`, `serializeValue`, `verifyJournal` and `sha256Hex`.

### What a path addresses

A path is a list of segments. The last segment names the entity; every segment
before it names the entity that encloses it, and a `repeat` in that chain
carries the **instance index** of the element the path addresses, written as a
decimal string:

```ts
engine.applyInput([
  { path: ['household', '0', 'name'], value: 'Ada' },
  { path: ['household', '1', 'name'], value: 'Bob' },
]);
```

The index is the addressing Spec-7.10 makes the default: an instance is its
position, and deleting one reindexes the rest in the same transaction
(Spec-7.11). A path that names a field inside a `repeat` without an index reads
nothing (Spec-6.55), and the engine reports it as an undeclared field rather
than guessing which element was meant.

`exportSnapshot()` writes one entry per instance of every field, and the entry
carries the `index` that identifies the instance, so two values in two
instances are two entries and neither is lost.

### What `valueOf` returns

A value of the field's declared type: an `integer` or a `number` is a `Decimal`,
a `boolean` is a boolean, a `string` is a string, and an absent value is `null`,
`UNKNOWN` or `INAPPLICABLE` as §5.5 defines them. Numbers are exact and are not
rounded on the way out, and the canonical decimal text of Spec-5.32 is what
`serializeValue` and the output document produce (Spec-4.36). A host that
compares what it reads with what it sent compares through that serialisation,
because the wire form and the value are two different things and only one of
them is text.

### The graph

```ts
function buildDependencyGraph(model: FormModel, options: GraphOptions): DependencyGraph;

interface DependencyGraph {
  readonly nodes: readonly GraphNode[];
  readonly nodeById: ReadonlyMap<string, GraphNode>;
  readonly reads: ReadonlyMap<string, readonly string[]>;
  readonly dependents: ReadonlyMap<string, readonly string[]>;
  findCycle(): readonly string[] | null;
  dirtyFrom(changed: Iterable<string>): ReadonlySet<string>;
  topologicalOrder(dirty: ReadonlySet<string>): readonly string[];
}
```

Node ids are stable and readable: `value:<path>`, `applicability:<path>`,
`derived:<path>:<property>`, `collection:<path>`, `relation:<name>:<path>`,
`state:<name>` and `form:valid`.

## The transaction journal

A snapshot records state; the journal records history. Turn it on with
`journal: true` and the engine appends one entry to every transaction it
commits: the sequence number, who was acting, the transaction timestamp, the
values the host applied, the state nodes the transaction reports as changed, and
the digests of the form before and after.

```ts
const engine = new Engine(document, {
  journal: true,
  now: () => new Date(),
  actor: () => session.userId, // asked once per transaction
});

engine.applyInput([{ path: ['name'], value: 'Ada' }]);

engine.journalEntries[0]?.actor; // 'usr_1234'
engine.exportJournal();          // { version, profile, initial, entries }
```

The rules it keeps:

- **The engine never invents an actor.** With no `actor` option the entry says
  `null`, which is a true statement: nobody was named.
- **A refused transaction records nothing.** The form did not change, so there
  is no history to keep. A submission records an entry even when it changed
  nothing, because the submission itself is the event.
- **The journal is a chain.** Every entry carries the digest of the state the
  previous entry left, the hash of the entry before it, and its own hash over
  everything it says. `verifyJournal(exported)` names the first entry that does
  not add up, so a rewritten, reordered or dropped entry is detectable rather
  than invisible.
- **It never reaches the output document.** `$form.output` is byte-identical
  with the journal on and off: the journal is the host's, not the form's.
- **Off unless asked.** No entry is built and no state is digested when the host
  does not turn it on.

The digest is SHA-256 over the exported snapshot, computed in this package
(`sha256Hex`) rather than imported, because the engine runs in the browser and
on the server and a journal that hashed differently in the two would be a
second source of truth for one history.

## Moving stored answers to the next revision

A snapshot names fields by path, so a revision that keeps a field keeps its
answer. `migrateSnapshot(snapshot, from, to)` moves what it can and says what it
could not, instead of leaving the host to discover it after the restore.

```ts
const migration = migrateSnapshot(snapshot, v1Document, v2Document);

migration.losses;  // [{ path: 'age', index: 0, reason: 'removed', detail: '...' }]
migration.refusal; // null, or why the migration moved nothing
new Engine(v2Document).restore(migration.snapshot).committed; // true
```

The rules:

- **An answer travels only when the target declares the same path with the same
  type.** A changed type is a loss (`type-changed`), not a coercion.
- **A field the target removed is a loss** (`removed`), and a field the target
  added is simply empty — that is not a loss, because nothing was lost.
- **The target is the judge.** The migrated snapshot is restored into an engine
  for the target document before it is returned; a snapshot the target refuses
  comes back with `refusal` set.
- **It never guesses.** A refused migration returns the source snapshot
  unchanged, so nothing half-migrated can be restored by mistake.

**Not migrated yet:** an answer that lives inside a repeat. A snapshot names a
field by its own path and an instance index, and the model does not say which
repeat an index belongs to, so an answer from a repeat cannot be told apart from
a top-level answer of the same name. Until that is settled the migration refuses
whenever the source document declares a repeat, and says so in `refusal`. This is
the honest state of FORM-60, not a claim that repeats are handled.

## The host supplies what the engine cannot fetch

The engine is synchronous and performs no I/O (Spec-9.1). What only the host
knows is passed through `EngineOptions`:

```ts
interface EngineOptions {
  readonly actionStatus?: (name: string) => ActionStatus | undefined;
  readonly sourceStatus?: (name: string) => SourceStatus | undefined;
  readonly sourceValue?: (name: string) => unknown;
}
```

`$action_name.status` reads `idle | pending | success | error` (Spec-6.3,
Spec-11.2) and `$source_name.status` reads `idle | pending | ready | error`
(Spec-6.3, Spec-11.7); a declared action or source with no provider reads
`idle`. `sourceValue` is the value a source produced, from which the choice set
of a field that declares `optionsFrom` is materialised (Spec-4.26).

## Judgement calls

1. **`$form.valid` observes the previous transaction's judgement.** Step 5
   (evaluation) precedes step 6 (validity) in Spec-9.6, so an expression
   evaluated in step 5 cannot see the validity computed in the same step. The
   engine therefore resolves `$form.valid` to the validity committed at the end
   of the last transaction, and the nodes that read it are refreshed in every
   transaction (they depend on the synthetic `form:valid` node, which is always
   dirty). The value is deterministic, which is what Spec-9.1 requires.
2. **The applicability of an entity depends on the applicability of its
   ancestors.** Spec-9.3 defines an edge only for expression reads, but
   Spec-8.2 makes an entity applicable only if every enclosing entity is
   applicable. The engine adds that structural edge so the topological order
   is correct.
3. **A relation member that is not held is produced by a `relation` node.** The
   graph is rebuilt whenever the held member changes, because the producer of
   a member depends on which member is held (Spec-8.12, Spec-8.13).
4. **A value-based constraint on an empty field is not evaluated by the engine's
   validity pass** — that rule belongs to `@formscript/validation` and is
   described in its README.
5. **An unparsable input becomes `unparsed` content** with the raw text
   retained (Spec-5.6). The coercion rules of Spec-5.3 are implemented for
   `string`, `boolean`, `number`, `integer`, `enum`, `date`, `datetime`,
   `array` and `object`; a value that does not fit the declared type is
   `unparsed` rather than an error.
6. **A reference into a repeat from outside the repeat's context reads
   `null`.** The specification only defines indexed access
   (`household.members[0].name`, §6.3). Inside a repeat, the engine resolves a
   member to the element currently being evaluated; outside, the reference has
   no element and reads as absent.
7. **Nested repeats share one element set per innermost repeat.** The
   specification does not define per-parent element sets, so the engine keeps
   one element count per repeat and uses the innermost repeat's index for the
   cell of a field.
8. **A repeat's value is the array of its element objects**, each element
   holding the values of its members (Spec-9.3, the collection node).
9. **The output document omits an inapplicable field and emits an explicit
   `null` for an applicable but empty one** (Spec-4.35). A field whose content
   is `unparsed` or `failed` blocks the output document entirely.
10. **Numbers are serialised in canonical decimal form as a string**
    (Spec-4.36). The engine returns a plain object rather than JSON text, so a
    decimal is emitted as its canonical string — the form Spec-4.36 prescribes
    for a serialiser that cannot emit canonical decimals. An `integer` is
    emitted the same way, because Spec-4.36 covers it too.
11. **An effect is applied after the commit** (Spec-8.8). A `reset` effect
    returns an overridable field to `computed` and a relation to its held
    member; the recomputation happens in the next transaction, because step 5
    permits only one evaluation pass (Spec-9.7).
12. **The `$now` value comes from `EngineOptions.now`.** The engine never reads
    the wall clock itself, so a run is reproducible (Spec-9.1, Spec-9.8).
13. **A `state` is a declaration, not an entity.** It contributes no data level
    and never appears in the output document (Spec-7.1). Its name is declared
    in the form root scope, so a state that shadows a field name is `E-REF-02`
    and the field keeps its place (Spec-8.7). Referencing the state evaluates
    its members in the current transaction; a `state` node in the graph keeps
    the consumers of a state ordered after the fields the state reads.
14. **The choice set of a field is materialised on demand.** It comes from the
    field's `options` attribute or from the value of the source it names
    (Spec-4.26, Spec-4.27); a source that has not resolved leaves the set empty
    and marks it pending rather than invalid (Spec-11.7). A value outside the
    enum of the field is `E-TYPE-04` and aborts the transaction (Spec-4.28).

## A document that did not parse

The parser returns a document even when it reported errors: it builds what it
could read and puts the rest in `diagnostics`. `new Engine(document)` has no way
to see those diagnostics, so it will build a model from that partial document and
run it. A host that parses and ignores the diagnostics therefore runs a document
another runtime refuses at the first unreadable token, and the difference shows up
later as a disagreement rather than as an error.

A host MUST refuse a document whose parse reported an error before it builds an
engine. The CLI is the reference: `loadDocument` in `@formscript/cli` returns
`{ kind: 'failed', diagnostics }` for a document with parse or resolution errors
and no document at all, and every command path checks it first. A library host
does the same with three lines: parse, check `diagnostics`, and only then build
the model.

This is a defect of the handoff rather than of the grammar, and it is recorded as
FORM-76.

## Not implemented

* `action` blocks are not executed. Their `when` guards are ordinary
  expressions and are evaluated like any other, but the action's remote
  effects belong to §11, which is outside §9.
* `source` fetching is not implemented; the host supplies a source's status and
  its value through `EngineOptions`.

## The evaluation trace

A host may pass `trace: (step) => void` in `EngineOptions`. The engine then
reports one step per node instance per transaction: the node, which instance of
its entity, the values it read with the nodes they came from, and the value the
form now carries for it.

The reads are the dependency graph's own edges, so a trace cannot disagree with
the order the engine evaluated in: they are the same edge set. The trace is
**off unless the host asks for it**; a host that does not ask pays one `undefined`
check per node and sees no other difference.

A host may also pass `tracePlan`, which is called once at the start of a
transaction with the order the engine is about to evaluate and the dependency
edges it will read. The plan and the trace are two separate accounts of the same
transaction: the checker is handed the plan and the trace, so a trace cannot be
judged against itself. A plan announces a transaction; the steps that follow belong to it.

Two things the plan does not promise, both learned by running it over the corpus:
a node whose entity has no instance in this transaction (an entity inside an empty
repeat) is evaluated vacuously and reports no step, so the plan leaves it out; and
a transaction that fails stops evaluating where it failed, so its trace is a
prefix of the plan rather than the whole of it. The checker distinguishes the two:
`TraceCoversThePlan` for a committed transaction, `TraceFollowsThePlan` for one
that did not commit.

The state a transaction starts from is not in the plan, so the checker harness takes
it from the first read of each node the transaction had not written yet. That is the
one place the trace informs the check, and it has a control of its own: a form where
a node is read and never written in that transaction, so a harness that guessed the
initial state wrong is rejected rather than passing quietly.

The trace is reported, not checked. `specs/core/Trace.dfy` is the verified
checker: it accepts a trace only if the steps follow the order and every read is
the value that dependency held at that moment. It cannot check the *value* — the
engine's own arithmetic is not in the model — and the module says so.

Applicability nodes report whether the field is applicable rather than a value,
and collection nodes report the repeat count. A node whose evaluation fails
reports no step.
