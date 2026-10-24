import type { Document as FormDocument } from '@formscript/ast';
import { buildCatalogue, buildErrorSummary, ERROR_SUMMARY_ID, resolveText } from '@formscript/a11y';
import type { FieldError } from '@formscript/a11y';
import { type Engine, type TransactionResult } from '@formscript/engine';
import { renderFormTree, renderSkipReason, type RenderNode } from '@formscript/render';
import type { Violation } from '@formscript/validation';
import { reconcile, type ElementSpec } from './dom.js';
import { createWidget, type FormWidget, type ResolvedOption } from './widget.js';

export interface RenderFormOptions {
  /** The element the form is rendered into; its content is replaced. */
  readonly container: HTMLElement;
  /** The parsed FormScript document the form renders. */
  readonly document: FormDocument;
  /** The engine that holds the values, the validity and the conditions. */
  readonly engine: Engine;
  /** The locale the catalogue is read in. */
  readonly locale?: string;
  /** The label of the submit button. */
  readonly submitLabel?: string;
  /** The label of the blank option of a select. */
  readonly blankLabel?: string;
  /** Called after every transaction the renderer runs. */
  readonly onTransaction?: (result: TransactionResult) => void;
  /** Called when the person submits the form. */
  readonly onSubmit?: (result: TransactionResult) => void;
}

export interface RenderedForm {
  /** Re-renders the form from the engine's current state. */
  readonly render: () => void;
  /** Validates the form and, when it fails, renders the summary of §13.4. */
  readonly submit: () => TransactionResult;
  /** The result of the last transaction the renderer ran. */
  readonly result: TransactionResult | null;
  /** Removes the form from the container. */
  readonly destroy: () => void;
}

/** A widget, with the choice set it was built for. */
interface WidgetState {
  readonly widget: FormWidget;
  readonly signature: string;
}

interface RenderContext {
  readonly doc: Document;
  readonly engine: Engine;
  readonly document: FormDocument;
  readonly tree: readonly RenderNode[];
  readonly state: { result: TransactionResult | null; submitted: boolean };
  readonly domIds: Map<string, string>;
  readonly widgets: WeakMap<HTMLElement, WidgetState>;
  readonly blankLabel: string;
  readonly render: () => void;
  readonly apply: (result: TransactionResult) => void;
}

/** The label a field shows when it declares none. */
function labelOf(node: RenderNode): string {
  return node.declaration.label ?? node.name;
}

/** Whether a field may hold the empty string; an `enum` may not (Spec-4.24). */
function acceptsEmpty(node: RenderNode): boolean {
  const type = node.declaration.type;
  return type !== undefined && type.kind === 'scalar' && type.name === 'string';
}

/** Whether the engine holds the entity, and whether it applies. */
function isApplicable(engine: Engine, path: readonly string[]): boolean {
  if (path.length === 0) return true;
  const state = engine.stateOf(path);
  if (state === null) return true;
  return state.applicability !== 'inapplicable';
}

/** The value the engine holds for a field, and the text a control shows for it. */
function currentValue(engine: Engine, path: readonly string[]): unknown {
  const state = engine.stateOf(path);
  if (state === null) return undefined;
  if (state.content === 'unparsed') return state.raw ?? '';
  return state.value;
}

/** The path a control addresses, without the repeat indices. */
function modelPathOf(instancePath: readonly string[]): string[] {
  return instancePath.filter((segment) => !/^\d+$/.test(segment));
}

/** The violations that belong to one field instance; the summary shows all of them (§13.4). */
function violationsFor(ctx: RenderContext, instancePath: string): readonly Violation[] {
  const result = ctx.state.result;
  if (result === null) return [];
  const source = ctx.state.submitted ? result.violations : result.displayable;
  return source.filter((violation) => violation.path.join('.') === instancePath);
}

function setDescribedBy(widget: FormWidget, ids: readonly string[]): void {
  if (ids.length === 0) widget.element.removeAttribute('aria-describedby');
  else widget.element.setAttribute('aria-describedby', ids.join(' '));
}

/**
 * Marks a control as computed / not editable.
 *
 * Never uses `disabled`: a disabled control looks broken and drops out of the
 * tab order. Text controls use `readOnly`; choice controls use `aria-readonly`
 * and the change handler refuses the input (Spec-7.4, Spec-15.5).
 */
function describeControl(widget: FormWidget, lock: boolean): void {
  for (const input of widget.inputs) {
    input.disabled = false;
    if (input.type === 'checkbox' || input.type === 'radio') {
      input.readOnly = false;
      input.setAttribute('aria-readonly', String(lock));
    } else {
      input.readOnly = lock;
      if (lock) input.setAttribute('aria-readonly', 'true');
      else input.removeAttribute('aria-readonly');
    }
  }
  if (widget.inputs.length === 0) widget.element.setAttribute('aria-readonly', String(lock));
  widget.element.toggleAttribute('data-fs-locked', lock);
}

/** The label of a field, with the marker that says it is required. */
function writeLabel(label: HTMLElement, text: string, required: boolean): void {
  label.textContent = text;
  if (!required) return;
  const marker = label.ownerDocument.createElement('span');
  marker.className = 'fs-required';
  marker.setAttribute('aria-hidden', 'true');
  marker.textContent = '*';
  label.append(marker);
}

/** The choice set of a field: the materialised one when a source supplies it. */
function optionsOf(
  ctx: RenderContext,
  node: RenderNode,
  instancePath: readonly string[],
): { readonly options: ResolvedOption[]; readonly pending: boolean } {
  const intent = node.intent;
  const staticOptions: ResolvedOption[] =
    intent !== undefined && 'options' in intent
      ? intent.options.map((option) => ({
          value: option.value,
          label: option.label ?? option.value,
        }))
      : [];
  const set = ctx.engine.choiceSetOf(instancePath);
  if (set === null) return { options: staticOptions, pending: false };
  const materialised: ResolvedOption[] = set.options.map((option) => ({
    value: option.key,
    label: option.label ?? option.key,
  }));
  if (set.source !== null) return { options: materialised, pending: set.pending };
  if (materialised.length > 0) return { options: materialised, pending: false };
  return { options: staticOptions, pending: false };
}

/** The widget of a field, built once and rebuilt when the choice set changes. */
function widgetOf(
  ctx: RenderContext,
  node: RenderNode,
  element: HTMLElement,
  id: string,
  instancePath: readonly string[],
): FormWidget {
  const intent = node.intent;
  if (intent === undefined) throw new Error(`the node '${node.key}' has no intent`);
  const resolved = optionsOf(ctx, node, instancePath);
  const signature = resolved.options.map((option) => `${option.value}=${option.label}`).join('|');
  const existing = ctx.widgets.get(element);
  if (existing !== undefined && existing.signature === signature) return existing.widget;
  const widget = createWidget({
    doc: ctx.doc,
    id,
    declaration: node.declaration,
    intent,
    options: resolved.options,
    blankLabel: ctx.blankLabel,
  });
  ctx.widgets.set(element, { widget, signature });
  const control = element.querySelector('.fs-control');
  if (control !== null) control.replaceChildren(widget.element);
  return widget;
}

function fieldSpec(
  ctx: RenderContext,
  node: RenderNode,
  instancePath: readonly string[],
  indices: readonly number[],
): ElementSpec {
  const intent = node.intent;
  if (intent === undefined) return unmappedSpec(ctx, node, indices);
  const id = instancePath.join('.');
  const address = instancePath.join('.');
  const key = `${node.key}@${indices.join('.')}`;

  return {
    key,
    create: () => {
      const wrapper = ctx.doc.createElement('div');
      wrapper.className = 'fs-field';
      wrapper.setAttribute('data-fs-path', instancePath.join('.'));
      const label = ctx.doc.createElement('label');
      label.className = 'fs-label';
      const control = ctx.doc.createElement('div');
      control.className = 'fs-control';
      const hint = ctx.doc.createElement('p');
      hint.className = 'fs-hint';
      hint.id = `${id}-hint`;
      const help = ctx.doc.createElement('p');
      help.className = 'fs-help';
      help.id = `${id}-help`;
      const pending = ctx.doc.createElement('p');
      pending.className = 'fs-pending';
      pending.id = `${id}-pending`;
      const error = ctx.doc.createElement('p');
      error.className = 'fs-error';
      error.id = `${id}-error`;
      wrapper.append(label, control, hint, help, pending, error);
      // A composite field holds a value and groups questions beneath it (Spec-7.16).
      if (node.children.length > 0) {
        const children = ctx.doc.createElement('div');
        children.className = 'fs-field-children';
        wrapper.append(children);
      }
      return wrapper;
    },
    update: (element) => {
      const widget = widgetOf(ctx, node, element, id, instancePath);
      const hint = element.querySelector('.fs-hint') as HTMLParagraphElement;
      const help = element.querySelector('.fs-help') as HTMLParagraphElement;
      const pending = element.querySelector('.fs-pending') as HTMLParagraphElement;
      const error = element.querySelector('.fs-error') as HTMLParagraphElement;

      if (widget.labelStyle === 'legend') {
        const host = widget.labelHost;
        if (host !== undefined && host !== null) {
          writeLabel(host as HTMLElement, labelOf(node), intent.required);
        }
        element.querySelector('.fs-label')?.remove();
      } else {
        const label = element.querySelector('.fs-label') as HTMLLabelElement | null;
        if (label !== null) {
          writeLabel(label, labelOf(node), intent.required);
          label.htmlFor = id;
        }
      }

      const described: string[] = [];
      hint.textContent = intent.hint ?? '';
      if ((intent.hint ?? '').length > 0) described.push(`${id}-hint`);
      help.textContent = intent.help ?? '';
      if ((intent.help ?? '').length > 0) described.push(`${id}-help`);

      const resolved = optionsOf(ctx, node, instancePath);
      pending.textContent = resolved.pending ? 'the options are still loading' : '';
      if (resolved.pending) described.push(`${id}-pending`);

      const violations = violationsFor(ctx, address);
      error.textContent = violations.map((violation) => violation.message).join(' ');
      if (violations.length > 0) {
        described.push(`${id}-error`);
        error.setAttribute('role', 'alert');
        widget.element.setAttribute('aria-invalid', 'true');
      } else {
        error.removeAttribute('role');
        widget.element.removeAttribute('aria-invalid');
      }
      setDescribedBy(widget, described);

      if (intent.required) widget.element.setAttribute('aria-required', 'true');
      else widget.element.removeAttribute('aria-required');
      describeControl(widget, intent.readOnly || !intent.editable);

      widget.write(currentValue(ctx.engine, instancePath));

      const children = element.querySelector('.fs-field-children');
      if (children !== null) {
        reconcile(
          children as HTMLElement,
          nodeSpecs(ctx, node.children, instancePath, indices),
        );
      }

      ctx.domIds.set(address, id);
    },
  };
}

/** A field the renderer cannot present; Spec-15.2 says it must say so. */
function unmappedSpec(
  ctx: RenderContext,
  node: RenderNode,
  indices: readonly number[],
): ElementSpec {
  const key = `${node.key}@${indices.join('.')}`;
  const reason = renderSkipReason(node.declaration) ?? 'no-intent';
  return {
    key,
    create: () => {
      const wrapper = ctx.doc.createElement('div');
      wrapper.className = 'fs-field fs-unmapped';
      const note = ctx.doc.createElement('p');
      note.className = 'fs-note';
      wrapper.append(note);
      return wrapper;
    },
    update: (element) => {
      const note = element.querySelector('.fs-note') as HTMLParagraphElement;
      note.textContent = `'${node.name}' has no widget (${reason})`;
    },
  };
}

function groupSpec(
  ctx: RenderContext,
  node: RenderNode,
  instancePath: readonly string[],
  indices: readonly number[],
): ElementSpec {
  const id = instancePath.join('.') || node.key;
  const key = `${node.key}@${indices.join('.')}`;

  return {
    key,
    create: () => {
      const fieldset = ctx.doc.createElement('fieldset');
      fieldset.className = 'fs-group';
      fieldset.id = id;
      const legend = ctx.doc.createElement('legend');
      legend.className = 'fs-label';
      const body = ctx.doc.createElement('div');
      body.className = 'fs-group-body';
      fieldset.append(legend, body);
      return fieldset;
    },
    update: (element) => {
      const legend = element.querySelector('legend') as HTMLLegendElement;
      legend.textContent = labelOf(node);
      const body = element.querySelector('.fs-group-body') as HTMLElement;
      reconcile(body, nodeSpecs(ctx, node.children, instancePath, indices));
    },
  };
}

function repeatSpec(
  ctx: RenderContext,
  node: RenderNode,
  instancePath: readonly string[],
  indices: readonly number[],
): ElementSpec {
  const key = `${node.key}@${indices.join('.')}`;
  const repeatPath = [...instancePath];

  return {
    key,
    create: () => {
      const host = ctx.doc.createElement('div');
      host.className = 'fs-repeat';
      const label = ctx.doc.createElement('p');
      label.className = 'fs-label';
      const count = ctx.doc.createElement('p');
      count.className = 'fs-count';
      const items = ctx.doc.createElement('div');
      items.className = 'fs-repeat-items';
      const actions = ctx.doc.createElement('div');
      actions.className = 'fs-actions';
      const add = ctx.doc.createElement('button');
      add.type = 'button';
      add.className = 'fs-button';
      add.textContent = node.declaration.addLabel ?? 'Add';
      add.addEventListener('click', () => {
        ctx.apply(ctx.engine.mutateRepeat(repeatPath, { op: 'add' }));
      });
      actions.append(add);
      host.append(label, count, items, actions);
      return host;
    },
    update: (element) => {
      const label = element.querySelector('.fs-label') as HTMLParagraphElement;
      const count = element.querySelector('.fs-count') as HTMLParagraphElement;
      const items = element.querySelector('.fs-repeat-items') as HTMLElement;
      label.textContent = labelOf(node);

      const snapshot = ctx.engine.exportSnapshot();
      const entry = snapshot.repeats.find((repeat) => repeat.path === repeatPath.join('.'));
      const total = entry?.count ?? 0;
      count.textContent = `${total} ${total === 1 ? 'item' : 'items'}`;

      const specs: ElementSpec[] = [];
      for (let index = 0; index < total; index += 1) {
        specs.push(repeatItemSpec(ctx, node, repeatPath, index, [...indices, index]));
      }
      reconcile(items, specs);
    },
  };
}

function repeatItemSpec(
  ctx: RenderContext,
  node: RenderNode,
  repeatPath: readonly string[],
  index: number,
  indices: readonly number[],
): ElementSpec {
  const key = `${node.key}@${indices.join('.')}`;
  const itemPath = [...repeatPath, String(index)];

  return {
    key,
    create: () => {
      const fieldset = ctx.doc.createElement('fieldset');
      fieldset.className = 'fs-repeat-item';
      const legend = ctx.doc.createElement('legend');
      legend.className = 'fs-label';
      const body = ctx.doc.createElement('div');
      body.className = 'fs-group-body';
      const actions = ctx.doc.createElement('div');
      actions.className = 'fs-actions';
      const remove = ctx.doc.createElement('button');
      remove.type = 'button';
      remove.className = 'fs-button fs-remove';
      remove.textContent = node.declaration.removeLabel ?? 'Remove';
      remove.addEventListener('click', () => {
        ctx.apply(ctx.engine.mutateRepeat(repeatPath, { op: 'remove', index }));
      });
      actions.append(remove);
      fieldset.append(legend, body, actions);
      return fieldset;
    },
    update: (element) => {
      const legend = element.querySelector('legend') as HTMLLegendElement;
      legend.textContent = `${labelOf(node)} ${index + 1}`;
      const body = element.querySelector('.fs-group-body') as HTMLElement;
      reconcile(body, nodeSpecs(ctx, node.children, itemPath, indices));
    },
  };
}

function progressSpec(
  ctx: RenderContext,
  node: RenderNode,
  instancePath: readonly string[],
  indices: readonly number[],
): ElementSpec {
  const key = `${node.key}@${indices.join('.')}`;
  const declaration = node.declaration;

  return {
    key,
    create: () => {
      const host = ctx.doc.createElement('div');
      host.className = 'fs-page';
      const bar = ctx.doc.createElement('progress');
      bar.className = 'fs-progress';
      const body = ctx.doc.createElement('div');
      body.className = 'fs-group-body';
      host.append(bar, body);
      return host;
    },
    update: (element) => {
      const bar = element.querySelector('progress') as HTMLProgressElement;
      const total = declaration.total ?? 1;
      bar.max = total;
      bar.value = (declaration.index ?? 0) + 1;
      bar.setAttribute('aria-label', `Page ${(declaration.index ?? 0) + 1} of ${total}`);
      const body = element.querySelector('.fs-group-body') as HTMLElement;
      reconcile(body, nodeSpecs(ctx, node.children, instancePath, indices));
    },
  };
}

function nodeSpec(
  ctx: RenderContext,
  node: RenderNode,
  instancePath: readonly string[],
  indices: readonly number[],
): ElementSpec | undefined {
  if (!isApplicable(ctx.engine, node.path)) return undefined;
  // Spec-8.32: a hidden entity is not rendered; its value stays in the data plane.
  if (node.declaration.hidden) return undefined;
  const intent = node.intent;
  if (intent === undefined) return unmappedSpec(ctx, node, indices);
  switch (intent.intent) {
    case 'RenderGroup':
      return groupSpec(ctx, node, instancePath, indices);
    case 'RenderRepeat':
      return repeatSpec(ctx, node, instancePath, indices);
    case 'RenderProgress':
      return progressSpec(ctx, node, instancePath, indices);
    default:
      return fieldSpec(ctx, node, instancePath, indices);
  }
}

function nodeSpecs(
  ctx: RenderContext,
  nodes: readonly RenderNode[],
  prefix: readonly string[],
  indices: readonly number[],
): ElementSpec[] {
  const specs: ElementSpec[] = [];
  for (const node of nodes) {
    const path =
      node.kind === 'section' || node.kind === 'page' ? prefix : [...prefix, node.name];
    const spec = nodeSpec(ctx, node, path, indices);
    if (spec !== undefined) specs.push(spec);
  }
  return specs;
}

/** The control types that report every keystroke. */
const LIVE_TYPES: ReadonlySet<string> = new Set([
  'text',
  'number',
  'date',
  'datetime-local',
  'search',
  'email',
  'url',
  'tel',
]);

/** Renders a FormScript document as a live form. */
export function renderForm(options: RenderFormOptions): RenderedForm {
  const doc = options.container.ownerDocument;
  const locale = options.locale ?? options.document.form.meta.locale ?? 'default';
  const catalogue = buildCatalogue(options.document);
  const tree = renderFormTree(options.document, {
    resolveText: (expression) => resolveText(expression, catalogue, locale),
  });

  const state: { result: TransactionResult | null; submitted: boolean } = {
    result: null,
    submitted: false,
  };
  const domIds = new Map<string, string>();
  const widgets = new WeakMap<HTMLElement, WidgetState>();

  const root = doc.createElement('form');
  root.className = 'fs-form';
  root.noValidate = true;
  const summary = doc.createElement('div');
  summary.id = ERROR_SUMMARY_ID;
  summary.className = 'fs-summary';
  summary.setAttribute('role', 'alert');
  summary.setAttribute('tabindex', '-1');
  summary.hidden = true;
  const body = doc.createElement('div');
  body.className = 'fs-body';
  const actions = doc.createElement('div');
  actions.className = 'fs-actions';
  const submitButton = doc.createElement('button');
  submitButton.type = 'submit';
  submitButton.className = 'fs-button fs-submit';
  submitButton.textContent = options.submitLabel ?? 'Submit';
  actions.append(submitButton);
  root.append(summary, body, actions);
  options.container.replaceChildren(root);

  function apply(result: TransactionResult): void {
    state.result = result;
    render();
    options.onTransaction?.(result);
  }

  const ctx: RenderContext = {
    doc,
    engine: options.engine,
    document: options.document,
    tree,
    state,
    domIds,
    widgets,
    blankLabel: options.blankLabel ?? '— choose —',
    render: () => {
      render();
    },
    apply,
  };

  function updateSummary(): void {
    const result = state.result;
    const violations = state.submitted ? (result?.violations ?? []) : [];
    const errors: FieldError[] = violations.map((violation) => ({
      fieldId: violation.path.join('.'),
      code: violation.code,
      message: violation.message,
      severity: violation.severity,
    }));
    const built = buildErrorSummary(errors, {
      document: options.document,
      focusTarget: ERROR_SUMMARY_ID,
    });
    summary.replaceChildren();
    if (built.entries.length === 0) {
      summary.hidden = true;
      return;
    }
    summary.hidden = false;
    const title = doc.createElement('h2');
    title.className = 'fs-summary-title';
    title.textContent = `${built.entries.length} ${built.entries.length === 1 ? 'problem' : 'problems'}`;
    const list = doc.createElement('ul');
    for (const entry of built.entries) {
      const item = doc.createElement('li');
      const link = doc.createElement('a');
      const target = domIds.get(entry.fieldId);
      link.href = target === undefined ? `#${entry.fieldId}` : `#${target}`;
      link.textContent = entry.message;
      link.addEventListener('click', (event) => {
        if (target === undefined) return;
        event.preventDefault();
        doc.getElementById(target)?.focus();
      });
      item.append(link);
      list.append(item);
    }
    summary.append(title, list);
  }

  function render(): void {
    domIds.clear();
    reconcile(body, nodeSpecs(ctx, tree, [], []));
    updateSummary();
  }

  function assign(field: HTMLElement, widget: FormWidget, node: RenderNode): void {
    const path = (field.getAttribute('data-fs-path') ?? '').split('.');
    if (path.length === 0 || path[0] === '') return;
    const value = widget.read();
    if (value === undefined) return;
    if (value === '' && node.intent?.intent === 'RenderChoice' && !acceptsEmpty(node)) return;
    apply(
      options.engine.applyInput([
        { path, value, raw: typeof value === 'string' ? value : undefined },
      ]),
    );
  }

  function nodeOf(field: HTMLElement): RenderNode | undefined {
    const path = modelPathOf((field.getAttribute('data-fs-path') ?? '').split('.'));
    const wanted = path.join('.');
    const visit = (nodes: readonly RenderNode[]): RenderNode | undefined => {
      for (const node of nodes) {
        if (node.path.join('.') === wanted) return node;
        const found = visit(node.children);
        if (found !== undefined) return found;
      }
      return undefined;
    };
    return visit(tree);
  }

  function handle(event: Event, live: boolean): void {
    const view = ctx.doc.defaultView;
    if (view === null || view === undefined) return;
    const target = event.target;
    if (!(target instanceof view.Element)) return;
    const input = target.closest('input, select, textarea');
    if (input === null) return;
    const isLive = input instanceof view.HTMLInputElement && LIVE_TYPES.has(input.type);
    if (live !== isLive) return;
    const field = input.closest('.fs-field') as HTMLElement | null;
    if (field === null) return;
    if (field.hasAttribute('data-fs-locked')) return;
    const state = ctx.widgets.get(field);
    if (state === undefined) return;
    const node = nodeOf(field);
    if (node === undefined) return;
    if (node.intent !== undefined && (node.intent.readOnly || !node.intent.editable)) return;
    assign(field, state.widget, node);
  }

  body.addEventListener('input', (event) => {
    handle(event, true);
  });
  body.addEventListener('change', (event) => {
    handle(event, false);
  });

  root.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });

  function submit(): TransactionResult {
    const result = options.engine.submit();
    state.result = result;
    state.submitted = true;
    render();
    if (!result.validity.valid) summary.focus();
    options.onTransaction?.(result);
    options.onSubmit?.(result);
    return result;
  }

  render();

  return {
    render,
    submit,
    get result() {
      return state.result;
    },
    destroy: () => {
      options.container.replaceChildren();
    },
  };
}
