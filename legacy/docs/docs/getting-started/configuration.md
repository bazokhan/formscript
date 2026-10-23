---
sidebar_position: 3
---

# Configuration

FormScript does **not** use a separate `formBuilder.ts` (or similar) config file. Behavior comes from the **React app**, **browser storage**, and the **exported JSON** you design in the editor.

## Where data lives

| Concern | Where it’s stored |
|--------|-------------------|
| Forms, field-type catalog, form props | `localStorage` key `forms.v1.state` (see `src/services/localFormPersistence.ts`) |
| UI theme (light / dark / system) | `ThemeContext` + persistence for the shell (see `src/context/ThemeContext.tsx`) |

Use **Export / Import** in the app to move JSON between browsers or environments.

## Form JSON contract

Exports use **`schemaVersion: 1`**. The shape matches:

- TypeScript: `src/types/form.ts` (`FormConfiguration`, `SectionConfiguration`, `FieldConfiguration`, …)  
- JSON Schema: `public/schemas/form-configuration-v1.schema.json`  

### Top-level form fields (summary)

| Area | Fields (non-exhaustive) |
|------|-------------------------|
| Identity | `id`, `schemaVersion`, `name`, `description` |
| Governance | `tags`, `owner`, `domain` |
| Structure | `sections`, root-level `fields` |
| Preview / logic | `props` (form-level props for conditions and previews) |
| Actions | `submitButtonText`, `cancelButtonText`, `showResetButton`, `resetButtonText` |
| Styling hooks | `className`, `style` |

Field-level options include `placeholder`, `helperText`, `validations`, `options`, async config, conditions (`isVisible`, `isRequired`, …), and metadata such as `pii` / `sensitivity`. See the API docs for the full model.

## Validation in your pipeline

Validate exported JSON with the bundled schema or AJV. See the [Validation](../guides/validation.md) guide.

## Next steps

- [Quick start](quick-start.md)  
- [Form schema](../api-reference/form-schema.md)  
- [Field schema](../api-reference/field-schema.md)  
