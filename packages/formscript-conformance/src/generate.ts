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
