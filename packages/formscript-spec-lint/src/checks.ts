import type { SpecModel } from './parse.js';
import { stripProse, stripTerminals } from './parse.js';

export type FindingSeverity = 'error' | 'warning' | 'info';

export interface Finding {
  rule: string;
  severity: FindingSeverity;
  message: string;
  line: number;
  detail?: string;
}

export interface LintReport {
  sourcePath: string;
  version: string;
  findings: Finding[];
  errorCount: number;
  warningCount: number;
  infoCount: number;
}

const STATEMENT_REF_RE = /\bSpec-(\d+)\.(\d+[a-z]?)\b/g;
const SECTION_REF_RE = /§§?(\d+)(?:\.(\d+))?/g;
const ERROR_CODE_RE = /\b([EW])-([A-Z]+)-(\d{2}|\*)\b/g;

function uniq<T>(items: T[]): T[] {
  return [...new Set(items)];
}

function checkDuplicateStatements(model: SpecModel): Finding[] {
  const seen = new Map<string, number>();
  const findings: Finding[] = [];

  for (const statement of model.statements) {
    const previous = seen.get(statement.id);
    if (previous !== undefined) {
      findings.push({
        rule: 'duplicate-statement',
        severity: 'error',
        message: `Statement ${statement.id} is defined more than once`,
        line: statement.line,
        detail: `first defined at line ${previous}`,
      });
    } else {
      seen.set(statement.id, statement.line);
    }
  }

  return findings;
}

function checkUnresolvedStatementReferences(model: SpecModel): Finding[] {
  const defined = new Set(model.statements.map((s) => s.id));
  const findings: Finding[] = [];
  const reported = new Set<string>();
  const lines = model.raw.split(/\r?\n/);

  lines.forEach((line, index) => {
    for (const match of line.matchAll(STATEMENT_REF_RE)) {
      const id = `Spec-${match[1]}.${match[2]}`;
      if (defined.has(id)) continue;
      if (reported.has(id)) continue;
      reported.add(id);
      findings.push({
        rule: 'unresolved-statement-reference',
        severity: 'error',
        message: `Reference to undefined statement ${id}`,
        line: index + 1,
      });
    }
  });

  return findings;
}

/**
 * Statements are numbered `Spec-<chapter>.<seq>` with `seq` independent of sections
 * (§1.6). The sequence must therefore be dense and ascending in order of appearance.
 */
function checkStatementSequence(model: SpecModel): Finding[] {
  const findings: Finding[] = [];
  const byChapter = new Map<number, typeof model.statements>();

  for (const statement of model.statements) {
    const group = byChapter.get(statement.chapter) ?? [];
    group.push(statement);
    byChapter.set(statement.chapter, group);
  }

  for (const [chapter, statements] of byChapter) {
    let expected = 1;
    for (const statement of statements) {
      if (statement.seq !== expected) {
        findings.push({
          rule: 'statement-sequence',
          severity: 'warning',
          message: `Chapter ${chapter}: expected Spec-${chapter}.${expected} but found ${statement.id}`,
          line: statement.line,
          detail: 'Statement sequence numbers must be dense and ascending in order of appearance',
        });
        expected = statement.seq;
      }
      expected += 1;
    }
  }

  return findings;
}

function checkUnresolvedSectionReferences(model: SpecModel): Finding[] {
  const known = new Set(model.sections.map((s) => s.id));
  const findings: Finding[] = [];
  const reported = new Set<string>();
  const lines = model.raw.split(/\r?\n/);

  lines.forEach((line, index) => {
    // A citation inside a code span is a quotation, not a live reference: the
    // revision history has to be able to name the citation it corrected.
    for (const match of line.replace(/`[^`]*`/g, '').matchAll(SECTION_REF_RE)) {
      const chapter = match[1] ?? '';
      const sub = match[2];
      const id = sub ? `${chapter}.${sub}` : chapter;
      if (known.has(id)) continue;
      if (reported.has(id)) continue;
      reported.add(id);
      findings.push({
        rule: 'unresolved-section-reference',
        severity: 'error',
        message: `Reference to undefined section §${id}`,
        line: index + 1,
        detail: sub
          ? `Chapter ${chapter} exists but has no subsection ${sub}`
          : `There is no chapter ${chapter}`,
      });
    }
  });

  return findings;
}

function checkSectionOrder(model: SpecModel): Finding[] {
  const findings: Finding[] = [];
  const byChapter = new Map<number, typeof model.sections>();

  for (const section of model.sections) {
    if (section.level !== 3) continue;
    const group = byChapter.get(section.chapter) ?? [];
    group.push(section);
    byChapter.set(section.chapter, group);
  }

  for (const [chapter, sections] of byChapter) {
    let previous = 0;
    for (const section of sections) {
      if (section.sub === null) continue;
      if (section.sub < previous) {
        findings.push({
          rule: 'section-order',
          severity: 'warning',
          message: `Chapter ${chapter}: section ${section.id} appears after ${previous}`,
          line: section.line,
          detail: 'Subsection headings must ascend within their chapter',
        });
      }
      previous = section.sub;
    }
  }

  return findings;
}

function checkErrorCodes(model: SpecModel): Finding[] {
  const findings: Finding[] = [];
  const defined = new Map<string, number>();
  const lines = model.raw.split(/\r?\n/);

  for (const code of model.errorCodes) {
    const previous = defined.get(code.code);
    if (previous !== undefined) {
      findings.push({
        rule: 'duplicate-error-code',
        severity: 'error',
        message: `Error code ${code.code} is defined more than once`,
        line: code.line,
        detail: `first defined at line ${previous}`,
      });
    } else {
      defined.set(code.code, code.line);
    }
  }

  const referenced = new Map<string, number>();
  lines.forEach((line, index) => {
    for (const match of line.matchAll(ERROR_CODE_RE)) {
      const code = `${match[1]}-${match[2]}-${match[3]}`;
      if (code.endsWith('-*')) continue;
      if (defined.has(code)) continue;
      if (referenced.has(code)) continue;
      referenced.set(code, index + 1);
    }
  });

  for (const [code, line] of referenced) {
    findings.push({
      rule: 'unresolved-error-code',
      severity: 'error',
      message: `Error code ${code} is referenced but not defined in the §14 catalogue`,
      line,
    });
  }

  const definitionLines = new Set(model.errorCodes.map((c) => c.line));
  const usage = new Map<string, number>();
  lines.forEach((line, index) => {
    if (definitionLines.has(index + 1)) return;
    for (const match of line.matchAll(ERROR_CODE_RE)) {
      const code = `${match[1]}-${match[2]}-${match[3]}`;
      usage.set(code, (usage.get(code) ?? 0) + 1);
    }
  });

  for (const code of model.errorCodes) {
    if (!usage.has(code.code)) {
      findings.push({
        rule: 'unused-error-code',
        severity: 'info',
        message: `Error code ${code.code} is defined but never cited in the prose`,
        line: code.line,
        detail: 'The catalogue is normative in itself; an uncited code is not a defect',
      });
    }
  }

  return findings;
}

function checkKeywordLists(model: SpecModel): Finding[] {
  const findings: Finding[] = [];
  const summary = model.keywordLists.find((k) => k.sectionId === '3.5');
  const appendix = model.keywordLists.find((k) => k.sectionId === '20');

  if (!summary || !appendix) {
    findings.push({
      rule: 'keyword-list-missing',
      severity: 'error',
      message: 'Could not locate both the §3.5 summary lists and the §20 normative lists',
      line: 1,
    });
    return findings;
  }

  const hardSummary = new Set(summary.hard);
  const hardAppendix = new Set(appendix.hard);
  for (const word of uniq([...hardSummary].filter((w) => !hardAppendix.has(w)))) {
    findings.push({
      rule: 'keyword-list-mismatch',
      severity: 'error',
      message: `Hard keyword "${word}" appears in §3.5 but not in §20`,
      line: 310,
    });
  }
  for (const word of uniq([...hardAppendix].filter((w) => !hardSummary.has(w)))) {
    findings.push({
      rule: 'keyword-list-mismatch',
      severity: 'error',
      message: `Hard keyword "${word}" appears in §20 but not in §3.5`,
      line: 3962,
    });
  }

  const softSummary = new Set(summary.soft);
  const softAppendix = new Set(appendix.soft);
  for (const word of uniq([...softSummary].filter((w) => !softAppendix.has(w)))) {
    findings.push({
      rule: 'keyword-list-mismatch',
      severity: 'error',
      message: `Soft keyword "${word}" appears in §3.5 but not in §20`,
      line: 310,
    });
  }
  for (const word of uniq([...softAppendix].filter((w) => !softSummary.has(w)))) {
    findings.push({
      rule: 'keyword-list-mismatch',
      severity: 'error',
      message: `Soft keyword "${word}" appears in §20 but not in §3.5`,
      line: 3962,
    });
  }

  const resolvable = new Set(model.resolutionTableKeywords);

  // Keywords whose position is fixed by another section need no §4.14 row:
  // block kinds are recognised as `kind name { }` (Spec-4.8), and the type names
  // are the terminals of `type_ref` (§4.4).
  const blockKinds = new Set(['field', 'group', 'repeat', 'section', 'choice', 'state', 'page']);
  const typeNames = new Set([
    'any', 'string', 'number', 'integer', 'boolean', 'date', 'datetime',
    'duration', 'enum', 'file', 'signature', 'location', 'geo', 'object', 'array',
  ]);

  for (const word of softAppendix) {
    if (resolvable.has(word)) continue;
    if (blockKinds.has(word) || typeNames.has(word)) continue;
    findings.push({
      rule: 'soft-keyword-unresolved',
      severity: 'error',
      message: `Soft keyword "${word}" has no row in the §4.14 keyword-resolution table`,
      line: 3962,
    });
  }

  return findings;
}

/** §4's completeness requirement: every block form must be reachable from `statement`. */
function checkGrammarReachability(model: SpecModel): Finding[] {
  const findings: Finding[] = [];
  const productionNames = new Set(model.productions.map((p) => p.name));
  const byName = new Map(model.productions.map((p) => [p.name, p]));

  const references = (production: (typeof model.productions)[number]): string[] => {
    const cleaned = stripTerminals(stripProse(production.text));
    const identifiers = cleaned.match(/[a-z][a-zA-Z0-9_]*/g) ?? [];
    return identifiers.filter((id) => id !== production.name);
  };

  const root = byName.get('document');
  if (!root) {
    findings.push({
      rule: 'grammar-no-root',
      severity: 'error',
      message: 'No `document` production found; §4.1 is missing or malformed',
      line: 1,
    });
    return findings;
  }

  const reachable = new Set<string>();
  const queue: string[] = ['document'];
  while (queue.length > 0) {
    const name = queue.shift();
    if (name === undefined || reachable.has(name)) continue;
    reachable.add(name);
    const production = byName.get(name);
    if (!production) continue;
    for (const reference of references(production)) {
      if (productionNames.has(reference) && !reachable.has(reference)) queue.push(reference);
    }
  }

  for (const production of model.productions) {
    if (reachable.has(production.name)) continue;
    findings.push({
      rule: 'grammar-unreachable-production',
      severity: 'error',
      message: `Production "${production.name}" is not reachable from "document"`,
      line: production.line,
    });
  }

  for (const production of model.productions) {
    for (const reference of references(production)) {
      if (productionNames.has(reference)) continue;
      if (/^(?:MUST|SHALL|MAY)$/.test(reference)) continue;
      findings.push({
        rule: 'grammar-unknown-nonterminal',
        severity: 'warning',
        message: `Production "${production.name}" references undefined non-terminal "${reference}"`,
        line: production.line,
      });
    }
  }

  return findings;
}

/**
 * The closing line names the revision the document is at.
 *
 * The line is the one thing in the file that states, to a reader who opens it,
 * which revision they are holding. It drifted twice — it named r7 while the
 * text was at r18, and r24 while the text was at r26 — because nothing checked
 * it. The revision history is the authority, so the line is compared with it.
 */
function checkClosingLine(model: SpecModel): Finding[] {
  const findings: Finding[] = [];
  const lines = model.raw.split('\n');
  let closing = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (/^\*End of specification\./.test(lines[index] ?? '')) closing = index;
  }

  if (closing < 0) {
    findings.push({
      rule: 'closing-line-missing',
      severity: 'error',
      message: 'The document has no closing line naming its version and revision',
      line: model.lineCount,
    });
    return findings;
  }

  const text = lines[closing] ?? '';
  const named = /^\*End of specification\.\s+FormScript\s+(\S+?),?\s+revision\s+r(\d+)\.\*\s*$/.exec(
    text.trim(),
  );
  if (named === null) {
    findings.push({
      rule: 'closing-line-malformed',
      severity: 'error',
      message: 'The closing line does not name a version and a revision',
      line: closing + 1,
      detail: text.trim(),
    });
    return findings;
  }

  const namedRevision = Number.parseInt(named[2] ?? '', 10);
  if (namedRevision !== model.revision) {
    findings.push({
      rule: 'closing-line-revision-mismatch',
      severity: 'error',
      message: `The closing line names revision r${namedRevision}, and the document is at r${model.revision}`,
      line: closing + 1,
      detail: 'the revision history is the authority; the closing line is a statement about it',
    });
  }

  const namedVersion = (named[1] ?? '').replace(/,$/, '');
  if (model.version !== 'unknown' && namedVersion !== model.version) {
    findings.push({
      rule: 'closing-line-version-mismatch',
      severity: 'error',
      message: `The closing line names version ${namedVersion}, and the document declares ${model.version}`,
      line: closing + 1,
    });
  }

  return findings;
}

export function lintSpec(model: SpecModel): LintReport {
  const findings = [
    ...checkDuplicateStatements(model),
    ...checkUnresolvedStatementReferences(model),
    ...checkStatementSequence(model),
    ...checkUnresolvedSectionReferences(model),
    ...checkSectionOrder(model),
    ...checkErrorCodes(model),
    ...checkKeywordLists(model),
    ...checkGrammarReachability(model),
    ...checkClosingLine(model),
  ].sort((a, b) => a.line - b.line);

  return {
    sourcePath: model.sourcePath,
    version: model.version,
    findings,
    errorCount: findings.filter((f) => f.severity === 'error').length,
    warningCount: findings.filter((f) => f.severity === 'warning').length,
    infoCount: findings.filter((f) => f.severity === 'info').length,
  };
}
