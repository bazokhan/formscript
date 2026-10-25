import { describe, expect, it } from 'vitest';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokenize } from '@formscript/lexer';
import { readSuite, runSuite } from '../src/index.js';
import {
  asDocument,
  isPrimaryDiagnostic,
  reportedDiagnostics,
  runMustReject,
} from '../src/index.js';
import type { ConformanceFailure } from '../src/index.js';

const SPEC = fileURLToPath(
  new URL('../../../FormScript-Language-Specification.md', import.meta.url),
);

/** The §18.7 rows name directories of documents, beside the specification. */
const FIXTURES = join(dirname(SPEC), 'fixtures', 'includes');

const suite = readSuite(SPEC);

describe('the extracted suite', () => {
  it('reads the §18.1 documents from the specification', () => {
    expect(suite.mustParse.length).toBeGreaterThan(30);
  });

  it('reads the §18.2 rows from the specification', () => {
    expect(suite.mustReject.length).toBeGreaterThan(20);
    for (const testCase of suite.mustReject) {
      expect(testCase.code).toMatch(/^E-[A-Z]+-\d+$/);
      expect(testCase.input.length).toBeGreaterThan(0);
    }
  });

  it('reads the §18.3 rows from the specification', () => {
    expect(suite.evaluation.length).toBeGreaterThan(20);
    for (const testCase of suite.evaluation) {
      expect(testCase.expression.length).toBeGreaterThan(0);
    }
  });

  it('reads the §18.4 documents from the specification', () => {
    expect(suite.mustCompile.length).toBe(5);
  });

  it('reads the §17.2 flagship document from the specification', () => {
    expect(suite.flagship).toContain('form loan_application');
    expect(suite.flagship).toContain('output {');
  });

  it('keeps a document whole rather than splitting it at a line', () => {
    const comment = suite.mustParse.find((entry) => entry.source.includes('# comment'));
    expect(comment?.source).toContain('comment */ }');
  });
});

describe('§18.1 must parse', () => {
  it('parses every document without a lexical or syntactic error', () => {
    const failures: string[] = [];
    for (const testCase of suite.mustParse) {
      const { diagnostics } = tokenize(testCase.source);
      if (diagnostics.length > 0) {
        failures.push(`${testCase.source} → ${diagnostics.map((entry) => entry.code).join(', ')}`);
      }
    }
    expect(failures).toEqual([]);
  });
});

describe('the whole suite', () => {
  it('passes every case of §18.1, §18.2, §18.3, §18.4, §18.5 and §18.7', () => {
    const report = runSuite(suite, { fixtures: FIXTURES });
    const rendered = report.failures.map(
      (failure) => `${failure.section}: expected ${failure.expected}, got ${failure.actual.join(', ') || '(none)'}\n    ${failure.case}`,
    );
    expect(rendered).toEqual([]);
    expect(report.failed).toBe(0);
  });

  it('counts a section for every part of §18', () => {
    const report = runSuite(suite, { fixtures: FIXTURES });
    expect(Object.keys(report.totals)).toEqual(['18.1', '18.2', '18.3', '18.4', '18.5', '18.7']);
  });
});

/** The only §18.2 row that reports more than one code. */
const TWO_CODE_ROW =
  'form a version = "1.0" { field x { type = string, options = ["a" = "A"], optionsFrom = s } }';

describe('§18.2 must reject', () => {
  it('reports the stated code first for every row', () => {
    const report = runSuite(suite, { fixtures: FIXTURES });
    expect(report.totals['18.2']).toEqual({ passed: suite.mustReject.length, failed: 0 });
  });

  it('fails a row whose stated code is reported but not first', () => {
    const reported = reportedDiagnostics(asDocument(TWO_CODE_ROW)).map((entry) => entry.code);
    const second = reported.at(1);
    if (second === undefined) throw new Error('the row must report at least two codes');

    const failures: ConformanceFailure[] = [];
    const result = runMustReject([{ input: TWO_CODE_ROW, code: second }], failures);

    expect(result.passed).toBe(0);
    expect(result.failed).toBe(1);
    expect(failures[0]?.expected).toBe(second);
    expect(failures[0]?.actual).toEqual(reported);
  });

  it('does not accept a stated code that is merely among the reported codes', () => {
    const reported = [
      { code: 'E-CONFLICT-06', message: '', severity: 'error' },
      { code: 'E-REF-01', message: '', severity: 'error' },
    ] as const;

    expect(isPrimaryDiagnostic(reported, 'E-CONFLICT-06')).toBe(true);
    expect(isPrimaryDiagnostic(reported, 'E-REF-01')).toBe(false);
  });
});
