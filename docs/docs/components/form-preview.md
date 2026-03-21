---
sidebar_position: 4
---

# Preview

There are two preview surfaces:

## Full preview page

Route **`/preview?formId=<id>`** (open from a form card’s preview action on `/forms`). Tabs typically include **Vanilla**, **Formik**, and **React Hook Form** renderers so you can compare behavior against the same `FormConfiguration`.

Source: preview page under **`src/pages`** (and runtime components in **`src/runtime`** / previews).

## Editor preview tab

On **`/editor`**, the **Preview** tab shows an embedded **Vanilla** preview and accepts **runtime props** as JSON (for prop-driven conditions). On wide layouts the live preview may appear beside the builder instead.

## See also

- [Form editor](form-editor.md)  
- [Form list](form-list.md)  
- [Field schema](../api-reference/field-schema.md)  
