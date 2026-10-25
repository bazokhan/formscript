import { readFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ERROR_CATALOGUE, type ErrorCode } from '@formscript/errors';
import { lintSpec } from '@formscript/spec-lint';
import { parseSpec } from '@formscript/spec-lint';
import { readSuite } from '@formscript/conformance';
import { runSuite } from '@formscript/conformance';
import type { CliIo } from './io.js';

/** Runs the conformance suite of §18 against the specification document. */
export function conformance(specPath: string, io: CliIo): number {
  const target = resolve(specPath);
  if (!existsSync(target)) {
    io.err(`formscript: cannot read ${target}\n`);
    return 2;
  }

  const suite = readSuite(target);
  // The §18.7 rows name directories of documents, and they live beside the
  // specification they belong to.
  const report = runSuite(suite, { fixtures: join(dirname(target), 'fixtures', 'includes') });

  for (const [section, totals] of Object.entries(report.totals)) {
    const status = totals.failed === 0 ? 'pass' : 'FAIL';
    io.out(`${section}  ${totals.passed} passed, ${totals.failed} failed  ${status}\n`);
  }

  if (report.failures.length > 0) {
    io.out('\n');
    for (const failure of report.failures) {
      io.out(`${failure.section}  expected ${failure.expected}\n`);
      io.out(`  case: ${failure.case}\n`);
      io.out(`  actual: ${failure.actual.length > 0 ? failure.actual.join(', ') : '(no diagnostics)'}\n`);
    }
  }

  io.out(`\n${report.passed} passed, ${report.failed} failed\n`);
  return report.failed === 0 ? 0 : 1;
}

/** Lints the specification document itself. */
export function specLint(specPath: string, io: CliIo): number {
  const target = resolve(specPath);
  let source: string;
  try {
    source = readFileSync(target, 'utf8');
  } catch {
    io.err(`formscript: cannot read ${target}\n`);
    return 2;
  }

  const model = parseSpec(source, target);
  const report = lintSpec(model);

  const byRule = new Map<string, number>();
  for (const finding of report.findings) {
    byRule.set(finding.rule, (byRule.get(finding.rule) ?? 0) + 1);
  }

  io.out(`FormScript spec lint — ${model.version} (${model.lineCount} lines)\n`);
  io.out(`  ${report.errorCount} errors, ${report.warningCount} warnings, ${report.infoCount} notes\n`);
  for (const [rule, count] of [...byRule].sort((a, b) => b[1] - a[1])) {
    io.out(`  ${rule.padEnd(34)} ${count}\n`);
  }

  for (const finding of report.findings) {
    const tag = finding.severity === 'error' ? 'ERROR' : finding.severity === 'warning' ? 'warn ' : 'note ';
    io.out(`\n${tag} ${finding.rule} [line ${finding.line}] ${finding.message}\n`);
    if (finding.detail) io.out(`      ${finding.detail}\n`);
  }

  io.out('\n');
  return report.errorCount > 0 ? 1 : 0;
}

/** Lists the error catalogue of §14. */
export function errorCatalogue(io: CliIo): number {
  const codes = Object.keys(ERROR_CATALOGUE) as ErrorCode[];
  const byCategory = new Map<string, ErrorCode[]>();
  for (const code of codes) {
    const category = ERROR_CATALOGUE[code].category;
    const bucket = byCategory.get(category);
    if (bucket) bucket.push(code);
    else byCategory.set(category, [code]);
  }

  for (const [category, bucket] of [...byCategory].sort((a, b) => a[0].localeCompare(b[0]))) {
    io.out(`${category}\n`);
    for (const code of bucket) {
      const entry = ERROR_CATALOGUE[code];
      const notes = entry.notes ? `  — ${entry.notes}` : '';
      io.out(`  ${code}  ${entry.message}${notes}\n`);
    }
    io.out('\n');
  }

  io.out(`${codes.length} codes\n`);
  return 0;
}
