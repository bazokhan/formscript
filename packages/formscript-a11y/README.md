# `@formscript/a11y`

Accessibility metadata, per [§13](../FormScript-Language-Specification-v2_0_0-r7.md)
of the specification.

## The requirements

Fifteen requirements, each traced to the section of the specification that
states it:

```ts
import { A11Y_REQUIREMENTS } from '@formscript/a11y';

for (const requirement of A11Y_REQUIREMENTS) {
  requirement.id;        // 'a11y-3'
  requirement.section;   // '§13.3'
  requirement.text;
}
```

## The accessible tree

`buildAccessibleTree` turns a document into the tree a screen reader needs:
each field with its role, its accessible name, its description, and the
relationships between them.

## The error summary

The error summary is part of the contract, not a convenience: it must exist,
it must be reachable from the first invalid field, and it must list the errors
in document order. `buildErrorSummary` produces it.
