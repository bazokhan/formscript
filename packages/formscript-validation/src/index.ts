export {
  collectConstraints,
  validateOnOf,
  validatesOn,
  isUnguarded,
  VALIDATE_ON_VALUES,
  DEFAULT_VALIDATE_ON,
} from './model.js';
export type { ConstraintSpec, ValidateOn, ValidationEvent } from './model.js';

export {
  evaluateField,
  guardOf,
  compareDataPlane,
  scalarLength,
} from './runtime.js';
export type {
  ConstraintContext,
  FieldValidationInput,
  FieldValidationResult,
  ValidationEnvironment,
  Violation,
  ViolationCode,
} from './runtime.js';

export { judgeForm } from './form.js';
export type {
  FormFieldValidation,
  FormValidationInput,
  FormValidationResult,
} from './form.js';

export {
  analyzeSatisfiability,
  findingsToDiagnostics,
} from './satisfiability.js';
export type {
  SatisfiabilityCode,
  SatisfiabilityFinding,
  SatisfiabilityOptions,
  SatisfiabilityReport,
} from './satisfiability.js';

export { FORMAT_PATTERNS, hasE164DigitCount } from './formats.js';

export { analyzePattern } from './regex-length.js';
export type { PatternInfo } from './regex-length.js';

export {
  intersectDomains,
  isEmptyDomain,
  typeDomain,
  acceptableLengths,
  UNRESTRICTED,
} from './domains.js';
export type { Domain, LengthRange, NumericRange, PatternSource } from './domains.js';
