export const PREVIEW_RHF_SNIPPET = `/**
 * Example page (e.g. src/pages/SurveyPage.tsx). Imports from ../runtime.
 *
 * React Hook Form renderer — for RHF-first codebases.
 *
 * Where this lives in the repo:
 *   - Import from:  src/runtime/index.ts  →  FormRendererReactHookForm
 *   - Implementation: src/components/form-builder/previews/ReactHookFormPreview.tsx
 *
 * Peer deps: react, react-dom, react-hook-form
 */

import { useEffect, useState } from 'react';
import {
  FormRendererReactHookForm,
  validateFormConfigurationJson,
  type FormConfiguration,
} from '../runtime';

async function loadForm(): Promise<FormConfiguration> {
  const res = await fetch('/forms/survey.json');
  const raw: unknown = await res.json();
  const r = validateFormConfigurationJson(JSON.stringify(raw));
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.data;
}

export function SurveyPage() {
  const [form, setForm] = useState<FormConfiguration | null>(null);

  useEffect(() => {
    void loadForm().then(setForm);
  }, []);

  const runtimeProps: Record<string, unknown> = { isReturningCustomer: true };

  if (!form) return <p>Loading…</p>;

  return (
    <div className="mx-auto max-w-lg p-6">
      <FormRendererReactHookForm form={form} props={runtimeProps} />
    </div>
  );
}
`;
