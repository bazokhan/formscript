import type { FieldConfiguration, FieldValidation } from '../types/form';
import { evaluateConditions } from '../utils/form-utils';

function toRegex(v: string | number | boolean | string[] | Record<string, unknown> | RegExp | undefined): RegExp | null {
  if (v instanceof RegExp) return v;
  if (typeof v === 'string') {
    try {
      return new RegExp(v);
    } catch {
      return null;
    }
  }
  return null;
}

export function runFieldValidations(
  field: FieldConfiguration,
  value: unknown,
  formValues: Record<string, unknown>,
  props: Record<string, unknown>
): string | null {
  const validations = field.validations || [];
  for (const v of validations) {
    if (v.condition) {
      const ok = evaluateConditions([v.condition], formValues, props);
      if (!ok) continue;
    }
    const err = checkSingleValidation(field, v, value);
    if (err) return err;
  }
  return null;
}

function checkSingleValidation(
  field: FieldConfiguration,
  v: FieldValidation,
  value: unknown
): string | null {
  switch (v.type) {
    case 'required': {
      if (value === undefined || value === null || value === '') return v.message;
      if (Array.isArray(value) && value.length === 0) return v.message;
      if (Array.isArray(value) && field.type === 'multiselect' && value.length === 0) return v.message;
      return null;
    }
    case 'minLength': {
      const n = typeof v.value === 'number' ? v.value : Number(v.value);
      const s = typeof value === 'string' ? value : String(value ?? '');
      if (s.length < n) return v.message;
      return null;
    }
    case 'maxLength': {
      const n = typeof v.value === 'number' ? v.value : Number(v.value);
      const s = typeof value === 'string' ? value : String(value ?? '');
      if (s.length > n) return v.message;
      return null;
    }
    case 'min': {
      const n = typeof v.value === 'number' ? v.value : Number(v.value);
      const num = typeof value === 'number' ? value : Number(value);
      if (Number.isNaN(num) || num < n) return v.message;
      return null;
    }
    case 'max': {
      const n = typeof v.value === 'number' ? v.value : Number(v.value);
      const num = typeof value === 'number' ? value : Number(value);
      if (Number.isNaN(num) || num > n) return v.message;
      return null;
    }
    case 'pattern': {
      const re = toRegex(v.value);
      const s = typeof value === 'string' ? value : String(value ?? '');
      if (re && !re.test(s)) return v.message;
      return null;
    }
    case 'custom':
      return null;
    default:
      return null;
  }
}
