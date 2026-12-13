/**
 * A very small PDF writer, and the reason it is written out rather than
 * borrowed: the print path has to produce the same bytes for the same form every
 * time, so that a change in a printed form is a change in the document and not a
 * change in a library's idea of a timestamp. Nothing here reads the clock, and
 * nothing here writes an identifier it did not derive from the content.
 *
 * The subset is what a printed form needs: Helvetica in two weights, lines of
 * text at a position, A4 pages, and the standard fourteen-font encoding. No
 * images, no fonts embedded, no compression.
 */

/** The width of an A4 page in points. */
export const A4_WIDTH = 595;
/** The height of an A4 page in points. */
export const A4_HEIGHT = 842;

export interface PdfLine {
  readonly text: string;
  /** The size in points; 10 is body text. */
  readonly size: number;
  /** Bold lines are set in Helvetica-Bold. */
  readonly bold?: boolean;
  /** The left offset in points, for the indentation of a group. */
  readonly indent?: number;
  /** Blank space before the line, in points. */
  readonly spaceBefore?: number;
}

/**
 * Escapes a string for a PDF literal string.
 *
 * The three characters that end or alter a literal are escaped, and anything
 * outside ASCII becomes `?`: the standard fourteen fonts are encoded in
 * PDFDocEncoding, and a character outside it would print as nothing at all on one
 * reader and as something else on another. A print path that promised more would
 * have to embed a font, which is a different piece of work.
 */
export function pdfString(text: string): string {
  let out = '';
  for (const character of text) {
    if (character === '\\') out += '\\\\';
    else if (character === '(') out += '\\(';
    else if (character === ')') out += '\\)';
    else if (character === '\n' || character === '\r') out += ' ';
    else if (character.charCodeAt(0) < 32 || character.charCodeAt(0) > 126) out += '?';
    else out += character;
  }
  return `(${out})`;
}

/** The margin around the text on every page, in points. */
export const MARGIN = 56;

/**
 * The bytes of a document made of lines, paginated as it goes.
 *
 * Pagination is here rather than in the caller so that a page break happens in
 * one place: a line that does not fit starts the next page, and nothing is
 * dropped. A line taller than the page is still written, because losing text
 * silently is worse than an ugly page.
 */
export function writePdf(lines: readonly PdfLine[]): Uint8Array {
  const pages: { text: string; size: number; bold: boolean; indent: number; y: number }[][] = [];
  let page: { text: string; size: number; bold: boolean; indent: number; y: number }[] = [];
  let y = A4_HEIGHT - MARGIN;
  for (const line of lines) {
    const step = line.size * 1.5 + (line.spaceBefore ?? 0);
    if (page.length > 0 && y - step < MARGIN) {
      pages.push(page);
      page = [];
      y = A4_HEIGHT - MARGIN;
    }
    y -= step;
    page.push({ text: line.text, size: line.size, bold: line.bold === true, indent: line.indent ?? 0, y });
  }
  if (page.length > 0 || pages.length === 0) pages.push(page);
  const objects: string[] = [];

  // 1 catalog, 2 pages, 3 and 4 the fonts, then two objects per page.
  const pageObjectNumbers = pages.map((_, index) => 5 + index * 2);

  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pageObjectNumbers
      .map((number) => `${number} 0 R`)
      .join(' ')}] >>`,
  );
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  for (const [index, pageLines] of pages.entries()) {
    const pageNumber = pageObjectNumbers[index]!;
    const contentNumber = pageNumber + 1;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_WIDTH} ${A4_HEIGHT}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNumber} 0 R >>`,
    );
    const body = pageLines
      .map((line) => {
        const font = line.bold ? '/F2' : '/F1';
        const x = MARGIN + line.indent;
        return `BT ${font} ${line.size} Tf 1 0 0 1 ${x} ${line.y.toFixed(2)} Tm ${pdfString(line.text)} Tj ET`;
      })
      .join('\n');
    objects.push(`<< /Length ${byteLength(body)} >>\nstream\n${body}\nendstream`);
  }

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(byteLength(out));
    out += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${offset.toString().padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const bytes = new Uint8Array(out.length);
  for (let index = 0; index < out.length; index += 1) bytes[index] = out.charCodeAt(index) & 0xff;
  return bytes;
}

/** The number of bytes a string takes, counting each character as one byte. */
function byteLength(text: string): number {
  return text.length;
}
