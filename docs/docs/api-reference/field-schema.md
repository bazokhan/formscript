---
sidebar_position: 3
---

# Field schema (`FieldConfiguration`)

Each input is a **`FieldConfiguration`**. Types are enumerated in **`FieldType`** (`text`, `textarea`, `dropdown`, `email`, … including `custom`). See `src/types/form.ts` and the **`field`** definition in the JSON Schema.

## Required

| Field | Type | Description |
|-------|------|-------------|
| `id` | `string` | Stable field id. |
| `type` | `FieldType` | Renderer and editor behavior. |
| `name` | `string` | Submit / state key. |
| `label` | `string` | Visible label. |

## Common optional fields

| Field | Type | Description |
|-------|------|-------------|
| `placeholder` | `string` | Input hint text. |
| `helperText` | `string` | Extra description (not the same as placeholder). |
| `defaultValue` | `string \| number \| boolean \| string[] \| object` | Initial value where applicable. |
| `options` | `FieldOption[] \| AsyncConfig` | Static options or HTTP config for async options. |
| `validations` | `FieldValidation[]` | Rules with `type`, `message`, optional `value`, optional `condition`. |
| `isVisible` | `boolean \| Condition[]` | Visibility. |
| `isDisabled` | `boolean \| Condition[]` | Disabled state. |
| `isRequired` | `boolean \| Condition[]` | Required state (can be conditional). |
| `isReadOnly` | `boolean \| Condition[]` | Read-only state. |
| `dependencies` | `string[]` | Other field names this field depends on. |
| `customProps` | `Record<string, unknown>` | Extra data for `custom` types or renderers. |
| `pii` | `boolean` | PII flag for governance. |
| `sensitivity` | `'none' \| 'low' \| 'medium' \| 'high'` | Data sensitivity tier. |
| `className` | `string` | CSS class on the control/wrapper. |
| `style` | `Record<string, string>` | Inline styles. |

## Validation entry

`FieldValidation` includes:

- `type`: `required` \| `min` \| `max` \| `minLength` \| `maxLength` \| `pattern` \| `custom`  
- `value` (optional): rule payload (e.g. regex string for `pattern`)  
- `message`: user-facing error text  
- `condition` (optional): when this rule applies  

## Options

`FieldOption`: `{ label, value, disabled? }`.

## Example

```json
{
  "id": "f-email",
  "type": "email",
  "name": "email",
  "label": "Email",
  "placeholder": "you@example.com",
  "validations": [
    { "type": "required", "message": "Email is required" }
  ]
}
```

## See also

- [Section schema](section-schema.md)  
- [Conditional logic](../guides/conditional-logic.md)  
- [Validation](../guides/validation.md)  
