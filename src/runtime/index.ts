/**
 * Stable entrypoints for rendering exported form JSON in your own React code.
 *
 * Implementation lives under `src/components/form-builder/previews/`; import from here
 * so paths stay short and your app does not depend on internal folder layout.
 *
 * Props for every renderer:
 * - `form`: validated `FormConfiguration` (from `validateFormConfigurationJson` or your loader)
 * - `props`: runtime key/value object used when evaluating visibility / conditions
 */

export { VanillaFormPreview as FormRendererVanilla } from '../components/form-builder/previews/VanillaFormPreview';
export { FormikPreview as FormRendererFormik } from '../components/form-builder/previews/FormikPreview';
export { ReactHookFormPreview as FormRendererReactHookForm } from '../components/form-builder/previews/ReactHookFormPreview';

export type { FormConfiguration } from '../types/form';
export { validateFormConfigurationJson } from '../lib/validateFormConfiguration';
