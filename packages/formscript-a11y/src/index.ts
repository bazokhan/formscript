export { A11Y_REQUIREMENTS, checkA11y } from './requirements.js';
export type {
  A11yCheckOptions,
  A11yRequirement,
  A11yRequirementId,
  A11yViolation,
} from './requirements.js';

export { buildAccessibleTree, findAccessibleNode, CHOICE_SELECT_THRESHOLD } from './tree.js';
export type {
  AccessibleNode,
  AccessibleOption,
  AccessibleRole,
  AccessibleTreeOptions,
  RepeatInfo,
} from './tree.js';

export { buildErrorSummary, ERROR_SUMMARY_ID } from './summary.js';
export type {
  ErrorSummary,
  ErrorSummaryEntry,
  ErrorSummaryOptions,
  FieldError,
} from './summary.js';

export {
  buildCatalogue,
  collectEntities,
  flattenEntities,
  flattenRenderable,
  isDataBearing,
  isRenderable,
  readOptions,
  resolveBoolean,
  resolveCatalogueValue,
  resolveNumber,
  resolveText,
} from './entities.js';
export type { Entity, EntityKind, OptionSpec, TextCatalogue } from './entities.js';
