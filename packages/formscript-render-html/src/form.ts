import type { Document as FormDocument } from '@formscript/ast';
import {
  buildCatalogue,
  buildErrorSummary,
  ERROR_SUMMARY_ID,
  resolveText,
  type FieldError,
} from '@formscript/a11y';
import { type Engine, type TransactionResult } from '@formscript/engine';
import { renderFormTree, renderSkipReason, type RenderNode } from '@formscript/render';
import type { Violation } from '@formscript/validation';
import { renderControl, type ControlContext, type ResolvedOption } from './controls.js';
import { attributes, escapeHtml, join } from './escape.js';
import { REPEAT_FIELD } from './post.js';

/** Everything the server-side renderer needs to write a form. */
export interface RenderFormHtmlOptions {
  /** The parsed FormScript document the form renders. */
  readonly document: FormDocument;
  /** The engine that holds the values, the validity and the conditions. */
  readonly engine: Engine;
  /** The result of the transaction the page answers; its violations become the errors. */
  readonly result?: TransactionResult;
  /** Whether the person has submitted; the errors are only shown after a submit. */
  readonly submitted?: boolean;
  /** The URL the form posts to. */
  readonly action?: string;
  /** The HTTP method the form posts with. */
  readonly method?: 'get' | 'post';
  /** The label of the submit button. */
  readonly submitLabel?: string;
  /** The label of the blank option of a select. */
  readonly blankLabel?: string;
  /** The id of the form element. */
  readonly id?: string;
  /** The class the form element carries, beside `fs-form`. */
  readonly className?: string;
  /** The heading of the error summary. */
  readonly summaryTitle?: string;
}

/** The state the renderer carries while it walks the form. */
interface Context {
  readonly engine: Engine;
  readonly violations: Map<string, readonly Violation[]>;
  readonly domIds: Map<string, string>;
  readonly blankLabel: string;
  readonly submitted: boolean;
}

/** The label a field shows when it declares none. */
function labelOf(node: RenderNode): string {
  return node.declaration.label ?? node.name;
}

/** Whether the engine holds the entity, and whether it applies (Spec-8.3). */
function isApplicable(engine: Engine, path: readonly string[]): boolean {
  if (path.length === 0) return true;
  const state = engine.stateOf(path);
  if (state === null) return true;
  return state.applicability !== 'inapplicable';
}

/** The value the engine holds for a field. */
function currentValue(engine: Engine, path: readonly string[]): unknown {
  const state = engine.stateOf(path);
  if (state === null) return undefined;
  if (state.content === 'unparsed') return state.raw ?? '';
  return state.value;
}

/** The choice set of a field: the materialised one when a source supplies it. */
function optionsOf(ctx: Context, node: RenderNode, instancePath: readonly string[]): {
  readonly options: ResolvedOption[];
  readonly pending: boolean;
} {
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

/** The label of a field, with the marker that says it is required. */
function labelMarkup(text: string, required: boolean): string {
  if (!required) return escapeHtml(text);
  return `${escapeHtml(text)}<span class="fs-required" aria-hidden="true">*</span>`;
}

/** Renders one field: its label, its control and the paragraphs that describe it. */
function renderField(ctx: Context, node: RenderNode, instancePath: readonly string[]): string {
  const intent = node.intent;
  if (intent === undefined) {
    const reason = renderSkipReason(node.declaration) ?? 'no-intent';
    return `<div class="fs-field fs-unmapped"${attributes([['data-fs-path', instancePath.join('.')]])}>` +
      `<p class="fs-note">'${escapeHtml(node.name)}' has no widget (${escapeHtml(reason)})</p>` +
      '</div>';
  }

  const id = instancePath.join('.');
  const address = instancePath.join('.');
  const violations = ctx.violations.get(address) ?? [];
  const resolved = optionsOf(ctx, node, instancePath);
  const describedBy: string[] = [];
  if (intent.hint !== undefined && intent.hint.length > 0) describedBy.push(`${id}-hint`);
  if (intent.help !== undefined && intent.help.length > 0) describedBy.push(`${id}-help`);
  if (resolved.pending) describedBy.push(`${id}-pending`);
  if (violations.length > 0) describedBy.push(`${id}-error`);

  const control: ControlContext = {
    id,
    name: address,
    label: labelOf(node),
    intent,
    declaration: node.declaration,
    options: resolved.options,
    value: currentValue(ctx.engine, instancePath),
    describedBy,
    required: intent.required,
    readOnly: intent.readOnly || !intent.editable,
    invalid: violations.length > 0,
    blankLabel: ctx.blankLabel,
  };
  const rendered = renderControl(control);
  ctx.domIds.set(address, id);

  const parts: string[] = [];
  parts.push(`<div class="fs-field"${attributes([['data-fs-path', address]])}>`);
  if (rendered.labelStyle !== 'legend') {
    // A control that carries no legend gets a label that points at it.
    parts.push(`<label class="fs-label"${attributes([['for', id]])}>${labelMarkup(labelOf(node), intent.required)}</label>`);
  }
  parts.push(`<div class="fs-control">${rendered.html}</div>`);
  if (intent.hint !== undefined && intent.hint.length > 0) {
    parts.push(`<p class="fs-hint"${attributes([['id', `${id}-hint`]])}>${escapeHtml(intent.hint)}</p>`);
  }
  if (intent.help !== undefined && intent.help.length > 0) {
    parts.push(`<p class="fs-help"${attributes([['id', `${id}-help`]])}>${escapeHtml(intent.help)}</p>`);
  }
  if (resolved.pending) {
    parts.push(`<p class="fs-pending"${attributes([['id', `${id}-pending`]])}>the options are still loading</p>`);
  }
  if (violations.length > 0) {
    const message = violations.map((violation) => violation.message).join(' ');
    parts.push(`<p class="fs-error"${attributes([['id', `${id}-error`], ['role', 'alert']])}>${escapeHtml(message)}</p>`);
  }
  parts.push('</div>');

  const children = node.children;
  if (children.length > 0) {
    parts.push('<div class="fs-field-children">');
    parts.push(renderNodes(ctx, node.children, instancePath));
    parts.push('</div>');
  }
  return join(parts);
}

/** Renders a group or a section: a fieldset with a legend. */
function renderGroup(ctx: Context, node: RenderNode, instancePath: readonly string[]): string {
  const id = instancePath.length > 0 ? instancePath.join('.') : node.key;
  return join([
    `<fieldset class="fs-group"${attributes([['id', id]])}>`,
    `<legend class="fs-label">${labelMarkup(labelOf(node), node.intent?.required ?? false)}</legend>`,
    '<div class="fs-group-body">',
    renderNodes(ctx, node.children, instancePath),
    '</div>',
    '</fieldset>',
  ]);
}

/** Renders a repeat: one item per instance, with the buttons that change the count. */
function renderRepeat(ctx: Context, node: RenderNode, instancePath: readonly string[]): string {
  const path = instancePath.join('.');
  const snapshot = ctx.engine.exportSnapshot();
  const entry = snapshot.repeats.find((repeat) => repeat.path === path);
  const total = entry?.count ?? 0;

  const items: string[] = [];
  for (let index = 0; index < total; index += 1) {
    const itemPath = [...instancePath, String(index)];
    items.push(
      join([
        `<fieldset class="fs-repeat-item"${attributes([['id', itemPath.join('.')]])}>`,
        `<legend class="fs-label">${escapeHtml(`${labelOf(node)} ${index + 1}`)}</legend>`,
        '<div class="fs-group-body">',
        renderNodes(ctx, node.children, itemPath),
        '</div>',
        '<div class="fs-actions">',
        `<button class="fs-button" type="submit"${attributes([['name', REPEAT_FIELD], ['value', `remove:${path}:${index}`]])}>` +
          `${escapeHtml(node.declaration.removeLabel ?? 'Remove')}</button>`,
        '</div>',
        '</fieldset>',
      ]),
    );
  }

  return join([
    `<div class="fs-repeat"${attributes([['data-fs-path', path]])}>`,
    `<p class="fs-label">${escapeHtml(labelOf(node))}</p>`,
    `<p class="fs-count">${total} ${total === 1 ? 'item' : 'items'}</p>`,
    `<div class="fs-repeat-items">${join(items)}</div>`,
    '<div class="fs-actions">',
    `<button class="fs-button" type="submit"${attributes([['name', REPEAT_FIELD], ['value', `add:${path}`]])}>` +
      `${escapeHtml(node.declaration.addLabel ?? 'Add')}</button>`,
    '</div>',
    '</div>',
  ]);
}

/** Renders a page: the progress bar and the entities beneath it. */
function renderPage(ctx: Context, node: RenderNode, instancePath: readonly string[]): string {
  const declaration = node.declaration;
  const total = declaration.total ?? 1;
  const index = declaration.index ?? 0;
  return join([
    '<div class="fs-page">',
    `<progress class="fs-progress"${attributes([
      ['max', String(total)],
      ['value', String(index + 1)],
      ['aria-label', `Page ${index + 1} of ${total}`],
    ])}></progress>`,
    '<div class="fs-group-body">',
    renderNodes(ctx, node.children, instancePath),
    '</div>',
    '</div>',
  ]);
}

/** Renders one entity of the form. */
function renderNode(ctx: Context, node: RenderNode, instancePath: readonly string[]): string | undefined {
  if (!isApplicable(ctx.engine, node.path)) return undefined;
  // Spec-8.32: a hidden entity is not rendered; its value stays in the data plane.
  if (node.declaration.hidden) return undefined;
  const intent = node.intent;
  if (intent === undefined) return renderField(ctx, node, instancePath);
  if (intent.intent === 'RenderGroup') return renderGroup(ctx, node, instancePath);
  if (intent.intent === 'RenderRepeat') return renderRepeat(ctx, node, instancePath);
  if (intent.intent === 'RenderProgress') return renderPage(ctx, node, instancePath);
  return renderField(ctx, node, instancePath);
}

/** Renders a list of entities, in document order. */
function renderNodes(ctx: Context, nodes: readonly RenderNode[], prefix: readonly string[]): string {
  const parts: string[] = [];
  for (const node of nodes) {
    const path =
      node.kind === 'section' || node.kind === 'page' ? prefix : [...prefix, node.name];
    const markup = renderNode(ctx, node, path);
    if (markup !== undefined) parts.push(markup);
  }
  return join(parts);
}

/** Renders a FormScript document as a form, as markup a server writes. */
export function renderFormHtml(options: RenderFormHtmlOptions): string {
  const locale = options.document.form.meta.locale ?? 'default';
  const catalogue = buildCatalogue(options.document);
  const tree = renderFormTree(options.document, {
    resolveText: (expression) => resolveText(expression, catalogue, locale),
  });

  const violations = new Map<string, readonly Violation[]>();
  const submitted = options.submitted ?? false;
  if (submitted && options.result !== undefined) {
    for (const violation of options.result.violations) {
      const key = violation.path.join('.');
      const bucket = violations.get(key) ?? [];
      violations.set(key, [...bucket, violation]);
    }
  }

  const ctx: Context = {
    engine: options.engine,
    violations,
    domIds: new Map(),
    blankLabel: options.blankLabel ?? 'Choose one',
    submitted,
  };

  const body = renderNodes(ctx, tree, []);

  const summary = renderSummary(ctx, options);

  const submitLabel = options.submitLabel ?? 'Submit';
  const parts: string[] = [];
  parts.push(
    `<form${attributes([
      ['class', `fs-form${options.className === undefined ? '' : ` ${options.className}`}`],
      ['id', options.id],
      ['method', options.method ?? 'post'],
      ['action', options.action],
      ['novalidate', 'novalidate'],
    ])}>`,
  );
  parts.push(summary);
  parts.push(`<div class="fs-body">${body}</div>`);
  parts.push(
    `<div class="fs-actions"><button class="fs-submit" type="submit">${escapeHtml(submitLabel)}</button></div>`,
  );
  parts.push('</form>');
  return join(parts);
}

/** The error summary of §13.4; it is only written when the form has failed. */
function renderSummary(ctx: Context, options: RenderFormHtmlOptions): string {
  if (!ctx.submitted || options.result === undefined) return '';
  const errors: FieldError[] = options.result.violations.map((violation) => ({
    fieldId: violation.path.join('.'),
    code: violation.code,
    message: violation.message,
    severity: violation.severity,
  }));
  const built = buildErrorSummary(errors, {
    document: options.document,
    focusTarget: ERROR_SUMMARY_ID,
  });
  if (built.entries.length === 0) return '';

  const title = options.summaryTitle ?? `${built.entries.length} ${built.entries.length === 1 ? 'problem' : 'problems'}`;
  const items = built.entries.map((entry) => {
    const target = ctx.domIds.get(entry.fieldId);
    const href = target === undefined ? `#${entry.fieldId}` : `#${target}`;
    return `<li><a href="${escapeHtml(href)}">${escapeHtml(entry.message)}</a></li>`;
  });
  return join([
    `<div class="fs-summary"${attributes([['id', ERROR_SUMMARY_ID], ['role', 'alert'], ['tabindex', '-1']])}>`,
    `<h2 class="fs-summary-title">${escapeHtml(title)}</h2>`,
    `<ul>${join(items)}</ul>`,
    '</div>',
  ]);
}
