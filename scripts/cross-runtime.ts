/**
 * Runs Spec-15.6 against both runtimes and reports one verdict.
 *
 * Spec-15.6 is what level 4 claims: two conforming runtimes must produce
 * identical field values, validity states, validation error codes and output
 * documents for a fixed document and a fixed script of transactions. Saying
 * that is cheap; running it is the obligation.
 *
 * This command runs the suite of §18 in this repository, runs the suite of
 * the second runtime in the Kotlin repository, and checks that both
 * repositories are holding the same pinned fixtures — the same revision of
 * the specification, the same hashes. Two suites that pass against the same
 * pinned fixtures are two runtimes judged on the same words; that is the
 * whole of the claim, and this command is what discharges it.
 *
 * The second runtime is found at `FORMSCRIPT_KOTLIN_REPO`, or beside this
 * repository at `../formscript-kotlin`.
 *
 *   npm run conformance:cross
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { readSuite, runSuite } from '@formscript/conformance';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SPEC = join(ROOT, 'FormScript-Language-Specification.md');
const FIXTURES = join(ROOT, 'fixtures');

interface Totals {
  readonly passed: number;
  readonly failed: number;
}

/** The second runtime's repository, or null when it is not beside this one. */
function secondRuntime(): string | null {
  const given = process.env['FORMSCRIPT_KOTLIN_REPO'];
  if (given !== undefined && given !== '') return resolvePath(given);
  const beside = join(ROOT, '..', 'formscript-kotlin');
  return existsSync(join(beside, 'build.gradle.kts')) ? beside : null;
}

function resolvePath(path: string): string {
  return path.startsWith('/') || /^[A-Za-z]:/.test(path) ? path : join(ROOT, path);
}

/** The suite of §18, as this repository reads it. */
function ownSuite(): { readonly totals: Record<string, Totals>; readonly passed: number; readonly failed: number } {
  const suite = readSuite(SPEC);
  const report = runSuite(suite, { fixtures: join(FIXTURES, 'includes') });
  return { totals: report.totals, passed: report.passed, failed: report.failed };
}

/** The second runtime's own test results, read out of its JUnit reports. */
function runSecondRuntime(repository: string): { readonly tests: number; readonly failures: number } {
  const windows = process.platform === 'win32';
  const result = windows
    ? spawnSync('gradlew.bat test --rerun-tasks --console=plain -q', {
        cwd: repository,
        shell: true,
        stdio: 'inherit',
      })
    : spawnSync('./gradlew', ['test', '--rerun-tasks', '--console=plain', '-q'], {
        cwd: repository,
        stdio: 'inherit',
      });
  if (result.status !== 0) {
    throw new Error(`the second runtime's suite failed with status ${result.status}`);
  }

  const directory = join(repository, 'build', 'test-results', 'test');
  let tests = 0;
  let failures = 0;
  for (const file of readdirSync(directory)) {
    if (!file.endsWith('.xml')) continue;
    const report = readFileSync(join(directory, file), 'utf8');
    tests += Number(/<testsuite[^>]*\btests="(\d+)"/.exec(report)?.[1] ?? 0);
    failures += Number(/<testsuite[^>]*\bfailures="(\d+)"/.exec(report)?.[1] ?? 0);
  }
  return { tests, failures };
}

/** The revision and the hashes of the fixtures a repository holds. */
function pinOf(repository: string): { readonly revision: number; readonly manifest: string } {
  const manifest = readFileSync(join(repository, 'fixtures', 'manifest.json'), 'utf8');
  const revision = Number(/"specRevision":\s*(\d+)/.exec(manifest)?.[1] ?? 0);
  return { revision, manifest };
}

function pad(value: number): string {
  return value.toString().padStart(4, ' ');
}

const lines: string[] = [];
let failures = 0;

lines.push('FormScript — Spec-15.6, both runtimes');
lines.push('');

const own = ownSuite();
lines.push('  the first runtime — TypeScript, this repository');
for (const [section, totals] of Object.entries(own.totals)) {
  const status = totals.failed === 0 ? 'pass' : 'FAIL';
  lines.push(`    ${section.padEnd(6)} ${pad(totals.passed)} passed, ${pad(totals.failed)} failed  ${status}`);
}
lines.push(`    ${'total'.padEnd(6)} ${pad(own.passed)} passed, ${pad(own.failed)} failed`);
if (own.failed > 0) failures += own.failed;
lines.push('');

const repository = secondRuntime();
if (repository === null) {
  lines.push('  the second runtime — Kotlin — is not beside this repository');
  lines.push('    set FORMSCRIPT_KOTLIN_REPO to the path of formscript-kotlin');
  lines.push('');
  lines.push('the obligation is NOT discharged: one runtime was not run');
  process.stdout.write(`${lines.join('\n')}\n`);
  process.exit(1);
}

lines.push(`  the second runtime — Kotlin, ${repository}`);
const second = runSecondRuntime(repository);
lines.push(`    ${'suite'.padEnd(6)} ${pad(second.tests)} tests, ${pad(second.failures)} failed  ${second.failures === 0 ? 'pass' : 'FAIL'}`);
if (second.failures > 0) failures += second.failures;
lines.push('');

const ownPin = pinOf(ROOT);
const secondPin = pinOf(repository);
const same = ownPin.manifest === secondPin.manifest;
lines.push('  the pin');
lines.push(`    this repository   r${ownPin.revision}`);
lines.push(`    the second one    r${secondPin.revision}`);
lines.push(`    the same fixtures  ${same ? 'yes' : 'NO'}`);
lines.push('');

if (ownPin.revision !== secondPin.revision || !same) {
  lines.push('the obligation is NOT discharged: the two repositories do not hold the same pinned fixtures');
  process.stdout.write(`${lines.join('\n')}\n`);
  process.exit(1);
}

if (failures > 0) {
  lines.push(`the obligation is NOT discharged: ${failures} rows failed`);
  process.stdout.write(`${lines.join('\n')}\n`);
  process.exit(1);
}

lines.push(`both runtimes satisfy the same pinned revision of the specification — r${ownPin.revision}`);
process.stdout.write(`${lines.join('\n')}\n`);
