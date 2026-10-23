# `@formscript/types`

The type system of [§5](../FormScript-Language-Specification-v2_0_0-r7.md) of the
specification: the lattice, the coercion table, the absence model and the
field state.

## The lattice

```ts
import { isAssignable, isSubtype, join, scalar } from '@formscript/types';

isSubtype(scalar('integer'), scalar('number'));   // true
isAssignable(scalar('any'), scalar('boolean'));   // true — `any` fits anywhere
join(scalar('string'), scalar('number'));          // `any`
```

The lattice is deliberately small. `string` is a subtype of `display`; no other
type is a subtype of any other, and `display` is not a subtype of `string`.

## Coercion

Four conversions are permitted (§5.3) — string → number, string → date,
number → integer, integer → number. Everything else is an error. `canCoerce`
answers the question; `coerce` performs the conversion and returns a failure
rather than throwing.

## Absence

`null` and `inapplicable` are **distinct** first-class values (§5.5), and
neither is the same thing as "empty":

```ts
import { UNKNOWN, INAPPLICABLE, isAbsent, isEmpty } from '@formscript/types';
```

`isEmpty` is about content — an empty string is empty. `isAbsent` is about
absence — an unknown or inapplicable value is absent.

## Field state

A field's state has three axes (§5.2): content, applicability and validity.
`deriveValidity` folds the constraint outcomes into it, and `satisfiesRequired`
answers the question the `required` constraint asks.
