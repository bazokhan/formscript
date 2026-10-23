export const JSON_CONTRACT_PORTING_SNIPPET = `/**
 * Why export JSON from this builder?
 *
 * The file you download (or copy from "View raw JSON") is the portable contract:
 * same object drives the web preview, a future mobile app, or server-side validation.
 *
 * Suggested workflow
 * --------------------
 * 1. Export FormConfiguration JSON (schema v1) from the editor.
 * 2. Validate on load: validateFormConfigurationJson (see src/runtime/index.ts).
 * 3. React: render with FormRendererVanilla | FormRendererFormik | FormRendererReactHookForm.
 * 4. Backend: map the same JSON to DTOs / OpenAPI / code generation — see language sketches below.
 *
 * JSON Schema for editors & codegen: src/schemas/form-configuration-v1.schema.json
 */

// Node / CI — validate a file before deploy
// import fs from 'node:fs';
// import { validateFormConfigurationJson } from './runtime';
// const raw = fs.readFileSync('forms/checkout.json', 'utf8');
// const r = validateFormConfigurationJson(raw);
// if (!r.ok) { console.error(r.errors); process.exit(1); }
`;
