---
sidebar_position: 2
---

# Conditional logic

Sections and fields can be **shown**, **disabled**, **required**, or **read-only** based on **conditions**. In the export, these are **`Condition[]`** arrays on `isVisible`, `isDisabled`, `isRequired`, and `isReadOnly` (see `src/types/form.ts`).

## `Condition` shape

Each condition is one object:

| Field | Type | Description |
|-------|------|-------------|
| `type` | `'value' \| 'prop'` | Read from current **field values** (`value`) or from **runtime props** (`prop`). |
| `source` | `string` | Field **name** (for `value`) or prop **name** (for `prop`). |
| `operator` | `ConditionOperator` | How to compare (see below). |
| `value` | `unknown` | Right-hand side of the comparison. |

Evaluation uses **`evaluateConditions`** in `src/utils/form-utils.ts`: if you pass an **array** of conditions, **all** must pass (logical **AND**). There is no `or` / `and` wrapper object in the contract.

## Operators

Supported operators include: `equals`, `notEquals`, `contains`, `notContains`, `startsWith`, `endsWith`, `greaterThan`, `lessThan`, `greaterThanOrEqual`, `lessThanOrEqual`, `empty`, `notEmpty`, `in`, `notIn`.

## Section visibility example

Show a section only when prop `userRole` is `admin`:

```json
{
  "id": "s-admin",
  "title": "Admin only",
  "isVisible": [
    {
      "type": "prop",
      "source": "userRole",
      "operator": "equals",
      "value": "admin"
    }
  ],
  "fields": []
}
```

## Field visibility example

Show a field when another field’s value equals `"email"`:

```json
{
  "id": "f-detail",
  "type": "text",
  "name": "detail",
  "label": "Detail",
  "isVisible": [
    {
      "type": "value",
      "source": "contactMethod",
      "operator": "equals",
      "value": "email"
    }
  ]
}
```

Use **`dropdown`** (or another type) for `contactMethod` in real forms—not `select`.

## In the editor

Configure visibility / required / disabled / read-only from the **section** or **field** panels; the UI writes the same `Condition[]` structures.

## Validation conditions

Individual **`validations`** entries may include an optional **`condition`** so a rule applies only when that single condition passes (see [Validation](validation.md)).

## Next steps

- [Field schema](../api-reference/field-schema.md)  
- [Section schema](../api-reference/section-schema.md)  
- [Creating forms](creating-forms.md)  
