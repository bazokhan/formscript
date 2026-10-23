---
sidebar_position: 2
---

# Section schema (`SectionConfiguration`)

Sections group fields. Shape matches **`SectionConfiguration`** in `src/types/form.ts` and the **`section`** definition in `public/schemas/form-configuration-v1.schema.json`.

## Required

| Field | Type | Description |
|-------|------|-------------|
| `id` | `string` | Stable section id. |
| `title` | `string` | Heading shown in the UI. |
| `fields` | `FieldConfiguration[]` | Fields in this section (may be empty while editing). |

## Optional

| Field | Type | Description |
|-------|------|-------------|
| `description` | `string` | Secondary text under the title. |
| `isVisible` | `boolean \| Condition[]` | Hide/show section; array = evaluated as conditional logic. |
| `isCollapsible` | `boolean` | Section can collapse. |
| `isCollapsed` | `boolean` | Initial collapsed state when collapsible. |
| `className` | `string` | CSS class on section container. |
| `style` | `Record<string, string>` | Inline styles on section container. |

## Conditions

`Condition` objects use `type` (`value` \| `prop`), `source` (field or prop name), `operator`, and `value`. See [Conditional logic](../guides/conditional-logic.md).

## Example

```json
{
  "id": "s-contact",
  "title": "Contact",
  "description": "How we reach you",
  "isCollapsible": true,
  "isCollapsed": false,
  "fields": []
}
```

## See also

- [Field schema](field-schema.md)  
- [Form schema](form-schema.md)  
