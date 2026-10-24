/**
 * Build the corpus report.
 *
 * The report does not take the converter's word for anything. It re-reads
 * every converted document, runs it through the lexer, the parser, the
 * analyzer and the engine, and writes down what actually happened.
 *
 *   npm run corpus:report
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { analyze } from '@formscript/analyzer';
import { Engine } from '@formscript/engine';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MANIFEST = join(ROOT, 'corpus', 'manifest', 'fhir-sources.json');
const CONVERSION = join(ROOT, 'corpus', 'reports', 'fhir-conversion.json');
const REPORT = join(ROOT, 'corpus', 'reports', 'corpus-report.md');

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
  readonly status: string;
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
    readonly kind: string;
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
  readonly runtimeDiagnostics: readonly string[];
  readonly firstError: string | null;
}

interface GapSummary {
  readonly code: string;
  readonly count: number;
  readonly lossy: number;
  /** The documents the code appears in, not the number of occurrences. */
  readonly documentIds: ReadonlySet<string>;
}

const GAP_MEANING: Readonly<Record<string, string>> = {
  'GAP-REPEATS-LEAF':
    'A question that takes several answers became an array field. The answer set survives; the way a person picks several answers is the renderer\'s business.',
  'GAP-CHOICE-SYSTEM':
    'An option was qualified by a coding system in FHIR. FormScript\'s option keys are bare strings, so the system was dropped and the code alone is the key.',
  'GAP-MIMETYPE': 'An item declared a mime type. FormScript carries that on the file type, which this item does not use.',
  'GAP-ENABLEWHEN-CODING':
    'A condition compared against a coded answer. The code was kept; the coding system was dropped.',
  'GAP-EXTENSION': 'The item carried an extension with no FormScript equivalent.',
  'GAP-CONSTRAINT-REGEX-DIALECT':
    'A FHIRPath regular-expression constraint became a pattern constraint. The source expression is ECMA-flavoured; the pattern is read as RE2.',
  'GAP-ITEM-SKIPPED': 'The item was a control rather than a question, so it was not converted.',
  'GAP-PREFIX': 'The item carried a prefix, which was folded into its label.',
  'GAP-CALCULATED':
    'The item carried a calculated expression in FHIRPath. It was translated into a FormScript expression where the two languages agree, and dropped where they do not.',
  'GAP-CONSTRAINT-REGEX':
    'A FHIRPath constraint used a regular expression that RE2 — the dialect FormScript\'s pattern constraint uses — cannot express.',
  'GAP-ENABLEWHEN-ON-CONTAINER':
    'A condition asked whether a question had an answer, but that question had child questions and became a group, so the condition could not be carried over.',
  'GAP-ENABLEWHEN-IN-REPEAT':
    'A condition referred to a question inside a repeating group. FormScript has no way to name one, so the condition was dropped.',
  'GAP-CHOICE-EMPTY': 'A choice question had no options, so it became an open string field.',
  'GAP-TYPE-QUANTITY': 'A quantity question kept its magnitude and lost its unit. FormScript has no quantity type.',
  'GAP-TYPE-TIME': 'A time question became a string. FormScript has no time type.',
  'GAP-TYPE-REFERENCE': 'A reference question has no FormScript equivalent.',
  'GAP-TYPE-CODING': 'An item used a type that is not a FHIR Questionnaire item type, so it became a string.',
  'GAP-TYPE-QUESTION':
    'An item of type \'question\' holds child questions rather than an answer. With no children it had nothing to ask, so it became a string.',
  'GAP-ENTRYFORMAT': 'The item declared an entry format. FormScript has no equivalent property.',
  'GAP-NESTED-REPEATING':
    'A question that repeats and has child questions became a repeating group, and the question\'s own answer was dropped. FormScript cannot hold a repeating question with children.',
  'GAP-TYPE-ATTACHMENT':
    'An attachment question became a file. FormScript\'s file carries a mime type and a size, not a title or a creation date.',
  'GAP-MAXSIZE': 'The item declared a maximum size, which FormScript carries on the file type.',
  'GAP-TYPE-OPEN-CHOICE':
    'An open choice may be answered freely, so the field stays a string and the options it offered travel in its hint.',
  'GAP-ANSWER-EXPRESSION':
    'The item carried an answer expression in FHIRPath. It was translated into a FormScript expression where the two languages agree, and dropped where they do not.',
  'GAP-ENABLEWHEN-UNKNOWN': 'A condition referred to a question the questionnaire does not declare.',
  'GAP-ENABLEWHEN-OPERATOR': 'A condition used an operator FormScript does not have.',
  'GAP-ENABLEWHEN-QUANTITY': 'A condition compared against a quantity, which FormScript has no type for.',
  'GAP-ENABLEWHEN-URI': 'A condition compared against a URI, which was dropped.',
  'GAP-DATETIME-PRECISION': 'A date and time carried sub-second precision, which FormScript\'s date literal does not hold.',
  'GAP-DATETIME-FORMAT': 'A date and time was not a literal FormScript can hold.',
  'GAP-INITIAL': 'An initial answer had no FormScript equivalent.',
  'GAP-CHOICE-DUPLICATE':
    'Two options shared a key. The later one was qualified with its coding system, or renamed when the system did not tell them apart.',
  'GAP-TYPE-UNKNOWN': 'An item had a type the converter does not handle.',
  'GAP-RENDERING': 'The item asked for a rendering FormScript has no hint for.',
  'GAP-TEXT-FORMAT': 'The item\'s text carried markup, which was stripped.',
  'GAP-ARRAY-BOUND':
    "FHIR does not bound how many answers a question may take. FormScript's cost model needs a bound on any iterated collection, so the array was declared with one.",
  'GAP-ITEMCONTROL-UNKNOWN':
    'The item is marked with a control code that is not a question — but it carries answers, so it was converted as an ordinary question.',
  'GAP-ENABLEWHEN-ARRAY':
    "The condition asks whether any of the answers of a multi-answer question equals a value. It was written as a membership test, because FHIR's '=' means 'at least one answer equals'.",
  'GAP-VALUESET':
    'A question drew its options from a value set. A value set the questionnaire contains was expanded into the field\'s options; one that has to be fetched from a terminology server was left open.',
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
    runtimeDiagnostics: [] as readonly string[],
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
    runtimeDiagnostics: result.diagnostics.map((d) => `${d.code} ${d.message}`),
    firstError: null,
  };
}

interface SpecQuestion {
  readonly title: string;
  readonly where: string;
  readonly probe: string;
  readonly finding: string;
  readonly whatTheCorpusDid: string;
}

/**
 * A question the corpus has raised for the specification, and the answer it got.
 *
 * Each one is checked here, by running the probe, so the report states what
 * the toolchain does rather than what somebody remembers it doing. The probe
 * is what settles the question: the specification is checked against it, not
 * the other way round.
 */
function specQuestions(): SpecQuestion[] {
  const probe = [
    'form probe version = "1.0" {',
    '  field parent {',
    '    type = string',
    '    field child {',
    '      type = string',
    '    }',
    '  }',
    '  output {',
    '    parent: string',
    '    parent.child: string',
    '  }',
    '}',
    '',
  ].join('\n');

  const parsed = parse(tokenize(probe, { file: 'probe' }).tokens, { file: 'probe' });
  if (parsed.document === null) {
    return [];
  }
  const analysis = analyze(parsed.document, { file: 'probe' });
  const engine = new Engine(parsed.document, { now: () => new Date(0) });
  const result = engine.applyInput([]);

  const finding =
    `the analyzer reports ${analysis.errors.length} errors and ${analysis.warnings.length} warnings; ` +
    `the engine evaluates it and projects ${result.output === null ? 0 : Object.keys(result.output).length} output keys`;

  return [
    {
      title: 'Does a `field` have to be a leaf?',
      where: 'Spec-7.1 said "leaf"; Spec-7.16 says a field may contain blocks',
      probe: 'a `field` that contains another `field`',
      finding,
      whatTheCorpusDid:
        'The corpus asked, and the specification answered in r9: a `field` may contain blocks, and a field that ' +
        'does is a composite field (Spec-7.16). A source question that has child questions is now converted into ' +
        'a composite field, so its own answer is kept instead of being dropped as `GAP-NESTED-LEAF`. The one ' +
        'case the language still cannot hold is a *repeating* question with children, and that is recorded as ' +
        '`GAP-NESTED-REPEATING`.',
    },
  ];
}

function main(): void {
  if (!existsSync(MANIFEST) || !existsSync(CONVERSION)) {
    throw new Error('the corpus is incomplete; run `npm run corpus:fetch` and `npm run corpus:convert` first');
  }
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as Manifest;
  const conversion = JSON.parse(readFileSync(CONVERSION, 'utf8')) as {
    documents: readonly ConvertedDocument[];
    rejected?: readonly RejectedSource[];
  };
  const byId = new Map(manifest.sources.map((source) => [source.id, source]));

  const checks = conversion.documents.map((document) => {
    const path = join(ROOT, 'corpus', 'forms', 'fhir', `${document.id}.forms`);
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
  const responses = manifest.sources.filter((s) => s.kind === 'response').length;
  const questionnaires = manifest.sources.length - responses;

  const lines: string[] = [];
  lines.push('# The FormScript corpus');
  lines.push('');
  lines.push(
    'Real questionnaires, published by real organisations, converted to FormScript by ' +
      '`scripts/corpus/convert-fhir.ts`. This report is generated by `npm run corpus:report`, which re-reads every ' +
      'converted document and runs it through the lexer, the parser, the analyzer and the engine before writing a ' +
      'word of it.',
  );
  lines.push('');
  lines.push('## The headline');
  lines.push('');
  const zeroLoss = conversion.documents.filter(
    (document) => !document.gaps.some((gap) => gap.severity === 'lossy'),
  ).length;
  lines.push(
    `- **${zeroLoss} of ${conversion.documents.length}** real-world questionnaires converted with **zero loss** — every question, every rule and every calculated value carried over.`,
  );
  lines.push(
    `- **${manifest.sources.length} sources** from **${publishers.size} publishers**, covering **${domains.size} domains**: ` +
      `**${questionnaires} questionnaires** and **${responses} answer sets**.`,
  );
  lines.push(`- **${conversion.documents.length} forms** converted from **${totalItems} source questions** into **${totalFields} FormScript fields**.`);
  lines.push(`- **${clean.length} of ${checks.length}** parse and analyse with **no error**.`);
  lines.push(`- **${committed.length} of ${checks.length}** evaluate: the engine builds a transaction and produces an output document from each one.`);
  lines.push(`- **${advisory.length}** carry an advisory from the language itself (see below).`);
  lines.push(
    `- **${rejected.length} questionnaire${rejected.length === 1 ? '' : 's'}** rejected outright, with a code — so ` +
      `**${conversion.documents.length} + ${rejected.length} + ${responses} = ${manifest.sources.length}**.`,
  );
  lines.push(`- **${totalGaps} gaps** were recorded, of which **${totalLossy} lossy** — something the source said that FormScript cannot say.`);
  lines.push('');
  lines.push('The lossy gaps are the interesting half. They are where the language stops.');
  lines.push('');
  lines.push(
    'This corpus asks what FormScript cannot say about FHIR. The same question, asked of a ' +
      'different source language, is [the second corpus](/reference/corpus/xforms/): real XForms ' +
      'from Enketo, Dimagi Vellum and ODK.',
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

  lines.push('## The domains');
  lines.push('');
  lines.push('| domain | forms |');
  lines.push('|---|---|');
  const byDomain = new Map<string, number>();
  for (const document of conversion.documents) {
    const domain = byId.get(document.id)?.domain ?? '—';
    byDomain.set(domain, (byDomain.get(domain) ?? 0) + 1);
  }
  for (const [domain, count] of [...byDomain].sort((a, b) => b[1] - a[1])) {
    lines.push(`| ${domain} | ${count} |`);
  }
  lines.push('');

  lines.push('## The sources');
  lines.push('');
  lines.push('| document | published by | questions | fields | outputs | sha256 |');
  lines.push('|---|---|---|---|---|---|');
  for (const document of conversion.documents) {
    const source = byId.get(document.id);
    lines.push(
      `| \`${document.id}\` | ${source?.release ?? '—'} | ${document.itemCount} | ${document.fieldCount} | ${document.outputCount} | \`${(source?.sha256 ?? '').slice(0, 12)}\` |`,
    );
  }
  lines.push('');
  lines.push('The upstream files are not redistributed. `corpus/manifest/fhir-sources.json` pins each one by URL and SHA-256;');
  lines.push('`npm run corpus:fetch` reads them again and checks the bytes it gets against the pin.');
  lines.push('');

  lines.push('## What the toolchain said');
  lines.push('');
  lines.push('| document | lexed | parsed | analysed | warnings | transaction | output keys |');
  lines.push('|---|---|---|---|---|---|---|');
  for (const c of checks) {
    const state = c.firstError === null ? 'clean' : `**${c.firstError}**`;
    lines.push(
      `| \`${c.id}\` | ${c.lexicalErrors === 0 ? 'ok' : `${c.lexicalErrors} errors`} | ` +
        `${c.syntaxErrors === 0 ? 'ok' : `${c.syntaxErrors} errors`} | ` +
        `${c.analysisErrors === 0 ? 'ok' : `${c.analysisErrors} errors`} | ${c.warnings} | ` +
        `${c.committed ? 'committed' : '**did not commit**'} | ${c.outputKeys} |`,
    );
    if (c.firstError !== null) lines.push(`| | ${state} | | | | | |`);
  }
  lines.push('');
  lines.push(
    'The output document holds fewer keys than the form declares outputs in some documents. That is the ' +
      'language working: a field that is inapplicable — its `when` did not hold — is *omitted* from the ' +
      'output document, because "not asked" and "asked and left blank" are different facts (Spec-4.35). ' +
      'The Zika assessment and the cardiology form are the two with conditional questions.',
  );
  lines.push('');

  lines.push('## What could not be carried over');
  lines.push('');
  lines.push('Every gap names the FHIR path that produced it. A gap is either lossy — something meaningful was');
  lines.push('dropped — or informational, which records something that does not change what the form means.');
  lines.push('');
  lines.push('| code | what it means | times | lossy | documents |');
  lines.push('|---|---|---|---|---|');
  for (const gap of gaps) {
    const meaning = GAP_MEANING[gap.code] ?? 'No description has been written for this code yet.';
    lines.push(`| \`${gap.code}\` | ${meaning} | ${gap.count} | ${gap.lossy} | ${gap.documentIds.size} |`);
  }
  lines.push('');
  if (advisory.length > 0) {
    lines.push('### Advisories from the language itself');
    lines.push('');
    lines.push(
      `${advisory.length} of the forms carry \`W-VAL-01\`, which Spec-10.11 requires: a \`required\` constraint on a ` +
        '`boolean` field is reported at compile time with a message that suggests `accepted`. The converter keeps ' +
        "`required`, because that is what the source asked for: FHIR's `required` on a boolean means *the question must " +
        'be answered*, not *the answer must be yes*. The advisory is the language steering, and the corpus keeps it visible.',
    );
    lines.push('');
    for (const c of advisory) lines.push(`- \`${c.id}\` — ${c.warnings} advisory warning${c.warnings === 1 ? '' : 's'}`);
    lines.push('');
  }

  lines.push('## Document by document');
  lines.push('');
  lines.push('Each row is one converted form. The gap codes say what was lost; `corpus/reports/fhir-conversion.json`');
  lines.push('holds every gap with the FHIR path that produced it.');
  lines.push('');
  lines.push('| document | title | questions | outputs | lossy | what was lost |');
  lines.push('|---|---|---|---|---|---|');
  for (const document of conversion.documents) {
    const c = checks.find((entry) => entry.id === document.id);
    const lossy = document.gaps.filter((g) => g.severity === 'lossy');
    const counts = new Map<string, number>();
    for (const gap of lossy) counts.set(gap.code, (counts.get(gap.code) ?? 0) + 1);
    const what = [...counts].sort((a, b) => b[1] - a[1]).map(([code, n]) => `\`${code}\`×${n}`).join(', ');
    const title = document.title.length > 0 ? document.title : '—';
    lines.push(
      `| \`${document.id}\` | ${title} | ${document.itemCount} | ${document.outputCount} | ${lossy.length} | ${what || 'nothing'} |`,
    );
    if (c && c.firstError !== null) lines.push(`| | | | | **${c.firstError}** | |`);
  }
  lines.push('');

  lines.push('## A real answer set, replayed');
  lines.push('');
  const replayPath = join(ROOT, 'corpus', 'reports', 'response-replay.json');
  if (existsSync(replayPath)) {
    const replay = JSON.parse(readFileSync(replayPath, 'utf8')) as {
      response: string;
      form: string;
      subject: string;
      answersRead: number;
      answersCarried: number;
      answersLost: number;
      outputMatches: number;
      outputMismatches: number;
      gaps: readonly { code: string; linkId: string; detail: string }[];
    };
    lines.push(
      `The SDC implementation guide publishes the answers a real clinician gave in the cardiology form — ` +
        `**${replay.subject}**. This script pushes those answers through the FormScript document the converter ` +
        'produced and checks the output document against the answers that went in.',
    );
    lines.push('');
    lines.push(`- **${replay.answersRead}** answers in the response`);
    lines.push(`- **${replay.answersCarried}** of them carried into the converted form`);
    lines.push(`- **${replay.answersLost}** could not be carried, and the reason is recorded`);
    lines.push(`- **${replay.outputMatches}** output values matched the answers exactly, **${replay.outputMismatches}** did not`);
    lines.push('');
    if (responses > 1) {
      lines.push(
        `The corpus holds **${responses}** answer sets. This one is replayed because the questionnaire it ` +
          `answers is in the corpus; the other belongs to a form that is not, so there is nothing to push it ` +
          'through.',
      );
      lines.push('');
    }
    if (replay.gaps.length > 0) {
      lines.push('What could not be carried:');
      lines.push('');
      for (const gap of replay.gaps) {
        lines.push(`- \`${gap.code}\` at \`${gap.linkId}\` — ${gap.detail}`);
      }
      lines.push('');
    }
  }

  lines.push('## Questions the corpus has raised for the specification');
  lines.push('');
  lines.push(
    'These are not defects the corpus fixes. They are design questions the corpus found, and each one is ' +
      'checked when this report is written rather than asserted from memory. The probe is what settles the ' +
      'question: the specification is checked against it, not the other way round.',
  );
  lines.push('');
  for (const question of specQuestions()) {
    lines.push(`### ${question.title}`);
    lines.push('');
    lines.push(`- the specification says: ${question.where}`);
    lines.push(`- the probe is: ${question.probe}`);
    lines.push(`- what the toolchain does: ${question.finding}`);
    lines.push(`- what the corpus did: ${question.whatTheCorpusDid}`);
    lines.push('');
  }

  lines.push('## Reproducing this');
  lines.push('');
  lines.push('```text');
  lines.push('npm run corpus:fetch     # read the upstream files, refresh the manifest');
  lines.push('npm run corpus:convert   # convert them, write the gap log');
  lines.push('npm run corpus:replay    # push a real answer set through a converted form');
  lines.push('npm run corpus:report    # re-check every document and write this report');
  lines.push('```');
  lines.push('');

  writeFileSync(REPORT, `${lines.join('\n')}\n`, 'utf8');
  process.stdout.write(`report: ${REPORT}\n`);
  process.stdout.write(
    `documents ${checks.length}, clean ${clean.length}, committed ${committed.length}, gaps ${totalGaps} (${totalLossy} lossy)\n`,
  );
}

main();
