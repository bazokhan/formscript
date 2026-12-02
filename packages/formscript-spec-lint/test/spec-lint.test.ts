import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lintSpec } from '../src/checks.js';
import { parseSpec, parseRevision, stripProse, stripTerminals } from '../src/parse.js';

const SPEC_PATH = fileURLToPath(
  new URL('../../../FormScript-Language-Specification.md', import.meta.url),
);

const rules = (source: string): string[] =>
  lintSpec(parseSpec(source, 'fixture')).findings.map((f) => f.rule);

const squeeze = (value: string): string => value.replace(/\s+/g, ' ').trim();

describe('stripTerminals', () => {
  it('removes a double-quoted terminal', () => {
    expect(squeeze(stripTerminals('x ::= "a" y'))).toBe('x ::= y');
  });

  it('does not swallow non-terminals across an escaped quote', () => {
    expect(squeeze(stripTerminals('s ::= "\\"" { char | escape } "\\""'))).toBe(
      's ::= { char | escape }',
    );
  });

  it('keeps the body of a terminal that contains a single quote', () => {
    expect(squeeze(stripTerminals('s ::= "it\'s" x'))).toBe('s ::= x');
  });
});

describe('stripProse', () => {
  it('removes an EBNF comment', () => {
    expect(squeeze(stripProse('a (* note *) b'))).toBe('a b');
  });

  it('removes a ? prose ? annotation', () => {
    expect(squeeze(stripProse('c ::= ? any scalar ?'))).toBe('c ::=');
  });
});

describe('lintSpec — statements', () => {
  it('reports a duplicate statement id', () => {
    const source = ['# T', '', '## 1. One', '', '**Spec-1.1** First.', '', '**Spec-1.1** Again.'].join('\n');
    expect(rules(source)).toContain('duplicate-statement');
  });

  it('reports a reference to an undefined statement', () => {
    const source = ['# T', '', '## 1. One', '', '**Spec-1.1** See Spec-1.9.'].join('\n');
    expect(rules(source)).toContain('unresolved-statement-reference');
  });

  it('reports a gap in the statement sequence', () => {
    const source = ['# T', '', '## 1. One', '', '**Spec-1.1** A.', '', '**Spec-1.3** B.'].join('\n');
    expect(rules(source)).toContain('statement-sequence');
  });

  it('accepts a statement with a parenthetical qualifier', () => {
    const source = ['# T', '', '## 1. One', '', '**Spec-1.1 (G4)** A.'].join('\n');
    expect(rules(source)).not.toContain('unresolved-statement-reference');
  });
});

describe('lintSpec — sections', () => {
  it('reports a reference to an undefined section', () => {
    const source = ['# T', '', '## 1. One', '', 'See §9.9 for details.'].join('\n');
    expect(rules(source)).toContain('unresolved-section-reference');
  });

  it('reports an undefined subsection of a chapter that exists', () => {
    const source = [
      '# T',
      '',
      '## 1. One',
      '',
      '### 1.1 Sub',
      '',
      'See §1.7 for details.',
    ].join('\n');
    expect(rules(source)).toContain('unresolved-section-reference');
  });

  it('accepts a reference to a chapter that exists', () => {
    const source = ['# T', '', '## 1. One', '', 'See §1 for details.'].join('\n');
    expect(rules(source)).not.toContain('unresolved-section-reference');
  });

  it('accepts a citation that is quoted in a code span', () => {
    const source = [
      '# T',
      '',
      '## 1. One',
      '',
      '### 1.1 Sub',
      '',
      'The old text cited `§1.7`, which does not exist.',
    ].join('\n');
    expect(rules(source)).not.toContain('unresolved-section-reference');
  });

  it('reports subsections that do not ascend', () => {
    const source = [
      '# T',
      '',
      '## 1. One',
      '',
      '### 1.2 Second',
      '',
      '### 1.1 First',
    ].join('\n');
    expect(rules(source)).toContain('section-order');
  });
});

describe('lintSpec — error codes', () => {
  it('reports a code that is referenced but never defined', () => {
    const source = ['# T', '', '## 1. One', '', 'The runtime MUST report `E-NOPE-01`.'].join('\n');
    expect(rules(source)).toContain('unresolved-error-code');
  });

  it('reports a code defined twice', () => {
    const source = [
      '# T',
      '',
      '## 1. One',
      '',
      '| Code | Message | Notes |',
      '|---|---|---|',
      '| `E-A-01` | one | |',
      '| `E-A-01` | two | |',
    ].join('\n');
    expect(rules(source)).toContain('duplicate-error-code');
  });

  it('does not treat a wildcard code as unresolved', () => {
    const source = ['# T', '', '## 1. One', '', 'The runtime MUST report `E-A-*`.'].join('\n');
    expect(rules(source)).not.toContain('unresolved-error-code');
  });
});

describe('lintSpec — grammar', () => {
  const grammarSource = (block: string): string =>
    ['# T', '', '## 1. One', '', '```ebnf', block, '```'].join('\n');

  it('reports a production unreachable from document', () => {
    const source = grammarSource('document ::= form_def\nform_def ::= "form"\norphan ::= "x"');
    expect(rules(source)).toContain('grammar-unreachable-production');
  });

  it('accepts a production reachable from document', () => {
    const source = grammarSource('document ::= form_def\nform_def ::= "form" identifier');
    expect(rules(source)).not.toContain('grammar-unreachable-production');
  });

  it('reports a reference to an undefined non-terminal', () => {
    const source = grammarSource('document ::= missing_thing');
    expect(rules(source)).toContain('grammar-unknown-nonterminal');
  });

  it('does not treat a terminal as a non-terminal', () => {
    const source = grammarSource('document ::= "form"');
    expect(rules(source)).not.toContain('grammar-unknown-nonterminal');
  });
});

describe('the shipped specification', () => {
  const source = readFileSync(SPEC_PATH, 'utf8');
  const report = lintSpec(parseSpec(source, SPEC_PATH));

  it('is internally consistent', () => {
    const errors = report.findings.filter((f) => f.severity === 'error');
    expect(errors.map((e) => `${e.rule} @${e.line}: ${e.message}`)).toEqual([]);
  });

  it('has no statement-sequence warnings', () => {
    const warnings = report.findings.filter((f) => f.severity === 'warning');
    expect(warnings.map((w) => `${w.rule} @${w.line}: ${w.message}`)).toEqual([]);
  });

  it('declares itself as version 1.0', () => {
    expect(report.version).toContain('1.0');
  });

  it('closes with the revision it is at', () => {
    const model = parseSpec(source, SPEC_PATH);
    expect(model.revision).toBeGreaterThan(0);
    expect(source).toContain(`*End of specification. FormScript 1.1.0, revision r${model.revision}.*`);
  });

  it('parses every statement in the document', () => {
    const model = parseSpec(source, SPEC_PATH);
    expect(model.statements.length).toBeGreaterThan(300);
    expect(model.sections.length).toBeGreaterThan(60);
  });

  it('defines every referenced error code', () => {
    const model = parseSpec(source, SPEC_PATH);
    const defined = new Set(model.errorCodes.map((c) => c.code));
    const referenced = new Set<string>();
    for (const match of source.matchAll(/\b([EW])-([A-Z]+)-(\d{2})\b/g)) {
      referenced.add(`${match[1]}-${match[2]}-${match[3]}`);
    }
    const missing = [...referenced].filter((code) => !defined.has(code));
    expect(missing).toEqual([]);
  });
});

describe('lintSpec — the closing line', () => {
  const document = (revision: number, closing: string): string =>
    [
      '# T',
      '',
      '**Version 1.0.0** · Normative',
      '',
      '## Revision history',
      '',
      `### r${revision} — 2026-10-27`,
      '',
      'A change.',
      '',
      '---',
      '',
      closing,
    ].join('\n');

  it('reports a closing line that names another revision', () => {
    const source = document(26, '*End of specification. FormScript 1.0.0, revision r24.*');
    expect(rules(source)).toContain('closing-line-revision-mismatch');
  });

  it('reports a closing line that names another version', () => {
    const source = document(26, '*End of specification. FormScript 0.9.0, revision r26.*');
    expect(rules(source)).toContain('closing-line-version-mismatch');
  });

  it('reports a document with no closing line', () => {
    expect(rules(document(26, 'The end.'))).toContain('closing-line-missing');
  });

  it('reports a closing line that names no revision', () => {
    const source = document(26, '*End of specification. FormScript 1.0.0.*');
    expect(rules(source)).toContain('closing-line-malformed');
  });

  it('accepts a closing line that names the revision the document is at', () => {
    const source = document(26, '*End of specification. FormScript 1.0.0, revision r26.*');
    const found = rules(source);
    expect(found).not.toContain('closing-line-revision-mismatch');
    expect(found).not.toContain('closing-line-version-mismatch');
  });

  it('reads the revision from the revision history', () => {
    expect(parseRevision(document(26, ''))).toBe(26);
  });
});
