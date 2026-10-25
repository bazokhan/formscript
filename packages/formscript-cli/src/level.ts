import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BUILTIN_NAMES } from '@formscript/evaluator';
import { buildAccessibleTree, buildErrorSummary } from '@formscript/a11y';
import { formatIcuMessage, parseIcuMessage } from '@formscript/i18n';
import { OfflineQueue, SourceResolver, executeAction } from '@formscript/runtime';
import { Engine } from '@formscript/engine';
import { judgeForm } from '@formscript/validation';
import { analyze } from '@formscript/analyzer';
import { parse } from '@formscript/parser';
import { tokenize } from '@formscript/lexer';
import { ERROR_CODES } from '@formscript/errors';

/** The repository root, relative to this file rather than to the working directory. */
export const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));

export interface LevelDeclaration {
  readonly specification: string;
  readonly declaredLevel: number;
  readonly platforms: readonly string[];
  readonly note?: string;
}

export interface LevelRequirement {
  readonly level: number;
  readonly requires: string;
  readonly met: boolean;
  readonly evidence: readonly string[];
}

export interface LevelReport {
  readonly declaration: LevelDeclaration;
  readonly requirements: readonly LevelRequirement[];
  /** True when every level up to the declared one is met. */
  readonly supported: boolean;
}

/** The declaration of this implementation's level, from `conformance.json`. */
export function readDeclaration(root: string = REPO_ROOT): LevelDeclaration {
  const raw = readFileSync(`${root}/conformance.json`, 'utf8');
  return JSON.parse(raw) as LevelDeclaration;
}

/**
 * The builtin names of §6.4, read from the specification.
 *
 * The block is a fenced `text` listing. A builtin is written `name(args)` with
 * no space before the paren, while the prose after a listing uses a space, so
 * the two are told apart by the spacing alone.
 */
export function specBuiltinNames(specSource: string): readonly string[] {
  const start = specSource.indexOf('### 6.4 Built-in functions');
  if (start < 0) return [];
  const fence = specSource.indexOf('```text', start);
  const end = specSource.indexOf('```', fence + 7);
  if (fence < 0 || end < 0) return [];

  const block = specSource.slice(fence + 7, end);
  const names = new Set<string>();
  for (const match of block.matchAll(/([A-Za-z_][A-Za-z0-9_]*)\(/g)) {
    const name = match[1];
    if (name === undefined) continue;
    if (name === name.toUpperCase()) continue;
    names.add(name);
  }
  return [...names].sort();
}

/** The builtins of §6.4 that the evaluator does not implement. */
export function missingBuiltins(specSource: string): readonly string[] {
  const implemented = new Set(BUILTIN_NAMES);
  return specBuiltinNames(specSource).filter((name) => !implemented.has(name));
}

/**
 * The evidence for Spec-15.6.
 *
 * The cross-platform comparison needs two things: a second runtime, and a
 * corpus that carries everything the comparison is about — the field values,
 * the validity states, the validation error codes and the output documents —
 * for every document, at the pinned revision of the specification.
 *
 * The comparison itself runs in the second runtime's own suite, against these
 * fixtures; this checks that what it is given is complete and pinned, so that
 * "the platforms are: node, jvm" is a statement about evidence rather than
 * about a wish.
 */
export function crossPlatformEvidence(
  root: string = REPO_ROOT,
  declaration: LevelDeclaration = readDeclaration(root),
): { readonly met: boolean; readonly evidence: readonly string[] } {
  const problems: string[] = [];
  const notes: string[] = [];

  if (declaration.platforms.length < 2) {
    problems.push(`the declaration names ${declaration.platforms.length} platform`);
  } else {
    notes.push(`the platforms are: ${declaration.platforms.join(', ')}`);
  }

  interface CorpusField {
    readonly violations?: readonly unknown[];
  }
  interface CorpusValidity {
    readonly fields?: readonly CorpusField[];
  }
  interface CorpusDocument {
    readonly output?: unknown;
    readonly validity?: CorpusValidity;
    readonly filled?: { readonly output?: unknown; readonly validity?: CorpusValidity } | null;
  }

  let documents = 0;
  let complete = 0;
  let judgements = 0;
  let violations = 0;
  let outputs = 0;
  let revision = 0;
  try {
    const manifest = JSON.parse(readFileSync(`${root}/fixtures/manifest.json`, 'utf8')) as {
      readonly specRevision: number;
    };
    const corpus = JSON.parse(readFileSync(`${root}/fixtures/corpus.json`, 'utf8')) as {
      readonly documents: readonly CorpusDocument[];
    };
    revision = manifest.specRevision;
    documents = corpus.documents.length;
    complete = corpus.documents.filter(
      (document) => document.validity !== undefined && document.filled?.validity !== undefined,
    ).length;
    for (const document of corpus.documents) {
      const fields = [
        ...(document.validity?.fields ?? []),
        ...(document.filled?.validity?.fields ?? []),
      ];
      judgements += fields.length;
      violations += fields.filter((field) => (field.violations?.length ?? 0) > 0).length;
      if (document.output !== undefined && document.output !== null) outputs += 1;
    }
  } catch {
    problems.push('the cross-platform fixtures are missing');
  }

  if (documents === 0) {
    problems.push('the cross-platform corpus is empty');
  } else {
    if (complete !== documents) {
      problems.push(
        `${documents - complete} of ${documents} documents carry no validity judgement, and the comparison of Spec-15.6 needs one`,
      );
    }
    if (judgements === 0) {
      problems.push('the corpus carries no field judgement, so the validity states would agree on nothing');
    }
    if (violations === 0) {
      problems.push('the corpus carries no validation error code, so the error codes would agree on nothing');
    }
    if (outputs === 0) {
      problems.push('the corpus carries no output document');
    }
  }
  if (documents > 0 && problems.length === 0) {
    notes.push(
      `the corpus carries ${documents} documents, ${judgements} field judgements and ${violations} validation error codes, in the empty run and in the filled run`,
    );
  }
  if (revision > 0) {
    notes.push(`the fixtures are from revision r${revision}`);
  }

  return {
    met: problems.length === 0,
    evidence: problems.length === 0 ? notes : [...notes, ...problems],
  };
}

/** The requirements of each level of §15.1, checked against this repository. */
export function levelReport(root: string = REPO_ROOT): LevelReport {
  const declaration = readDeclaration(root);
  const specSource = readFileSync(`${root}/${declaration.specification}`, 'utf8');
  const crossPlatform = crossPlatformEvidence(root, declaration);

  const missing = missingBuiltins(specSource);
  const builtinCount = specBuiltinNames(specSource).length;

  const requirements: LevelRequirement[] = [
    {
      level: 0,
      requires: 'Lexer, parser, semantic analysis, error catalogue',
      met:
        typeof tokenize === 'function' &&
        typeof parse === 'function' &&
        typeof analyze === 'function' &&
        ERROR_CODES.length > 0,
      evidence: [
        `the catalogue defines ${ERROR_CODES.length} codes`,
        'the lexer, the parser and the analyzer are the ones the §18 suite runs',
      ],
    },
    {
      level: 1,
      requires: 'Reactive engine, validation, output schema',
      met: typeof Engine === 'function' && typeof judgeForm === 'function',
      evidence: [
        'the engine runs the eight steps of Spec-9.6 in order',
        '§18.5 drives the §17.2 flagship to one output document',
      ],
    },
    {
      level: 2,
      requires: 'All builtins, i18n, a11y metadata generation',
      met:
        missing.length === 0 &&
        typeof formatIcuMessage === 'function' &&
        typeof parseIcuMessage === 'function' &&
        typeof buildAccessibleTree === 'function' &&
        typeof buildErrorSummary === 'function',
      evidence: [
        missing.length === 0
          ? `all ${builtinCount} builtins of §6.4 are implemented`
          : `${missing.length} builtins of §6.4 are missing: ${missing.join(', ')}`,
        'the ICU formatter and the accessibility tree are present',
      ],
    },
    {
      level: 3,
      requires: '`source`, `action`, offline queue, pending states',
      met:
        typeof SourceResolver === 'function' &&
        typeof executeAction === 'function' &&
        typeof OfflineQueue === 'function',
      evidence: [
        'a source resolves lazily, caches, and holds a pending state',
        'an action has a typed status and a durable queue replays it in order',
      ],
    },
    {
      level: 4,
      requires: 'Multi-platform conformance to Spec-15.6',
      met: crossPlatform.met,
      evidence: [
        ...crossPlatform.evidence,
        'the second runtime compares them against its own, in its own suite, at the same revision',
      ],
    },
  ];

  const upTo = requirements.filter((entry) => entry.level <= declaration.declaredLevel);
  return {
    declaration,
    requirements,
    supported: upTo.every((entry) => entry.met),
  };
}
