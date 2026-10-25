import { dirname, join, resolve } from 'node:path';

import { readSuite } from './spec.js';
import { runSuite } from './runner.js';

const DEFAULT_SPEC = 'FormScript-Language-Specification.md';

const specPath = resolve(process.argv[2] ?? DEFAULT_SPEC);
const suite = readSuite(specPath);
// The §18.7 rows name directories of documents, and they live beside the
// specification they belong to.
const report = runSuite(suite, { fixtures: join(dirname(specPath), 'fixtures', 'includes') });

for (const [section, totals] of Object.entries(report.totals)) {
  const status = totals.failed === 0 ? 'pass' : 'FAIL';
  console.log(`${section}  ${totals.passed} passed, ${totals.failed} failed  ${status}`);
}

if (report.failures.length > 0) {
  console.log('');
  for (const failure of report.failures) {
    console.log(`${failure.section}  expected ${failure.expected}`);
    console.log(`  case: ${failure.case}`);
    console.log(`  actual: ${failure.actual.length > 0 ? failure.actual.join(', ') : '(no diagnostics)'}`);
  }
}

console.log('');
console.log(`${report.passed} passed, ${report.failed} failed`);
process.exit(report.failed === 0 ? 0 : 1);
