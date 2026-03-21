export const PREVIEW_FORMIK_SNIPPET = `/**
 * Example page (e.g. src/pages/AdminSettingsPage.tsx). Imports from ../runtime.
 *
 * Formik-based renderer — drop-in for apps already using Formik.
 *
 * Where this lives in the repo:
 *   - Import from:  src/runtime/index.ts  →  FormRendererFormik
 *   - Implementation: src/components/form-builder/previews/FormikPreview.tsx
 *
 * Peer deps: react, react-dom, formik (match the version used by this project)
 */

import { useEffect, useState } from 'react';
import {
  FormRendererFormik,
  validateFormConfigurationJson,
  type FormConfiguration,
} from '../runtime';

async function loadForm(): Promise<FormConfiguration> {
  const res = await fetch('/forms/admin-settings.json');
  const raw: unknown = await res.json();
  const r = validateFormConfigurationJson(JSON.stringify(raw));
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.data;
}

export function AdminSettingsPage() {
  const [form, setForm] = useState<FormConfiguration | null>(null);

  useEffect(() => {
    void loadForm().then(setForm);
  }, []);

  const runtimeProps: Record<string, unknown> = {
    userRole: 'admin',
    tenantId: 'acme',
  };

  if (!form) return <p>Loading…</p>;

  return (
    <section className="mx-auto max-w-xl p-6">
      <FormRendererFormik form={form} props={runtimeProps} />
    </section>
  );
}
`;
