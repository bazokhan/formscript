import type { Document, Expression } from '@formscript/ast';
import { Decimal } from '@formscript/decimal';
import { diagnostic, type Diagnostic } from '@formscript/errors';
import { ERROR, Evaluator, isError, type EvaluationEnvironment } from '@formscript/evaluator';
import { INAPPLICABLE, UNKNOWN, contentOf, type Content, type TypeDescriptor } from '@formscript/types';
import {
  evaluateField,
  judgeForm,
  type ConstraintContext,
  type FormFieldValidation,
  type FormValidationResult,
  type ValidationEnvironment,
  type Violation,
} from '@formscript/validation';
import {
  applicabilityNodeId,
  buildDependencyGraph,
  collectionNodeId,
  countNodeId,
  FORM_VALID_NODE_ID,
  producerNodeIds,
  relationNodeId,
  valueNodeId,
  type DependencyGraph,
  type GraphNode,
} from './graph.js';import {
  buildFormModel,
  enclosingRepeat,
  type ChoiceOption,
  type ChoiceSet,
  type FieldModel,
  type FormModel,
  type RelationModel,
  type StateModel,
} from './model.js';
import {
  stateDigest,
  TransactionJournal,
  type JournalDocument,
  type JournalEntry,
  type JournalOperation,
} from './journal.js';
import { RuntimeState, type FieldRuntime } from './state.js';
import type { ActionStatus, SourceStatus } from './status.js';
import { resolveReference, type Scope } from '@formscript/scope';

/** One value a node read, with the node it came from. */
export interface TraceRead {
  readonly node: string;
  readonly value: unknown;
}

/**
 * One step of the evaluation trace: the node the engine evaluated, the values it
 * read, and the value it wrote.
 *
 * The trace is what the verified checker in `specs/core/Trace.dfy` reads. It is
 * reported, not checked, here: the engine has no opinion on whether the step is
 * honest, and a host that wants to know runs the trace through the checker.
 */
export interface TraceStep {
  /** The dependency-graph node (Spec-9.9). */
  readonly node: string;
  /** Which instance of the node's entity, 0 for a node outside a repeat. */
  readonly index: number;
  /** The values it read, as they stood when it was evaluated. */
  readonly reads: readonly TraceRead[];
  /** The value the form carries for it now. */
  readonly value: unknown;
}

/** One node and the nodes it reads, as the graph declares them. */
export interface TraceEdge {
  readonly node: string;
  readonly reads: readonly string[];
}

/** What a transaction is about to do, reported before it does it. */
export interface TracePlan {
  /** The nodes the transaction will evaluate, in the order it will evaluate them. */
  readonly order: readonly string[];
  /** Every edge the plan can read, from the graph. */
  readonly edges: readonly TraceEdge[];
}

export interface EngineOptions {
  /** The `$env` values (Spec-5.41). */
  readonly environment?: Readonly<Record<string, unknown>>;
  /** The `$user` values. */
  readonly user?: Readonly<Record<string, unknown>>;
  /** The transaction timestamp; fixed for the whole transaction (Spec-9.8). */
  readonly now?: () => Date;
  readonly locale?: string;
  readonly text?: (key: string, args: readonly unknown[]) => string | null;
  /** The status of an action, supplied by the host (Spec-6.3, Spec-11.2). */
  readonly actionStatus?: (name: string) => ActionStatus | undefined;
  /** The status of a source, supplied by the host (Spec-6.3, Spec-11.7). */
  readonly sourceStatus?: (name: string) => SourceStatus | undefined;
  /** The value a source produced, supplied by the host (Spec-4.26, Spec-11.7). */
  readonly sourceValue?: (name: string) => unknown;
  /**
   * Who is acting, asked once per transaction and recorded in the journal.
   * The engine never invents an actor: a host that names none gets `null`.
   */
  readonly actor?: () => string | null;
  /**
   * A sink for the evaluation trace: one step per node instance per transaction,
   * saying what the engine read and what it wrote. Off unless the host asks for
   * it, and a host that does not ask pays one `undefined` check per node.
   */
  readonly trace?: (step: TraceStep) => void;
  /**
   * A sink for the plan the transaction is about to follow: the order the engine
   * will evaluate, and the dependency edges it will read along the way.
   *
   * Reported before the steps, so a checker can be handed the plan and the trace
   * as two separate accounts of the same transaction instead of deriving one from
   * the other.
   */
  readonly tracePlan?: (plan: TracePlan) => void;
  /** Record a transaction journal. Off unless the host asks for it. */
  readonly journal?: boolean;
}

/** What the engine needs to know about a transaction to journal it. */
interface JournalRecord {
  readonly operation: JournalOperation;
  readonly assignments: readonly { readonly path: string; readonly value: unknown }[];
  readonly detail: string | null;
}

export interface Assignment {
  readonly path: readonly string[];
  readonly value: unknown;
  /** The raw input text, retained when the value cannot be coerced. */
  readonly raw?: string;
}

export type RepeatMutation =
  | { readonly op: 'add' }
  | { readonly op: 'remove'; readonly index: number }
  | { readonly op: 'move'; readonly from: number; readonly to: number };

export interface AppliedEffect {
  readonly kind: 'navigate' | 'notify' | 'focus' | 'reset';
  readonly value: unknown;
}

export interface TransactionResult {
  readonly committed: boolean;
  readonly diagnostics: readonly Diagnostic[];
  /** The violations of every field, in document order (Spec-10.5). */
  readonly violations: readonly Violation[];
  /** The violations that may be shown now (Spec-10.4). */
  readonly displayable: readonly Violation[];
  /** The deferred constraints, reported as `E-VAL-05` (Spec-5.12). */
  readonly deferred: readonly Violation[];
  readonly validity: FormValidationResult;
  /** The projected output document, or `null` when none may be produced. */
  readonly output: Record<string, unknown> | null;
  readonly effects: readonly AppliedEffect[];
  /** The non-blocking notices raised by the transaction (Spec-9.10). */
  readonly notices: readonly string[];
}

export interface SnapshotField {
  readonly path: string;
  readonly index: number;
  readonly content: Content;
  readonly touched: boolean;
  readonly applicability: 'applicable' | 'inapplicable';
  readonly source: 'computed' | 'manual';
  readonly value: unknown;
}

export interface FormSnapshot {
  readonly version: string;
  readonly profile: string;
  readonly page: string | null;
  readonly fields: readonly SnapshotField[];
  readonly relations: readonly { readonly name: string; readonly held: string }[];
  readonly repeats: readonly { readonly path: string; readonly count: number }[];
}

interface EvaluationContext {
  readonly now: Date;
  readonly instance: number;
  /** The 1-based position of the current element within its repeat (Spec-6.54). */
  readonly position: number | null;
  readonly subject: unknown;
  /** The scope the expression is written in; a reference walks outward from it (Spec-6.20). */
  readonly scope: Scope;
}

interface InputOutcome {
  readonly changed: readonly string[];
  readonly aborted: boolean;
  readonly diagnostics: Diagnostic[];
  readonly notices: string[];
  readonly holdersChanged: boolean;
}

/** The reactive evaluation engine of §9; the eight steps of Spec-9.6 run in order. */
export class Engine {
  readonly model: FormModel;
  /** The static diagnostics of the document, including cycle detection. */
  readonly diagnostics: Diagnostic[] = [];
  /** The `$`-paths that did not resolve in the current transaction (Spec-6.23). */
  private readonly unresolvedNamespacePaths = new Set<string>();
  private state = new RuntimeState();
  private graph: DependencyGraph;
  private holders = new Map<string, string>();
  private currentNow = new Date(0);
  private formValidity: FormValidationResult = {
    valid: true,
    submittable: true,
    firstFailing: null,
    invalidFields: [],
    pendingFields: [],
    violations: [],
    deferred: [],
  };
  private outputValue: Record<string, unknown> | null = null;
  /** The judgement of every field, in document order (Spec-10.5). */
  private fieldJudgements: FormFieldValidation[] = [];
  private readonly options: EngineOptions;
  /** The transaction journal, when the host asked for one. */
  private journal: TransactionJournal | null = null;
  /** The states being read, so a self-referential state yields the unknown value. */
  private readonly evaluatingStates = new Set<string>();

  constructor(document: Document, options: EngineOptions = {}) {
    this.options = options;
    this.model = buildFormModel(document);

    for (const relation of this.model.relations) {
      this.holders.set(relation.name, relation.hold.join('.'));
    }

    this.graph = this.buildGraph();

    this.initialize();

    // The journal starts from the state the document is in once it is built;
    // the transaction that built it is not a host action and is not recorded.
    this.journal =
      options.journal === true
        ? new TransactionJournal(
            this.model.version,
            this.model.profile,
            stateDigest(this.exportSnapshot()),
          )
        : null;
  }

  /** The journal entries, oldest first; empty when the host asked for none. */
  get journalEntries(): readonly JournalEntry[] {
    return this.journal ? this.journal.entries : [];
  }

  /** The journal as a document a host can store, export or hand to an auditor. */
  exportJournal(): JournalDocument | null {
    return this.journal ? this.journal.export() : null;
  }

  /** The current validity judgement (Spec-10.13). */
  get validity(): FormValidationResult {
    return this.formValidity;
  }

  /** The last projected output document (Spec-4.35). */
  get output(): Record<string, unknown> | null {
    return this.outputValue;
  }

  /** The content of a field, as an expression sees it (Spec-5.8). */
  valueOf(path: readonly string[]): unknown {
    const target = this.targetOf(path);
    if (!target) {
      const state = this.model.statesByName.get(path[0] ?? '');
      if (!state) return UNKNOWN;
      return this.readState(state, path.slice(1), {
        now: this.currentNow,
        instance: 0,
        position: null,
        subject: null,
        scope: this.model.rootScope,
      });
    }
    return this.readValue(target.entity, target.index);
  }

  /** The runtime state of a field. */
  stateOf(path: readonly string[]): FieldRuntime | null {
    const target = this.targetOf(path);
    if (!target) return null;
    const runtime = this.state.get(target.entity.key, target.index);
    // The state holds the entity's own gate; the applicability a caller sees is
    // the effective one, which also accounts for the enclosing entities (Spec-8.2).
    const applicability = this.isApplicable(target.entity, target.index)
      ? 'applicable'
      : 'inapplicable';
    return runtime.applicability === applicability ? runtime : { ...runtime, applicability };
  }

  /** The choice set of a field, materialised from its `options` or from its source (Spec-4.26). */
  choiceSetOf(path: readonly string[]): ChoiceSet | null {
    const target = this.targetOf(path);
    if (!target) return null;
    return this.choiceSetFor(target.entity);
  }

  private choiceSetFor(entity: FieldModel): ChoiceSet {
    const source = entity.optionsFrom;
    if (!source) {
      return { options: this.declaredOptions(entity), source: null, pending: false };
    }
    const status = this.options.sourceStatus?.(source) ?? 'idle';
    const value = this.options.sourceValue?.(source);
    if (value === undefined) {
      // Spec-11.7: the choice set is empty until the source resolves.
      return { options: [], source, pending: status !== 'error' };
    }
    return { options: materialiseOptions(value), source, pending: false };
  }

  private declaredOptions(entity: FieldModel): ChoiceOption[] {
    const context: EvaluationContext = {
      now: this.currentNow,
      instance: 0,
      position: null,
      subject: null,
      scope: entity.scope,
    };
    return entity.options.map((option) => ({
      key: option.key,
      label: option.expression ? labelOf(this.evaluate(option.expression, context)) : option.label,
    }));
  }

  /* -------------------------------------------------------------- *
   * Transactions (§9.3)
   * -------------------------------------------------------------- */

  /** Applies user input and runs a transaction (Spec-9.6). */
  applyInput(assignments: readonly Assignment[]): TransactionResult {
    const backup = this.state;
    this.state = cloneState(backup);
    const timestamp = this.beginTransaction();

    const outcome = this.applyInputs(assignments);
    if (outcome.aborted) {
      this.state = backup;
      this.graph = this.buildGraph();
      return this.failedTransaction(outcome.diagnostics, outcome.notices);
    }
    if (outcome.holdersChanged) this.graph = this.buildGraph();

    return this.runTransaction(timestamp, outcome.changed, outcome.diagnostics, outcome.notices, {
      operation: 'input',
      assignments: assignments.map((assignment) => ({
        path: assignment.path.join('.'),
        value: serializeValue(assignment.value),
      })),
      detail: null,
    });
  }

  /** Changes the shape of a repeat and runs a transaction (Spec-9.12). */
  mutateRepeat(path: readonly string[], mutation: RepeatMutation): TransactionResult {
    const key = path.join('.');
    const entity = this.model.byKey.get(key);
    if (!entity || entity.kind !== 'repeat') {
      return this.failedTransaction(
        [diagnostic('E-REF-01', { message: `'${key}' is not a repeat`, path: key })],
        [],
      );
    }

    const backup = this.state;
    this.state = cloneState(backup);
    const timestamp = this.beginTransaction();

    const changed: string[] = [];
    const count = this.state.repeatCount(key);
    const max = entity.declaration?.max ?? null;
    const detail =
      mutation.op === 'add'
        ? 'add'
        : mutation.op === 'remove'
          ? `remove ${mutation.index}`
          : `move ${mutation.from} -> ${mutation.to}`;

    if (mutation.op === 'add') {
      if (max !== null && count >= max) {
        this.state = backup;
        return this.failedTransaction(
          [
            diagnostic('E-BOUND-05', {
              message: `'${key}' already holds its maximum of ${max} elements`,
              path: key,
            }),
          ],
          [],
        );
      }
      this.state.setRepeatCount(key, count + 1);
      this.growCells(entity, count + 1);
    } else if (mutation.op === 'remove') {
      if (mutation.index < 0 || mutation.index >= count) {
        this.state = backup;
        return this.failedTransaction(
          [diagnostic('E-EVAL-04', { message: `no element at index ${mutation.index}`, path: key })],
          [],
        );
      }
      this.state.setRepeatCount(key, count - 1);
      this.removeCellAt(entity, mutation.index);
    } else if (mutation.from < 0 || mutation.from >= count || mutation.to < 0 || mutation.to >= count) {
      this.state = backup;
      return this.failedTransaction(
        [diagnostic('E-EVAL-04', { message: 'the reorder is out of range', path: key })],
        [],
      );
    } else {
      this.swapCells(entity, mutation.from, mutation.to);
    }

    changed.push(...this.structuralChangeNodes(entity));
    return this.runTransaction(timestamp, changed, [], [], {
      operation: 'repeat',
      assignments: [],
      detail,
    });
  }

  /**
   * The nodes a change to the shape of a repeat dirties (Spec-9.12).
   *
   * An element added to a repeat is a new instance of every entity the repeat
   * holds, so their values and their guards are read again in the new element.
   */
  private structuralChangeNodes(repeat: FieldModel): string[] {
    const nodes: string[] = [collectionNodeId(repeat.key), countNodeId(repeat.key)];
    for (const entity of this.model.entities) {
      if (!isUnder(entity.path, repeat.path)) continue;
      if (entity.kind === 'repeat') {
        nodes.push(collectionNodeId(entity.key), countNodeId(entity.key));
        continue;
      }
      nodes.push(...producerNodeIds(this.model, this.graph, entity.key));
      nodes.push(applicabilityNodeId(entity.key));
    }
    return nodes;
  }

  /** Validates and projects the form for submission (Spec-10.13). */
  submit(): TransactionResult {
    const timestamp = this.beginTransaction();
    return this.runTransaction(timestamp, [], [], [], {
      operation: 'submit',
      assignments: [],
      detail: null,
    });
  }

  private beginTransaction(): Date {
    this.currentNow = this.options.now ? this.options.now() : new Date(0);
    return this.currentNow;
  }

  private runTransaction(
    timestamp: Date,
    changed: readonly string[],
    diagnostics: Diagnostic[],
    notices: string[],
    record: JournalRecord,
  ): TransactionResult {
    const result = this.executeTransaction(timestamp, changed, diagnostics, notices);
    if (result.committed && this.journal) this.record(timestamp, changed, record);
    return result;
  }

  /**
   * Appends the entry for a committed transaction.
   *
   * A transaction that is refused records nothing: the form did not change, so
   * there is no history to keep. A submission records an entry even when it
   * changed nothing, because the submission itself is the event.
   */
  private record(timestamp: Date, changed: readonly string[], record: JournalRecord): void {
    this.journal?.append({
      operation: record.operation,
      actor: this.options.actor ? this.options.actor() : null,
      at: timestamp.toISOString(),
      assignments: record.assignments,
      detail: record.detail,
      changed,
      after: stateDigest(this.exportSnapshot()),
    });
  }

  private executeTransaction(
    timestamp: Date,
    changed: readonly string[],
    diagnostics: Diagnostic[],
    notices: string[],
  ): TransactionResult {
    const allDiagnostics = [...diagnostics];

    // Step 3 and 4: the dirty closure and the topological order.
    const dirty = this.graph.dirtyFrom([...changed, FORM_VALID_NODE_ID]);
    const order = this.graph.topologicalOrder(dirty);

    if (this.options.tracePlan) {
      // The plan reports the nodes that will actually report a step. A node whose
      // entity has no instance in this transaction — an entity inside an empty
      // repeat — is evaluated vacuously and reports nothing, so listing it would
      // promise a step the trace never delivers.
      const planned = order.filter((nodeId) => {
        const node = this.graph.nodeById.get(nodeId);
        if (!node) return false;
        const entity = this.model.byKey.get(node.key) ?? null;
        return entity ? this.instanceCount(entity) > 0 : true;
      });
      const edges: TraceEdge[] = [];
      for (const nodeId of planned) {
        const reads = this.graph.reads.get(nodeId);
        if (reads) edges.push({ node: nodeId, reads: [...reads] });
      }
      this.options.tracePlan({ order: planned, edges });
    }

    // Step 5: a single evaluation pass (Spec-9.7).
    for (const nodeId of order) {
      const node = this.graph.nodeById.get(nodeId);
      if (!node) continue;
      const failure = this.evaluateNode(node, timestamp);
      if (failure) {
        allDiagnostics.push(failure);
        return this.failedTransaction(allDiagnostics, notices);
      }
    }

    // A `$`-path that did not resolve is absent, not an error; the warning
    // is what makes a typo visible (Spec-6.23).
    allDiagnostics.push(...this.unresolvedPathDiagnostics());

    // A source that failed carries its failure (Spec-11.11); a source that
    // yielded no values carries nothing.
    allDiagnostics.push(...this.sourceFailures());

    // Step 6: validity.
    const choiceFailure = this.checkChoiceSets();
    if (choiceFailure) {
      allDiagnostics.push(choiceFailure);
      return this.failedTransaction(allDiagnostics, notices);
    }

    const validity = this.judgeValidity();
    for (const deferred of validity.deferred) {
      allDiagnostics.push(
        diagnostic('E-VAL-05', {
          message: deferred.message,
          severity: 'warning',
          path: deferred.path.join('.'),
        }),
      );
    }

    // Step 7: the output projection.
    const output = this.projectOutput();

    // Step 8: commit.
    this.formValidity = validity;
    this.outputValue = output;

    const effects = this.applyEffects(timestamp);

    return {
      committed: true,
      diagnostics: allDiagnostics,
      violations: validity.violations,
      displayable: this.displayableViolations(validity),
      deferred: validity.deferred,
      validity,
      output,
      effects,
      notices,
    };
  }

  private failedTransaction(diagnostics: Diagnostic[], notices: readonly string[]): TransactionResult {
    return {
      committed: false,
      diagnostics,
      violations: [],
      displayable: [],
      deferred: [],
      validity: this.formValidity,
      output: this.outputValue,
      effects: [],
      notices,
    };
  }

  private applyInputs(assignments: readonly Assignment[]): InputOutcome {
    const changed: string[] = [];
    const diagnostics: Diagnostic[] = [];
    const notices: string[] = [];
    const assignedMembers = new Map<string, string[]>();
    let holdersChanged = false;

    for (const assignment of assignments) {
      const target = this.targetOf(assignment.path);
      if (!target) {
        diagnostics.push(
          diagnostic('E-REF-01', {
            message: `'${assignment.path.join('.')}' is not a declared field`,
            path: assignment.path.join('.'),
          }),
        );
        continue;
      }
      const entity = target.entity;
      if (entity.kind !== 'field' && entity.kind !== 'choice') {
        diagnostics.push(
          diagnostic('E-REF-01', {
            message: `'${entity.key}' does not hold a value`,
            path: entity.key,
          }),
        );
        continue;
      }

      const relation = this.relationOf(entity.key);
      const derived = entity.valueExpression !== null;

      if (derived && !entity.overridable && !relation) {
        const notice = `'${entity.key}' is a derived field; the write was rejected`;
        notices.push(notice);
        diagnostics.push(
          diagnostic('E-STATE-01', { message: notice, severity: 'warning', path: entity.key }),
        );
        continue;
      }

      if (relation) {
        const members = assignedMembers.get(relation.name) ?? [];
        members.push(entity.key);
        assignedMembers.set(relation.name, members);
        if (members.length > 1) {
          diagnostics.push(
            diagnostic('E-REL-02', {
              message: `two members of the relation '${relation.name}' were assigned in one transaction`,
              path: entity.key,
            }),
          );
          return { changed, aborted: true, diagnostics, notices, holdersChanged };
        }
        if (this.state.holderOf(relation.name) !== entity.key) {
          this.state.setHolder(relation.name, entity.key);
          this.holders.set(relation.name, entity.key);
          holdersChanged = true;
        }
        changed.push(relationNodeId(relation.name, entity.key));
      }

      const coerced = this.coerceInput(assignment.value, entity.type);
      const runtime: FieldRuntime = {
        content: coerced.ok ? contentOf(coerced.value) : 'unparsed',
        touched: true,
        applicability: this.state.get(entity.key, target.index).applicability,
        value: coerced.ok ? coerced.value : UNKNOWN,
        raw: assignment.raw ?? (coerced.ok ? null : String(assignment.value ?? '')),
        source: entity.overridable ? 'manual' : 'computed',
      };
      this.state.set(entity.key, target.index, runtime);
      changed.push(valueNodeId(entity.key));
    }

    return { changed, aborted: false, diagnostics, notices, holdersChanged };
  }

  /* -------------------------------------------------------------- *
   * Evaluation (step 5)
   * -------------------------------------------------------------- */

  private evaluateNode(node: GraphNode, timestamp: Date): Diagnostic | null {
    const entity = this.model.byKey.get(node.key) ?? null;
    const count = entity ? this.instanceCount(entity) : 1;

    for (let index = 0; index < count; index += 1) {
      const context = this.contextFor(entity, index, timestamp);
      const failure = this.evaluateNodeInstance(node, entity, index, context);
      if (failure) return failure;
      if (this.options.trace) this.options.trace(this.traceStep(node, index));
    }
    return null;
  }

  /**
   * What the node read and what it now holds, for the trace sink.
   *
   * A node's reads are the graph's own dependency edges, so the trace cannot
   * disagree with the order the engine evaluated in: it is the same edge set.
   */
  private traceStep(node: GraphNode, index: number): TraceStep {
    const reads = (this.graph.reads.get(node.id) ?? []).map((id) => ({
      node: id,
      value: this.traceValue(id, index),
    }));
    return { node: node.id, index, reads, value: this.traceValue(node.id, index) };
  }

  private traceValue(nodeId: string, index: number): unknown {
    const node = this.graph.nodeById.get(nodeId);
    if (!node) return null;
    const entity = this.model.byKey.get(node.key) ?? null;
    if (!entity) return null;
    const runtime = this.state.get(entity.key, Math.min(index, this.instanceCount(entity) - 1));
    switch (node.kind) {
      case 'applicability':
        return runtime.applicability === 'applicable';
      case 'collection':
        return this.state.repeatCount(entity.key);
      case 'derived':
      case 'relation':
      case 'value':
        return runtime.value;
      default:
        return null;
    }
  }

  private evaluateNodeInstance(
    node: GraphNode,
    entity: FieldModel | null,
    index: number,
    context: EvaluationContext,
  ): Diagnostic | null {
    switch (node.kind) {
      case 'applicability': {
        if (!entity || !entity.when) return null;
        const value = this.evaluate(entity.when, context);
        if (isError(value)) {
          return diagnostic('E-EVAL-07', {
            message: `the 'when' expression of '${entity.key}' produced the error value`,
            path: entity.key,
          });
        }
        const applicable = value === true && this.enclosingApplicable(entity, index);
        const runtime = this.state.get(entity.key, index);
        this.state.set(entity.key, index, {
          ...runtime,
          applicability: applicable ? 'applicable' : 'inapplicable',
        });
        return null;
      }

      case 'derived': {
        if (!entity) return null;
        if (node.property === 'value') {
          if (!entity.valueExpression) return null;
          if (entity.overridable && this.state.get(entity.key, index).source === 'manual') return null;
          const value = this.evaluate(entity.valueExpression, context);
          this.applyDerivedContent(entity, index, value);
          return null;
        }
        if (node.property === 'composition') {
          const composed = this.composeGroup(entity, index);
          const runtime = this.state.get(entity.key, index);
          this.state.set(entity.key, index, {
            ...runtime,
            content: contentOf(composed),
            value: composed,
          });
          return null;
        }
        return null;
      }

      case 'relation': {
        const relation = this.relationOf(node.key);
        if (!relation || !entity) return null;
        const equation = relation.equations.find((entry) => entry.path.join('.') === node.key);
        if (!equation) return null;
        const value = this.evaluate(equation.value, context);
        this.applyDerivedContent(entity, index, value);
        return null;
      }

      case 'collection':
      case 'value':
        return null;

      default:
        return null;
    }
  }

  private enclosingApplicable(entity: FieldModel | null, index: number): boolean {
    let parent = entity?.parent ?? null;
    while (parent) {
      // A repeat, and anything outside every repeat, has one state, held at instance 0;
      // only an entity inside a repeat has one per element (Spec-8.2: every enclosing
      // entity must be applicable, so a repeat that is not applies to all its elements).
      const parentIndex =
        parent.kind === 'repeat' || parent.repeatPath === null || parent.repeatPath.length === 0 ? 0 : index;
      const runtime = this.state.get(parent.key, parentIndex);
      if (runtime.applicability === 'inapplicable') return false;
      parent = parent.parent;
    }
    return true;
  }

  private applyDerivedContent(entity: FieldModel | null, index: number, value: unknown): void {
    if (!entity) return;
    const runtime = this.state.get(entity.key, index);

    if (isError(value)) {
      this.state.set(entity.key, index, { ...runtime, content: 'failed', value: ERROR });
      return;
    }
    if (value === UNKNOWN || value === INAPPLICABLE) {
      this.state.set(entity.key, index, { ...runtime, content: 'empty', value });
      return;
    }
    this.state.set(entity.key, index, { ...runtime, content: 'value', value });
  }

  private evaluate(expression: Expression, context: EvaluationContext): unknown {
    return new Evaluator(this.environment(context)).evaluate(expression);
  }

  private environment(context: EvaluationContext): EvaluationEnvironment {
    return {
      resolve: (path) => this.resolve(path, context),
      resolvePath: (path) => this.resolvePath(path, context),
      resolveNamespace: (namespace, path) => this.resolveNamespace(namespace, path),
      now: () => context.now,
      subject: () => context.subject,
      locale: () => this.options.locale ?? 'en',
      ...(this.options.text ? { text: this.options.text } : {}),
      filledFields: () => this.filledFields(),
      isActive: (path) => this.isActive(path),
      shadow: (path) => this.shadow(path),
      isOverridden: (path) => this.isOverridden(path),
      formId: () => this.model.name,
      position: () => context.position,
    };
  }

  private contextFor(entity: FieldModel | null, index: number, timestamp: Date): EvaluationContext {
    return {
      now: timestamp,
      instance: index,
      position: this.positionOf(entity, index),
      subject: entity ? this.subjectOf(entity, index) : null,
      scope: entity?.scope ?? this.model.rootScope,
    };
  }

  /** The 1-based position of an entity's instance within its repeat (Spec-6.54). */
  private positionOf(entity: FieldModel | null, index: number): number | null {
    if (entity === null) return null;
    const repeat = enclosingRepeat(this.model, entity.path);
    if (!repeat) return null;
    const count = this.state.repeatCount(repeat.key);
    if (count <= 0) return null;
    return Math.min(index, count - 1) + 1;
  }

  private subjectOf(entity: FieldModel, index: number): unknown {
    if (entity.repeatPath) {
      const repeat = this.model.byKey.get(entity.repeatPath.join('.'));
      if (repeat) return this.composeRepeatElement(repeat, index);
    }
    return this.readValue(entity, index);
  }

  /**
   * The value a whole reference path names (Spec-6.20).
   *
   * A path names a field when such a field exists, and the answer is that
   * field's own value — not a member of the value of the entity it starts at.
   * `undefined` means that no path of that name exists.
   */
  private resolvePath(path: readonly string[], context: EvaluationContext): unknown {
    const entity = this.model.byKey.get(path.join('.'));
    if (entity) {
      const index = this.indexFor(entity, context);
      if (index === null) return UNKNOWN;
      return this.readValue(entity, index);
    }
    const scoped = this.scopedEntity(path, context);
    if (scoped !== null) {
      const index = this.indexFor(scoped, context);
      if (index === null) return UNKNOWN;
      return this.readValue(scoped, index);
    }
    const state = this.model.statesByName.get(path[0] ?? '');
    if (state) return this.readState(state, path.slice(1), context);
    return undefined;
  }

  private resolve(path: readonly string[], context: EvaluationContext): unknown {
    const entity = this.model.byKey.get(path.join('.'));
    if (entity) {
      const index = this.indexFor(entity, context);
      if (index === null) return UNKNOWN;
      return this.readValue(entity, index);
    }
    const scoped = this.scopedEntity(path, context);
    if (scoped !== null) {
      const index = this.indexFor(scoped, context);
      if (index === null) return UNKNOWN;
      return this.readValue(scoped, index);
    }
    const state = this.model.statesByName.get(path[0] ?? '');
    if (state) return this.readState(state, path.slice(1), context);
    return UNKNOWN;
  }

  /**
   * The entity a reference names in the scope it is written in (Spec-6.20).
   *
   * A reference walks the lexical scope chain: the current block, then the
   * enclosing blocks, then the form root. `null` means the chain holds no such
   * name.
   */
  private scopedEntity(path: readonly string[], context: EvaluationContext): FieldModel | null {
    if (path.length === 0) return null;
    const declaration = resolveReference(context.scope, path);
    if (declaration === null) return null;
    return this.model.byKey.get(declaration.path.join('.')) ?? null;
  }

  /** The value a `state` reference yields (Spec-8.5, Spec-8.7). */
  private readState(
    state: StateModel,
    rest: readonly string[],
    context: EvaluationContext,
  ): unknown {
    if (this.evaluatingStates.has(state.name)) return UNKNOWN;
    if (rest.length === 0) {
      this.evaluatingStates.add(state.name);
      try {
        const object: Record<string, unknown> = {};
        for (const member of state.members) {
          object[member.name] = this.evaluate(member.expression, context);
        }
        return object;
      } finally {
        this.evaluatingStates.delete(state.name);
      }
    }
    const name = rest[0] ?? '';
    const member = state.members.find((entry) => entry.name === name);
    if (!member || rest.length > 1) return UNKNOWN;
    this.evaluatingStates.add(state.name);
    try {
      return this.evaluate(member.expression, context);
    } finally {
      this.evaluatingStates.delete(state.name);
    }
  }

  /** The element index a path resolves to, or `null` when it is out of context. */
  private indexFor(entity: FieldModel, context: EvaluationContext): number | null {
    const repeat = enclosingRepeat(this.model, entity.path);
    if (!repeat) return 0;
    const count = this.state.repeatCount(repeat.key);
    if (count <= 0) return null;
    return Math.min(context.instance, count - 1);
  }

  /** The value an expression sees when it reads a field (Spec-5.8). */
  private readValue(entity: FieldModel, index: number): unknown {
    if (entity.kind === 'repeat') {
      // Spec-8.3: an inapplicable entity reads as `inapplicable` in every expression.
      const repeatIndex = entity.repeatPath === null || entity.repeatPath.length === 0 ? 0 : index;
      return this.isApplicable(entity, repeatIndex) ? this.composeRepeat(entity) : INAPPLICABLE;
    }

    const runtime = this.state.get(entity.key, index);
    if (runtime.applicability === 'inapplicable') return INAPPLICABLE;
    if (!this.enclosingApplicable(entity, index)) return INAPPLICABLE;

    switch (runtime.content) {
      case 'value':
        return runtime.value;
      case 'unparsed':
        return UNKNOWN;
      case 'failed':
        return ERROR;
      case 'empty': {
        if (entity.type?.name === 'array') return [];
        if (entity.valueExpression) return runtime.value;
        return UNKNOWN;
      }
      default:
        return UNKNOWN;
    }
  }

  /** Whether an entity is active: its own state, and every enclosing entity (Spec-5.8). */
  private isApplicable(entity: FieldModel, index: number): boolean {
    if (this.state.get(entity.key, index).applicability === 'inapplicable') return false;
    return this.enclosingApplicable(entity, index);
  }

  private composeGroup(entity: FieldModel, index: number): Record<string, unknown> {
    const composed: Record<string, unknown> = {};
    for (const child of entity.children) {
      composed[child.name] = this.readValue(child, index);
    }
    return composed;
  }

  private composeRepeatElement(repeat: FieldModel, index: number): Record<string, unknown> {
    const composed: Record<string, unknown> = {};
    for (const child of repeat.children) {
      composed[child.name] = this.readValue(child, index);
    }
    return composed;
  }

  /** The element set of a repeat (Spec-9.3). */
  private composeRepeat(repeat: FieldModel): Record<string, unknown>[] {
    const count = this.state.repeatCount(repeat.key);
    const elements: Record<string, unknown>[] = [];
    for (let index = 0; index < count; index += 1) {
      elements.push(this.composeRepeatElement(repeat, index));
    }
    return elements;
  }

  /**
   * A `$env` or `$user` path, recorded when it does not resolve (Spec-6.23).
   *
   * The value stays absent; the warning is what makes the absence visible.
   * A path that resolves later leaves the set.
   */
  private resolveEnvironmentPath(
    namespace: string,
    values: Readonly<Record<string, unknown>>,
    path: readonly string[],
  ): unknown {
    const value = readPath(values, path);
    const key = `$${namespace}.${path.join('.')}`;
    if (value === undefined) {
      this.unresolvedNamespacePaths.add(key);
      return UNKNOWN;
    }
    this.unresolvedNamespacePaths.delete(key);
    return value;
  }

  /**
   * The warnings for the `$`-paths that did not resolve in this transaction
   * (Spec-6.23).
   */
  private unresolvedPathDiagnostics(): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    for (const path of [...this.unresolvedNamespacePaths].sort()) {
      diagnostics.push(
        diagnostic('W-REF-01', {
          message: `'${path}' did not resolve`,
          severity: 'warning',
          path,
        }),
      );
    }
    return diagnostics;
  }

  private resolveNamespace(namespace: string, path: readonly string[]): unknown {
    if (namespace === 'env') {
      return this.resolveEnvironmentPath('env', this.options.environment ?? {}, path);
    }
    if (namespace === 'user') {
      return this.resolveEnvironmentPath('user', this.options.user ?? {}, path);
    }
    if (namespace === 'form') {
      const first = path[0];
      if (first === 'id') return this.model.name;
      if (first === 'valid') return this.formValidity.valid;
      if (first === 'output') return this.outputValue ?? UNKNOWN;
      if (first === 'version') return this.model.version;
      return UNKNOWN;
    }
    const declaration = this.model.rootScope.declarations.get(namespace);
    if (declaration?.kind === 'action') {
      const status = this.options.actionStatus?.(namespace) ?? 'idle';
      return readStatus(status, path);
    }
    if (declaration?.kind === 'source') {
      const status = this.options.sourceStatus?.(namespace) ?? 'idle';
      return readStatus(status, path);
    }
    return UNKNOWN;
  }

  /* -------------------------------------------------------------- *
   * Validity (step 6)
   * -------------------------------------------------------------- */

  /** A value of a source outside the enum of the field it feeds is `E-TYPE-04` (Spec-4.28). */
  private checkChoiceSets(): Diagnostic | null {
    for (const entity of this.model.entities) {
      if (entity.kind !== 'field' && entity.kind !== 'choice') continue;
      const source = entity.optionsFrom;
      if (!source) continue;
      const type = entity.type;
      if (!type || type.name !== 'enum') continue;
      const allowed = type.options ?? [];
      for (const option of this.choiceSetFor(entity).options) {
        if (allowed.includes(option.key)) continue;
        return diagnostic('E-TYPE-04', {
          message: `the source '${source}' yields '${option.key}', which is not an option of the enum '${entity.key}'`,
          path: entity.key,
        });
      }
    }
    return null;
  }

  /**
   * The failures of the sources a field depends on (Spec-11.11).
   *
   * A source that failed carries its failure; a source that yielded no values
   * carries nothing. The failure is a notice and not a failure of the
   * transaction: the fields that depend on the source are left without a choice
   * set, and the form still works (Spec-11.7). One failure is reported once,
   * however many fields depend on the source.
   */
  private sourceFailures(): Diagnostic[] {
    const failures: Diagnostic[] = [];
    const reported = new Set<string>();
    for (const entity of this.model.entities) {
      if (entity.kind !== 'field' && entity.kind !== 'choice') continue;
      const source = entity.optionsFrom;
      if (!source) continue;
      const status = this.options.sourceStatus?.(source) ?? 'idle';
      if (status !== 'error') continue;
      if (reported.has(source)) continue;
      reported.add(source);
      failures.push(
        diagnostic('E-IO-01', {
          message: `the source '${source}' could not be fetched`,
          severity: 'warning',
          path: entity.key,
        }),
      );
    }
    return failures;
  }

  private judgeValidity(): FormValidationResult {
    const fields: FormFieldValidation[] = [];

    for (const entity of this.model.entities) {
      if (entity.kind !== 'field' && entity.kind !== 'choice') continue;
      const count = this.instanceCount(entity);
      // Spec-10.30: the keys the field's choice set permits.
      const choiceSet = this.choiceSetFor(entity).options.map((option) => option.key);
      for (let index = 0; index < count; index += 1) {
        const runtime = this.state.get(entity.key, index);
        const path = instanceAddress(entity, index);
        const result = evaluateField(
          {
            path,
            type: entity.type,
            state: {
              content: runtime.content,
              touched: runtime.touched,
              applicability: this.isApplicable(entity, index) ? 'applicable' : 'inapplicable',
            },
            value: this.readValue(entity, index),
            constraints: entity.constraints,
            span: entity.span,
            choiceSet,
          },
          this.validationEnvironment(entity, index),
        );
        fields.push({ path, result });
      }
    }

    this.fieldJudgements = fields;
    return judgeForm({ strict: this.model.strict, fields });
  }

  /**
   * The judgement of every field, in document order.
   *
   * The form-level judgement is a summary; this is the detail behind it, and a
   * renderer needs it to know which field to point at (Spec-15.4).
   */
  fieldValidities(): readonly FormFieldValidation[] {
    return this.fieldJudgements;
  }

  private validationEnvironment(entity: FieldModel, index: number): ValidationEnvironment {
    return {
      evaluate: (expression: Expression, context: ConstraintContext) =>
        this.evaluate(expression, {
          now: this.currentNow,
          instance: index,
          position: this.positionOf(entity, index),
          subject: context.value,
          scope: entity.scope,
        }),
      read: (path: readonly string[]) => {
        const target = this.targetOf(path);
        if (target) {
          const targetIndex = this.indexFor(target.entity, {
            now: this.currentNow,
            instance: index,
            position: this.positionOf(entity, index),
            subject: null,
            scope: entity.scope,
          });
          if (targetIndex === null) return UNKNOWN;
          return this.readValue(target.entity, targetIndex);
        }
        const scoped = this.scopedEntity(path, {
          now: this.currentNow,
          instance: index,
          position: this.positionOf(entity, index),
          subject: null,
          scope: entity.scope,
        });
        if (scoped !== null) {
          const scopedIndex = this.indexFor(scoped, {
            now: this.currentNow,
            instance: index,
            position: this.positionOf(entity, index),
            subject: null,
            scope: entity.scope,
          });
          if (scopedIndex === null) return UNKNOWN;
          return this.readValue(scoped, scopedIndex);
        }
        return UNKNOWN;
      },
      peers: (path: readonly string[]) => {
        const target = this.targetOf(path);
        if (!target) return [];
        const repeat = enclosingRepeat(this.model, target.entity.path);
        if (!repeat) return [];
        const count = this.state.repeatCount(repeat.key);
        const peers: unknown[] = [];
        for (let peer = 0; peer < count; peer += 1) {
          if (peer === index) continue;
          peers.push(this.readValue(target.entity, peer));
        }
        return peers;
      },
    };
  }

  private displayableViolations(validity: FormValidationResult): readonly Violation[] {
    const displayable: Violation[] = [];
    for (const violation of validity.violations) {
      const target = this.targetOf(violation.path);
      if (target === null) continue;
      const runtime = this.state.get(target.entity.key, target.index);
      // Spec-10.4: show only after interaction, or when the content is already failed.
      if (runtime.touched || runtime.content === 'failed') displayable.push(violation);
    }
    return displayable;
  }

  /* -------------------------------------------------------------- *
   * Output projection (step 7)
   * -------------------------------------------------------------- */

  private projectOutput(): Record<string, unknown> | null {
    for (const entity of this.model.entities) {
      if (entity.kind !== 'field' && entity.kind !== 'choice') continue;
      const count = this.instanceCount(entity);
      for (let index = 0; index < count; index += 1) {
        const runtime = this.state.get(entity.key, index);
        if (runtime.content === 'unparsed' || runtime.content === 'failed') return null;
      }
    }

    const output: Record<string, unknown> = {};
    for (const entry of this.model.output) {
      const entity = this.model.byKey.get(entry.path.join('.'));
      if (!entity) continue;
      if (!this.isApplicable(entity, 0)) continue;
      const key = entry.path.join('.');
      if (entity.kind === 'repeat') {
        output[key] = serializeValue(this.composeRepeat(entity));
        continue;
      }
      if (entity.kind === 'group') {
        output[key] = serializeValue(this.composeGroup(entity, 0));
        continue;
      }
      const runtime = this.state.get(entity.key, 0);
      if (runtime.content === 'empty') {
        output[key] = null;
        continue;
      }
      output[key] = serializeValue(runtime.value);
    }
    return output;
  }

  /* -------------------------------------------------------------- *
   * Effects (step 8)
   * -------------------------------------------------------------- */

  private applyEffects(timestamp: Date): readonly AppliedEffect[] {
    const effects: AppliedEffect[] = [];
    for (const effect of this.model.effects) {
      if (effect.kind === 'reset') {
        const path = pathOfExpression(effect.expression);
        if (path) {
          this.applyReset(path);
          effects.push({ kind: 'reset', value: path.join('.') });
          continue;
        }
      }
      const context: EvaluationContext = {
        now: timestamp,
        instance: 0,
        position: null,
        subject: null,
        scope: this.model.rootScope,
      };
      effects.push({ kind: effect.kind, value: this.evaluate(effect.expression, context) });
    }
    return effects;
  }

  private applyReset(path: readonly string[]): void {
    const key = path.join('.');
    const relation = this.relationOf(key);
    if (relation) {
      this.state.setHolder(relation.name, relation.hold.join('.'));
      this.holders.set(relation.name, relation.hold.join('.'));
      return;
    }
    const entity = this.model.byKey.get(key);
    if (!entity) return;
    const runtime = this.state.get(entity.key, 0);
    this.state.set(entity.key, 0, { ...runtime, source: 'computed' });
  }

  /* -------------------------------------------------------------- *
   * Repeats (§9.5)
   * -------------------------------------------------------------- */

  private instanceCount(entity: FieldModel): number {
    const repeat = enclosingRepeat(this.model, entity.path);
    if (!repeat) return 1;
    return this.state.repeatCount(repeat.key);
  }

  private growCells(repeat: FieldModel, count: number): void {
    for (const entity of this.model.entities) {
      const inner = enclosingRepeat(this.model, entity.path);
      if (!inner || inner.key !== repeat.key) continue;
      this.state.resize(entity.key, count);
    }
  }

  private removeCellAt(repeat: FieldModel, index: number): void {
    for (const entity of this.model.entities) {
      const inner = enclosingRepeat(this.model, entity.path);
      if (!inner || inner.key !== repeat.key) continue;
      this.state.splice(entity.key, index, 1);
    }
  }

  private swapCells(repeat: FieldModel, from: number, to: number): void {
    for (const entity of this.model.entities) {
      const inner = enclosingRepeat(this.model, entity.path);
      if (!inner || inner.key !== repeat.key) continue;
      this.state.swap(entity.key, from, to);
    }
  }

  private relationOf(key: string): RelationModel | null {
    for (const relation of this.model.relations) {
      for (const member of relation.members) {
        if (member.join('.') === key) return relation;
      }
    }
    return null;
  }

  private filledFields(): readonly string[] {
    const filled: string[] = [];
    for (const entity of this.model.entities) {
      if (entity.kind !== 'field' && entity.kind !== 'choice') continue;
      if (!this.isApplicable(entity, 0)) continue;
      if (this.state.get(entity.key, 0).content === 'value') filled.push(entity.key);
    }
    return filled;
  }

  private isActive(path: readonly string[]): boolean {
    const entity = this.model.byKey.get(path.join('.'));
    if (!entity) return false;
    return this.state.get(entity.key, 0).applicability === 'applicable';
  }

  private shadow(path: readonly string[]): unknown {
    const entity = this.model.byKey.get(path.join('.'));
    if (!entity) return UNKNOWN;
    return this.state.shadowOf(entity.key, 0);
  }

  private isOverridden(path: readonly string[]): boolean {
    const entity = this.model.byKey.get(path.join('.'));
    if (!entity) return false;
    return this.state.get(entity.key, 0).source === 'manual';
  }

  /* -------------------------------------------------------------- *
   * Input coercion (§5.3)
   * -------------------------------------------------------------- */

  private coerceInput(
    value: unknown,
    type: TypeDescriptor | null,
  ): { ok: true; value: unknown } | { ok: false } {
    if (!type || type.name === 'any') return { ok: true, value };

    switch (type.name) {
      case 'string':
        // Spec-5.34: every string that enters the data plane is normalised to NFC.
        return typeof value === 'string' ? { ok: true, value: value.normalize('NFC') } : { ok: false };
      case 'boolean':
        return typeof value === 'boolean' ? { ok: true, value } : { ok: false };
      case 'number':
      case 'integer': {
        if (value instanceof Decimal) {
          if (type.name === 'integer' && !value.isInteger()) return { ok: false };
          return { ok: true, value };
        }
        if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value)) {
          try {
            const decimal = Decimal.fromString(value);
            if (type.name === 'integer' && !decimal.isInteger()) return { ok: false };
            return { ok: true, value: decimal };
          } catch {
            return { ok: false };
          }
        }
        return { ok: false };
      }
      case 'enum': {
        if (typeof value !== 'string') return { ok: false };
        return (type.options ?? []).includes(value) ? { ok: true, value } : { ok: false };
      }
      case 'date':
      case 'datetime': {
        if (value instanceof Date) return { ok: true, value };
        if (typeof value !== 'string') return { ok: false };
        const pattern =
          type.name === 'date'
            ? /^\d{4}-\d{2}-\d{2}$/
            : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:\d{2})$/;
        return pattern.test(value) ? { ok: true, value } : { ok: false };
      }
      case 'array':
        return Array.isArray(value) ? { ok: true, value } : { ok: false };
      case 'object':
        return typeof value === 'object' && value !== null && !Array.isArray(value)
          ? { ok: true, value }
          : { ok: false };
      default:
        return { ok: true, value };
    }
  }

  /* -------------------------------------------------------------- *
   * Snapshots (§8.10)
   * -------------------------------------------------------------- */

  exportSnapshot(): FormSnapshot {
    const fields: SnapshotField[] = [];
    for (const entity of this.model.entities) {
      if (entity.kind !== 'field' && entity.kind !== 'choice') continue;
      const count = this.instanceCount(entity);
      for (let index = 0; index < count; index += 1) {
        const runtime = this.state.get(entity.key, index);
        fields.push({
          path: entity.key,
          index,
          content: runtime.content,
          touched: runtime.touched,
          applicability: this.isApplicable(entity, index) ? 'applicable' : 'inapplicable',
          source: runtime.source,
          value: snapshotValue(runtime.value),
        });
      }
    }

    return {
      version: this.model.version,
      profile: this.model.profile,
      page: null,
      fields,
      relations: this.model.relations.map((relation) => ({
        name: relation.name,
        held: this.state.holderOf(relation.name) ?? relation.hold.join('.'),
      })),
      repeats: this.model.entities
        .filter((entity) => entity.kind === 'repeat')
        .map((entity) => ({ path: entity.key, count: this.state.repeatCount(entity.key) })),
    };
  }

  restore(snapshot: FormSnapshot): TransactionResult {
    if (snapshot.version !== this.model.version) {
      return this.failedTransaction(
        [
          diagnostic('E-VER-01', {
            message: `the snapshot's document version '${snapshot.version}' is not implemented`,
          }),
        ],
        [],
      );
    }
    if (snapshot.profile !== this.model.profile) {
      return this.failedTransaction(
        [
          diagnostic('E-VER-01', {
            message: `the snapshot's profile '${snapshot.profile}' is not implemented`,
          }),
        ],
        [],
      );
    }

    const backup = this.state;
    this.state = cloneState(backup);
    const timestamp = this.beginTransaction();

    const changed: string[] = [];
    for (const field of snapshot.fields) {
      const entity = this.model.byKey.get(field.path);
      if (!entity) continue;
      this.state.resize(entity.key, field.index + 1);
      this.state.set(entity.key, field.index, {
        content: field.content,
        touched: field.touched,
        // The snapshot holds the effective applicability (Spec-8.2). Only an
        // entity with a gate of its own stores one; for every other entity the
        // effective value follows the enclosing chain, and the chain is read
        // from the state.
        applicability: entity.when ? field.applicability : 'applicable',
        value: deserializeValue(field.value, entity.type),
        raw: null,
        source: field.source,
      });
      changed.push(valueNodeId(entity.key));
    }
    for (const repeat of snapshot.repeats) {
      this.state.setRepeatCount(repeat.path, repeat.count);
      changed.push(collectionNodeId(repeat.path), countNodeId(repeat.path));
    }
    for (const relation of snapshot.relations) {
      this.state.setHolder(relation.name, relation.held);
      this.holders.set(relation.name, relation.held);
    }
    this.graph = this.buildGraph();

    return this.runTransaction(timestamp, changed, [], [], {
      operation: 'restore',
      assignments: [],
      detail: `${snapshot.fields.length} fields`,
    });
  }

  /* -------------------------------------------------------------- *
   * Internals
   * -------------------------------------------------------------- */

  private buildGraph(): DependencyGraph {
    const graph = buildDependencyGraph(this.model, { holders: this.holders });
    const cycle = graph.findCycle();
    if (cycle) {
      const known = this.diagnostics.some((entry) => entry.code === 'E-CYCLE-01');
      if (!known) {
        this.diagnostics.push(
          diagnostic('E-CYCLE-01', {
            message: `computed cycle: ${cycle.join(' → ')}`,
            path: this.model.name,
            context: { cycle },
          }),
        );
      }
    }
    return graph;
  }

  /** The entity a path names, and the element index it addresses. */
  private targetOf(path: readonly string[]): { entity: FieldModel; index: number } | null {
    const segments = path.filter((segment) => segment !== '');
    if (segments.length === 0) return null;

    let index = 0;
    let key = '';
    let entity: FieldModel | null = null;

    for (let position = 0; position < segments.length; position += 1) {
      const segment = segments[position] as string;
      key = key.length === 0 ? segment : `${key}.${segment}`;
      entity = this.model.byKey.get(key) ?? null;
      if (!entity) return null;

      const next = segments[position + 1];
      if (next !== undefined && /^\d+$/.test(next) && entity.kind === 'repeat') {
        index = Number(next);
        position += 1;
      }
    }

    if (!entity) return null;
    return { entity, index };
  }

  private initialize(): void {
    for (const entity of this.model.entities) {
      if (entity.kind !== 'field' && entity.kind !== 'choice') continue;
      this.state.resize(entity.key, Math.max(1, this.instanceCount(entity)));
      if (!entity.defaultExpression) continue;
      const context = this.contextFor(entity, 0, this.currentNow);
      const value = this.evaluate(entity.defaultExpression, context);
      this.applyDerivedContent(entity, 0, value);
    }
    // The initial state is the result of a transaction, so every node is dirty.
    const timestamp = this.beginTransaction();
    this.runTransaction(timestamp, this.graph.nodes.map((node) => node.id), [], [], {
      operation: 'input',
      assignments: [],
      detail: 'the initial state',
    });
  }
}

/**
 * The address a field instance is validated under.
 *
 * A field outside a repeat keeps its model path. A field inside a repeat
 * inserts the instance index after the repeat path, so `household.0.name`
 * and `household.1.name` are distinct (Spec-10.4, Spec-7.11).
 */
function instanceAddress(entity: FieldModel, index: number): string[] {
  const repeat = entity.repeatPath;
  if (repeat === null || repeat.length === 0) return [...entity.path];
  return [...repeat, String(index), ...entity.path.slice(repeat.length)];
}

/** The path a `path_ref` expression names, or `null`. */
export function pathOfExpression(expression: Expression): string[] | null {
  switch (expression.kind) {
    case 'identifier':
      return [expression.name];
    case 'selector': {
      const base = pathOfExpression(expression.target);
      return base ? [...base, expression.property] : null;
    }
    default:
      return null;
  }
}

function readPath(values: Readonly<Record<string, unknown>>, path: readonly string[]): unknown {
  let current: unknown = values;
  for (const segment of path) {
    if (typeof current !== 'object' || current === null) return undefined;
    const record = current as Record<string, unknown>;
    if (!(segment in record)) return undefined;
    current = record[segment];
  }
  return current;
}

/** The value a `$name.status` path reads; other paths do not resolve (Spec-6.3). */
function readStatus(status: ActionStatus | SourceStatus, path: readonly string[]): unknown {
  if (path.length === 1 && path[0] === 'status') return status;
  return UNKNOWN;
}

/** The choice set a source yields (Spec-4.26). */
function materialiseOptions(value: unknown): ChoiceOption[] {
  if (!Array.isArray(value)) return [];
  const options: ChoiceOption[] = [];
  for (const entry of value) {
    if (typeof entry === 'string') {
      options.push({ key: entry.normalize('NFC'), label: null });
      continue;
    }
    if (typeof entry !== 'object' || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const key = record['value'];
    if (typeof key !== 'string') continue;
    const label = record['label'];
    options.push({ key: key.normalize('NFC'), label: typeof label === 'string' ? label.normalize('NFC') : null });
  }
  return options;
}

function labelOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/**
 * The value a snapshot records for a field (Spec-8.25, Spec-8.26).
 *
 * A snapshot writes both absences as `null`. The field's content and its
 * applicability already say which absence it is - a question that was asked and
 * not answered is `empty` and applicable, a question that does not apply is
 * `inapplicable` - and a value that is the inapplicable absence can only be a
 * derived field's, which the restore transaction recomputes (Spec-8.28).
 *
 * Writing the absence as `null` rather than leaving the member out is what makes
 * the snapshot byte-stable across runtimes. `serializeValue` maps the
 * inapplicable absence to `undefined`, which is right for a JSON *member* that
 * has to disappear (Spec-4.35) but is not a thing a JSON document can hold, so
 * the member vanished and the state document digested differently from the one a
 * runtime that writes JSON from a typed value produced.
 */
function snapshotValue(value: unknown): unknown {
  if (value === INAPPLICABLE) return null;
  return serializeValue(value);
}

/** The canonical decimal form of a number (Spec-4.36, Spec-5.33). */
export function serializeValue(value: unknown): unknown {
  if (value instanceof Decimal) return value.toString();
  if (Array.isArray(value)) return value.map(serializeValue);
  if (value instanceof Date) return value.toISOString();
  if (value === UNKNOWN) return null;
  if (value === INAPPLICABLE) return undefined;
  if (typeof value === 'object' && value !== null) {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) result[key] = serializeValue(item);
    return result;
  }
  return value;
}

/** Restores a value to the data plane, using the field's declared type. */
function deserializeValue(value: unknown, type: TypeDescriptor | null): unknown {
  if (value === null) return UNKNOWN;
  if (!type) return value;
  if ((type.name === 'number' || type.name === 'integer') && typeof value === 'string') {
    try {
      return Decimal.fromString(value);
    } catch {
      return UNKNOWN;
    }
  }
  // A date or a datetime keeps the text it was entered as (Spec-4.46): the data
  // plane holds the text, and a restore must give back the state it describes
  // (Spec-8.28), so the text is not turned into an instant here.
  return value;
}

/** Whether a path lies inside another one. */
function isUnder(path: readonly string[], prefix: readonly string[]): boolean {
  if (path.length <= prefix.length) return false;
  return prefix.every((segment, index) => path[index] === segment);
}

function cloneState(state: RuntimeState): RuntimeState {
  const clone = new RuntimeState();
  for (const key of state.keys()) {
    const count = state.cellCount(key);
    for (let index = 0; index < count; index += 1) {
      clone.set(key, index, { ...state.get(key, index) });
    }
  }
  for (const key of state.repeatKeys()) clone.setRepeatCount(key, state.repeatCount(key));
  for (const [name, member] of state.holderEntries()) clone.setHolder(name, member);
  return clone;
}
