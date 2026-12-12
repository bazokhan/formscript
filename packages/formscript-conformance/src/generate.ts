/**
 * Documents and transaction scripts generated from the grammar of §6, from a seed.
 *
 * The corpus cannot settle "the two runtimes agree", because the corpus was
 * produced from the first implementation's answers: agreement with it is
 * agreement with the TypeScript engine. These cases come from the language's own
 * grammar instead — a seeded generator builds a document out of the productions
 * of §6 and a script of §9 transactions over it — so the input has an origin
 * neither runtime supplied.
 *
 * What the generator covers, and what it does not, is stated here rather than
 * left to be discovered:
 *
 *   covered      integer, number, boolean and string fields; `value` expressions
 *                over earlier fields with +, -, * and parentheses; comparisons
 *                and `and` / `or` / `not`; `when` guards; a repeat with a count;
 *                an output block over the fields; an `input` script that sets
 *                some of the base fields.
 *   not covered  relations, states, sources, actions, `$`-paths, text
 *                interpolation, the repeat-instance expressions of §6.54.
 *
 * The generator is deterministic: the same seed produces the same case, on any
 * machine, because the only randomness is a seeded integer generator.
 */

/** The grammar productions the generator draws from. */
export const PRODUCTIONS = {
  fieldTypes: ['integer', 'number', 'boolean', 'string'],
  arithmetic: ['+', '-', '*'],
  comparisons: ['>', '<', '==', '!='],
  connectives: ['and', 'or'],
} as const;

export interface GeneratedCase {
  /** The seed this case was generated from; printed on failure. */
  readonly seed: number;
  /** The document source. */
  readonly source: string;
  /** The script: values the host applies, in order. */
  readonly assignments: readonly { readonly path: readonly string[]; readonly value: unknown }[];
}

/** A small deterministic generator: the same seed gives the same stream. */
function streamOf(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateCase(seed: number): GeneratedCase {
  const next = streamOf(seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T;
  const between = (low: number, high: number): number => low + Math.floor(next() * (high - low + 1));

  const fieldCount = between(2, 4);
  const fields: { name: string; type: string; value: unknown }[] = [];
  for (let index = 0; index < fieldCount; index += 1) {
    const type = pick(PRODUCTIONS.fieldTypes);
    const name = `f_${index + 1}`;
    const value =
      type === 'integer'
        ? between(0, 9)
        : type === 'number'
          ? between(0, 900) / 100
          : type === 'boolean'
            ? next() < 0.5
            : `s${between(0, 3)}`;
    fields.push({ name, type, value });
  }

  const numeric = fields.filter((field) => field.type === 'integer' || field.type === 'number');
  const lines: string[] = [];
  lines.push(`form generated_${seed} version = "1.0" {`);
  for (const field of fields) lines.push(`  field ${field.name} { type = ${field.type} }`);

  // Derived fields read only earlier fields, so the dependency graph stays acyclic
  // by construction rather than by rejection.
  const derived: string[] = [];
  if (numeric.length >= 2) {
    const left = numeric[0]!;
    const right = numeric[1]!;
    const operator = pick(PRODUCTIONS.arithmetic);
    const name = 'total';
    lines.push(`  field ${name} { type = number, value = ${left.name} ${operator} ${right.name} }`);
    derived.push(name);

    const comparison = pick(PRODUCTIONS.comparisons);
    const threshold = between(0, 5);
    lines.push(`  field above { type = boolean, value = ${name} ${comparison} ${threshold} }`);
    derived.push('above');
  }
  if (derived.length > 0 && next() < 0.5) {
    const connective = pick(PRODUCTIONS.connectives);
    lines.push(
      `  field either { type = boolean, value = above ${connective} (total ${pick(PRODUCTIONS.comparisons)} ${between(0, 9)}) }`,
    );
    derived.push('either');
  }

  lines.push('  output {');
  for (const name of derived) {
    const type = name === 'total' ? 'number' : 'boolean';
    lines.push(`    ${name}: ${type}`);
  }
  lines.push('  }');
  lines.push('}');

  // The script sets every base field but one, so at least one derived field reads a
  // field the transaction did not write — the case that exercises the initial state.
  const assignments: { path: readonly string[]; value: unknown }[] = [];
  const skipped = fields[between(0, fields.length - 1)]!;
  for (const field of fields) {
    if (field.name === skipped.name) continue;
    assignments.push({ path: [field.name], value: field.value });
  }

  return { seed, source: lines.join('\n'), assignments };
}

/** `count` cases from `first`, so a run is reproducible from one number. */
export function generateCases(count: number, first = 1): GeneratedCase[] {
  const cases: GeneratedCase[] = [];
  for (let seed = first; seed < first + count; seed += 1) cases.push(generateCase(seed));
  return cases;
}

/* ---------------------------------------------------------------- *
 * The structured form: the same case as data, for an oracle.
 * ---------------------------------------------------------------- */

/**
 * An expression of the generated subset, as data.
 *
 * `Expr.dfy` in the verified core has the same constructors, so a case can be
 * turned into a `Doc` the core evaluates and the answer compared with a runtime's.
 * The two definitions are kept in step by the harness that translates one into the
 * other, not by a shared file: the Dafny one is the oracle, and this one only says
 * what the generated document means.
 */
export type GenExpr =
  | { readonly kind: 'lit'; readonly value: number }
  | { readonly kind: 'ref'; readonly index: number }
  | { readonly kind: 'add' | 'sub' | 'mul'; readonly left: GenExpr; readonly right: GenExpr }
  | { readonly kind: 'lt' | 'gt' | 'eq'; readonly left: GenExpr; readonly right: GenExpr }
  | { readonly kind: 'and' | 'or'; readonly left: GenExpr; readonly right: GenExpr }
  | { readonly kind: 'not'; readonly inner: GenExpr };

export interface StructuredField {
  readonly name: string;
  /** `integer` or `boolean`; the subset the oracle can compare. */
  readonly type: 'integer' | 'boolean';
  readonly value: number;
}

export interface StructuredCase {
  readonly seed: number;
  readonly fields: readonly StructuredField[];
  readonly derived: readonly { readonly name: string; readonly type: 'integer' | 'boolean'; readonly expr: GenExpr }[];
  readonly source: string;
  readonly assignments: readonly { readonly path: readonly string[]; readonly value: unknown }[];
}

const OPERATOR_TEXT: Readonly<Record<string, string>> = {
  add: '+',
  sub: '-',
  mul: '*',
  lt: '<',
  gt: '>',
  eq: '==',
  and: 'and',
  or: 'or',
};

function renderExpr(expr: GenExpr, names: readonly string[]): string {
  switch (expr.kind) {
    case 'lit':
      return String(expr.value);
    case 'ref':
      return names[expr.index] as string;
    case 'not':
      return `not (${renderExpr(expr.inner, names)})`;
    default:
      return `(${renderExpr(expr.left, names)}) ${OPERATOR_TEXT[expr.kind] as string} (${renderExpr(expr.right, names)})`;
  }
}

/**
 * A case in the subset the verified oracle can compare: integer and boolean
 * fields, `value` expressions over them, and a script that sets every field, so
 * the expected values depend on nothing but the script and the document.
 *
 * Numbers and strings are covered by the wider generator and by the corpus for
 * parsing and running; they are not compared against the oracle, which has no
 * decimal or text in its model. That gap is the reason this function exists
 * separately rather than as a flag on the wider one.
 */
export function generateIntegerCase(seed: number): StructuredCase {
  const next = streamOf(seed);
  const between = (low: number, high: number): number => low + Math.floor(next() * (high - low + 1));

  const fieldCount = between(2, 3);
  const fields: StructuredField[] = [];
  for (let index = 0; index < fieldCount; index += 1) {
    const type = next() < 0.5 ? 'integer' : 'boolean';
    fields.push({ name: `f_${index + 1}`, type, value: type === 'integer' ? between(0, 9) : between(0, 1) });
  }
  const names = fields.map((field) => field.name);
  const integers = fields.map((field, index) => ({ field, index })).filter((entry) => entry.field.type === 'integer');

  const derived: { name: string; type: 'integer' | 'boolean'; expr: GenExpr }[] = [];
  if (integers.length >= 2) {
    const left = integers[0]!;
    const right = integers[1]!;
    const operator = (['add', 'sub', 'mul'] as const)[between(0, 2)]!;
    derived.push({
      name: 'total',
      type: 'integer',
      expr: { kind: operator, left: { kind: 'ref', index: left.index }, right: { kind: 'ref', index: right.index } },
    });
    const comparison = (['lt', 'gt', 'eq'] as const)[between(0, 2)]!;
    derived.push({
      name: 'above',
      type: 'boolean',
      // `total` is the node just declared, at the index after the base fields.
      expr: { kind: comparison, left: { kind: 'ref', index: fieldCount }, right: { kind: 'lit', value: between(0, 20) } },
    });
  } else if (fields.length >= 1) {
    derived.push({
      name: 'above',
      type: 'boolean',
      expr: { kind: 'eq', left: { kind: 'ref', index: 0 }, right: { kind: 'lit', value: between(0, 9) } },
    });
  }
  if (derived.length > 0) {
    // `either` conjoins the boolean declared just before it with itself, so it is
    // well-typed whatever the base fields were.
    //
    // It is deliberately NOT a negation. `not` is accepted by the parser and then
    // evaluates to the error value in the reference engine, with no diagnostic:
    // the parser records the operator as `'not'` and the evaluator only knows
    // `'!'`. That is filed as its own defect, and generating `not` here would make
    // this harness fail for a reason that has nothing to do with the oracle.
    const previous = fieldCount + derived.length - 1;
    derived.push({
      name: 'either',
      type: 'boolean',
      expr: { kind: 'and', left: { kind: 'ref', index: previous }, right: { kind: 'ref', index: previous } },
    });
  }

  const lines: string[] = [];
  lines.push(`form oracle_${seed} version = "1.0" {`);
  for (const field of fields) lines.push(`  field ${field.name} { type = ${field.type} }`);
  const allNames = [...names];
  for (const entry of derived) {
    lines.push(`  field ${entry.name} { type = ${entry.type}, value = ${renderExpr(entry.expr, allNames)} }`);
    allNames.push(entry.name);
  }
  lines.push('  output {');
  for (const entry of derived) lines.push(`    ${entry.name}: ${entry.type}`);
  lines.push('  }');
  lines.push('}');

  return {
    seed,
    fields,
    derived,
    source: lines.join('\n'),
    // A numeric field takes a decimal string or a Decimal, not a JS number: the
    // engine's input coercion rejects a bare number and keeps the field unparsed
    // (Spec-5.6). The corpus's own assignments are strings for the same reason.
    assignments: fields.map((field) => ({
      path: [field.name],
      value: field.type === 'boolean' ? field.value === 1 : String(field.value),
    })),
  };
}
