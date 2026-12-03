---
title: Shorthand forms
description: The five shorthands FormScript writes the common case with, the long form each one expands to, and the errors that keep the two spellings from disagreeing.
summary: The short spelling of the common declarations, and the long form it means.
---

# Shorthand forms

Most declarations in a real form say the same four things: the type, that the
answer is required, a label whose key is the field's own path, and an `output`
entry that repeats the type. FormScript writes those in the header of the
block, and derives the rest.

Every shorthand is **sugar**. It expands while the document is parsed, to the
same abstract syntax the long form produces, and nothing after that point can
tell which spelling was written: the same analysis, the same evaluation, the
same output document, the same diagnostics. The long form is never removed and
never changes meaning, so every document written before the shorthands existed
keeps working unchanged. The rules are §4.17 of the specification, statements
[Spec-4.63](/reference/specification/#Spec-4.63) to
[Spec-4.69](/reference/specification/#Spec-4.69).

## The header

A block is a keyword, a name and a body. The **header** is what sits between
the name and `{`:

```ebnf
type_suffix ::= ":" type_ref
header_item ::= identifier        (* a boolean flag *)
              | string_literal    (* an inline label *)
```

The header carries three things, in this order: the type, the flag words, and
one label.

```forms
form applicant version = "1.1" {
  field full_name: string required "Full name"
  field age: integer "Age"
  field nickname: string hidden
}
```

A header belongs to the seven entity blocks: `field`, `choice`, `group`,
`repeat`, `section`, `state` and `page`. `action`, `source`, `relation`,
`namespace`, `validate`, `text` and `output` have no header.

## The shorthands, and the long form of each

| What it declares | Long form | Shorthand | Statement |
|---|---|---|---|
| the type of a field or choice | `field x { type = string }` | `field x: string` | Spec-4.63 |
| a boolean property set to `true` | `required = true` | `required` | Spec-4.64 |
| a label, with its text entry | a `text` entry plus `label = t("x")` | `"Label"` | Spec-4.65 |
| an enum option with no separate label | `"red" = "red"` | `red` | Spec-4.66 |
| the output document | an `output` block listing every field | no `output` block | Spec-4.67 |

## The type in the header

```forms
form applicant version = "1.1" {
  field age: integer
  choice colour: enum(red, green, blue) "Favourite colour"
}
```

is the same document as

```forms
form applicant version = "1.0" {
  field age {
    type = integer
  }

  choice colour {
    type = enum("red" = "red", "green" = "green", "blue" = "blue")
    label = t("colour")
  }

  text {
    "colour": "Favourite colour"
  }
}
```

Only `field` and `choice` take a header type, because they are the only blocks
that have a type of their own. A header type on any other block is
`E-SYN-10`, and a block that declares a type in the header and again in the
body is `E-CONFLICT-07`.

## Flag words

A bare identifier in the header sets that property to `true`. Five properties
can be written this way, and no others: `required`, `hidden`, `readonly`,
`overridable` and `inline`.

```forms
form applicant version = "1.1" {
  field consent: boolean required "I agree to a credit check"
  field internal_note: string hidden "Internal note"
}
```

The header ends at the first token that is neither a flag word nor a string
literal, so two fields can follow one another with no separator:

```forms-fragment
field city: string field postcode: string
```

That rule has one consequence worth knowing. A block with nothing but a header,
followed by a statement that begins with a flag word, needs a semicolon:

```forms-fragment
field nickname: string; hidden = true
```

Without the semicolon, `hidden` reads as the next block's header and the
document does not parse. A flag that is not valid for the block it is on is
`E-PROP-02`, the same code the body attribute would produce; `inline`, for
example, is not a property of a `field`. A flag and a body attribute of the
same name in one block are `E-CONFLICT-08`.

## The label in the header

A string literal in the header is the entity's **visible label**, and it
expands to two things: a `text` entry whose key is the entity's own data path,
and a `label` attribute that reads that key through `t()`.

```forms
form applicant version = "1.1" {
  section identity "Identity" {
    group applicant "Applicant" {
      field full_name: string "Full name"
    }
  }
}
```

The keys follow the data path: the group's label is keyed `applicant` and the
field's `applicant.full_name`, because a `section` introduces no data level, so
`identity` is not part of either. A section's or a page's own label is keyed by
its own name.

Because the text entry is synthesised, the label is **translatable**: it is the
same key a written `text` block would use, so adding a second language means
writing a `text` block for that key and changing nothing else. This is why the
inline label does not warn the way `label = "Full name"` written in the body
does (`W-TEXT-01`): the text is in the catalogue, not in the logic.

A header carries at most one string literal; a second is `E-SYN-11`. On a
`page` the name is the first string literal and the label is the second:

```forms-fragment
page "applicant" "Applicant" {
  field full_name: string
}
```

An inline label together with a `label` attribute in the body is
`E-CONFLICT-08`, and a synthesised key that collides with a written `text`
entry is `E-SYN-08`.

## Compact enum options

In an `enum` option list, an option may be written as a bare identifier:

```forms
form applicant version = "1.1" {
  field colour: enum(red, green, "other" = "Other (specify)") "Colour"
}
```

`red` expands to `"red" = "red"`: the key and the label are the identifier's
own text. The two forms mix freely in one list, which is what the third option
above does. A key that is not a valid identifier, such as `Other (specify)` or
a key with a space in it, uses the string form.

## Derived output

A `form` with no `output` block submits everything: its output document is the
full projection of every declared `field`, `choice` and `repeat`, in
declaration order, each at its own data path and with its declared type.

```forms
form applicant version = "1.1" {
  field full_name: string required "Full name"
  field age: integer "Age"
}
```

That form's output document has two keys, `full_name` and `age`, with the types
the fields declare. Before version 1.1 a form with no `output` block projected
an empty document, which submitted nothing; no conforming document relied on
that, because it was never useful.

An `output` block is still how a form **restricts** what it submits (a field
not listed is not submitted) or **renames** it. [Section 13 of the
tutorial](/guide/tutorial/the-output-document/) is about the output document
itself.

## A pair, both spellings

The same form, written twice. Long form:

```forms
form loan version = "1.0" {
  text {
    "applicant.name": "Full name"
    "applicant.income": "Annual income"
    "term": "Term in months"
  }

  group applicant {
    field name {
      type = string
      label = t("applicant.name")
      required = true
    }
    field income {
      type = number
      label = t("applicant.income")
      validate { min = 0 }
    }
  }

  field term {
    type = integer
    label = t("term")
    value = 60
  }

  output {
    applicant.name: string
    applicant.income: number
    term: integer
  }
}
```

Shorthand:

```forms
form loan version = "1.1" {
  group applicant "Applicant" {
    field name: string required "Full name"
    field income: number "Annual income" {
      validate { min = 0 }
    }
  }

  field term: integer "Term in months" {
    value = 60
  }
}
```

The two expand to the same abstract syntax. The `text` block, the three `type`
lines, the three `label` lines and the `output` block are all derived.

## When to write the long form

The shorthand covers the common case, and the long form stays for the rest:

- **Translations.** An inline label supplies the default locale only. A label
  that has to be in Arabic and English needs a `text` block, and a `label =
  t("…")` that reads it.
- **A restricted or renamed output.** Write the `output` block.
- **Any property that is not a flag.** `value`, `default`, `hint`,
  `placeholder`, `when`, `options` and the rest are written in the body.
- **A header-only block followed by a flag word.** Add the `;`, or write the
  property in the body.

## Errors the shorthands can produce

| Code | What it means |
|---|---|
| `E-CONFLICT-07` | the header and the body both declare the type |
| `E-SYN-10` | a header type on a block that has no type of its own |
| `E-PROP-02` | a flag word that is not a property of that block |
| `E-CONFLICT-08` | the header and the body declare the same property |
| `E-SYN-11` | a header carries more than one inline label |
| `E-SYN-08` | the synthesised text key collides with a written one |

## Version

The shorthands are language version **1.1**, specification revision 28. A
document that uses any of them should declare `version = "1.1"`. A runtime that
implements only version 1.0 rejects such a document with a syntax error rather
than guessing, because the tokens do not fit the 1.0 grammar.

The [examples page](/guide/examples/) has a document written entirely this way,
`shorthand.forms`, which uses all five shorthands and declares no `output`
block at all.
