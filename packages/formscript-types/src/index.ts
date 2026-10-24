export { ANY, arrayOf, scalar, isSubtype, isAssignable, join, typeOfLiteral, typeRefToDescriptor, describeType } from './lattice.js';
export type { TypeName, TypeDescriptor, TypeBound } from './lattice.js';
export { UNKNOWN, INAPPLICABLE, isUnknown, isInapplicable, isAbsent, isEmpty, dominantAbsence } from './absence.js';
export type { Absence } from './absence.js';
export { INITIAL_STATE, contentOf, deriveValidity, mayShowViolation, readValue, describeState, satisfiesRequired, PASSED, FAILED, DEFERRED } from './field-state.js';
export type { Content, Applicability, Validity, FieldState, ConstraintOutcome } from './field-state.js';
export { COERCIONS, canCoerce, coerce } from './coercion.js';
export type { Coercion, CoercionKind, CoercionResult } from './coercion.js';
export { DEFAULT_REPEAT_MAX } from './constants.js';
