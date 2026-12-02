import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { buildScenarios, SCENARIOS } from '../publish-scenarios.js';

const ROOT = process.cwd();

describe('the cross-runtime scenarios', () => {
  it('are the file that is published, so the file cannot drift from the forms or the engine', () => {
    const published = JSON.parse(readFileSync(join(ROOT, 'fixtures', 'scenarios.json'), 'utf8')) as unknown;
    expect(JSON.parse(JSON.stringify(buildScenarios(ROOT)))).toEqual(published);
  });

  it('reach a warning that fails, and a choice set that a source resolved', () => {
    const codes = SCENARIOS.flatMap((scenario) => scenario.codes);
    expect(codes.some((code) => code.endsWith(': warning'))).toBe(true);
    expect(SCENARIOS.some((scenario) => scenario.sources !== undefined)).toBe(true);
    expect(SCENARIOS.filter((scenario) => scenario.submittable).some((scenario) => scenario.codes.length > 0)).toBe(
      true,
    );
  });
});
