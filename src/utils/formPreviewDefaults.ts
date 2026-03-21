import type { FormConfiguration, FieldConfiguration } from '../types/form';

/** All fields in display order: sections first, then root fields. */
export function collectAllFields(form: FormConfiguration): FieldConfiguration[] {
  const out: FieldConfiguration[] = [];
  form.sections?.forEach((s) => s.fields.forEach((f) => out.push(f)));
  form.fields?.forEach((f) => out.push(f));
  return out;
}

/** Stable signature when field membership changes (add/remove/rename by id). */
export function getFormFieldStructureSignature(form: FormConfiguration): string {
  return collectAllFields(form)
    .map((f) => f.id)
    .sort()
    .join('|');
}

export function buildDefaultValuesRecord(form: FormConfiguration): Record<string, unknown> {
  const initial: Record<string, unknown> = {};
  const collect = (f: FieldConfiguration) => {
    if (f.defaultValue !== undefined) initial[f.name] = f.defaultValue;
  };
  form.sections?.forEach((s) => s.fields.forEach(collect));
  form.fields?.forEach(collect);
  return initial;
}

/** Merge defaults for new fields, drop removed fields; preserve user edits for existing names. */
export function mergePreviewValuesWithForm(
  prev: Record<string, unknown>,
  form: FormConfiguration
): Record<string, unknown> {
  const next = { ...prev };
  const validNames = new Set<string>();
  const collectNames = (f: FieldConfiguration) => validNames.add(f.name);
  form.sections?.forEach((s) => s.fields.forEach(collectNames));
  form.fields?.forEach(collectNames);

  const collectDefaults = (f: FieldConfiguration) => {
    if (next[f.name] === undefined && f.defaultValue !== undefined) {
      next[f.name] = f.defaultValue;
    }
  };
  form.sections?.forEach((s) => s.fields.forEach(collectDefaults));
  form.fields?.forEach(collectDefaults);

  for (const k of Object.keys(next)) {
    if (!validNames.has(k)) delete next[k];
  }
  return next;
}
