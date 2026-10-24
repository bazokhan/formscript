import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { analyze } from '@formscript/analyzer';
import { Engine } from '@formscript/engine';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { describe, expect, it } from 'vitest';

import { isRe2Compatible, toIdentifier } from '../rules.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const FORMS_DIR = join(ROOT, 'corpus', 'forms', 'fhir');
const CONVERSION = join(ROOT, 'corpus', 'reports', 'fhir-conversion.json');

interface Gap {
  readonly code: string;
  readonly severity: string;
  readonly where: string;
  readonly detail: string;
}

interface ConvertedDocument {
  readonly id: string;
  readonly gaps: readonly Gap[];
}

const documents = readdirSync(FORMS_DIR)
  .filter((name) => name.endsWith('.forms'))
  .map((name) => join(FORMS_DIR, name));

describe('the identifier rules', () => {
  it('keeps a plain linkId as it is', () => {
    expect(toIdentifier('patient_name')).toBe('patient_name');
  });

  it('replaces a character an identifier may not hold', () => {
    expect(toIdentifier('1.1')).toBe('f_1_1');
    expect(toIdentifier('Practitioner.gender')).toBe('Practitioner_gender');
    expect(toIdentifier('a-b')).toBe('a_b');
  });

  it('never starts an identifier with a digit or two underscores', () => {
    expect(toIdentifier('2020')).toBe('f_2020');
    expect(toIdentifier('__private')).toBe('f__private');
  });

  it('never names a declaration with a hard keyword', () => {
    for (const keyword of ['and', 'or', 'not', 'is', 'in', 'of', 'as', 'self', 'this', 'match', 'null', 'true', 'false', 'any', 'if', 'else', 'between', 'warn', 'inapplicable']) {
      expect(toIdentifier(keyword)).not.toBe(keyword);
    }
  });

  it('keeps a soft keyword usable as a declaration name', () => {
    for (const keyword of ['group', 'field', 'text', 'type', 'value', 'when', 'output', 'form', 'choice', 'repeat', 'section']) {
      expect(toIdentifier(keyword)).toBe(keyword);
    }
  });
});

describe('the regular-expression rule', () => {
  it('accepts a pattern RE2 can match', () => {
    expect(isRe2Compatible('^(\\+\\d{1,2}\\s?)?\\(?\\d{3}\\)?[\\s.-]?\\d{3}[\\s.-]?\\d{4}$')).toBe(true);
  });

  it('refuses a pattern that needs a lookahead', () => {
    expect(isRe2Compatible('^(?!.*[DFIOQU])[A-VXY][0-9][A-Z] ?[0-9][A-Z][0-9]$')).toBe(false);
  });

  it('refuses a pattern that needs a backreference', () => {
    expect(isRe2Compatible('^(a)\\1$')).toBe(false);
  });

  it('refuses a pattern that spells a hex escape the way ECMA does', () => {
    expect(isRe2Compatible('[\\x01-\\x08]')).toBe(false);
  });
});

describe('the converted corpus', () => {
  it('has documents to check', () => {
    expect(documents.length).toBeGreaterThan(0);
  });

  it.each(documents)('%s analyses without an error', (path) => {
    const source = readFileSync(path, 'utf8');
    const lexed = tokenize(source, { file: path });
    expect(lexed.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);

    const parsed = parse(lexed.tokens, { file: path });
    expect(parsed.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
    expect(parsed.document).not.toBeNull();

    const analysis = analyze(parsed.document!, { file: path });
    expect(analysis.errors.map((d) => `${d.code} ${d.message}`)).toEqual([]);
    // The one advisory the corpus deliberately provokes: Spec-10.11 requires a
    // `required` constraint on a boolean to be reported, and the source asks
    // for a mandatory yes/no in a handful of forms.
    const unexpected = analysis.warnings.filter((d) => d.code !== 'W-VAL-01');
    expect(unexpected.map((d) => `${d.code} ${d.message}`)).toEqual([]);
  });

  it.each(documents)('%s evaluates and produces an output document', (path) => {
    const source = readFileSync(path, 'utf8');
    const parsed = parse(tokenize(source, { file: path }).tokens, { file: path });
    expect(parsed.document).not.toBeNull();

    const engine = new Engine(parsed.document!, { now: () => new Date(0) });
    const result = engine.applyInput([]);
    expect(result.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
    expect(result.committed).toBe(true);
    expect(result.output).not.toBeNull();
  });
});

describe('the gap log', () => {
  const conversion = JSON.parse(readFileSync(CONVERSION, 'utf8')) as {
    documents: readonly ConvertedDocument[];
    rejected?: readonly { id: string; code: string; detail: string }[];
  };

  it('records a gap for every document that lost something', () => {
    for (const document of conversion.documents) {
      for (const gap of document.gaps) {
        expect(gap.code).toMatch(/^GAP-[A-Z-]+$/);
        expect(gap.where).toMatch(/^item(\[\d+\])+(\.item)?/);
        expect(gap.detail.length).toBeGreaterThan(10);
        expect(['lossy', 'informational']).toContain(gap.severity);
      }
    }
  });

  it('names every gap code in the report', () => {
    const report = readFileSync(join(ROOT, 'corpus', 'reports', 'corpus-report.md'), 'utf8');
    const codes = new Set(conversion.documents.flatMap((d) => d.gaps.map((g) => g.code)));
    for (const code of codes) {
      expect(report).toContain(`\`${code}\``);
    }
  });

  it('gives every gap code a description, not a placeholder', () => {
    const report = readFileSync(join(ROOT, 'corpus', 'reports', 'corpus-report.md'), 'utf8');
    expect(report).not.toContain('No description has been written for this code yet.');
  });

  it('covers every converted document with a report entry', () => {
    const report = readFileSync(join(ROOT, 'corpus', 'reports', 'corpus-report.md'), 'utf8');
    for (const document of conversion.documents) {
      expect(report).toContain(`\`${document.id}\``);
    }
  });

  it('lists every rejected source with its code', () => {
    const report = readFileSync(join(ROOT, 'corpus', 'reports', 'corpus-report.md'), 'utf8');
    for (const rejection of conversion.rejected ?? []) {
      expect(report).toContain(`\`${rejection.id}\``);
      expect(report).toContain(`\`${rejection.code}\``);
    }
  });
});

describe('the replayed answer set', () => {
  const path = join(ROOT, 'corpus', 'reports', 'response-replay.json');

  it('exists', () => {
    expect(existsSync(path)).toBe(true);
  });

  it('carries the answers and matches every output value', () => {
    const replay = JSON.parse(readFileSync(path, 'utf8')) as {
      answersRead: number;
      answersCarried: number;
      carriedQuestions: number;
      outputMatches: number;
      outputMismatches: number;
      mismatches: readonly unknown[];
    };
    expect(replay.answersRead).toBeGreaterThan(0);
    expect(replay.answersCarried).toBeGreaterThan(0);
    expect(replay.answersCarried).toBeLessThanOrEqual(replay.answersRead);
    expect(replay.outputMismatches).toBe(0);
    expect(replay.mismatches).toEqual([]);
    expect(replay.outputMatches).toBe(replay.carriedQuestions);
  });

  it('names every answer it could not carry', () => {
    const replay = JSON.parse(readFileSync(path, 'utf8')) as {
      answersRead: number;
      answersCarried: number;
      answersLost: number;
      gaps: readonly { code: string; linkId: string }[];
    };
    expect(replay.answersLost).toBe(replay.answersRead - replay.answersCarried);
    expect(replay.gaps.length).toBe(replay.answersLost);
    for (const gap of replay.gaps) {
      expect(gap.code).toMatch(/^REPLAY-[A-Z-]+$/);
      expect(gap.linkId.length).toBeGreaterThan(0);
    }
  });
});

describe('the manifest', () => {
  it('pins every source by the hash of its bytes', () => {
    const manifest = JSON.parse(
      readFileSync(join(ROOT, 'corpus', 'manifest', 'fhir-sources.json'), 'utf8'),
    ) as { sources: readonly { id: string; sha256: string; bytes: number; url: string }[] };

    expect(manifest.sources.length).toBeGreaterThan(0);
    for (const source of manifest.sources) {
      expect(source.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(source.bytes).toBeGreaterThan(0);
      expect(source.url).toMatch(/^https:\/\//);
    }
  });

  it('keeps the upstream files out of the repository', () => {
    const ignore = readFileSync(join(ROOT, '.gitignore'), 'utf8');
    expect(ignore).toMatch(/^corpus\/cache/m);
  });
});
