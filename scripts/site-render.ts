import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { computeRenderIntent, renderDeclarationFromBlock } from '@formscript/render';
import type { Block, BlockStatement } from '@formscript/ast';

export interface RenderRow {
  readonly entity: string;
  readonly kind: string;
  readonly intent: string;
  readonly label: string;
  readonly detail: string;
}

/**
 * The render intents a document produces, in document order.
 *
 * FormScript emits intents and never markup (§15.2), so this is what a
 * renderer receives — the honest picture of what the language produces.
 */
export function renderRows(source: string): readonly RenderRow[] {
  const lexed = tokenize(source);
  if (lexed.diagnostics.length > 0) return [];

  const parsed = parse(lexed.tokens);
  if (parsed.document === null) return [];

  const rows: RenderRow[] = [];

  for (const block of blocksOf(parsed.document.form.body)) {
    const declaration = renderDeclarationFromBlock(block);
    if (!declaration) continue;

    const intent = computeRenderIntent(declaration);
    if (!intent) continue;

    rows.push({
      entity: block.name,
      kind: block.blockKind,
      intent: intent.intent,
      label: labelOf(block),
      detail: describeIntent(intent),
    });
  }

  return rows;
}

function blocksOf(body: Block): readonly BlockStatement[] {
  const found: BlockStatement[] = [];
  for (const statement of body.statements) {
    if (statement.kind !== 'block') continue;
    found.push(statement);
    found.push(...blocksOf(statement.body));
  }
  return found;
}

/**
 * The label of a block, as the renderer sees it.
 *
 * A label is usually a `t("key")` call rather than a literal, because the
 * text lives in a text block (§12), so the key is what a renderer resolves.
 */
function labelOf(block: BlockStatement): string {
  for (const statement of block.body.statements) {
    if (statement.kind !== 'attribute' || statement.name !== 'label') continue;
    const value = statement.value;
    if (value.kind === 'literal' && value.value !== null) return value.value;
    if (value.kind === 'call' && value.callee.kind === 'identifier' && value.callee.name === 't') {
      const argument = value.args[0];
      if (argument?.kind === 'literal' && argument.value !== null) {
        return `${argument.value} (text key)`;
      }
    }
    return 'computed';
  }
  return '—';
}

function describeIntent(intent: object): string {
  const record = intent as Record<string, unknown>;
  if ('options' in record && Array.isArray(record.options)) {
    const options = record.options as readonly { label?: string }[];
    return options.map((option) => option.label ?? '').join(' · ');
  }
  if ('type' in record && typeof record.type === 'string') return record.type;
  if ('format' in record && typeof record.format === 'string') return record.format;
  return '';
}

export function renderTable(rows: readonly RenderRow[]): string {
  if (rows.length === 0) return '';
  const body = rows
    .map(
      (row) =>
        `<tr><td><code>${row.entity}</code></td><td>${row.kind}</td><td><code>${row.intent}</code></td><td>${escapeHtml(row.label)}</td><td>${escapeHtml(row.detail)}</td></tr>`,
    )
    .join('\n');

  return `<table class="render">
<thead><tr><th>Entity</th><th>Kind</th><th>Render intent</th><th>Label</th><th>Detail</th></tr></thead>
<tbody>
${body}
</tbody>
</table>`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
