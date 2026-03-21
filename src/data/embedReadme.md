# Form renderer bundle (copy into your React app)

This ZIP is generated from the **same source** the hosted FormScript app uses to render exported JSON.

## 1. Install npm dependencies

```bash
npm install formik react-hook-form axios clsx tailwind-merge ajv
```

Tailwind: use **Tailwind v4** like this project (`@import "tailwindcss"` + `@theme` with CSS variables), or adapt `src/styles/formRendererPreview.css` to your stack. The preview components expect utility classes such as `border-input`, `bg-background`, `text-foreground`, `bg-primary`, etc. (same naming as shadcn/ui).

## 2. Merge folders

Unzip so **`src/`** lines up with your project’s `src/` (same relative paths as in this archive).  
Imports use paths like `../../../types/form` from the preview files — **do not flatten** unless you rewrite imports.

## 3. Register CSS

In your global stylesheet (after Tailwind is set up), add:

```css
@import "./styles/formRendererPreview.css";
```

(or paste the contents of that file into an existing `@layer components` block).

## 4. Render exported JSON

```tsx
import { FormRendererFormik, validateFormConfigurationJson } from './runtime';

const r = validateFormConfigurationJson(jsonString);
if (!r.ok) throw new Error(r.errors.join('; '));

export function Page() {
  return <FormRendererFormik form={r.data} props={{ userRole: 'admin' }} />;
}
```

Use `FormRendererVanilla` or `FormRendererReactHookForm` from the same `src/runtime/index.ts` if you prefer.

## 5. JSON Schema

`validateFormConfigurationJson` loads `src/schemas/form-configuration-v1.schema.json` via a normal import — keep that file next to `validateFormConfiguration.ts`.
