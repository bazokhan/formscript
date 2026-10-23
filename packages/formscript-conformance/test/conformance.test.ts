import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { tokenize } from '@formscript/lexer';
import { readSuite, runSuite } from '../src/index.js';

const SPEC = fileURLToPath(
  new URL('../../../FormScript-Language-Specification-v2_0_0-r7.md', import.meta.url),
);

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
    expect(suite.mustCompile.length).toBe(4);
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
  it('passes every case of §18.1, §18.2, §18.3, §18.4 and §18.5', () => {
    const report = runSuite(suite);
    const rendered = report.failures.map(
      (failure) => `${failure.section}: expected ${failure.expected}, got ${failure.actual.join(', ') || '(none)'}\n    ${failure.case}`,
    );
    expect(rendered).toEqual([]);
    expect(report.failed).toBe(0);
  });

  it('counts a section for every part of §18', () => {
    const report = runSuite(suite);
    expect(Object.keys(report.totals)).toEqual(['18.1', '18.2', '18.3', '18.4', '18.5']);
  });
});
