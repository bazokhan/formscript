---
sidebar_position: 1
---

# Form list

The **Forms** page (`/forms`) is the library for every saved `FormConfiguration`. Data comes from **`localStorage`** (see [Configuration](../getting-started/configuration.md)).

## What you can do

- **Search** — filter cards by name, description, or tag text.  
- **Create form** — dialog for name/description; then open the editor from the card.  
- **Edit** — opens `/editor` with that form loaded.  
- **Preview** — navigates to `/preview?formId=…`.  
- **Download JSON** — exports the form (optional manifest).  
- **Import** — pick a `.json` file; validated against the v1 schema before create.  
- **Delete** — remove a form after confirmation.

## Implementation

Source: **`src/components/form-builder/FormList.tsx`**, wired through **`FormBuilderContext`**.

## See also

- [Form editor](form-editor.md)  
- [Form schema](../api-reference/form-schema.md)  
