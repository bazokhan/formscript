/**
 * The truth tables of Spec-6.12, read out of the specification.
 *
 * The tables are copied into no code. The specification prints them, the
 * property reads them from there, and the implementation is checked against
 * what the document says. A copy would drift, and the drift would be the
 * whole point of the table.
 */
export type Truth = 'T' | 'F' | 'N' | 'I' | 'E';

export type TruthTable = Readonly<Record<Truth, Readonly<Record<Truth, Truth>>>>;

/** The order the specification prints its columns in. */
export const TRUTH_ORDER: readonly Truth[] = ['T', 'F', 'N', 'I', 'E'];

/** The two tables of Spec-6.12. */
export interface TruthTables {
  readonly and: TruthTable;
  readonly or: TruthTable;
}

/** Reads the `and` and `or` tables out of the specification's markdown. */
export function readTruthTables(markdown: string): TruthTables {
  return { and: readTable(markdown, 'and'), or: readTable(markdown, 'or') };
}

function readTable(markdown: string, operator: string): TruthTable {
  const lines = markdown.split(/\r?\n/);
  const header = lines.findIndex((line) => line.startsWith(`| \`${operator}\` |`));
  if (header < 0) {
    throw new Error(`the specification has no truth table for '${operator}'`);
  }

  const rows: Truth[][] = [];
  for (let index = header + 2; index < lines.length && rows.length < TRUTH_ORDER.length; index += 1) {
    const cells = cellsOf(lines[index] ?? '');
    if (cells.length !== TRUTH_ORDER.length + 1) break;
    rows.push(cells.slice(1) as Truth[]);
  }
  if (rows.length !== TRUTH_ORDER.length) {
    throw new Error(`the truth table for '${operator}' has ${rows.length} rows, not ${TRUTH_ORDER.length}`);
  }

  const table = {} as Record<Truth, Record<Truth, Truth>>;
  for (const left of TRUTH_ORDER) {
    const row = {} as Record<Truth, Truth>;
    for (const right of TRUTH_ORDER) row[right] = 'E';
    table[left] = row;
  }
  rows.forEach((row, rowIndex) => {
    const left = TRUTH_ORDER[rowIndex];
    if (left === undefined) return;
    row.forEach((cell, columnIndex) => {
      const right = TRUTH_ORDER[columnIndex];
      if (right === undefined) return;
      table[left][right] = cell;
    });
  });
  return table;
}

function cellsOf(line: string): string[] {
  return line
    .trim()
    .split('|')
    .map((cell) => cell.trim())
    .filter((cell) => cell.length > 0);
}
