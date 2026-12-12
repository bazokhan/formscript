import { describe, expect, it } from 'vitest';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { generateCases } from '@formscript/conformance';
import { Engine } from '../src/index.js';

/**
 * Documents and scripts from the specification's grammar, run through the engine.
 *
 * The corpus was produced from the first implementation's answers, so it cannot
 * show that the engine follows the specification: agreement with it is agreement
 * with the engine that made it. These cases come from the grammar instead, and
 * every failure names the seed that produced the case so it can be reproduced.
 *
 * What this proves here is narrow and true: every generated document parses, every
 * generated script runs, and a fixed seed and a fixed script produce the same
 * result twice. Whether the results are *right* is the next question, and it is
 * answered against the verified core rather than against this engine.
 */
describe('documents generated from the grammar', () => {
  it('parses, runs and is deterministic, from the seed alone', () => {
    const failures: string[] = [];
    const cases = generateCases(200, 1);

    for (const generated of cases) {
      const lexed = tokenize(generated.source, { file: `generated-${generated.seed}` });
      const parsed = parse(lexed.tokens, { file: `generated-${generated.seed}` });
      if (!parsed.document) {
        failures.push(`seed ${generated.seed}: did not parse: ${JSON.stringify(parsed.diagnostics)}`);
        continue;
      }
      if (parsed.diagnostics.length > 0) {
        failures.push(`seed ${generated.seed}: parsed with diagnostics`);
        continue;
      }

      const runOnce = () => {
        const engine = new Engine(parsed.document!, { now: () => new Date(0) });
        const result = engine.applyInput(generated.assignments.map((entry) => ({ ...entry })) as never);
        return JSON.stringify({ output: result.output, validity: result.validity.valid });
      };

      const first = runOnce();
      const second = runOnce();
      if (first !== second) failures.push(`seed ${generated.seed}: the run is not deterministic`);
    }

    expect(failures).toEqual([]);
    expect(cases.length).toBe(200);
  });
});
