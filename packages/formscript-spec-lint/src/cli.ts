#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { lintSpec } from './checks.js';
import { parseSpec } from './parse.js';

const DEFAULT_SPEC = 'FormScript-Language-Specification-v2_0_0-r7.md';

function main(argv: string[]): number {
  const target = resolve(argv[0] ?? DEFAULT_SPEC);
  let source: string;
  try {
    source = readFileSync(target, 'utf8');
  } catch {
    process.stderr.write(`spec-lint: cannot read ${target}\n`);
    return 2;
  }

  const model = parseSpec(source, target);
  const report = lintSpec(model);

  const byRule = new Map<string, number>();
  for (const finding of report.findings) {
    byRule.set(finding.rule, (byRule.get(finding.rule) ?? 0) + 1);
  }

  process.stdout.write(`FormScript spec lint — ${model.version} (${model.lineCount} lines)\n`);
  process.stdout.write(
    `  ${report.errorCount} errors, ${report.warningCount} warnings, ${report.infoCount} notes\n`,
  );
  for (const [rule, count] of [...byRule].sort((a, b) => b[1] - a[1])) {
    process.stdout.write(`  ${rule.padEnd(34)} ${count}\n`);
  }

  for (const finding of report.findings) {
    const tag = finding.severity === 'error' ? 'ERROR' : finding.severity === 'warning' ? 'warn ' : 'note ';
    process.stdout.write(
      `\n${tag} ${finding.rule} [line ${finding.line}] ${finding.message}\n`,
    );
    if (finding.detail) process.stdout.write(`      ${finding.detail}\n`);
  }

  process.stdout.write('\n');
  return report.errorCount > 0 ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
