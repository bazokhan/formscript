import type { TypeDescriptor } from './lattice.js';

/** The permitted coercions are exactly four (Spec-5.16). */
export type CoercionKind = 'integer-to-number' | 'string-to-number' | 'number-to-integer' | 'string-to-date';

export interface Coercion {
  readonly kind: CoercionKind;
  readonly from: string;
  readonly to: string;
}

export const COERCIONS: readonly Coercion[] = [
  { kind: 'integer-to-number', from: 'integer', to: 'number' },
  { kind: 'string-to-number', from: 'string', to: 'number' },
  { kind: 'number-to-integer', from: 'number', to: 'integer' },
  { kind: 'string-to-date', from: 'string', to: 'date' },
];

/** Whether the conversion is one of the four permitted coercions. */
export function canCoerce(from: TypeDescriptor, to: TypeDescriptor): boolean {
  if (from.name === 'integer' && to.name === 'number') return true;
  if (from.name === 'string' && to.name === 'number') return true;
  if (from.name === 'number' && to.name === 'integer') return true;
  if (from.name === 'string' && (to.name === 'date' || to.name === 'datetime')) return true;
  return false;
}

const NUMERIC_STRING = /^-?\d+(\.\d+)?$/;

export type CoercionResult =
  | { readonly ok: true; readonly value: number | string }
  | { readonly ok: false; readonly reason: string };

/**
 * Performs a coercion. A coercion that fails yields the error value rather
 * than throwing (Spec-5.18) — the caller receives `ok: false` and raises
 * `E-EVAL-06` / the type error.
 */
export function coerce(value: unknown, to: TypeDescriptor): CoercionResult {
  switch (to.name) {
    case 'number': {
      if (typeof value === 'number') return { ok: true, value };
      if (typeof value === 'bigint') return { ok: true, value: Number(value) };
      if (typeof value === 'string') {
        if (!NUMERIC_STRING.test(value)) {
          return { ok: false, reason: `"${value}" is not a number` };
        }
        return { ok: true, value: Number(value) };
      }
      return { ok: false, reason: `cannot coerce ${typeof value} to number` };
    }
    case 'integer': {
      if (typeof value === 'number') {
        if (!Number.isFinite(value) || !Number.isInteger(value)) {
          return { ok: false, reason: `${value} is not an integer` };
        }
        return { ok: true, value };
      }
      if (typeof value === 'bigint') return { ok: true, value: Number(value) };
      return { ok: false, reason: `cannot coerce ${typeof value} to integer` };
    }
    case 'date':
    case 'datetime': {
      if (typeof value !== 'string') {
        return { ok: false, reason: `cannot coerce ${typeof value} to ${to.name}` };
      }
      const pattern = to.name === 'date' ? /^\d{4}-\d{2}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:\d{2})$/;
      if (!pattern.test(value)) {
        return { ok: false, reason: `"${value}" does not match the declared ${to.name} format` };
      }
      return { ok: true, value };
    }
    default:
      return { ok: false, reason: `no coercion to ${to.name} is permitted` };
  }
}
