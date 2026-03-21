---
sidebar_position: 1
---

# Custom field types

Built-in types cover common inputs. Use the **`custom`** field type when your **host application** renders a control that the default editor metadata does not model fully.

## In the editor

1. Ensure the field-type catalog includes **Custom** (seeded by default).  
2. Add a field whose **type** is `custom`.  
3. Use **custom props**, labels, and validation like any other field so the exported JSON stays self-describing.

## In your renderer

Map `field.type === 'custom'` in your integration (see **`src/runtime`** in the repo for preview renderers). Read `customProps`, `name`, `label`, and validation from the export and mount your widget.

Keep exports valid against **`schemaVersion: 1`** and the JSON Schema under `public/schemas/`.

## Reference

- [Field schema](../api-reference/field-schema.md)  
- [Form schema](../api-reference/form-schema.md)  
