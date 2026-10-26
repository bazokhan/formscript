import { astFile, lintFile } from './lint.js';
import { runFile } from './run.js';
import { conformance, errorCatalogue, specLint } from './tools.js';
import { levelReport } from './level.js';
import { impact } from './impact.js';
import type { CliIo } from './io.js';

export { consoleIo, BufferedIo } from './io.js';
export type { CliIo } from './io.js';
export { formatDiagnostic } from './lint.js';
export { parseAssignment } from './run.js';
export { levelReport, readDeclaration, specBuiltinNames, missingBuiltins } from './level.js';
export type { LevelDeclaration, LevelReport, LevelRequirement } from './level.js';

const DEFAULT_SPEC = 'FormScript-Language-Specification.md';

const USAGE = `formscript — the FormScript reference toolchain

usage:
  formscript lint <file...>        lex, parse and analyse a document
  formscript ast <file>            print the parsed document as JSON
  formscript run <file> [p=v ...]  evaluate a form and print its output
  formscript conformance [spec.md]  run the conformance suite of §18
  formscript spec-lint [spec.md]   lint the specification document
  formscript errors                list the error catalogue of §14
  formscript impact <tree>         the modules of a tree and who depends on them
  formscript impact <before> <after>  what a change breaks
  formscript level                 declare the conformance level of §15.1
  formscript help                  show this text

options:
  --all        report every diagnostic, not only the earliest stage (Spec-2.5)
  --state      print the state of every field as well as the output
  --json       print the output document as indented JSON

exit codes:
  0  success
  1  the document has errors, or the run did not commit
  2  the command line or the input file could not be used
`;

interface Flags {
  readonly all: boolean;
  readonly state: boolean;
  readonly json: boolean;
  readonly rest: readonly string[];
}

function splitFlags(argv: readonly string[]): Flags {
  let all = false;
  let state = false;
  let json = false;
  const rest: string[] = [];

  for (const entry of argv) {
    if (entry === '--all') all = true;
    else if (entry === '--state') state = true;
    else if (entry === '--json') json = true;
    else if (entry === '--') continue;
    else rest.push(entry);
  }

  return { all, state, json, rest };
}

/** Runs one command and returns the process exit code. */
export function runCli(argv: readonly string[], io: CliIo): number {
  const [command, ...arguments_] = argv;

  if (command === undefined || command === 'help' || command === '--help' || command === '-h') {
    io.out(USAGE);
    return command === undefined ? 2 : 0;
  }

  const flags = splitFlags(arguments_);

  switch (command) {
    case 'lint': {
      if (flags.rest.length === 0) {
        io.err('formscript: lint needs at least one file\n');
        return 2;
      }
      let errors = 0;
      for (const path of flags.rest) errors += lintFile(path, { all: flags.all }, io);
      return errors > 0 ? 1 : 0;
    }

    case 'ast': {
      const path = flags.rest[0];
      if (path === undefined) {
        io.err('formscript: ast needs a file\n');
        return 2;
      }
      return astFile(path, io);
    }

    case 'run': {
      const path = flags.rest[0];
      if (path === undefined) {
        io.err('formscript: run needs a file\n');
        return 2;
      }
      return runFile(path, flags.rest.slice(1), { state: flags.state, json: flags.json }, io);
    }

    case 'conformance':
      return conformance(flags.rest[0] ?? DEFAULT_SPEC, io);

    case 'spec-lint':
      return specLint(flags.rest[0] ?? DEFAULT_SPEC, io);

    case 'errors':
      return errorCatalogue(io);

    case 'impact': {
      const [first, second] = flags.rest;
      if (first === undefined) {
        io.err('formscript: impact needs a tree, or two\n');
        return 2;
      }
      return impact(first, second ?? null, { json: flags.json }, io);
    }

    case 'level': {
      const report = levelReport();
      io.out(
        `FormScript conformance level ${report.declaration.declaredLevel} (Spec-15.1) — platforms: ${report.declaration.platforms.join(', ')}\n`,
      );
      for (const requirement of report.requirements) {
        const mark = requirement.met ? 'met  ' : 'not met';
        io.out(`  Level ${requirement.level}  ${mark}  ${requirement.requires}\n`);
        for (const evidence of requirement.evidence) io.out(`      ${evidence}\n`);
      }
      if (report.declaration.note) io.out(`\n${report.declaration.note}\n`);
      io.out(`\n${report.supported ? 'the declared level is supported' : 'the declared level is NOT supported'}\n`);
      return report.supported ? 0 : 1;
    }

    default:
      io.err(`formscript: unknown command '${command}'\n\n${USAGE}`);
      return 2;
  }
}
