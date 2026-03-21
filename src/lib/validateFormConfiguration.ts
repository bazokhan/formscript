import Ajv2020 from 'ajv/dist/2020';
import type { ErrorObject } from 'ajv';
import formSchema from '../schemas/form-configuration-v1.schema.json';
import { FORM_SCHEMA_VERSION, type FormConfiguration } from '../types/form';

/** Draft 2020-12 — required because our JSON Schema declares `$schema` for that draft. */
const ajv = new Ajv2020({ allErrors: true, strict: false });
const validate = ajv.compile(formSchema);

function formatAjvErrors(errors: ErrorObject[] | null | undefined): string[] {
  if (!errors?.length) return ['Schema validation failed'];
  return errors.map((e) => {
    const path = e.instancePath || '(root)';
    return `${path} ${e.message ?? ''}`.trim();
  });
}

/**
 * Apply defaults so legacy JSON without schemaVersion still round-trips.
 */
export function normalizeFormConfiguration(raw: unknown): FormConfiguration {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('Form configuration must be a JSON object');
  }
  const o = { ...(raw as Record<string, unknown>) };
  if (o.schemaVersion === undefined || o.schemaVersion === null) {
    o.schemaVersion = FORM_SCHEMA_VERSION;
  }
  if (typeof o.schemaVersion === 'string') {
    o.schemaVersion = Number(o.schemaVersion);
  }
  return o as unknown as FormConfiguration;
}

export type ValidateResult =
  | { ok: true; data: FormConfiguration }
  | { ok: false; errors: string[] };

export function validateFormConfigurationJson(json: string): ValidateResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, errors: ['Invalid JSON syntax'] };
  }
  return validateFormConfigurationValue(parsed);
}

export function validateFormConfigurationValue(raw: unknown): ValidateResult {
  try {
    const data = normalizeFormConfiguration(raw);
    const valid = validate(data);
    if (!valid) {
      return { ok: false, errors: formatAjvErrors(validate.errors) };
    }
    return { ok: true, data };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Invalid form configuration';
    return { ok: false, errors: [msg] };
  }
}
