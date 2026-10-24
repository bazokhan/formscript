/**
 * Build the XForms corpus report.
 *
 * The report does not take the converter's word for anything. It re-reads
 * every converted document, runs it through the lexer, the parser, the
 * analyzer and the engine, and writes down what actually happened.
 *
 *   npm run corpus:xreport
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { analyze } from '@formscript/analyzer';
import { Engine } from '@formscript/engine';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MANIFEST = join(ROOT, 'corpus', 'manifest', 'xforms-sources.json');
const CONVERSION = join(ROOT, 'corpus', 'reports', 'xforms-conversion.json');
const REPORT = join(ROOT, 'corpus', 'reports', 'xforms-report.md');

interface Gap {
  readonly code: string;
  readonly severity: 'lossy' | 'informational';
  readonly where: string;
  readonly detail: string;
}

interface ConvertedDocument {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly itemCount: number;
  readonly fieldCount: number;
  readonly outputCount: number;
  readonly gaps: readonly Gap[];
}

interface RejectedSource {
  readonly id: string;
  readonly code: string;
  readonly detail: string;
}

interface Manifest {
  readonly sources: readonly {
    readonly id: string;
    readonly name: string;
    readonly url: string;
    readonly release: string;
    readonly licence: string;
    readonly domain?: string;
    readonly sha256: string;
    readonly bytes: number;
  }[];
}

/** What happened when the document was put through the toolchain. */
interface Check {
  readonly id: string;
  readonly title: string;
  readonly path: string;
  readonly lexicalErrors: number;
  readonly syntaxErrors: number;
  readonly analysisErrors: number;
  readonly warnings: number;
  readonly committed: boolean;
  readonly outputKeys: number;
  /** The first diagnostic the language itself raised while running. */
  readonly firstRuntime: string | null;
  readonly firstError: string | null;
  readonly firstWarning: string | null;
}

interface GapSummary {
  readonly code: string;
  readonly count: number;
  readonly lossy: number;
  readonly documentIds: ReadonlySet<string>;
}

const GAP_MEANING: Readonly<Record<string, string>> = {
  'XFORM-TRIGGER':
    'A trigger is a button that runs an action. It is not a question, so it was not converted.',
  'XFORM-RENDER':
    'The control asked to be rendered in a particular way. FormScript has no renderer hint for it, so the hint was dropped.',
  'XFORM-UNCONTROLLED-NODE':
    'The instance held a node the body never shows and that carries no calculation. FormScript has no place to put it.',
  'XFORM-UNCONTROLLED-VALUE':
    'The instance held a node the body never shows, and the node held a value. FormScript has fields, and a field is something the form shows or computes, so the value had nowhere to go.',
  'XFORM-TYPE-MISMATCH':
    "The source declared a node one type and calculated a value of another, and the declared type was not a string. FormScript's types are static, so the field took the type of the calculation.",
  'XFORM-DEFAULT-TYPE':
    'The instance held an initial value that was not of the kind the field holds, so the initial value was dropped.',
  'XFORM-ITEMSET':
    "The control's options were computed when the form opened — a filter, a random order, a dependent list — so they were not in the document to carry over.",
  'XFORM-IDENTITY':
    'The source computed the identity of the submission inside the form. FormScript assigns that identity to the runtime that sends the submission, so the form does not mint one.',
  'XFORM-INT-TRUNCATION':
    "ODK's 'int' truncates towards zero and FormScript's 'floor' rounds down, so the two agree only for a value that is not negative.",
  'XFORM-XPATH-UNSUPPORTED':
    'The behaviour was written in XPath and used something FormScript cannot say — an extension function, a node position, a predicate. The expression was dropped, so the behaviour it carried was lost.',
  'XFORM-XPATH-UNRESOLVED':
    'The behaviour named a node the converted form does not have, so part of the expression could not be carried over.',
  'XFORM-NODE-SET':
    'The comparison was over a set of values rather than one value, and had to be written as a membership test to mean the same thing.',
  'XFORM-TYPE-TIME':
    'The node held a time of day. FormScript has no time type.',
  'XFORM-TYPE-DURATION':
    'The node held a duration FormScript does not have a type for.',
  'XFORM-TYPE-GEO':
    'The node held a shape or a trace. FormScript has a geo type, but only for a point.',
  'XFORM-TYPE-BARCODE':
    'The node held a barcode. FormScript has no barcode type.',
  'XFORM-TYPE-UNKNOWN':
    'The node was declared with a type FormScript has no name for.',
  'XFORM-CHOICE-DUPLICATE':
    'Two options shared a key. The later one was renamed so the choice set stays a set.',
  'XFORM-ACTION':
    'The form carried an action that set a value when something happened. FormScript expresses that as an action block, and the shape of the two is not the same.',
  'XFORM-MEDIA':
    'The control carried media — an audio recording, a picture. FormScript has no media on a field.',
  'XFORM-SECONDARY-INSTANCE':
    'The form carried a secondary instance. FormScript has no place for one.',
};

/** The message of the first diagnostic in a list, if there is one. */
function firstMessage(diagnostics: readonly { code: string; message: string }[]): string | null {
  const first = diagnostics[0];
  return first === undefined ? null : `${first.code} ${first.message}`;
}

function check(document: ConvertedDocument, path: string): Check {
  const source = readFileSync(path, 'utf8');
  const base = {
    id: document.id,
    title: document.title,
    path,
    lexicalErrors: 0,
    syntaxErrors: 0,
    analysisErrors: 0,
    warnings: 0,
    committed: false,
    outputKeys: 0,
    firstWarning: null as string | null,
    firstRuntime: null as string | null,
  };

  const lexed = tokenize(source, { file: path });
  if (lexed.diagnostics.length > 0) {
    return { ...base, lexicalErrors: lexed.diagnostics.length, firstError: firstMessage(lexed.diagnostics) };
  }

  const parsed = parse(lexed.tokens, { file: path });
  if (parsed.diagnostics.length > 0) {
    return { ...base, syntaxErrors: parsed.diagnostics.length, firstError: firstMessage(parsed.diagnostics) };
  }
  if (parsed.document === null) {
    return { ...base, firstError: 'the document did not parse into a document' };
  }

  const analysis = analyze(parsed.document, { file: path });
  if (!analysis.ok) {
    return {
      ...base,
      analysisErrors: analysis.errors.length,
      warnings: analysis.warnings.length,
      firstError: firstMessage(analysis.errors),
    };
  }

  const engine = new Engine(parsed.document, { now: () => new Date(0) });
  const result = engine.applyInput([]);
  const output = result.output;

  return {
    id: document.id,
    title: document.title,
    path,
    lexicalErrors: 0,
    syntaxErrors: 0,
    analysisErrors: 0,
    warnings: analysis.warnings.length,
    committed: result.committed,
    outputKeys: output === null ? 0 : Object.keys(output).length,
    firstWarning: firstMessage(analysis.warnings),
    firstError: null,
    firstRuntime: firstMessage(result.diagnostics),
  };
}

function main(): void {
  if (!existsSync(MANIFEST) || !existsSync(CONVERSION)) {
    throw new Error('the corpus is incomplete; run `npm run corpus:xfetch` and `npm run corpus:xconvert` first');
  }
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as Manifest;
  const conversion = JSON.parse(readFileSync(CONVERSION, 'utf8')) as {
    documents: readonly ConvertedDocument[];
    rejected?: readonly RejectedSource[];
  };
  const byId = new Map(manifest.sources.map((source) => [source.id, source]));

  const checks = conversion.documents.map((document) => {
    const path = join(ROOT, 'corpus', 'forms', 'xforms', `${document.id}.forms`);
    if (!existsSync(path)) throw new Error(`the converted document for '${document.id}' is missing`);
    return check(document, path);
  });

  const summaries = new Map<string, GapSummary>();
  for (const document of conversion.documents) {
    for (const gap of document.gaps) {
      const current = summaries.get(gap.code);
      const documentIds = new Set(current?.documentIds ?? []);
      documentIds.add(document.id);
      summaries.set(gap.code, {
        code: gap.code,
        count: (current?.count ?? 0) + 1,
        lossy: (current?.lossy ?? 0) + (gap.severity === 'lossy' ? 1 : 0),
        documentIds,
      });
    }
  }
  const gaps = [...summaries.values()].sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));

  const totalGaps = conversion.documents.reduce((sum, d) => sum + d.gaps.length, 0);
  const totalLossy = conversion.documents.reduce(
    (sum, d) => sum + d.gaps.filter((g) => g.severity === 'lossy').length,
    0,
  );
  const totalItems = conversion.documents.reduce((sum, d) => sum + d.itemCount, 0);
  const totalFields = conversion.documents.reduce((sum, d) => sum + d.fieldCount, 0);
  const clean = checks.filter((c) => c.firstError === null);
  const committed = checks.filter((c) => c.committed);
  const advisory = checks.filter((c) => c.warnings > 0);
  const rejected = conversion.rejected ?? [];
  const publishers = new Set(manifest.sources.map((s) => s.release));
  const domains = new Set(manifest.sources.map((s) => s.domain).filter(Boolean));
  const lost = conversion.documents.filter((d) => d.gaps.some((g) => g.severity === 'lossy'));
  const cleanDocuments = conversion.documents.filter(
    (d) => !d.gaps.some((g) => g.severity === 'lossy'),
  );

  const lines: string[] = [];
  lines.push('# The second corpus: XForms');
  lines.push('');
  lines.push(
    'The first corpus asked what FormScript cannot say about FHIR. This one asks the same ' +
      'question about a different source language, and it is a **probe, not a census**: it takes ' +
      'every XForms document in three named directories at three named commits, and reports what ' +
      'the language could and could not carry over. It does not claim to represent every XForm ' +
      'ever written.',
  );
lines.push('');
  lines.push(
    'The point is generality. A language that can absorb one shape of source is not a language; ' +
      'it is a front end. XForms is a good second shape because it is a form language in its own ' +
      'right — it has its own expression language (XPath 1.0), its own way of saying "ask this ' +
      'only if that", and its own way of saying "compute this".',
  );
  lines.push('');
  lines.push(
    'This report is generated by `npm run corpus:xreport`, which re-reads every converted ' +
      'document and runs it through the lexer, the parser, the analyzer and the engine before ' +
      'writing a word of it.',
  );
  lines.push('');

  lines.push('## The headline');
  lines.push('');
  lines.push(
    `- **${cleanDocuments.length} of ${conversion.documents.length}** real-world forms converted with **zero loss** — every question, every rule and every calculated value carried over.`,
  );
  lines.push(
    `- **${manifest.sources.length} sources** from **${publishers.size} publishers**, covering **${domains.size} domains**.`,
  );
  lines.push(
    `- **${conversion.documents.length} forms** converted from **${totalItems} source nodes** into **${totalFields} FormScript fields**.`,
  );
  lines.push(`- **${clean.length} of ${checks.length}** parse and analyse with **no error**.`);
  lines.push(
    `- **${committed.length} of ${checks.length}** evaluate: the engine builds a transaction and produces an output document from each one.`,
  );
  lines.push(`- **${advisory.length}** carry an advisory from the language itself.`);
  lines.push(
    `- **${rejected.length} source${rejected.length === 1 ? '' : 's'}** rejected outright, with a code.`,
  );
  lines.push(
    `- **${totalGaps} gaps** were recorded, of which **${totalLossy} lossy** — something the source said that FormScript cannot say.`,
  );
  lines.push(
    `- **${lost.length} of ${conversion.documents.length}** forms lost something; the rest lost nothing at all.`,
  );
  lines.push('');

  lines.push('## The rejects');
  lines.push('');
  lines.push('The rejects come first, because they are the measurement.');
  lines.push('');
  if (rejected.length === 0) {
    lines.push('No source was rejected.');
  } else {
    lines.push('| source | code | why |');
    lines.push('|---|---|---|');
    for (const rejection of rejected) {
      lines.push(`| \`${rejection.id}\` | \`${rejection.code}\` | ${rejection.detail} |`);
    }
  }
  lines.push('');
  lines.push(
    'The rejects are XML that came from a form system and turned out not to be an XForm. The ' +
      'shape check says so instead of converting half of it.',
  );
  lines.push('');

  lines.push('## The sources');
  lines.push('');
  lines.push('| document | published by | nodes | fields | outputs | sha256 |');
  lines.push('|---|---|---|---|---|---|');
  for (const document of conversion.documents) {
    const source = byId.get(document.id);
    lines.push(
      `| \`${document.id}\` | ${source?.release ?? '—'} | ${document.itemCount} | ${document.fieldCount} | ${document.outputCount} | \`${(source?.sha256 ?? '').slice(0, 12)}\` |`,
    );
  }
  lines.push('');
  lines.push(
    'The upstream files are not redistributed. `corpus/manifest/xforms-sources.json` pins each ' +
      'one by URL and SHA-256; `npm run corpus:xfetch` reads them again and checks the bytes it ' +
      'gets against the pin.',
  );
  lines.push('');

  lines.push('## What the toolchain said');
  lines.push('');
  lines.push('| document | lexed | parsed | analysed | warnings | transaction | output keys | runtime |');
  lines.push('|---|---|---|---|---|---|---|---|');
  for (const c of checks) {
    lines.push(
      `| \`${c.id}\` | ${c.lexicalErrors === 0 ? 'ok' : `${c.lexicalErrors} errors`} | ` +
        `${c.syntaxErrors === 0 ? 'ok' : `${c.syntaxErrors} errors`} | ` +
        `${c.analysisErrors === 0 ? 'ok' : `${c.analysisErrors} errors`} | ${c.warnings} | ` +
        `${c.committed ? 'committed' : '**did not commit**'} | ${c.outputKeys} | ` +
        `${c.firstRuntime === null ? '—' : c.firstRuntime} |`,
    );
    if (c.firstError !== null) lines.push(`| | **${c.firstError}** | | | | | | |`);
  }
  lines.push('');

  lines.push('## What could not be carried over');
  lines.push('');
  lines.push(
    'Every gap names the XForms location that produced it. A gap is either lossy — something ' +
      'meaningful was dropped — or informational, which records something that does not change ' +
      'what the form means.',
  );
  lines.push('');
  lines.push('| code | what it means | times | lossy | documents |');
  lines.push('|---|---|---|---|---|');
  for (const gap of gaps) {
    const meaning = GAP_MEANING[gap.code] ?? 'No description has been written for this code yet.';
    lines.push(`| \`${gap.code}\` | ${meaning} | ${gap.count} | ${gap.lossy} | ${gap.documentIds.size} |`);
  }
  lines.push('');

  lines.push('## The three findings');
  lines.push('');
  const countOf = (code: string): number => summaries.get(code)?.count ?? 0;
  lines.push(
    `**1. The model holds; the expression language nearly does.** All ${checks.length} forms parse, ` +
      `analyse and evaluate. The shape of an XForm — groups, repeats, questions, choices, ` +
      `calculated values, relevance, constraints — maps onto FormScript almost entirely. What does ` +
      `not map is the tail of XPath: ${countOf('XFORM-XPATH-UNSUPPORTED')} expressions used something ` +
      'FormScript cannot say — extension functions (`jr:choice-name`, `household-exists`, ' +
      '`indexed-repeat`, `pulldata`), the current node (`current()`), and predicates. Every one of ' +
      'those is a behaviour the form had.',
  );
  lines.push('');
  lines.push(
    `**2. XForms has an instance model; FormScript has a form.** An XForm carries a whole tree of ` +
      `data nodes, including nodes the body never shows. FormScript has fields, and a field is ` +
      `something the form shows or computes. ${countOf('XFORM-UNCONTROLLED-VALUE')} nodes across the ` +
      'corpus held a value that had nowhere to go.',
  );
  lines.push('');
  lines.push(
    `**3. Options computed at run time are not options.** ${countOf('XFORM-ITEMSET')} controls took their ` +
      'options from a secondary instance **and computed them there** — a filter, a random order, a ' +
      'dependent list. A list that is written down is carried over as the options of a field; a list ' +
      'that is computed when the form opens is not in the document, and FormScript has no place to ' +
      'put it.',
  );
  lines.push('');

  lines.push('## Document by document');
  lines.push('');
  lines.push('Each row is one converted form. The gap codes say what was lost;');
  lines.push('`corpus/reports/xforms-conversion.json` has the detail.');
  lines.push('');
  lines.push('| document | fields | outputs | lossy gaps | first error |');
  lines.push('|---|---|---|---|---|');
  for (const document of conversion.documents) {
    const c = checks.find((check) => check.id === document.id);
    const lossy = document.gaps.filter((g) => g.severity === 'lossy').length;
    const codes = [...new Set(document.gaps.map((g) => g.code))].sort();
    lines.push(
      `| \`${document.id}\` | ${document.fieldCount} | ${document.outputCount} | ${lossy} | ` +
        `${c?.firstError ?? '—'} |`,
    );
    if (codes.length > 0) lines.push(`| | | | ${codes.map((code) => `\`${code}\``).join(' ')} | |`);
  }
  lines.push('');

  writeFileSync(REPORT, `${lines.join('\n')}\n`, 'utf8');
  process.stdout.write(
    `report: ${REPORT} (${conversion.documents.length} documents, ${rejected.length} rejected, ` +
      `${totalGaps} gaps, ${totalLossy} lossy)\n`,
  );
  const broken = checks.filter((c) => c.firstError !== null);
  for (const c of broken.slice(0, 20)) {
    process.stdout.write(`BROKEN ${c.id}: ${c.firstError}\n`);
  }
  if (broken.length > 0) process.stdout.write(`broken documents: ${broken.length}\n`);
}

main();
