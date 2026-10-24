export { Evaluator, matchesPattern } from './evaluator.js';
export type { EvaluationEnvironment } from './evaluator.js';
export { ERROR, isError, truthOf, valueOfTruth, strictEquals, compareValues, toDisplayString, typeNameOf } from './value.js';
export type { FormValue, Truth } from './value.js';
export { and, or, negate, dominantAbsence } from './logic.js';
export type { LogicOutcome } from './logic.js';
export { ABSENCE_AWARE_BUILTINS, builtinsFor, BUILTIN_NAMES } from './builtins.js';
export type { Builtin, BuiltinContext } from './builtins.js';
