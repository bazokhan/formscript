---
sidebar_position: 2
---

# Form editor

The **editor** (`/editor`) is where you change structure, validation, conditions, and props for the **currently loaded** form.

## Overview

- **Header** — **Save** persists to `localStorage`; the menu offers **Export JSON**, **View raw JSON**, and **Open preview** (full preview route).  
- **Tabs** — **Build** (sections + fields), **Preview** (embedded Vanilla preview + runtime props JSON on small screens), **JSON** (raw document, format, import, apply).  
- **Sections** — **Add section**, drag handle to reorder, expand to edit via embedded section UI.  
- **Props** — form-level prop definitions used by conditions and previews (managed in the editor shell).

There is no **Submit URL** field—the export describes the form only; your app decides where submissions go.

## Source

- **`src/components/form-builder/FormEditor.tsx`** — main shell.  
- **`SectionEditor`**, **`FieldEditor`** — nested editing.  

## See also

- [Creating forms](../guides/creating-forms.md)  
- [Section editor](section-editor.md)  
- [Field editor](field-editor.md)  
- [Form schema](../api-reference/form-schema.md)  
