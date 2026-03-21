---
sidebar_position: 2
---

# Quick start

Use the running app at **`/forms`** on your Vite origin (default **http://localhost:5173**).

## Prerequisites

- App installed and `npm run dev` running — see [Installation](installation.md).

## Create a form

1. Open **`/forms`** — you’ll see the form library with search (name, description, tags).
2. Click **Create form**, enter a name (and optional description), confirm.
3. Click the form card to open the **editor** (`/editor`).
4. Add **sections** and **fields**, set types, validation, and conditions as needed.
5. Use **Save** in the UI so changes stay in `localStorage`.

## Preview and export

- **Preview** from a form card opens **`/preview?formId=…`** with Vanilla / Formik / RHF tabs.  
- **Download JSON** exports the form; **Import** accepts valid JSON on the forms list.

## Example: contact-style form

1. Create a form named **Contact**.  
2. Add a section **Contact**.  
3. Add fields: e.g. `fullName` (text), `email` (email), `message` (textarea), with validations in the field panel.  
4. Save, then preview.

## Next steps

- [Configuration](configuration.md) — storage and contract  
- [Form editor](../components/form-editor.md)  
- [Conditional logic](../guides/conditional-logic.md)  
