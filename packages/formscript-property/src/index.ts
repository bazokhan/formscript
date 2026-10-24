export { propertiesFor } from './properties.js';
export { readTruthTables, TRUTH_ORDER } from './tables.js';
export type { Truth, TruthTable, TruthTables } from './tables.js';
export type { Property, RunOptions } from './types.js';
export {
  arithmeticArbitrary,
  booleanArbitrary,
  decimalArbitrary,
  dependentDocumentArbitrary,
  independentDocumentArbitrary,
  knownTruthArbitrary,
  truthArbitrary,
  truthToValue,
  BINARY_OPERATORS,
  FIELD_TYPES,
  IDENTIFIERS,
} from './generators.js';
export type { DependentDocument, FieldType, IndependentDocument, TruthValue } from './generators.js';
