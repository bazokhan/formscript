import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { propertiesFor } from '../src/index.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const SPEC = join(ROOT, 'FormScript-Language-Specification.md');

/**
 * The property suite.
 *
 * Every property names the statement of the specification it checks, so a
 * failure says which rule was broken. The seed is fixed so that a failure
 * can be reproduced exactly; change it to look for other counterexamples.
 */
const properties = propertiesFor(SPEC);

describe('the property suite', () => {
  it('has properties to run', () => {
    expect(properties.length).toBeGreaterThan(0);
  });

  it('names a specification statement for every property', () => {
    for (const property of properties) {
      expect(property.spec).toMatch(/^Spec-\d+\.\d+/);
      expect(property.title.length).toBeGreaterThan(0);
      expect(property.what.length).toBeGreaterThan(0);
    }
  });
});

for (const property of properties) {
  it(`${property.title} (${property.spec})`, () => {
    property.run({ numRuns: 200, seed: 20261024 });
  });
}
