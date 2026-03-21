import type { FieldTypeDefinition, FormConfiguration, FormProp } from '../types/form';

const STORAGE_KEY = 'forms.v1.state';

export interface PersistedFormState {
  version: 1;
  forms: FormConfiguration[];
  fieldTypes: FieldTypeDefinition[];
  props: FormProp[];
}

export function loadPersistedState(): PersistedFormState | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedFormState;
    if (parsed.version !== 1 || !Array.isArray(parsed.forms)) return null;
    return {
      version: 1,
      forms: parsed.forms,
      fieldTypes: Array.isArray(parsed.fieldTypes) ? parsed.fieldTypes : [],
      props: Array.isArray(parsed.props) ? parsed.props : [],
    };
  } catch {
    return null;
  }
}

export function savePersistedState(state: Omit<PersistedFormState, 'version'>): void {
  if (typeof localStorage === 'undefined') return;
  const payload: PersistedFormState = { version: 1, ...state };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

/** Download a single form JSON (+ optional manifest) for portability / governance. */
export function downloadFormJson(
  form: FormConfiguration,
  options?: { includeManifest?: boolean }
): void {
  const blob = new Blob([JSON.stringify(form, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFilename(form.name || 'form')}.form.json`;
  a.click();
  URL.revokeObjectURL(url);

  if (options?.includeManifest) {
    const manifest = {
      formId: form.id,
      schemaVersion: form.schemaVersion,
      exportedAt: new Date().toISOString(),
      name: form.name,
    };
    const mBlob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
    const mUrl = URL.createObjectURL(mBlob);
    const ma = document.createElement('a');
    ma.href = mUrl;
    ma.download = `${sanitizeFilename(form.name || 'form')}.manifest.json`;
    ma.click();
    URL.revokeObjectURL(mUrl);
  }
}

function sanitizeFilename(s: string): string {
  return s.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'form';
}

export function readFormFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}
