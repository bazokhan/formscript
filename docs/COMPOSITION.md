# Composition, measured

The claim composition makes is that it changes nothing about what a form
means. A form written as one document and the same form written as a parent
and a set of shared modules produce the same output document, the same
validity states, the same validation error codes and the same render intents.

That claim is worth nothing unless it is measured, so this page holds the
measurement. Everything below is produced by

```bash
npm run measure:composition
```

and nothing below is written by hand.

## The two forms

`examples/composition/` holds one loan application in two shapes.

| | one document | composed |
|---|---|---|
| the loan application | `loan-monolith.forms` | `loan.forms` + four modules |
| the contact form | `contact-monolith.forms` | `contact.forms` + one module |
| the address block | written out in both | `modules/address.forms` |

The loan application is the §17.2 document, unchanged: the same fields, the
same rules, the same output block. The composed version moves four parts of
it into modules — the identity section, the address section, the income
fields and the guarantor group — and the parent includes them where they
were:

```forms
page "applicant" {
  label = t("applicant.page")
  include "./modules/identity.forms"
  include "./modules/address.forms"
}
```

The address module is shared with the contact form, which is the point of it:
two forms need the same address rules, and the rules are written once.

## The four surfaces

The four surfaces of a form are the four things a runtime produces: the
**field values**, the **validity states**, the **validation error codes** and
the **output document**. Spec-15.6 names them, because two runtimes have to
agree on all four. The presentation plane — the **render intents** — is
checked as well, because it is what a widget library draws.

Both forms are run with the same transactions: the four the §18.5 flagship
row uses, plus three that make the form answer more of itself.

```text
  the four surfaces of the form, and the presentation plane
    the same   the field values             24
    the same   the validity states           6
    the same   the validation error codes    6
    the same   the output document          14
    the same   the render intents           36
```

Every surface is the same. The composed form is the same form.

## What composition costs

Lines of form, and documents to keep:

```text
  the same form, two ways
    one document   loan-monolith.forms               294 lines
    composed       loan.forms + 4 modules                314 lines
```

Twenty lines more, and five documents instead of one. That is the honest
cost: composition is not free, and a form that is only one form should stay
one document.

## What composition saves

The address block, which both forms need:

```text
  the address block, which both forms need
    one document      2 copies  loan-monolith.forms, contact-monolith.forms
    composed          1 copy    modules/address.forms
```

One copy instead of two. When the postcode rule changes, the composed tree
has one place to change and two forms to check; the one-document tree has two
places to change, and nothing says which forms carry a copy.

## The cost of a change, seen

`formscript impact` is what sees it. The measurement changes the postcode's
type in a copy of the tree and asks the tool what breaks:

```text
  the cost of a change to that block
formscript impact — 8 documents, 4 modules, 1 changes
  changed modules/address.forms  postcode  string(2..10) → string(4..10)
            contact.forms reads postcode
            loan.forms reads postcode
1 breaking change
```

Both forms that read the postcode are named, and the exit code is 1, so a
build can fail on it.

## One module, two uses

The two forms above share a module, and the shared module is the same module
in both: same fields, same rules, same labels. What an applicant's address
and an employer's address do *not* share is their labels, and their
requiredness — one is required and the other is not.

A module may now declare parameters, and the form that includes it may give
them values:

```forms
include "./modules/address.forms" as applicant with {
  street_label = "Address of applicant"
}
```

The value is substituted when the module is merged, so the composed form
holds no parameter, and the four surfaces above are the same as they would
be for the hand-written form. [`PARAMETERS.md`](./PARAMETERS.md) has the
reasoning.

## What this does not claim

- It does not claim that composition is right for every form. It is right
  when two forms need the same part, and it costs twenty lines and four
  files when they do not.
- It does not claim that the change-impact report is complete. It compares
  the *contract* of a declaration — its type, its rules and its options —
  and it finds the consumers that read it. It does not find the code that
  reads a form's output outside FormScript.
- The second runtime has no equivalent of the impact report. A report only
  one implementation can produce is a report only one team can trust.
