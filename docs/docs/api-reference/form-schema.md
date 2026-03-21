---
sidebar_position: 1
---

# Form schema (`FormConfiguration`)

The exported form document is a **`FormConfiguration`** object with **`schemaVersion: 1`**. TypeScript definitions live in **`src/types/form.ts`**; the normative JSON Schema is **`public/schemas/form-configuration-v1.schema.json`**.

## Required fields

| Field | Type | Description |
|-------|------|-------------|
| `id` | `string` | Stable form id. |
| `schemaVersion` | `1` | Contract version (currently `1` only). |
| `name` | `string` | Display name. |

## Common optional fields

| Field | Type | Description |
|-------|------|-------------|
| `description` | `string` | Longer summary. |
| `tags` | `string[]` | Labels for search / governance. |
| `owner` | `string` | Owning team or user id. |
| `domain` | `string` | Business area (e.g. billing). |
| `sections` | `SectionConfiguration[]` | Primary structure. |
| `fields` | `FieldConfiguration[]` | Root-level fields (not in a section). |
| `props` | `FormProp[]` | Declared props for conditions and previews. |
| `submitButtonText` | `string` | Primary button label. |
| `cancelButtonText` | `string` | Cancel button label. |
| `showResetButton` | `boolean` | Show reset control. |
| `resetButtonText` | `string` | Reset button label. |
| `className` | `string` | Optional CSS class on form root. |
| `style` | `Record<string, string>` | Inline style map on form root. |

There is **no** `submitUrl` / `redirectUrl` on the export—HTTP submission is implemented by your host app or renderer.

## Minimal example

```json
{
  "id": "contact-001",
  "schemaVersion": 1,
  "name": "Contact",
  "description": "General inquiries",
  "sections": [
    {
      "id": "s1",
      "title": "Details",
      "fields": [
        {
          "id": "f1",
          "type": "email",
          "name": "email",
          "label": "Email",
          "validations": [{ "type": "required", "message": "Required" }]
        }
      ]
    }
  ],
  "submitButtonText": "Send"
}
```

## Validation

Use the bundled JSON Schema with any Draft 2020-12 validator, or see [Validation](../guides/validation.md).

## See also

- [Section schema](section-schema.md)  
- [Field schema](field-schema.md)  
