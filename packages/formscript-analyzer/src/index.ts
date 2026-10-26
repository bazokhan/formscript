import type { Document } from '@formscript/ast';
import { ERROR_CATALOGUE, type Diagnostic, type ErrorCategory } from '@formscript/errors';
import type { Declaration } from '@formscript/scope';
import { Analyzer, type AnalysisOptions } from './checks.js';

export type { AnalysisOptions };
export { Analyzer };
export { BUILTINS, builtinSignature } from './builtins.js';
export type { BuiltinSignature, ParamSpec } from './builtins.js';
export {
  ALL_PROPERTY_NAMES,
  isPropertyKnown,
  propertiesFor,
  requiredPropertiesFor,
} from './properties.js';
export type { EntityKind, PropertyDefinition } from './properties.js';
export { inferType, compatible } from './types.js';
export type { TypeContext } from './types.js';
export { documentReadPaths, findCycle, readPaths, referencePath, resolvePath } from './graph.js';
export type { Graph } from './graph.js';

/**
 * The diagnostic stages, in the order of the catalogue's sections (§14).
 *
 * Spec-2.5 requires that every error of the earliest non-empty stage is
 * reported and that later stages are suppressed.
 */
export const DIAGNOSTIC_STAGES: readonly ErrorCategory[] = [
  'lexical',
  'syntactic',
  'semantic',
  'type',
  'constraint',
];

export function stageOf(diagnostic: Diagnostic): number {
  const category = ERROR_CATALOGUE[diagnostic.code]?.category;
  const index = DIAGNOSTIC_STAGES.indexOf(category ?? 'runtime');
  return index === -1 ? DIAGNOSTIC_STAGES.length : index;
}

/**
 * Applies the stage order of Spec-2.5 to a set of diagnostics.
 *
 * Errors of the earliest non-empty stage are kept; every later error is
 * suppressed. Warnings are always kept.
 */
export function applyDiagnosticOrder(diagnostics: readonly Diagnostic[]): Diagnostic[] {
  const errors = diagnostics.filter((entry) => entry.severity === 'error');
  const warnings = diagnostics.filter((entry) => entry.severity === 'warning');
  if (errors.length === 0) return warnings;

  let earliest = DIAGNOSTIC_STAGES.length;
  for (const entry of errors) {
    const stage = stageOf(entry);
    if (stage < earliest) earliest = stage;
  }
  return [...errors.filter((entry) => stageOf(entry) === earliest), ...warnings];
}

export interface AnalysisResult {
  /** Every diagnostic the analyzer produced, before the stage order is applied. */
  readonly diagnostics: readonly Diagnostic[];
  /** The errors of the earliest non-empty stage, plus every warning. */
  readonly reported: readonly Diagnostic[];
  readonly errors: readonly Diagnostic[];
  readonly warnings: readonly Diagnostic[];
  readonly declarations: readonly Declaration[];
  readonly ok: boolean;
}

/** Runs the static analysis of §2.3 over a parsed document. */
export function analyze(document: Document, options: AnalysisOptions = {}): AnalysisResult {
  const analyzer = new Analyzer(document, options);
  const reported = applyDiagnosticOrder(analyzer.diagnostics);
  return {
    diagnostics: analyzer.diagnostics,
    reported,
    errors: reported.filter((entry) => entry.severity === 'error'),
    warnings: reported.filter((entry) => entry.severity === 'warning'),
    declarations: analyzer.declarations,
    ok: reported.every((entry) => entry.severity !== 'error'),
  };
}
