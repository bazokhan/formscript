# Parameterised modules

Composition reuses a module by *path*: the same module included twice is two
groups under two names. What it cannot do is reuse a module with different
*content*. An applicant's address and an employer's address are the same
shape with the same rules, but they are not the same form: one is required,
the other is not; one is labelled "Address of applicant", the other "Address of
employer".

Today the only way to get that is to copy the module file and edit the copy,
which is exactly the duplication composition exists to remove.

So: a module may declare **parameters**, and the form that includes it may
give them values.

```forms
// modules/address.forms
form address version = "1.0" {
  param street_label = "Street"
  param street_required = true

  field street {
    type     = string
    label    = street_label
    required = street_required
  }
}
```

```forms
// loan.forms
include "./modules/address.forms" as applicant with {
  street_label = "Address of applicant"
}
include "./modules/address.forms" as employer with {
  street_label = "Address of employer"
  street_required = false
}
```

One module, two uses, two sets of values. The second document is not a copy
of the first with the labels changed; it is the first document with values
supplied.

## The mechanism: substitution at composition time

The decisive question is *when* a parameter's value takes effect. Two answers
were available.

**A parameter as a runtime constant.** The parameter stays in the merged
form. A reference to it evaluates to its value when the form runs. This is
the more expressive answer: the module could be analysed and run on its own,
and the parameter would be part of the form's vocabulary.

**A parameter as a compile-time substitution.** When the module is merged,
every reference to a parameter is replaced by the parameter's value, and the
parameter declarations are removed. The merged form contains no parameter at
all.

FormScript takes the second. The reason is the guarantee it buys:

> **A composed form is an ordinary form.** The merged document contains no
> trace of the composition. It is the same tree an author would have written
> by hand, and the runtime of the merged form is the runtime of an ordinary
> form.

That is testable, and the test is the same measurement
[`COMPOSITION.md`](COMPOSITION.md) already makes: the field values, the
validity states, the validation error codes, the output document and the
render intents of a parameterised composition are the same as those of the
equivalent hand-written document. Nothing about the data plane changes, in
either runtime, because neither runtime ever learns that parameters exist.

The first answer would have put a new declaration kind into the scope model,
the type checker, the evaluator and the form model of two runtimes, for a
benefit — running a module standalone — that the command line already provides:
`formscript lint modules/address.forms` composes the document with its
default values and analyses the result.

## The rules

1. A `param` declaration names a parameter of the document that declares it
   and gives it a value. It is written at the top level of the form body,
   because a parameter belongs to the module as a whole; written inside a
   group it would look as though it belonged to that group.

2. A parameter's value is the value the including form supplies, and its
   declared value when the including form supplies none. A parameter with
   neither is an error.

3. Every value of a parameter is a **literal**. A supplied value may also be
   the name of a parameter of the including document, because a document's
   parameters are resolved before the includes it writes are expanded — so
   the value is a literal by the time it is used.

   The literal rule is what makes substitution safe. A value is written in the
   including form's scope and lands in the module's scope. A literal has no
   scope, so it cannot be captured by a name the module happens to use. A
   value that were an expression could be captured, and two implementations
   could disagree about the result.

4. A parameter's name must not be used by any other declaration or binding in
   the document that declares it. The substitution is by name, so the name has
   to mean one thing in the document.

5. The merged form contains no parameter. See above.

## What this does not do

- **A parameter cannot be computed.** No arithmetic, no function call, no
  reference to a field. Only literals, and the name of a parameter of the
  including document. A module that needs a value that depends on the form
  does not need a parameter for it: a module may already read the fields of
  the form that includes it, because reference resolution walks outward
  (Spec-6.20).

- **A parameter cannot vary the shape of the module.** It cannot add a field
  or remove one. It changes values, not structure. A module whose *shape*
  varies is two modules.

- **The same module cannot be included twice with the same alias and the same
  path.** Two inclusions of one module under one alias are two declarations of
  the same name, which is a duplicate (Spec-4.50). Use two aliases.

## The alternatives that were rejected

**A parameter block — `params { street_label = "Street" }`.** Rejected: the
block would have to be a block with no name, and the language's blocks all
have names. A statement that carries its own name is the honest shape.

**Qualified references — `param.street_label`.** Rejected: it needs either a
new hard keyword, which costs the word `param` to every author forever, or a
soft keyword whose meaning depends on what follows it. Bare names are how the
language already refers to things, and the conflict rule above keeps them
unambiguous.

**Runtime constants.** Rejected for the guarantee above. It is the more
expressive design, and a later revision could add it without breaking
anything here, because a parameter that has been substituted away cannot be
distinguished from one that never existed.

**Arbitrary expressions as values.** Rejected: the capture hazard, and the
disagreement hazard that comes with it. The literal rule is one sentence and
two runtimes can agree on it without a type system.

**Substitution at the text level.** Rejected: it was already rejected for
includes (Spec-4.48). A form is a tree, and two trees spliced textually are
not two forms any more.

## Where this lives in the specification

§4.16, statements `Spec-4.54` to `Spec-4.61`. The errors are `E-SYN-09`
(a parameter declaration in the wrong place), `E-REF-05` (an unknown
parameter), `E-REF-06` (a parameter with no value), `E-REF-07` (a parameter
name already used) and `E-REF-08` (a value that is not a literal).
