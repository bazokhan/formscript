/**
 * A paginated PDF from the render intents, for print.
 *
 * The print path is a renderer like any other: it takes the tree
 * `@formscript/render` builds out of the document (§15.2), reads the values the
 * engine already holds, and writes them down. It does not evaluate anything, and
 * it does not decide what to show — the intents do that, which is what keeps a
 * printed form and a screen form from disagreeing about which questions exist.
 *
 * The text of a value comes from `displayText`, the same function the HTML
 * binding uses, so the two bindings cannot disagree about how a value is written.
 */

import { buildCatalogue, resolveText } from '@formscript/a11y';
import type { Document as FormDocument } from '@formscript/ast';
import { serializeValue, type Engine, type TransactionResult } from '@formscript/engine';
import { renderFormTree, type RenderNode } from '@formscript/render';
import { displayText } from '@formscript/render-html';

import { writePdf, type PdfLine } from './pdf.js';

export { A4_HEIGHT, A4_WIDTH, MARGIN, pdfString, writePdf } from './pdf.js';
export type { PdfLine } from './pdf.js';

/** Everything the print renderer needs. It reads the engine and never writes to it. */
export interface RenderPrintOptions {
  /** The parsed document the form renders. */
  readonly document: FormDocument;
  /** The engine that holds the values and the validity. */
  readonly engine: Engine;
  /** The result of the transaction the page answers; its violations become the errors. */
  readonly result?: TransactionResult;
  /** Whether the person has submitted; the errors are only printed after a submit. */
  readonly submitted?: boolean;
  /** The heading of the document; the form's title is used when absent. */
  readonly title?: string;
  /** The line under the heading, such as the date the form was printed. */
  readonly subtitle?: string;
}

/** The value a field holds, as the HTML binding would write it. */
function valueText(engine: Engine, path: readonly string[]): string {
  const text = displayText(engine.valueOf(path));
  return text === '' ? '' : text;
}

/** One value from the snapshot, or `undefined` when the field has no such instance. */
function snapshotText(
  fields: readonly { path: string; index: number; applicability: string; value: unknown }[],
  path: readonly string[],
  index: number,
): string | undefined {
  const key = path.join('.');
  const field = fields.find((entry) => entry.path === key && entry.index === index);
  if (field === undefined) return undefined;
  if (field.applicability === 'inapplicable') return 'not asked';
  if (field.value === null || field.value === undefined) return '';
  return typeof field.value === 'string' ? field.value : JSON.stringify(field.value);
}

/** The lines of one node, and its children. */
function linesOf(
  node: RenderNode,
  engine: Engine,
  fields: readonly { path: string; index: number; applicability: string; value: unknown }[],
  depth: number,
  out: PdfLine[],
): void {
  const indent = depth * 12;
  const label = node.intent?.label ?? node.name;

  if (node.intent === undefined) {
    // A node that renders nothing on a screen renders nothing here either.
    for (const child of node.children) linesOf(child, engine, fields, depth, out);
    return;
  }

  switch (node.intent.intent) {
    case 'RenderGroup': {
      out.push({ text: label, size: 11, bold: true, indent, spaceBefore: 6 });
      for (const child of node.children) linesOf(child, engine, fields, depth + 1, out);
      return;
    }
    case 'RenderRepeat': {
      // A repeat prints one block per element, because that is what was answered:
      // the tree holds one node per declared field, not one per instance.
      const count = fields.filter((entry) => entry.path.startsWith(`${node.path.join('.')}.`)).reduce(
        (most, entry) => Math.max(most, entry.index + 1),
        0,
      );
      out.push({ text: label, size: 11, bold: true, indent, spaceBefore: 6 });
      for (let index = 0; index < count; index += 1) {
        out.push({ text: `Element ${index + 1}`, size: 9, bold: true, indent: indent + 12, spaceBefore: 4 });
        for (const child of node.children) {
          const text = snapshotText(fields, child.path, index) ?? '';
          out.push({
            text: `${child.intent?.label ?? child.name}: ${text}`,
            size: 10,
            indent: indent + 24,
          });
        }
      }
      if (count === 0) out.push({ text: 'no elements', size: 9, indent: indent + 12 });
      return;
    }
    case 'RenderErrorSummary': {
      out.push({ text: label, size: 11, bold: true, indent, spaceBefore: 6 });
      for (const error of node.intent.errors) {
        out.push({ text: `- ${error.message} (${error.code})`, size: 9, indent: indent + 12 });
      }
      return;
    }
    case 'RenderMessage': {
      out.push({ text: `${label}: ${node.intent.message}`, size: 9, indent, spaceBefore: 4 });
      return;
    }
    case 'RenderProgress':
      return;
    default: {
      const state = engine.stateOf(node.path);
      const value = state?.applicability === 'inapplicable' ? 'not asked' : valueText(engine, node.path);
      out.push({ text: `${label}: ${value}`, size: 10, indent, spaceBefore: 2 });
    }
  }
}

/** The lines of the whole form, in document order. */
export function printLines(options: RenderPrintOptions): PdfLine[] {
  // The label of a field is a text key in the document's catalogue (Spec-4.65),
  // so it is resolved the way the HTML binding resolves it: the same catalogue,
  // the same resolver, the same words on the page.
  const catalogue = buildCatalogue(options.document);
  const tree = renderFormTree(options.document, {
    resolveText: (expression) => resolveText(expression, catalogue, 'en'),
  });
  const fields = options.engine.exportSnapshot().fields;
  const lines: PdfLine[] = [];
  // The form's own title when it has one, resolved through the catalogue like any
  // other text (Spec-4.65), and its name when it does not.
  const declared = options.document.form.meta.title;
  const title =
    options.title ??
    (declared === undefined
      ? options.document.form.name
      : typeof catalogue.entries.get(declared) === 'string'
        ? (catalogue.entries.get(declared) as string)
        : declared);
  lines.push({ text: title, size: 16, bold: true });
  if (options.subtitle !== undefined) lines.push({ text: options.subtitle, size: 9 });

  for (const node of tree) linesOf(node, options.engine, fields, 0, lines);

  const validity = options.engine.validity;
  lines.push({ text: '', size: 9 });
  lines.push({
    text: validity.submittable
      ? 'The form is complete and may be submitted.'
      : `The form is not submittable: ${validity.invalidFields.length} field${
          validity.invalidFields.length === 1 ? '' : 's'
        } to answer.`,
    size: 10,
    bold: true,
    spaceBefore: 6,
  });
  return lines;
}

/** The PDF of a form, byte for byte the same for the same document and values. */
export function renderPrintPdf(options: RenderPrintOptions): Uint8Array {
  return writePdf(printLines(options));
}

/** The serialised value of a field, for a caller that wants the same text. */
export function printedValue(engine: Engine, path: readonly string[]): string {
  const serialised = serializeValue(engine.valueOf(path));
  return serialised === null || serialised === undefined ? '' : String(serialised);
}
