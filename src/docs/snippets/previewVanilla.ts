export const PREVIEW_VANILLA_SNIPPET = `/**
 * Example page (e.g. src/pages/CheckoutPage.tsx). Imports from ../runtime.
 *
 * Vanilla renderer — no Formik / RHF. Same component the playground uses.
 *
 * Where this lives in the repo:
 *   - Import from:  src/runtime/index.ts  →  FormRendererVanilla
 *   - Source:       src/components/form-builder/previews/VanillaFormPreview.tsx
 *
 * Peer deps: react, react-dom (plus axios if you use async option URLs — see asyncOptions).
 */

import { useEffect, useState } from 'react';
import {
  FormRendererVanilla,
  validateFormConfigurationJson,
  type FormConfiguration,
} from '../runtime';

// --- Load JSON (pick one) ---------------------------------------------------

// A) Static bundle (Vite / webpack with resolveJsonModule)
// import raw from '../data/my-form.json';

// B) Fetch from your API or static host
async function loadForm(): Promise<FormConfiguration> {
  const res = await fetch('/forms/checkout.json');
  const raw: unknown = await res.json();
  const r = validateFormConfigurationJson(JSON.stringify(raw));
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.data;
}

export function CheckoutPage() {
  const [form, setForm] = useState<FormConfiguration | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    loadForm()
      .then(setForm)
      .catch((e: Error) => setErr(e.message));
  }, []);

  // Values you pass into visibility / required / disabled expressions in the JSON
  const runtimeProps: Record<string, unknown> = { userRole: 'guest', isLoggedIn: false };

  if (err) return <p role="alert">{err}</p>;
  if (!form) return <p>Loading…</p>;

  return (
    <main className="mx-auto max-w-lg p-6">
      <h1 className="mb-4 text-xl font-semibold">{form.name}</h1>
      <FormRendererVanilla form={form} props={runtimeProps} />
    </main>
  );
}
`;
