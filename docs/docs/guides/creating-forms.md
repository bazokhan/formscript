---
sidebar_position: 1
---

# Creating forms

Walkthrough for the **visual editor** (`/editor` after you open a form from `/forms`).

## Before you start

- App running (see [Installation](../getting-started/installation.md)).  
- Default dev URL: **http://localhost:5173** (change in `docs/src/siteConstants.ts` only affects doc-site links, not Vite).

## 1. Open the library

Go to **`/forms`**. Use **Create form** to add one, then open it to enter the editor.

## 2. Form metadata

At the top of the editor, set **name**, **description**, and optional governance fields (**tags**, **owner**, **domain**) as exposed in the UI. These map to `FormConfiguration` in the export.

FormScript does **not** configure an HTTP “submit URL” in the editor—submission is up to your host app or preview.

## 3. Sections and fields

- Add sections with **Add section**. Each section can have a title, description, collapse options, and visibility conditions.  
- Inside a section, use **Add field** and configure type, label, validation, options, and conditions in the field panel.  
- Drag handles reorder sections (and fields within the section editor).

## 4. Build · Preview · JSON

Editor tabs:

- **Build** — structure and field editing.  
- **Preview** — live Vanilla preview (narrow viewports); optional **Runtime props (JSON)** for prop-driven behavior.  
- **JSON** — raw configuration, **Format**, **Import JSON**, **Apply to editor**.

Use **Save** to persist to `localStorage`. **Export JSON** / **View raw JSON** match the actions in the header menu.

## 5. Full preview and download

- From **`/forms`**, **Preview** on a card opens **`/preview?formId=…`** with multiple renderers.  
- **Download JSON** on a card exports the form file.

## Next steps

- [Conditional logic](conditional-logic.md)  
- [Form editor](../components/form-editor.md)  
- [Form schema](../api-reference/form-schema.md)  
