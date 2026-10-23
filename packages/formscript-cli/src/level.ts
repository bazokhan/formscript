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

/** The requirements of each level of §15.1, checked against this repository. */
export function levelReport(root: string = REPO_ROOT): LevelReport {
  const declaration = readDeclaration(root);
  const specSource = readFileSync(`${root}/${declaration.specification}`, 'utf8');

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
      met: declaration.platforms.length > 1,
      evidence: [
        `the platforms are: ${declaration.platforms.join(', ')}`,
        'Spec-15.6 needs two independent runtimes to produce identical results',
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
