import type { ErrorCategory } from '@formscript/errors';

/**
 * A profile pins the primitives and the static-analysis thresholds that a
 * runtime must apply (Spec-5.42, Spec-5.43, Spec-5.44).
 *
 * A profile is immutable once published. Behaviour that must change ships as a
 * new profile identifier.
 */
export interface Profile {
  readonly id: string;
  /** The ceiling on the static cost of one expression (§6.6). */
  readonly maxExprCost: number;
  /** The ceiling on the static cost of one document (§6.6). */
  readonly maxDocCost: number;
  /** The Unicode version whose tables the data plane uses (Spec-5.39). */
  readonly unicodeVersion: string;
  /** The CLDR version the presentation plane uses (Spec-5.39). */
  readonly cldrVersion: string;
  readonly decimal: {
    /** Significant decimal digits of the `number` type (Spec-5.28). */
    readonly significantDigits: number;
    readonly rounding: 'half_even';
    /** The inclusive range of the adjusted exponent (Spec-5.28). */
    readonly adjustedExponentMin: number;
    readonly adjustedExponentMax: number;
    /** Whether results that need a subnormal are produced (Spec-5.29). */
    readonly subnormals: boolean;
  };
  /** The order in which a document's diagnostics are reported (Spec-5.43). */
  readonly diagnosticOrder: readonly ErrorCategory[];
}

export const CORE_2026_1: Profile = {
  id: 'core-2026.1',
  maxExprCost: 100_000,
  maxDocCost: 1_000_000,
  unicodeVersion: '16.0',
  cldrVersion: '46',
  decimal: {
    significantDigits: 34,
    rounding: 'half_even',
    adjustedExponentMin: -6143,
    adjustedExponentMax: 6144,
    subnormals: false,
  },
  diagnosticOrder: ['lexical', 'syntactic', 'semantic', 'type', 'constraint'],
};

const PROFILES: ReadonlyMap<string, Profile> = new Map([[CORE_2026_1.id, CORE_2026_1]]);

export function profileById(id: string): Profile | undefined {
  return PROFILES.get(id);
}

export function supportedProfiles(): readonly Profile[] {
  return [...PROFILES.values()];
}

/**
 * Whether a document's declared version is implemented by this runtime
 * (Spec-16.2, Spec-16.4).
 *
 * A document whose MAJOR version is not implemented is rejected with
 * `E-VER-01`. So is a document whose MINOR version is newer than the
 * runtime's: ignoring an unknown feature means a form silently stops
 * enforcing a rule the author believed was active.
 */
export interface VersionCheck {
  readonly ok: boolean;
  readonly code?: 'E-VER-01';
  readonly reason?: string;
}

export function checkDocumentVersion(
  declared: string,
  runtime: { readonly major: number; readonly minor: number },
): VersionCheck {
  const parsed = parseVersion(declared);
  if (!parsed) {
    return { ok: false, code: 'E-VER-01', reason: `'${declared}' is not a MAJOR.MINOR version` };
  }
  if (parsed.major !== runtime.major) {
    return {
      ok: false,
      code: 'E-VER-01',
      reason: `the document declares major version ${parsed.major}, which this runtime does not implement`,
    };
  }
  if (parsed.minor > runtime.minor) {
    return {
      ok: false,
      code: 'E-VER-01',
      reason: `the document declares minor version ${parsed.minor}, which is newer than this runtime's ${runtime.minor}`,
    };
  }
  return { ok: true };
}

export interface SemanticVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

export function parseVersion(text: string): SemanticVersion | null {
  const match = /^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(text.trim());
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3] ?? '0');
  if (!Number.isInteger(major) || !Number.isInteger(minor) || !Number.isInteger(patch)) {
    return null;
  }
  return { major, minor, patch };
}
