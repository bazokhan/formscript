/**
 * Measures what composing a form costs, and what it saves.
 *
 * The claim composition makes is that it changes nothing about what a form
 * means: the same form, written as one document or as a parent and a set of
 * shared modules, produces the same output document, the same validity
 * states and the same error codes. That claim is worth nothing unless it is
 * measured, so this measures it.
 *
 * The second claim is the one a team feels: a shared module is written once
 * and read by every form that includes it, and a change to it can be *seen*
 * to reach the forms that read it. `formscript impact` is what sees it.
 *
 *   npm run measure:composition
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Document, Statement } from '@formscript/ast';
import { BufferedIo, runCli } from '@formscript/cli';
import { FLAGSHIP_ASSIGNMENTS } from '@formscript/conformance';
import { Engine, type Assignment } from '@formscript/engine';
import { resolveIncludes } from '@formscript/loader';
import { nodeResolver } from '@formscript/loader/node';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { flattenRenderNodes, renderFormTree } from '@formscript/render';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXAMPLES = join(ROOT, 'examples', 'composition');

/**
 * The transactions the form is run with.
 *
 * The first four are the ones the §18.5 flagship row runs, so the
 * measurement and the conformance row see the same form; the rest make the
 * form answer more of itself, so the comparison is not of two empty forms.
 */
const ASSIGNMENTS: readonly Assignment[] = [
  ...FLAGSHIP_ASSIGNMENTS,
  { path: ['country'], value: 'GB' },
  { path: ['postcode'], value: 'SW1A 1AA' },
  { path: ['employer'], value: 'Analytical Engines Ltd' },
];

/** One surface a runtime produces, and the text two runs are compared by. */
interface Surface {
  readonly label: string;
  /** How many things the surface holds. */
  readonly count: number;
  /** The whole surface, as the text two runs are compared by. */
  readonly text: string;
}

/** Loads a document and resolves the documents it includes. */
function load(path: string): Document {
  const source = readFileSync(path, 'utf8');
  const lexed = tokenize(source, { file: path });
  const parsed = parse(lexed.tokens, { file: path });
  if (parsed.diagnostics.length > 0 || parsed.document === null) {
    throw new Error(`${path} does not parse: ${parsed.diagnostics.map((d) => d.code).join(', ')}`);
  }
  const resolved = resolveIncludes(parsed.document, { path, resolver: nodeResolver });
  if (resolved.diagnostics.length > 0) {
    throw new Error(
      `${path} does not resolve: ${resolved.diagnostics.map((d) => d.code).join(', ')}`,
    );
  }
  return resolved.document;
}

/** Everything a runtime produces for a document. */
function surfaces(path: string): Surface[] {
  const document = load(path);
  const engine = new Engine(document, { now: () => new Date(0) });
  const result = engine.applyInput(ASSIGNMENTS);
  const snapshot = engine.exportSnapshot();
  const intents = flattenRenderNodes(renderFormTree(document));

  const values = snapshot.fields.map(
    (field) => `${field.path} = ${JSON.stringify(field.value)} [${field.applicability}]`,
  );
  const validity = [
    `valid=${result.validity.valid}`,
    `submittable=${result.validity.submittable}`,
    `invalid=${result.validity.invalidFields.map((p) => p.join('.')).join(',')}`,
    `pending=${result.validity.pendingFields.map((p) => p.join('.')).join(',')}`,
  ];
  const codes = result.violations.map(
    (violation) => `${violation.path.join('.')}: ${violation.code}`,
  );
  const output =
    result.output === null
      ? []
      : Object.entries(result.output).map(([key, value]) => `${key} = ${JSON.stringify(value)}`);
  const rendered = intents.map(
    (node) =>
      `${node.path.join('.')} ${node.intent?.intent ?? 'none'} ${node.intent?.label ?? ''} ${
        node.intent?.required ?? false
      }`,
  );

  return [
    { label: 'the field values', count: values.length, text: values.join('\n') },
    {
      label: 'the validity states',
      count: result.validity.invalidFields.length + result.validity.pendingFields.length,
      text: validity.join('\n'),
    },
    { label: 'the validation error codes', count: codes.length, text: codes.join('\n') },
    { label: 'the output document', count: output.length, text: output.join('\n') },
    { label: 'the render intents', count: rendered.length, text: rendered.join('\n') },
  ];
}

/** The lines of a document that are neither blank nor a comment. */
function linesOf(path: string): number {
  return readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '' && !line.trimStart().startsWith('//')).length;
}

/** Whether a document declares a block of its own, without including it. */
function declares(path: string, name: string): boolean {
  const parsed = parse(tokenize(readFileSync(path, 'utf8'), { file: path }).tokens, { file: path });
  if (parsed.document === null) return false;
  const visit = (statements: readonly Statement[]): boolean =>
    statements.some(
      (statement) =>
        statement.kind === 'block' &&
        (statement.name === name || visit(statement.body.statements)),
    );
  return visit(parsed.document.form.body.statements);
}

/** The impact report of a change to the shared address module. */
function costOfAChange(): string[] {
  const workspace = mkdtempSync(join(tmpdir(), 'formscript-composition-'));
  try {
    const before = join(workspace, 'before');
    const after = join(workspace, 'after');
    cpSync(EXAMPLES, before, { recursive: true });
    cpSync(EXAMPLES, after, { recursive: true });

    const module = join(after, 'modules', 'address.forms');
    writeFileSync(
      module,
      readFileSync(module, 'utf8').replace('type    = string(2..10)', 'type    = string(4..10)'),
      'utf8',
    );

    const io = new BufferedIo();
    runCli(['impact', before, after], io);
    return io.outText.split(/\r?\n/).filter((line) => line.trim() !== '');
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

/** The report. */
function report(): string {
  const lines: string[] = [];
  const monolith = join(EXAMPLES, 'loan-monolith.forms');
  const composed = join(EXAMPLES, 'loan.forms');
  const modules = [
    'modules/identity.forms',
    'modules/address.forms',
    'modules/employment.forms',
    'modules/guarantor.forms',
  ];

  lines.push('FormScript — composition, measured');
  lines.push('');

  const monolithLines = linesOf(monolith);
  const composedLines =
    linesOf(composed) + modules.reduce((total, module) => total + linesOf(join(EXAMPLES, module)), 0);
  lines.push('  the same form, two ways');
  lines.push(`    one document   loan-monolith.forms              ${pad(monolithLines)} lines`);
  lines.push(
    `    composed       loan.forms + ${modules.length} modules               ${pad(composedLines)} lines`,
  );
  lines.push('');

  const left = surfaces(monolith);
  const right = surfaces(composed);
  lines.push('  the four surfaces of the form, and the presentation plane');
  for (const [index, surface] of left.entries()) {
    const other = right[index];
    const same = surface.text === other?.text;
    lines.push(
      `    ${same ? 'the same' : 'DIFFERENT'}   ${surface.label.padEnd(26)} ${pad(surface.count)}`,
    );
    if (!same) {
      for (const line of surface.text.split('\n')) {
        if (!other?.text.split('\n').includes(line)) {
          lines.push(`      only in the monolith: ${line}`);
        }
      }
      for (const line of other?.text.split('\n') ?? []) {
        if (!surface.text.split('\n').includes(line)) {
          lines.push(`      only in the composed: ${line}`);
        }
      }
    }
  }
  lines.push('');

  const monolithFiles = ['loan-monolith.forms', 'contact-monolith.forms'];
  const copies = monolithFiles.filter((file) => declares(join(EXAMPLES, file), 'postcode'));
  const shared = modules.filter((module) => declares(join(EXAMPLES, module), 'postcode'));
  lines.push('  the address block, which both forms need');
  lines.push(`    one document   ${pad(copies.length)} copies  ${copies.join(', ')}`);
  lines.push(`    composed       ${pad(shared.length)} copy    ${shared.join(', ')}`);
  lines.push('');

  lines.push('  the cost of a change to that block');
  lines.push(...costOfAChange());
  lines.push('');

  return lines.join('\n');
}

function pad(value: number): string {
  return value.toString().padStart(4, ' ');
}

process.stdout.write(`${report()}\n`);
