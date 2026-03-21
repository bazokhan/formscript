/**
 * Full source of the form renderers + dependencies, embedded at build time for the
 * "copy into your project" page. Paths match this repo's src/ layout.
 */
import readmeEmbed from './embedReadme.md?raw';

import formSchema from '../schemas/form-configuration-v1.schema.json?raw';
import typesForm from '../types/form.ts?raw';
import libUtils from '../lib/utils.ts?raw';
import formPreviewDefaults from '../utils/formPreviewDefaults.ts?raw';
import formUtils from '../utils/form-utils.ts?raw';
import runFieldValidations from '../renderers/runFieldValidations.ts?raw';
import asyncOptions from '../services/asyncOptions.ts?raw';
import validateFormConfiguration from '../lib/validateFormConfiguration.ts?raw';
import formRendererPreviewCss from '../styles/formRendererPreview.css?raw';
import vanillaPreview from '../components/form-builder/previews/VanillaFormPreview.tsx?raw';
import formikPreview from '../components/form-builder/previews/FormikPreview.tsx?raw';
import rhfPreview from '../components/form-builder/previews/ReactHookFormPreview.tsx?raw';
import runtimeIndex from '../runtime/index.ts?raw';

export interface EmbeddableSourceFile {
  /** Path inside the ZIP / where to paste in your project */
  path: string;
  language: string;
  content: string;
}

/** Order: readme, then bottom-up dependencies, then previews, then public runtime entry. */
export const EMBEDDABLE_RENDERER_FILES: EmbeddableSourceFile[] = [
  { path: 'README-EMBED.md', language: 'markdown', content: readmeEmbed.trimEnd() },
  { path: 'src/schemas/form-configuration-v1.schema.json', language: 'json', content: formSchema.trimEnd() },
  { path: 'src/types/form.ts', language: 'typescript', content: typesForm.trimEnd() },
  { path: 'src/lib/utils.ts', language: 'typescript', content: libUtils.trimEnd() },
  { path: 'src/utils/formPreviewDefaults.ts', language: 'typescript', content: formPreviewDefaults.trimEnd() },
  { path: 'src/utils/form-utils.ts', language: 'typescript', content: formUtils.trimEnd() },
  { path: 'src/renderers/runFieldValidations.ts', language: 'typescript', content: runFieldValidations.trimEnd() },
  { path: 'src/services/asyncOptions.ts', language: 'typescript', content: asyncOptions.trimEnd() },
  { path: 'src/lib/validateFormConfiguration.ts', language: 'typescript', content: validateFormConfiguration.trimEnd() },
  { path: 'src/styles/formRendererPreview.css', language: 'css', content: formRendererPreviewCss.trimEnd() },
  {
    path: 'src/components/form-builder/previews/VanillaFormPreview.tsx',
    language: 'tsx',
    content: vanillaPreview.trimEnd(),
  },
  {
    path: 'src/components/form-builder/previews/FormikPreview.tsx',
    language: 'tsx',
    content: formikPreview.trimEnd(),
  },
  {
    path: 'src/components/form-builder/previews/ReactHookFormPreview.tsx',
    language: 'tsx',
    content: rhfPreview.trimEnd(),
  },
  { path: 'src/runtime/index.ts', language: 'typescript', content: runtimeIndex.trimEnd() },
];

export const EMBED_NPM_COMMAND =
  'npm install formik react-hook-form axios clsx tailwind-merge ajv';
