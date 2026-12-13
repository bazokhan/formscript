# FormScript — Language Specification

**Version 1.1.0** · Normative · Single-file, self-contained

> FormScript is a declarative language for describing form experiences that behave
> identically on any platform. One source file renders on web, mobile, and desktop,
> and produces the same data, the same validation results, and the same
> validation *codes* everywhere. The text shown to a person is locale-dependent
> and is not part of the data-plane guarantee (Spec-12.9).

**Status of this document.** This specification is normative and self-contained:
the grammar (§4) is machine-checkable, the evaluation algorithm (§9) is given in
pseudocode, and every normative claim uses RFC 2119 keywords. Where a runtime
has a genuine choice, the choice is stated explicitly and named. §18 is
executed against the reference implementation that accompanies this
specification, and the revision history below records every change to the
normative text.

---

## Table of contents

1. [Introduction and design goals](#1-introduction-and-design-goals)
2. [Conformance](#2-conformance)
3. [Lexical structure](#3-lexical-structure)
4. [Grammar](#4-grammar)
5. [Type system](#5-type-system)
6. [Expressions](#6-expressions)
7. [Entities](#7-entities)
8. [Properties](#8-properties)
9. [Reactive evaluation model](#9-reactive-evaluation-model)
10. [Validation model](#10-validation-model)
11. [Remote data and actions](#11-remote-data-and-actions)
12. [Internationalization](#12-internationalization)
13. [Accessibility](#13-accessibility)
14. [Error catalogue](#14-error-catalogue)
15. [Conformance levels and the renderer contract](#15-conformance-levels-and-the-renderer-contract)
16. [Versioning and extension](#16-versioning-and-extension)
17. [Worked examples](#17-worked-examples)
18. [Grammar conformance suite](#18-grammar-conformance-suite)
19. [Migration from the legacy form format](#19-migration-from-the-legacy-form-format)
20. [Appendix: reserved words](#20-appendix-reserved-words)
21. [Appendix: implementation checklist](#appendix-implementation-checklist)

---

## Revision history

### r29 — 2026-12-13

The code learned four things at the boundary that the text did not say, and two
of them had no code to report.

| # | Change | Reason |
|---|---|---|
| 1 | §11: new Spec-11.13 (the identity of a submission on the wire) | Spec-11.12 said a runtime assigns the identity of a submission and preserves it across a retry, and said nothing about how it reaches the receiver. An identity that stays inside the runtime cannot make a retry a repeat, so the header it travels in, the default name, its stability across the attempts of one submission and the host's right to name another header are now stated |
| 2 | §11: new Spec-11.14 (the version a write was based on) | a write that carries no version overwrites whatever the server holds, and no statement mentioned a precondition, so two hosts that read one record and write it back were a lost update decided by whichever store they happened to use |
| 3 | §11: new Spec-11.15 (a submission body is the whole document) | the body was defined as the whole `$form.output` in one place and nothing drew the consequence: a submission is a replacement and never a patch, which is the difference between a receiver that merges and a receiver that overwrites |
| 4 | §11: new Spec-11.16 (a submission the form does not allow) | `submittable` is a judgement the engine computes (Spec-10.13) and nothing required the sending runtime to consult it, so a host could send a form its own engine called invalid |
| 5 | §9: new Spec-9.16 and Spec-9.17 (the transaction journal) | the audit trail was a package decision rather than a statement, so two runtimes could record one history in two shapes and hash it two ways. §9 now fixes the fields, their order and what the hash covers, and Spec-9.17 requires two runtimes that record a journal to agree on it |
| 6 | §14.6: `E-IO-05`, `E-STATE-02` | the two refusals above had no code of their own: a write refused for a stale version and a submission refused for an invalid form were both reported as `E-IO-02`, "action failed", so a host could tell a conflict from a failure only by reading a message |
| 7 | no language feature is added, so the language version stays 1.1.0 | every statement in this revision describes behaviour a runtime already has at the boundary; a document that parsed before r29 parses after it, and no field, type, constraint or expression changes meaning |

### r28 — 2026-12-03

The declarations authors write most were written out long, even where one
spelling dominated the corpus.

| # | Change | Reason |
|---|---|---|
| 1 | §4.2 and §4.17 (new), Spec-4.63 – Spec-4.69: shorthand forms — a positional type (`field age: integer`), boolean flags (`field name: string required`), an inline label (`field age: integer "Age"`, text key derived from the data path), compact enum options (`enum(r, g, b)`), and a derived output projection when no `output` block is written | the corpus of 219 forms (~27.8k lines) declares 2949 fields with 3299 `type =` lines and 3448 `label = t(…)` lines whose keys usually equal the field's own data path, 631 `required = true` lines, and an `output` block that re-lists every field with its type yet again. Each shorthand expands to the long form's abstract syntax during parsing, so no construct is removed, no downstream phase changes, and a document in either form behaves identically |
| 2 | §14.2: `E-SYN-10`, `E-SYN-11`; §14.3: `E-CONFLICT-07`, `E-CONFLICT-08` | the block header needs its own misuse and duplicate diagnostics |
| 3 | §18.1, §18.2, §18.4: shorthand cases | the conformance suite pins the expansion |
| 4 | §16.1: a MINOR release may add shorthand forms | the shorthand layer is a minor-version addition: it adds spellings and removes none |

### r27 — 2026-10-27

A failed source and a source that yielded nothing were the same state.

| # | Change | Reason |
|---|---|---|
| 1 | §14.6: the `E-IO-01` row now cites Spec-11.11 and says that the fields that depend on the source are left without a choice set | Spec-11.11 says that a source that fails to resolve leaves the fields that depend on it without a choice set and that the failure is reported as `E-IO-01`, and that a field whose source failed is not in the state of a field whose source yielded no values. Neither runtime reported the failure: the choice set of a field whose source failed was empty and not pending, which is exactly what a source that yielded nothing leaves behind, so the two states the statement tells apart were the same state. The catalogue named the code and said nothing about where it comes from, so the row now cites the rule it implements |

### r26 — 2026-10-27

A date on the wire contradicted itself, a warning stopped a form, and the
closing line had drifted.

| # | Change | Reason |
|---|---|---|
| 1 | §4.10: Spec-4.46 now says that a `date` or a `datetime` that was entered as text is serialised as that text, and that a `date` or a `datetime` the runtime computed is a moment | the sentence "a `date` is serialised as `YYYY-MM-DD`" and the sentence "a `datetime` that the runtime computed — a moment, such as the result of `now()` or `today()` — is serialised in UTC with exactly three fractional digits" pull in different directions for the result of `today()`, which is both a date and a moment. Spec-6.35 says that `today()` returns the UTC *date* of the transaction timestamp, and Spec-6.56 says that only a date or a datetime a runtime computed is a `date` rather than its own source text. Both runtimes serialise a computed date as the instant, and the rationale of the statement had said so all along; the normative sentences now say it too, and no statement number moves |
| 2 | §5.2.1, Spec-5.11, Spec-10.13 and Spec-10.18: only a constraint of severity `error` invalidates a field or blocks submission | §10.5 said that a `warning` does not block submit, and the rest of the chapter made every failing constraint invalid whatever its severity. Both runtimes blocked submission on a `warn` constraint, so the flagship loan example could not be submitted by a high-income applicant. The words now agree with each other |
| 3 | the closing line names revision r26 | it named r24 while the text was at r26. The r19 revision had found the same drift and fixed it by hand, and said that the line was the one thing in the file that could drift unnoticed because nothing checked it. Something checks it now: the specification linter compares the closing line with the revision history and fails when the two disagree |

### r25 — 2026-10-26

A field's choice set constrained nothing. Spec-4.24 said that `options`
constrains a field's value to one of the option keys, and no runtime enforced
it: a field that declared `options = ["a" = "A"]` accepted the value `z`, the
form was valid, and the output document carried `z`.

| # | Change | Reason |
|---|---|---|
| 1 | §10: new §10.7 and Spec-10.30 – Spec-10.31 | Spec-4.24 said that `options` constrains the value and never said what a value outside the set is — not a code, not a validity, not an output rule. Two runtimes could enforce it and report it differently, or not enforce it at all, and both of the implementations did not enforce it |
| 2 | §10: new §10.8 and Spec-10.32 | nothing said what a constraint over a field that holds nothing does. Both implementations judged a value-based constraint against nothing, and the words did not say whether that was a pass or a silence |
| 3 | §4.7: Spec-4.24 and Spec-4.27 now point at §10.7 | the rule and its consequence were in two places and neither pointed at the other |
| 4 | §14.6: the `E-STATE-01` row now cites Spec-7.4 | the row cited §7.1, which is where `field` is defined; the rule it describes is the statement about a derived field |
| 5 | §14.6: a table of the constraint kinds and the codes they report | the messages carried the mapping and the catalogue did not, so a runtime that reported the same failure under another code agreed with the other runtime on everything else and still disagreed on the code |

### r24 — 2026-10-26

A field whose content is `unparsed` holds raw input the type refused. Three
statements said what that means — the content is retained, the field reads as
`null`, the field is invalid by type finding — and the derivation of validity
could not produce `invalid` from it. A runtime could therefore judge a form
that held a typing error valid, submittable, and report no code for it.

| # | Change | Reason |
|---|---|---|
| 1 | §5.2.1: the `invalid` row of the validity table now names the content axis | the table listed the constraint axis only, so a field holding a type-refused answer had no way to be invalid |
| 2 | Spec-5.11: the derivation now yields `invalid` when the content is `unparsed` or `failed` | the derivation was where the hole was: three statements wanted `invalid` and no combination of applicability and constraint outcomes could produce it |
| 3 | Spec-5.6: the type finding is reported against the field, and the field is invalid | the statement named the code but not what a runtime must do with it, so two runtimes could report the finding differently, or not at all |
| 4 | Spec-4.35: the sentence on `unparsed` and `failed` now cites the invalidity | the output rule already refused to produce a document for these contents; the words now say why the form is not submittable |
| 5 | Spec-10.13: the rule now reads "every active field is valid", with a `pending` field carved out | "every active, **required** field" let a field that was not required but held the wrong type pass, which contradicted Spec-4.35, and the carve-out keeps Spec-10.14's two rules intact |
| 6 | §14.6: the `E-EVAL-05` row now says the finding is reported against the field | the row said the field is invalid by type finding but not where the finding is reported, so a host could not show it beside the field it belongs to |

### r23 — 2026-10-26

A parameter's value was a property of the document that declared it. Two
`include`s of one module could not take two values, because the document
declares one.

| # | Change | Reason |
|---|---|---|
| 1 | §4.16: Spec-4.55 and Spec-4.56 now say that the value is the value supplied at the `include` that names the document | a parameter's value belongs to the `include`, not to the document: one module included twice is two uses, and each use may have its own value. Both implementations already read it that way, and the words now say it |
| 2 | §4.16: the rationale says that a module which needs a value that depends on the form reads the form's fields instead (Spec-6.20) | the rule that a value is a literal reads, on its own, like a dead end. It is not: the thing to reach for is the form's own fields, and the reader is told so in the place where the rule is |

### r22 — 2026-10-26

A module could be reused in several forms, but not with different values in
each: an applicant's address and an employer's address were either the same
shape or two copies of the same file.

| # | Change | Reason |
|---|---|---|
| 1 | §4: new §4.16 and Spec-4.54 – Spec-4.62 added at the end of §4 | composition reuses a module by path, and the path was the only thing that could vary between two uses of one module. A module that needs different labels, different requiredness or different defaults in two places had to be copied into two files, which is the duplication composition exists to remove |
| 2 | §14.2: new `E-SYN-09` | a parameter belongs to the module as a whole, and a declaration written inside a block reads as though it belonged to that block — a difference that is not visible in the document |
| 3 | §14.3: new `E-REF-05` to `E-REF-09` | an unknown parameter, a parameter with no value, a parameter name already used, a value that is not a literal and a document that was never composed are five different mistakes, and a runtime that reported one of them as another would send the reader to the wrong place |
| 4 | §2.3: item 18 added to the static-error commitment | the list is normative and exhaustive for what must be caught before any evaluation, and a parameter that has no value cannot be evaluated at all |
| 5 | §18.7: seven rows added — `parameterized`, `parameterized-supplied`, `parameterized-twice`, `parameter-unknown`, `parameter-no-value`, `parameter-not-literal`, `parameter-name-clash` | the behaviour of §4.16 cannot be tested by a row that holds a single document: a parameter only means something where a module is included with a value |
| 6 | §3.5, §4.14 and §20: `param` and `with` added to the soft keywords | the two words are needed to write a parameter and to supply a value, and a soft keyword is the only kind of reserved word that does not cost an author the word forever |

### r21 — 2026-10-26

The merge point of an `include` was only defined for the top level of the form
body, and the grammar allows an `include` anywhere a statement may be written.

| # | Change | Reason |
|---|---|---|
| 1 | §4.15: new Spec-4.53 | Spec-4.50 said an include "merges them at the level of the statement that names them", which fixes the merge point but not the *path* the merged declarations take — and the output document is a flat projection keyed by path (Spec-4.10), so a module merged one level too deep produces an output document whose keys are wrong. Two runtimes could read the same sentence, place the module at different paths, and disagree about every key |
| 2 | §18.7: three rows added — `nested`, `nested-aliased`, `nested-section` | the behaviour of Spec-4.53 cannot be tested by a row that holds a single document: the merge point is the thing being tested, and it only exists when the module is merged inside a block |

### r20 — 2026-10-26

The `include` directive had no semantics. The grammar had it, the parser read
it, and nothing said what it did.

| # | Change | Reason |
|---|---|---|
| 1 | §4: new §4.15 and Spec-4.47 – Spec-4.52 added at the end of §4 | Spec-4.2 said an `include` "names a file to be merged into the current document", which is not a definition. It did not say how the path is resolved, what is merged, where it is merged, what the alias does, what may be merged, or what happens when a document includes itself. Two implementations could have read the same sentence, merged different trees, and produced different output documents from the same pair of files — and a composition rule that two runtimes read differently is not a composition rule, it is a coincidence |
| 2 | §14.3: new `E-REF-04` | a cycle between documents is neither a computed cycle (`E-CYCLE-01`, which is about the dependency graph of one document) nor a missing target (`E-REF-03`), and the code is the interface (Spec-18.3): a runtime that reported a document cycle as a missing file would send the reader looking for a file that is there |
| 3 | §2.3: item 17 added to the static-error commitment | the list is normative and exhaustive for what must be caught before any evaluation, and a document that names a file which cannot be read cannot be evaluated at all |
| 4 | §18: new §18.7 and Spec-18.5 | §18 is the minimum test surface a conforming implementation must pass, and the semantics of an include cannot be tested by a row that holds a single document: the file the row names has to exist for the row to mean anything |

### r19 — 2026-10-25

The closing line of the document named a revision that had been overtaken eleven times.

| # | Change | Reason |
|---|---|---|
| 1 | the closing line now names version 1.0.0 and revision r19 | the file ended with "*End of specification. FormScript.0-draft r7.*" while the text was at r18. A reader who opened the file was told they were reading r7 — eleven revisions of normative text behind the text actually in front of them — and the "0-draft" named a version that was never published. It was the one line in the file that could drift without anything noticing, because nothing checked it |

### r18 — 2026-10-25

A gap found by writing an oracle: the expected outputs read out of the specification
rather than out of an implementation.

| # | Change | Reason |
|---|---|---|
| 1 | §9: Spec-9.12 reworded in place | the list of what a change to the shape of a `repeat` recomputes did not include the applicability of the entities the repeat holds. Spec-8.2 decides applicability with an *if and only if*, so an element added to a repeat without its guard being read is applicable whatever its guard says, and the same field with the same guard is inapplicable in one element and applicable in the next |
| 2 | §6.3: Spec-6.20 reworded in place | a dotted path was read as a member of the value of the entity it starts at, while the dependency graph read it as the field it names. The two disagree about when the value changes, and the value a guard saw was the group's composition as it stood when the group was last composed, so a change to the member did not reach the guard. The text now says which of the two readings holds, and it is the one the graph already used |

### r17 — 2026-10-25

A question about the scope of a `state` that the text answered in two ways.

| # | Change | Reason |
|---|---|---|
| 1 | §8: Spec-8.7 reworded in place | the sentence said a `state` name is visible "exactly as a field name is", but a field's name lives in the scope that declares it, while a `state`'s name lives in the form root scope wherever the block is written. A `state` written inside a group was visible in two ways at once, and the text said nothing about two states of the same name or about a state that shadows something other than a field |

### r16 — 2026-10-25

A gap found by asking the same question of two runtimes: the specification never
said what `typeOf` answers.

| # | Change | Reason |
|---|---|---|
| 1 | §6: new Spec-6.56 added at the end of §6 | nothing said what `typeOf` returns, so two runtimes answered the same question differently: one called a duration literal a `duration` and the other called it a `string`, and one called the decimal `1.0` a `number` while the other called it an `integer`. The answer is the type of the **value**, which is the one thing the two runtimes can be made to agree on, and the error value propagates rather than being named |

### r15 — 2026-10-25

Two gaps found by writing the engine tests of the second runtime: the dialect of
the regular expressions did not say what a property name is, and the dependency
graph did not say what the path of a form-state builtin is.

| # | Change | Reason |
|---|---|---|
| 1 | §6: Spec-6.40 amended — the word-boundary assertions `\b \B` are part of the dialect, and a property name is a General_Category when it is a category code or a long name and a Script otherwise | the dialect named the constructs but not the spellings, so one runtime took `\p{Greek}` to be a Script and the other took `\p{Script=Greek}` to be the only spelling of one. The specification names RE2's syntax, and RE2 spells a Script with a bare name |
| 2 | §6: Spec-6.37 amended — `filledFields()` lists the fields whose content is `value` | the text said "not empty", which would list a field whose content is `unparsed` or `failed`; such a field holds no answer, and a form that asks which questions are answered must not count it |
| 3 | §9: new Spec-9.15 added at the end of §9 | nothing said what the dependency graph does with the path a form-state builtin is given, so `isActive(path)` and `isOverridden(path)` answered with the state of the last evaluation of their expression rather than the state of the form. A path named as the argument is a read of that path, and `filledFields()` reads the state of every field and therefore has no edge |
| 4 | §9: the list of nodes in Spec-9.3 now names the effective content of an overridable derived field | the content of an overridable field is the manual value while its source is `manual` and the computed value otherwise (Spec-8.20), and the graph needs a node for it, or a reader of the field would not see the override |

### r14 — 2026-10-25

Two gaps found by comparing the output documents of two independent runtimes over
the whole corpus. Neither was about the engine: one was about how a path is read,
and one was about the wire form of a moment.

| # | Change | Reason |
|---|---|---|
| 1 | §6: new Spec-6.55 added at the end of §6 | the specification never said how a path of more than one segment is read. One runtime resolved every segment by declaration, so `repeat.items.name` read the first element of the repeat; the other read the segments as members of the value, so the same path read nothing. The same form therefore meant two different things, and the corpus depends on the second reading |
| 2 | §4: new Spec-4.46 added at the end of §4 | nothing said how a `date` or a `datetime` value reaches the output document, so two runtimes could have written the same instant in two different strings and produced different output documents from the same form |

### r13 — 2026-10-25

A gap found by running the corpus through the engine with every field answered.
The output projection of a `repeat` had never been specified.

| # | Change | Reason |
|---|---|---|
| 1 | §4.10: Spec-4.33 now says that an `output_path` may name a declared field, a declared `choice` or a declared `repeat` | the sentence said "a declared field", but the analyzer has always accepted a `repeat` and more than a hundred converted questionnaires in the corpus project repeats, so a runtime that read it literally would have rejected documents the corpus ships |
| 2 | §4: new Spec-4.45 added at the end of §4 | nothing said what an output entry that names a `repeat` projects, so two runtimes could have produced different output documents from the same form, and the numbers inside a projected repeat had no specified wire form (Spec-4.36) |

### r12 — 2026-10-24

Defects found by writing the language a second time. A second implementation, written
against this specification rather than against the first one, disagreed with it in
three places: two were the first implementation's, and one was a gap in this
specification.

| # | Change | Reason |
|---|---|---|
| 1 | §5: new Spec-5.46 added at the end of §5 | the specification said when a 29 February anniversary falls, but never said how `weekday` numbers the days, what `age` counts, or what an unrecognised unit of `dateAdd` is. Two runtimes could not agree on a value this specification had left open, which is the one thing this specification exists to prevent |

### r11 — 2026-10-24

Defects found by converting the same real questionnaires into FormScript a
second time and asking what the sources were actually saying. The first pass
recorded what could not be carried over; this one asks whether the language
*should* be able to say it, and where the answer is that the language is right
and the converter was wrong.

| # | Change | Reason |
|---|---|---|
| 1 | §6.4: `position()` added to the builtin list, and new Spec-6.54 added at the end of §6 | the corpus holds 30 expressions that ask which element of a repeating group they are in. A language that can repeat a group but cannot number its elements cannot carry a household roster: every row was the same row as far as the language was concerned |
| 2 | §9: new Spec-9.14 added at the end of §9 | an element that asks for its own position would depend on the repeat's value, which is composed of the elements themselves, and the graph would have had a cycle where the language has none |
| 3 | §11: new Spec-11.12 added at the end of §11 | the corpus holds 52 calculations that mint the identity of a submission inside the form. A document that computes its own identity cannot keep it stable across a retry, and two runtimes evaluating the same document can compute different identities for it. The identity of a submission belongs to the runtime that sends it |
| 4 | §18.3: three rows added for `position()` | the suite had no row that asked an expression about the element it is evaluated for, so a runtime that answered `1` everywhere, or that answered the count of the repeat, passed every row it had |

### r10 — 2026-10-24

Defects found by stating properties of the language and checking them against
the implementation, rather than by trying the cases the specification happens
to name. A property holds for every input the generator can produce; the
specification's own suite holds for the rows it lists. A row that is missing
leaves a whole class of behaviour unchecked.

| # | Change | Reason |
|---|---|---|
| 1 | §18.3: three rows added for `x is between 18 and 75` with `x = 30`, `x = 18` and `x = 80` | the suite tested `between` only with an absent operand, so a runtime that compared the *upper* bound in the wrong direction passed it. `between` is `x >= a and x <= b` (Spec-6.13), and the suite now says so with a value, with a bound, and with a value above the bound |

### r9 — 2026-10-24

Defects found by converting seventy-three real questionnaires from thirteen
publishers into FormScript and checking every conversion. The corpus is the
instrument: a document the language cannot state is a gap in the language, and
this revision closes the ones that were genuinely the language's to close. Each
change below was made because the corpus produced a real document that the
previous text could not express.

| # | Change | Reason |
|---|---|---|
| 1 | §7.1: the sentence "The leaf. Holds exactly one value of one type." replaced, and new §7.6 added with Spec-7.16, Spec-7.17 and Spec-7.18 | the corpus holds 727 questions that have both an answer and child questions. The grammar always allowed a block inside a block, and the reference implementation always accepted and evaluated one — but the single word "leaf" forbade it, so a question with sub-questions had no form at all |
| 2 | Spec-7.9: a `repeat` MAY omit `max`, and the default maximum is 100 | the corpus holds 82 repeating groups that carry no upper bound. The only reason `max` was mandatory was the cost model (§6.6), and a default of 100 is a bound the cost model can use |
| 3 | §8.1: `hidden` added to the common properties, and new §8.12 added with Spec-8.32 and Spec-8.33 | the corpus holds 221 items marked hidden. The language had no way to say "not on screen", so each one became an ordinary question and its purpose was lost |
| 4 | §8.1: `readonly` added to the `choice` row | the corpus holds 16 read-only choices. A `choice` is semantically a field (Spec-7.13) but had no `readonly` property, so the marking could not be carried |
| 5 | §7.6: Spec-7.17 states that a composite field's `when` gates its descendants | the rule follows from §8.2, which already requires every enclosing entity to be applicable, but it had only ever been written for a `group` (Spec-7.7). A field with children needed it stated |
| 6 | §14.3: `E-PROP-07`'s note no longer names `max`, and `E-PROP-08` added | a `repeat` no longer requires `max`, so the code's note named a property that is no longer required; and `hidden` is read statically, so a value that is not a boolean literal needs a code of its own rather than being silently read as `false` |
| 7 | Spec-6.28: the one-argument form of `count` returns `0` for an absent collection | `count` was listed as absence-aware but said nothing about what it does with an absent argument, so two implementations could answer differently. The corpus found the question: a calculated field that counted an unanswered collection had to have one answer |

### r8 — 2026-10-24

Defects found by reading this text against the reference implementation and
against itself. Each was found by checking a claim the text makes — by
implementing it, by checking that a citation resolves, or by reading the
sentence — and not by changing what the text is for.

| # | Change | Reason |
|---|---|---|
| 1 | §4.10: Spec-4.36 now says a `number` or an `integer` is serialised as a JSON string carrying the canonical decimal form, and that there is no second wire form | the statement let a runtime emit a JSON number when it could, and required it to declare when it could not, so one form could serialise as `36` or `"36"`, and Spec-15.6 — which compares output documents byte for byte — had nothing to compare |
| 2 | §2.3: Spec-2.4 now says only that a `$`-path is exempt from static reference checking; the runtime semantics move to Spec-6.23 | the two statements said the same thing in different words, so a reader had to know which one governed |
| 3 | §6.3: Spec-6.23 now says that a `$`-path that does not resolve yields `null`, and requires the runtime to report every unresolved path as the warning `W-REF-01` | a typo in a `$`-path was indistinguishable from a field that had not been answered, and the text did not say so |
| 4 | §14.7: `W-REF-01` added to the warning catalogue | a warning code that is not in the catalogue has no defined meaning and no defined severity |
| 5 | §2.5: the citation `§2.4` is repointed to `Spec-2.4` | there is no `§2.4` — the statement is in §2.3 — and a section number can be renumbered where a statement number cannot (Spec-1.1) |
| 6 | §3.7: Spec-3.15 no longer lists `==` among the tokens the lexer MUST lex as single tokens | `==` is already a single token in §4.3, so the list named one token twice |
| 7 | §6.4: Spec-6.33 cites `Spec-5.28` instead of `§5.6` | Spec-5.28 is the statement that defines the rounding, and §5.6 is the section that holds many others |
| 8 | §7.5: the rationale's `§4.26–§4.28` is repointed to `§4.7 and §8.1` | it pointed at three sections that do not exist, so the note said nothing about the rules it was explaining |
| 9 | §8.9: Spec-8.20's sentence about the path of a field inside a `section` is rewritten | as written, it said a field is "addressed as `address` is not a valid path prefix", which is not a sentence |
| 10 | §10.6: Spec-10.25 cites `Spec-5.10` instead of `Spec-5.26` | Spec-5.26 is about the representation of a number, not about what a constraint binds |
| 11 | §15.1: the Level 4 row cites `Spec-15.6` instead of `§15.4` | Spec-15.6 is the statement that defines multi-platform conformance |
| 12 | The r6 entry's note about the `options` source no longer names a section that never existed | it cited `§11.7`, a forward reference to a section that was never written, and a historical note that cites a number that does not exist silently acquires a new meaning (r7, item 9) |

### r7 — 2026-10-22

Defects found while building the reference implementation against this text. Each
was found by implementing the text and observing that the text could not be
satisfied, or could not be checked.

| # | Change | Reason |
|---|---|---|
| 1 | §4.5: `inapplicable_literal ::= "inapplicable"` added, and added to the `literal` production | `inapplicable` is a hard keyword and a literal kind (§3.6), but no production could produce it, so no document could contain the value the rest of the specification requires |
| 2 | §4.5: `duration_literal` rewritten over new `iso_date` and `iso_time` productions | the previous EBNF admitted only `P<d>D`, `P<d>Y<d>M<d>D` and `PT<d>H<d>M<d>S`, so `P1Y`, `PT30M` and `P2Y3M` — all of which §3.6 and §18.1 exhibit — were ungrammatical |
| 3 | §4.5: the ISO form's component order and its non-empty requirement stated | the grammar alone does not forbid `P` alone, `PT` alone, or a mis-ordered form |
| 4 | §5.6: the decimal128 range is now named as an **adjusted exponent** | "exponent range −6143…+6144" is ambiguous: it is the range of the exponent of the leading digit, not of the quantum |
| 5 | §5.6: subnormal results are excluded, and underflow yields the error value | IEEE 754-2008 decimal128 has subnormals down to an adjusted exponent of −6176; a profile that does not say which it uses lets two runtimes disagree on the same arithmetic |
| 6 | §5.6: **canonical decimal form** is defined normatively | §4.10 and §8.11 both required "canonical decimal form" without defining it, so two conforming runtimes could serialise the same number differently |
| 7 | §5.6: the canonical form is pinned for output documents, snapshots and `toString` | otherwise the definition would bind only the documents that happen to be serialised, and `toString` on a `number` would stay unspecified |
| 8 | §4.10: the output rule now cites the definition | the two statements were disconnected |
| 9 | The r6 entry's note about the `E-VAL-05` citation no longer names statement numbers | the dense renumbering rewrites statement numbers mechanically, so a historical note that cites them silently acquires a new meaning |
| 10 | New §12.6 defines the two planes, and the fifteen citations of the presentation plane are repointed to it | those citations named a statement that was about CLDR plural rules, so goal G11 and `E-TYPE-08` — item 13 of §2.3 — had no normative definition anywhere |
| 11 | Spec-2.5 derives a diagnostic's stage from its catalogue class, and names the constraint stage | the catalogue defines seven classes but the stage order named four, leaving the constraint class (§14.5) in no stage at all, so the report order of a document with both a type error and a constraint error was undefined |
| 12 | §5.3: the coercion-failure statement now assigns `E-TYPE-01` to an operator or builtin argument whose types are not acceptable, `E-TYPE-02` to a field `value` or `default` that does not match the field's declared type, and `E-TYPE-03` to a builtin argument with no permitted conversion | the text named only `E-TYPE-01`, while the catalogue defines three distinct codes, so `E-TYPE-02` and `E-TYPE-03` had no normative trigger and §18.2 could not determine which code a document yields |
| 13 | §18.2: the row `field x { type = number, value = "a" }` now expects `E-TYPE-02` | it expected `E-TYPE-01`, which is the operator and builtin-argument code; the document is a field `value` mismatch, which the catalogue defines as `E-TYPE-02` |
| 14 | §18.2: the cost row now declares a separate unbounded `field big` and types the counted field `integer` | the row iterated over the very field that held the result of the comprehension, so the field's declared type did not match its value expression, and the document raised a type error as well as the cost error the row claimed to test |
| 15 | §18.2: the `optionsFrom` row now declares `source s` | `optionsFrom` names a source (§4.7); without the declaration the row also exercised the undeclared-name path, so it did not isolate the source-type mismatch it claimed to test |
| 16 | §5.6: Spec-5.30 now states the domain each literal kind is checked against, and that the kind fixes the literal's type | "not exactly representable" did not say in which domain, so `E-LEX-06` could not be decided: a 34-digit integer literal is exact in decimal128 but not in the `integer` domain |
| 17 | §8.11: Spec-8.29 now gives `required = true`, `required = false` and `required = <expression>` separately | it said that any boolean literal is exactly `validate { required }`, so `required = false` made a field required, contradicting Spec-8.31, which calls `required = false` the normal spelling for an affirmation that is required to be `true` rather than merely answered |
| 18 | §10.4: Spec-10.17 now says that `$form.valid` is the submittability judgement computed without the `strict` adjustment | Spec-10.17 said only "the result of Spec-10.13", while Spec-10.14 adjusts that judgement and Spec-10.15 forbids `strict` from affecting any data-plane result, so the value of `$form.valid` was undetermined |
| 19 | §4.6: the expression grammar now has a production for the infix `matches` operator, and §4.14's keyword table gives `matches` its operator reading when the next token is a string literal | §4.3 had the infix form in a `match` arm pattern, Spec-6.39's rationale and the §18.3 row `"abc" matches "^a"` both use it, but §4.6 had no production for it and §4.14 resolved `matches` to an identifier, so the row was ungrammatical |
| 20 | §17.2: the `rate_card` source now reads `term_months: term` rather than `term_months: loan.term` | `loan` is a `page`, and a page introduces neither a scope nor a data level (Spec-7.14), so `loan.term` could not resolve; §17.2's own rationale says so |
| 21 | §17.2: the `output` block now declares `employment` as the enum the field declares | the field is an `enum` and Spec-4.34 requires an output entry's declared type to match the field's, so `string` was a type mismatch |
| 22 | §5.6: Spec-5.32 and Spec-5.33 now cover an `integer` as well as a `number`, and Spec-5.32 states that the positional rule restores the zeros *d* dropped | the canonical form was defined for a `number` only, so an `integer` had no defined text on the wire — two runtimes could serialise `36` as `36` or `"36"` — and rule 2 said "the digits of *d*" without saying how the trailing zeros *d* removed come back, so `100` could not be derived from `d` = `1` |
| 23 | §4.10: Spec-4.36 now covers an `integer` and says that a number emitted as a JSON string carries the canonical form and nothing else | the output rule spoke only of a `number`, so the engine's JSON-string form for an `integer` was a runtime choice rather than a specified one |
| 24 | §7.4: Spec-7.13 now says a `choice` MUST declare an `enum` type and MUST NOT declare `options` or `optionsFrom`, and §8.1's `choice` row says the same | Spec-7.13 said a `choice` *is* a field whose type is `enum`, while §8.1 made `type` required and also listed `options` and `optionsFrom` — so a `choice` could declare a `string` type, and the two ways of stating a choice set overlapped without a rule |
| 25 | §11.3: Spec-11.10 now says the `conflict` attribute is optional with the default `skip`, and that the default MUST NOT be `retry` | the statement said an action "MUST declare" a conflict policy and then gave `retry` as the default, so a document that declared nothing both satisfied and violated the rule; the default was also the one that re-sends a payment instruction |
| 26 | §11.3: new Spec-11.11 says an unreachable `source` is not queued for replay, is reported as `E-IO-01`, and leaves its fields without a choice set | the offline section governed the queue of *submissions* only, so a source that could not be reached had no specified outcome, and a failed source was indistinguishable from a source that yielded nothing |
| 27 | §18.2: Spec-18.2 now says the stated code MUST be the *first* error reported for the row, and Spec-18.3 says the same; Spec-2.7 is amended to the same rule | "rejected with the stated code" did not say whether the code had to be the only one, and both readings were satisfiable at once: "exactly one code" is false for the `options`/`optionsFrom` row, which also names a source the fragment never declares, while "among the codes reported" accepts an implementation that reports the stated code last |

### r6 — 2026-10-22

Correctness fixes to r5. Every item below was found mechanically, by the
statement-level checker that accompanies this specification
(`npm run verify:spec`), except where noted.

| # | Change | Reason |
|---|---|---|
| 1 | `not` added to the `unary` production (§4.6) and to the operator table (§6.2) | `not` was a reserved word with defined semantics (Spec-20.1) but no grammar production, so `not x` did not parse |
| 2 | `match_stmt` given its own arm list (§4.3) | `match_arm` and `pattern` were unreachable from `document`, so the `match` construct had no defined syntax |
| 3 | `string_literal` and `escape` rewritten with ISO-style terminals; the escape set aligned with the literal table (§3.6, §4.5) | `'"'` is not a valid terminal; `\\` was missing from the escape production, and the two sections disagreed about the escape set |
| 4 | `optionsFrom` added as a field property (§8.1), with semantics in §4.7 | the requirement that a field's `options` be able to come from a `source` had no way in the grammar to bind one |
| 5 | `E-CONFLICT-06` added (§14.3) | reports `options` and `optionsFrom` declared on the same field |
| 6 | §4.14 keyword-resolution table: rows added for `form`, `matches` and `optionsFrom`; the duplicated `default` row merged | the table is normative, and a soft keyword with no row is unresolvable |
| 7 | Diagnostic reporting rules rewritten (Spec-2.5, Spec-2.6) | the two statements made contradictory demands about which errors are reported |
| 8 | `E-VAL-05`'s citation corrected (§14.6) | it cited the statement on the two absences instead of the one on decimal128 |
| 9 | §8.10 and §8.11 moved after §8.9 | subsection headings must ascend within their chapter |
| 10 | All statement numbers reassigned densely and in ascending order of appearance, and the rule stated (Spec-1.1) | r5's numbers had gaps and out-of-order runs, which made cross-references unmaintainable |
| 11 | §18 note rewritten, and conformance rows added for the new syntax | r5 stated that the evaluation rows had never been executed; r6 is executed against the reference implementation |
| 12 | §3.7's punctuation list completed, and Spec-3.7 added | the list omitted every arithmetic and comparison operator, plus `$`, `;` and `..`, all of which the grammar uses as terminals; the list is now exhaustive |
| 13 | `not` added to the §6.2 operator table | the table listed `!` only, though `not` is its word form |

### r5 — 2026-10-22

First complete draft.

---

## 1. Introduction and design goals

### 1.1 What FormScript is

FormScript describes a **form** declaratively: its structure, the data it
collects, the rules constraining that data, the dependencies between fields, and
the presentation hints needed to render it well. A FormScript document is a
single source of truth. A FormScript **runtime** compiles a document and drives
it against a live user session.

FormScript is not a UI framework, not a validation library, and not a data
modeling language. It is the *description* between them, designed so that the
description is worth more than the description of any single platform.

### 1.2 The problem FormScript solves

A form has one data model and several presentations: a web app, a native mobile
screen, a kiosk, a printable document, an email confirmation. In practice these
drift. The web app validates the phone number; mobile does not. The PDF omits
the field the API requires. The rule "income > 3000 triggers a guarantor
requirement" lives in four places and means four slightly different things.

FormScript's thesis: **the rules belong to the form, not to the screen.** A
conforming runtime MUST produce identical *data-plane* results (values,
applicability, validity, output) for the same document, the same input, and the
same pinned profile (§5.6), regardless of platform. Text shown to a person is
the *presentation plane* and may legitimately differ by locale data (Spec-12.9). Where a platform cannot honor a
declaration, the runtime MUST report that it cannot, rather than silently
degrading.

### 1.3 Design goals

| # | Goal | Normative commitment |
|---|---|---|
| G1 | **Determinism** | Same document + same profile + same inputs ⇒ same data-plane output, always (§5.6, §9.1) |
| G2 | **Portability** | Identical validation and data results across platforms under a pinned profile; presentation text varies only by locale data (§5.6, Spec-12.9, §15) |
| G3 | **Static analyzability** | All errors detectable at compile time are compile-time errors, including provable unsatisfiability (§2.3, §10.6) |
| G4 | **Safety** | Expressions are total and side-effect free; no loops, no I/O (§6.1) |
| G5 | **Human readability** | A non-specialist can read a form definition and understand it |
| G6 | **Accessibility by construction** | A11y requirements are normative, not advisory (§13) |
| G7 | **Localizability** | All user-facing text is externalizable and plural-aware (§12) |
| G8 | **Bounded resources** | Every evaluation has a statically computable cost bound (§6.6) |
| G9 | **No silent degradation** | A runtime that cannot honour a declaration MUST say so (§15.2) |
| G10 | **Honest absence** | *Unknown* and *inapplicable* are distinct values; neither silently becomes `false`, `0`, or "valid" (§5.5, §6.2, §10.2) |
| G11 | **Two planes** | Data-plane results never depend on locale; presentation text never feeds data (Spec-12.9) |

### 1.4 Non-goals

FormScript deliberately does **not** specify:

- A rendering toolkit, widget set, or CSS engine. It specifies *render intents*
  (§15.2), not markup.
- Arbitrary programming. There is no user-defined function, no recursion, no
  lambdas, no side effects in expressions (§6.1).
- A data persistence layer or transport. Actions describe *what* to call, never
  *how* (§11).
- Network protocol selection. `action` declares a method and a URL; the runtime
  owns transport.
- A general-purpose layout system. FormScript expresses a small set of layout
  *hints* (§8.5); anything richer is the renderer's business.

### 1.5 Relationship to prior work

FormScript is a synthesis, not a novelty claim. It deliberately borrows:

- **XForms 1.1** (W3C Recommendation, 2009) — the separation of a form's *model*
  from its *presentation*, and the idea of declarative constraint binding
  (`required`, `relevant`/visibility, `readonly`, `calculate`). XForms proved
  the model works; it failed on syntax (XML), on XPath's cost, and on browser
  adoption. FormScript keeps the model and replaces the syntax.
- **OpenRosa / ODK XForms** — the proof that a declarative form language can
  power offline-first field collection at scale, and the value of a constrained
  expression subset for that environment. FormScript adopts the constrained
  subset and extends it to non-fieldwork platforms.
- **JSON Schema 2020-12** — the separation of a *data schema* (what is valid)
  from a *presentation schema* (how to show it), and the value of
  `unevaluatedProperties`-style exhaustiveness checking. FormScript's
  `output { }` block maps cleanly onto a JSON Schema subset.
- **FHIR Questionnaire / SDC** — the strongest existing example of a form
  standard that is a *first-class clinical artifact* rather than UI glue, and
  its modular reuse model (`Questionnaire URL#linkId`). FormScript borrows the
  modular `include`/fragment reference pattern.
- **CEL (Common Expression Language)** — the central design lesson: a
  non-Turing-complete, side-effect-free expression language with **statically
  computable cost bounds** is what makes a declarative language safe to run on
  untrusted documents in a sandbox. FormScript's expression language follows
  this model closely (§6).
- **FHIRPath** — the ergonomics of `where()`, `exists()`, and `iif()` for
  collection navigation, without the full type-system complexity.
- **ICU MessageFormat** — the correct treatment of plurals and gender in
  user-facing text (§12.2). Ad-hoc "s/plural/" handling is a known defect
  generator; FormScript requires ICU.

### 1.6 Notation

A reference of the form `§N.N` names a **section**. A numbered normative
statement is cited as `Spec-N.N`. The two are different kinds of reference:
`§6.6` names the cost-model section, while `Spec-6.6` names one particular
statement, and the two may share a number without being related.

**Spec-1.1** Within a chapter, statement numbers are assigned densely and in
order of appearance: the first statement of chapter *N* is `Spec-N.1`, the
second is `Spec-N.2`, and so on. A statement's number is therefore a stable
handle for citation, not a mnemonic for its content, and a number is never
reused after a statement is withdrawn. A statement's number does not change
when it moves within its chapter; moving a statement between chapters
renumbers it.

```text
→::=     defines a grammar production
[x]     optional element
{ x }   zero or more of x
|       alternation
"MUST"  normative requirement
"MAY"   optional, implementation-defined
"SHALL NOT" prohibited
```

**Spec-1.2** An implementation that fails any MUST is non-conforming. An
implementation that does nothing more than parse documents and report errors is
conformant at **Level 0** (§15.1).

---

## 2. Conformance

### 2.1 Document structure

A **document** is a single `.forms` file. A **module** is a named document that
may be imported by another. Parsing proceeds in five stages, and each stage's
output is the next stage's input:

```text
source text → tokens → AST → semantic IR → render intents
```

**Spec-2.1** A conforming implementation MUST implement all five stages.
A Stage-3 (parse + semantic analysis) implementation with no renderer is
**Level 0** conformant.

### 2.2 Error classes

| Class | When | Example |
|---|---|---|
| **Lexical** | Malformed token | Unterminated string |
| **Syntactic** | Grammar violation | Missing `}` |
| **Semantic** | Well-formed but meaningless | Undefined reference |
| **Static-type** | Type mismatch provable at compile time | `string + number` |
| **Runtime** | Value-dependent failure | Division by zero |

**Spec-2.2** Every error MUST carry a stable machine-readable `code` from the
catalogue (§14), a human-readable `message`, and — when the error originates in
source text — a `location` of `line:column`. Error `code` values are stable
within a major version; `message` text is not stable and MUST NOT be matched on.

### 2.3 The static-error commitment

**Spec-2.3 (G3)** An implementation MUST detect and report, before any
evaluation, all errors in the following list:

1. Syntax errors
2. Undefined identifier references
3. Duplicate identifier declarations in the same scope
4. Static type errors, where the type system is strong enough to prove them
5. Dependency cycles among derived values
6. Constraints that are statically contradictory (e.g. `min = 10, max = 5`)
7. Unknown properties or block names
8. Over-budget expressions (§6.6)
9. Unbounded iteration (§6.6)
10. Missing required properties (§14.3, `E-PROP-07`)
11. Output paths that do not resolve to a declared field (§14.3, `E-OUT-01`)
12. Comparison of a value with an absence literal using `==` or `!=`
    (§5.5, `E-TYPE-07`)
13. Presentation-plane values used in data positions (Spec-12.9, `E-TYPE-08`)
14. Relations with no acyclic causality assignment, and malformed relations
    (§8.8, `E-REL-01`, `E-REL-03`); `overridable` without `value`
    (`E-CONFLICT-04`)
15. Fields that provably have no satisfiable value under their own type and
    constraints (§10.6, analysis tier A1, `E-SAT-01`)
16. An unknown or unsupported `profile` (§5.6, `E-PROF-01`)
17. Include targets that cannot be read, include cycles, and block forms that
    may not be merged (§4.15, `E-REF-03`, `E-REF-04`, `E-BLOCK-01`)
18. Parameter declarations that are not at the top level of the form body,
    unknown parameters, parameters with no value, parameter names already
    used in their document, and values that are not literals (§4.16,
    `E-SYN-09`, `E-REF-05`, `E-REF-06`, `E-REF-07`, `E-REF-08`)

This list is normative and exhaustive for the "must be caught at compile time"
claim. A runtime that defers any of these to evaluation time is non-conforming.

**Spec-2.4** References below the `$` namespace (`$env`, `$user`, `$form`) are
resolved by the runtime and MUST NOT be checked statically. Their contents are
not known until the transaction runs, so a reference to one is never a
compile-time error (Spec-6.23).

### 2.5 Diagnostic order

**Spec-2.5** A document MAY produce more than one error. An implementation
MUST report them in **stage order** — lexical, then syntactic, then semantic,
then static-type, then constraint — and MUST report **every** error of the
earliest stage that produced any. The stage of a diagnostic is the class of its
code in the catalogue of §14, and the stage order is the order of that
catalogue's sections: lexical (§14.1), syntactic (§14.2), semantic (§14.3),
static-type (§14.4), constraint (§14.5). Within one stage, errors MUST be
reported in document order (Spec-9.9). An error of a later stage MUST NOT be
reported while an earlier stage produced at least one error; it is
*suppressed*, not discarded, and MUST be reported once the earlier stage's
errors are resolved. A warning (§14.7) is reported whenever it is produced: it
neither suppresses an error nor is suppressed by one.

**Spec-2.6** The diagnostic list for a document is complete for the earliest
non-empty stage: it contains every error of that stage and no error of any
later stage. No error of the earliest non-empty stage is ever suppressed. A
document with a lexical error and a semantic error reports the lexical error
and suppresses the semantic error; it does not report only the lexical error,
and it does not report the semantic error alongside it.

**Spec-2.7** A conformance-suite row that names a single expected code
(§18.2) MUST produce that code as the **first** error it reports. A row MAY
produce further errors of the same stage after it — the §18.2 rows are
fragments, and the row that declares `options` and `optionsFrom` together also
names a source the fragment never declares, so that reference is reported too —
but the named code is the row's primary diagnostic (Spec-18.2).

---

## 3. Lexical structure

### 3.1 Encoding

**Spec-3.1** Source text MUST be UTF-8, with or without a byte-order mark.
Line terminators are `LF` (U+000A) and `CRLF` (U+000D U+000A). A lone `CR` is
an error.

### 3.2 Whitespace and insignificant formatting

Whitespace separates tokens and is otherwise insignificant. **Indentation is
never semantically meaningful.** FormScript has no block-scoped indentation
rules.

**Spec-3.2** A conforming implementation MUST NOT attach meaning to leading or
trailing whitespace, and MUST NOT use indentation to delimit blocks.

> This is a deliberate departure from YAML, and it is load-bearing. Indentation
> sensitivity turns ordinary text-editor operations — tabs vs. spaces, mixed
> line endings, pasted fragments — into syntax errors. Braces make the structure
> explicit and survive reformatting, which matters when a form definition is
> merged in version control.

### 3.3 Comments

```text
# line comment to end of line
// line comment to end of line
/* block comment,
   spanning lines */
```

Block comments do not nest. The first `*/` terminates the comment.

**Spec-3.3** A `/*` appearing inside a line comment is not a block comment.
A `#` or `//` inside a block comment is not a line comment.

### 3.4 Identifiers

```ebnf
identifier  ::= letter { letter | digit | "_" }
letter      ::= "A".."Z" | "a".."z" | "_"
```

**Spec-3.4** Identifiers are case-sensitive. `Email` and `email` are distinct
identifiers and MAY both exist.

**Spec-3.5** Identifiers MUST NOT begin with two underscores. The prefix `__`
is reserved for implementation-internal use.

**Spec-3.6** Identifiers MUST NOT contain a hyphen.

> **Rationale.** A hyphen in an identifier is unenforceable in a
> single-lookahead lexer and — more seriously — makes `a-1` lexically
> ambiguous between the identifier `a-1` and the subtraction `a - 1`.
> Removing the hyphen makes every token sequence unambiguous and removes an
> entire class of off-by-one-in-the-wrong-direction bugs. Form names and
> field names in the wild are overwhelmingly `snake_case` or `camelCase`;
> the cost of the rule is low and the parsing benefit is permanent.

**Spec-3.7** Case sensitivity is retained despite the cost, because form
definitions routinely mix conventions when merged, and a document that silently
coalesces `email` and `Email` is worse than one that errors.

### 3.5 Keywords

Two classes of keyword exist, and the distinction is load-bearing.

Hard keywords are never identifiers and cannot be used as a declaration
name, an attribute name, or a field reference:

```text
and   or    not   is    between  in   if   else   true  false
null  self  this  match as    of      any  warn   inapplicable
```

(The list above is a summary; the normative list is §20. The two lists MUST
agree; where they differ, §20 governs.)

**Soft keywords** are ordinary identifiers. The parser recognises them as
keywords only in the specific positions listed in §4.14, and MUST fall back to
the identifier interpretation elsewhere.

```text
absent   action    array     boolean   choice    date      datetime
default  duration  empty     enum      field     file      form
geo      group     hold      import    include   integer   key
known    location  matches   namespace number    object    options
output   overridable page    param     profile   relation  repeat
required reset     section   signature source    state     strict
string   text      type      unknown   validate  value     when
with
```

(The list above is descriptive; the normative list is §20.)

**Spec-3.8** A hard keyword MUST NOT be used as the name of a `field`, `group`,
`repeat`, `section`, `choice`, `state`, or `page` block, nor as an `import`
alias.

**Spec-3.9** A soft keyword MAY be used as a declaration name or an attribute
name. A parser MUST resolve the soft keyword by context per §4.14, and MUST
prefer the identifier interpretation where both are possible.

> **Rationale.** A single undifferentiated reserved list forbade `field page
> { }` and `field choice { }`, both of which are ordinary domain words.
> Block-kind keywords never appear in a position where a field name could be
> ambiguous — a block is always `kind name { }` — so they do not need to be
> reserved at all. The split keeps the protection that matters (operators and
> `true`/`false`/`null`/`self`) and removes the restrictions that only
> produced frustration.

### 3.6 Literals

| Kind | Syntax | Type |
|---|---|---|
| Integer | `42`, `-7` | `integer` |
| Decimal | `3.14`, `1.0e-3` (exact base-10 values, §5.6) | `number` |
| String | `"text"` with `\"` `\\` `\/` `\n` `\t` `\r` `\b` `\f` `\u{XXXX}` | `string` |
| Boolean | `true`, `false` | `boolean` |
| Null (unknown) | `null` | `null` |
| Inapplicable | `inapplicable` | `inapplicable` |
| Duration | `30d`, `6mo`, `2y`, `PT30M` | `duration` |
| Date | `2026-10-10` | `date` |
| Datetime | `2026-10-10T14:30:00Z` | `datetime` |

**Spec-3.10** Single-quoted strings are NOT supported. One string syntax
eliminates an entire class of quote-nesting bugs in the error-message and i18n
grammars.

**Spec-3.11** A date or datetime literal with no timezone offset MUST be
interpreted as UTC. Local-time interpretation is a known source of off-by-one
bugs across platforms and is prohibited.

**Spec-3.12** A duration literal MUST be interpreted in UTC-relative calendar
terms. `30d` is 30 days; `6mo` is 6 calendar months; `2y` is 2 calendar years.
A duration MUST NOT be interpreted as a fixed number of seconds, because month
and year lengths vary.

**Spec-3.13** Where a duration unit has a one-letter and a two-letter form
(`m` minutes, `mo` months), the lexer MUST use the longest match. `6mo` is six
months; `6m` is six minutes.

### 3.7 Punctuation

```text
{  }  (  )  [  ]  :  ,  ;  =  .  ?  $  ->  ->>  ..  !  +  -  *  /  %
==  !=  <  <=  >  >=  ??
```

This list is **exhaustive**: every terminal of the grammar in §4 that is not a
keyword, a literal, or an identifier appears here.

`=` assigns. `:` introduces a block or a keyed entry. `?` is the optional
marker and the ternary operator. `->` separates a pattern from a body in
`match`. `->` separates an option key from its label. `,` and `;` are both
separators (§4.2). `..` is the range operator of a type bound (§4.4). `$`
introduces a runtime-resolved namespace path (Spec-2.4, §6.3). `!` is logical
negation, whose word form is `not` (§20). `+` `-` `*` `/` `%` are arithmetic,
`==` `!=` `<` `<=` `>` `>=` are comparison, and `??` is coalescing.

**Spec-3.14** A lexer MUST reject a character that is not the start of a
terminal in this list, a keyword, an identifier, or a literal.

**Spec-3.15** The multi-character tokens `??`, `->`, `==`, `!=`, `<=`, `>=`,
`//`, `/*`, `*/` MUST be lexed as single tokens. The lexer MUST use
longest-match. The two-character tokens `&&` and `||` are not tokens and MUST
be rejected (Spec-6.52).

---

## 4. Grammar

The following is the **normative grammar of FormScript**. It is written in
EBNF per ISO/IEC 14977, extended with `(* … *)` comments.

> **Completeness requirement.** Every block form that may appear in a document
> MUST be reachable from the `statement` production. §4.2 lists every block
> form, and §4.14 states the context rules that resolve soft keywords.

### 4.1 Compilation unit

```ebnf
document        ::= { top_level } form_def

top_level       ::= directive | namespace_def

form_def        ::= "form" identifier form_meta block
form_meta       ::= "version" "=" string_literal
                   { "," ( "title" | "locale" | "profile" ) "=" string_literal }

directive       ::= include_def | import_def
include_def     ::= "include" string_literal
                  | "include" string_literal "as" identifier
                  | "include" string_literal include_args
                  | "include" string_literal "as" identifier include_args
include_args    ::= "with" "{" { parameter_value [ separator ] } "}"
parameter_value ::= identifier "=" expression
import_def      ::= "import" string_literal "as" identifier
namespace_def   ::= "namespace" string_literal block
```

**Spec-4.1** A document MUST contain exactly one `form` definition. A document
MAY contain any number of `include`, `import`, and `namespace` declarations
before the `form` definition.

**Spec-4.2** An `include` directive names a file to be merged into the current
document at the point of inclusion. `include "path" as alias` prefixes every
top-level name declared by the included file with `alias.`. `include "path"`
imports every name *without* a prefix.

**Spec-4.3** An `import` directive names an extension namespace — one
declared in the same document or one registered with the runtime (Spec-16.8) — and
MUST be followed by `as <alias>`. The alias is a prefix under which the
namespace's declarations are visible.

**Spec-4.4** A `namespace` block declares the contents of an extension
namespace. A `namespace` block MAY appear only at the top level of a document
(not nested inside a `form` block). Its contents are visible only to documents
that `import` it.

### 4.2 Blocks and bodies

```ebnf
block           ::= "{" { statement [ separator ] } "}"
separator       ::= "," | ";"

statement       ::= attribute
                  | typed_attribute
                  | block_def
                  | match_stmt
                  | validate_block
                  | text_block
                  | output_block
                  | action_def
                  | source_def
                  | relation_def
                  | directive
                  | param_decl

attribute       ::= attribute_name "=" expression
attribute_name  ::= identifier

param_decl      ::= "param" identifier [ "=" expression ]

typed_attribute ::= "type" "=" type_ref
                  | "options" "=" options_def

block_def       ::= block_kind block_name [ type_suffix ] { header_item } block
                 |  block_kind block_name ( type_suffix | header_item ) { header_item }
                                        (* header-only form: empty body, §4.17 *)
block_name      ::= identifier | string_literal
block_kind      ::= "field" | "group" | "repeat" | "section"
                  | "choice" | "state" | "page"

type_suffix     ::= ":" type_ref                 (* shorthand, §4.17 *)
header_item     ::= identifier | string_literal   (* shorthand, §4.17 *)
```

```ebnf
relation_def    ::= "relation" identifier "{" hold_clause
                    { [ separator ] relation_eq } "}"
hold_clause     ::= "hold" path_ref
relation_eq     ::= path_ref "=" expression
```

**Spec-4.5** A `relation` declares mutually dependent input fields together
with one equation per member (§8.8). Inside a `relation` block the grammar is
the one above, not the general block grammar: the first statement MUST be a
`hold` clause, and every other statement is an equation whose left side is a
field path. A `relation` is a declaration, not an entity (Spec-7.1).

**Spec-4.6** A separator is optional. A trailing separator before `}` is
permitted and is parsed as belonging to the preceding statement. Two
consecutive separators are a syntax error (`E-SYN-03`).

**Spec-4.7** Attributes MAY appear in any order within a block, with exactly one
exception: `type` and `options` are *typed attributes* and are constrained to
their own value grammar (§4.4). Every other attribute's value is an
expression.

> **Rationale.** One model: a block contains unordered statements, and the
> per-entity property table in §8 is the normative statement of which
> attributes each entity accepts. Separate productions with a fixed attribute
> order and a mandatory leading comma were dropped: they contradicted the
> `block` production, which treats attributes as unordered and separator-free.

**Spec-4.8** A `page` MUST be named with a `string_literal`, because a page's
name is a route identifier and is referenced from navigation and from `state`
declarations. Every other block kind MUST be named with an `identifier`. A
string literal used as the name of any other block kind is `E-SYN-01`.

**Spec-4.9** `field`, `group`, `repeat`, `section`, `choice`, `state`, and
`page` are block-kind keywords. They are always recognised by position — a
block is always `kind name { }` — and so they do not conflict with a
declaration of the same name. Per Spec-3.9 they MAY name a declaration.

**Spec-4.10** `type` and `options` MUST NOT be used as ordinary attribute
names. `type` always introduces a `type_ref`; `options` always introduces an
`options_def`. Both are soft keywords resolved by the attribute-name position
(§4.14).

### 4.3 match (declarative branching)

```ebnf
match_stmt      ::= "match" expression "{" { [ separator ] match_arm } "}"
match_arm       ::= [ pattern "->" ] ( statement | block )
pattern         ::= literal
                 | expression "is" literal
                 | expression "matches" string_literal
                 | "default"
```

**Spec-4.11** The `match` subject is evaluated once per transaction, before any
arm is considered. Arms are tested in document order. The first arm whose
pattern matches is executed; its body MUST be a single statement or a block.
If no pattern matches, the `default` arm is executed if present, and otherwise
the `match` statement has no effect.

**Spec-4.12** A bare `literal` pattern matches when the subject is *equal* to
that literal, using the equality rules of §6.2. A `default` arm matches when
no other arm does, and MUST be the last arm if present.

> **Rationale.** A bare literal is a first-class pattern, so that a `match`
> subject can be compared against a string literal without an enclosing
> expression.

### 4.4 Types

```ebnf
type_ref        ::= "any"
                 | "string"   [ "(" bound ")" ]
                 | "number"   [ "(" bound ")" ]
                 | "integer"  [ "(" bound ")" ]
                 | "boolean"
                 | "date"     [ "(" string_literal ")" ]
                 | "datetime" [ "(" string_literal ")" ]
                 | "duration" [ "(" string_literal ")" ]
                 | "enum"     "(" { ident_option } ")"
                 | "file"     "(" string_literal [ "," size_bound ] ")"
                 | "signature"
                 | "location"
                 | "geo"      [ "(" bound ")" ]
                 | "object"   [ "{" { [ separator ] object_member } "}" ]
                 | "array"    [ "(" bound ")" ] [ "of" type_ref ]

bound           ::= [ int_literal ] ".." [ int_literal ]
size_bound      ::= dec_literal ( "B" | "KB" | "MB" | "GB" )
ident_option    ::= string_literal [ "=" string_literal ]
object_member   ::= identifier ":" type_ref
```

**Spec-4.13** A `bound` is always a range. `string(2..10)` is a lower and an
upper limit; `string(..10)` is upper-limit only; `number(0..)` is lower-limit
only. A `bound` with neither limit (`..`) is **unbounded** and triggers the
cost rule of §6.6 when the type is used as an iterated collection.

**Spec-4.14** An `array` type without an `of` clause is an array of `any`: its
element type is unconstrained. Because an unbounded array is an
unbounded-iteration risk (§6.6), an untyped array is only legal where it is
never iterated.

**Spec-4.15** The upper limit of an `array` type bounds the number of
*elements*. The bound on an element type bounds the *element*. These are
independent:

```text
array(0..200) of string(1..200)
         ^^^^^^^^^^^   ^^^^^^^^^^^^^
         200 elements  each 1..200 characters
```

> **Rationale.** `string(1..200)` bounds string *length*, not element count;
> the two are independent. An `array` type therefore carries its own
> cardinality bound, which is what makes the cost model of §6.6 implementable
> as written.

**Spec-4.16** An `object` type MAY declare its members. An `object` type
without members is opaque: expressions may read any property of it and receive
`null` for an absent one.

### 4.5 Literals

```ebnf
int_literal     ::= [ "-" ] digit { [ "_" ] digit }
dec_literal     ::= [ "-" ] digit { [ "_" ] digit } "." digit { [ "_" ] digit }
                 | [ "-" ] digit { [ "_" ] digit } exponent
exponent        ::= ("e" | "E") [ "+" | "-" ] digit { [ "_" ] digit }
string_literal  ::= "\"" { char | escape } "\""
char            ::= ? any Unicode scalar except the double quote and the reverse solidus ?
escape          ::= "\\" ( "\"" | "\\" | "/" | "n" | "t" | "r" | "b" | "f"
                          | "u{" hex_digit { hex_digit } "}" )
bool_literal    ::= "true" | "false"
null_literal    ::= "null"
inapplicable_literal ::= "inapplicable"

date_literal    ::= digit{4} "-" digit{2} "-" digit{2}
                 | digit{4} "-" digit{2} "-" digit{2} "T" digit{2} ":"
                   digit{2} ":" digit{2} [ "Z" | sign digit{2} ":" digit{2} ]

duration_literal ::= digit+ ( "s" | "m" | "h" | "d" | "w" | "mo" | "y" )
                  | "P" iso_date [ "T" iso_time ]
                  | "PT" iso_time

iso_date        ::= digit "Y" [ digit "M" ] [ digit "W" ] [ digit "D" ]
                  | digit "M" [ digit "W" ] [ digit "D" ]
                  | digit "W" [ digit "D" ]
                  | digit "D"

iso_time        ::= digit "H" [ digit "M" ] [ digit "S" ]
                  | digit "M" [ digit "S" ]
                  | digit "S"

hex_digit       ::= "0".."9" | "a".."f" | "A".."F"
digit            ::= "0".."9"
sign             ::= "+" | "-"
```

**Spec-4.17** A duration literal MUST use either the short form
(`30d`, `6mo`, `2y`) or the ISO 8601 form (`P30D`, `P1Y2M3D`, `PT2H30M`).
The short form and the ISO form MAY be mixed within a document, but a single
literal MUST NOT mix them. In the ISO form the date components MUST appear in
the order `Y` `M` `W` `D` and the time components in the order `H` `M` `S`,
separated by `T`; each part MUST carry at least one component, so `P` alone and
`PT` alone are not durations.

**Spec-4.18** The escape sequences of a string literal are `\"` `\\` `\/` `\n`
`\t` `\r` `\b` `\f` and `\u{XXXX}`, where `XXXX` is one to six hexadecimal
digits. A backslash followed by anything else is `E-LEX-02` (invalid escape
sequence). A string literal is terminated by the first unescaped double quote;
there is no way to embed a raw double quote.

> **Rationale.** The terminal for a double quote is written `"\""` and the
> terminal for a backslash is written `"\\"`, so a string's own delimiters are
> escaped with a backslash exactly as a programmer expects. The `'` character
> needs no escape and has no special meaning: single-quoted strings are not
> supported (Spec-3.10), and `'` is an ordinary character inside a string.

### 4.6 Expressions (precedence climbing)

```ebnf
expression      ::= ternary_expr

ternary_expr    ::= null_coalesce [ "?" expression ":" expression ]
null_coalesce   ::= logical_or { "??" logical_or }

(* `if (c) a else b` is the statement-shaped form of the ternary. It is
   permitted as an expression because conditional computed values are common
   enough that forcing every author into `c ? a : b` hurts readability of
   multi-line cases. The two forms are semantically identical. *)
conditional_expr ::= "if" "(" expression ")" expression "else" expression

(* Boolean operators are spelled as keywords, not symbols. *)
logical_or      ::= logical_and  { "or"  logical_and }
logical_and     ::= equality     { "and" equality }
equality        ::= relational   { ( "==" | "!=" ) relational }

(* `x is between a and b` is sugar for `x >= a and x <= b` (three-valued,
   Spec-6.13). The `and` inside `between` belongs to the between form; a
   following `and` is the ordinary conjunction. *)
relational      ::= additive { ( "<" | "<=" | ">" | ">=" | "in" ) additive }
                  | between_expr
                  | additive "is" absence_test
                  | additive "matches" string_literal
between_expr    ::= additive "is" "between" additive "and" additive
absence_test   ::= "known" | "unknown" | "absent" | "empty" | "inapplicable"
additive        ::= multiplicative { ( "+" | "-" ) multiplicative }
multiplicative  ::= unary        { ( "*" | "/" | "%" ) unary }
unary           ::= [ "!" | "not" | "-" ] postfix
postfix         ::= primary { selector | call | index }
selector        ::= "." identifier | "." "*"
call            ::= "(" [ args ] ")"
index           ::= "[" expression "]"
args            ::= expression { "," expression }

primary         ::= conditional_expr
                 | literal
                 | identifier
                 | "(" expression ")"
                 | "[" [ expression { "," expression } ] "]"
                 | "{" [ object_entry { "," object_entry } ] "}"
                 | comprehension
                 | "$" identifier
                 | "$this"
                 | "self"

literal         ::= int_literal | dec_literal | string_literal
                 | bool_literal | null_literal | inapplicable_literal
                 | date_literal | duration_literal

object_entry    ::= ( identifier | string_literal ) ":" expression

comprehension   ::= ( "map" | "filter" | "count" | "sum" | "any" | "all"
                   | "reduce" )
                     "(" identifier "in" expression "," expression
                     [ "," expression ] ")"
```

**Spec-4.19** Precedence, from loosest to tightest: `?:` → `??` → `or` →
`and` → equality → relational (including `in`, `is between`, and the absence
tests) → additive → multiplicative → unary → postfix. Every production in the
chain is left-associative except the ternary, which is right-associative.

**Spec-4.20 (the `and` of `between`).** `between_expr` is a production of its
own. A parser that has read `additive "is" "between"` MUST consume the
following `additive "and" additive` as part of the `between` form; a further
`and` is the ordinary conjunction. Two tokens of lookahead are sufficient: the
token after `is` distinguishes `between` from an absence test, and the token
after that distinguishes the two. `a and b is between 1 and 2` therefore
parses as `a and (b is between 1 and 2)`, and
`x is between 1 and 2 and y` parses as `(x is between 1 and 2) and y`.

> **Rationale.** `or` and `and` are reachable from the expression root, and
> `is between` is a relational form — so `a and b is between 1 and 2` parses
> as `a and (b is between 1 and 2)`, and `is between` is never looser than
> `or`.

**Spec-4.21** `in` is a hard keyword. A reference to a field is written
`identifier` for a field in scope, or `a.b.c` for a path. The `*` selector
(`a.*`) denotes "every member of the object or collection `a`" and is valid
only as the right-hand side of a path.

**Spec-4.22** FormScript has **no lambdas**. A function that takes a
collection and a function argument does not exist. Comprehensions are the only
higher-order construct. A `map`, `filter`, or `reduce` that appears in a
builtin list with a function argument is not a FormScript builtin (§6.4).

> **Rationale.** A builtin that takes a function argument is not expressible
> without a syntax for functions, and FormScript has none. Comprehensions are
> the only higher-order mechanism, and every aggregate is available in
> comprehension form.

**Spec-4.23** A comprehension is distinguished from a call to a builtin of the
same name by its first argument: if a comprehension head keyword is followed by
`(` *identifier* `in`, the construct is a comprehension, and `identifier in` is
a **binding**, not a membership test. Because the binding is not an
expression, the two forms are unambiguous with two tokens of lookahead:

```text
count(x in items, x)   →  comprehension (binds x over items)
count(items)           →  builtin function
```

(A membership test as the first argument of a comprehension head, such as
`any(x in items, …)`, is therefore always read as a binding; wrap it in
parentheses to force the membership reading.)

### 4.7 Field-specific statements

```ebnf
options_def     ::= "[" { option_entry } [ "," ] "]"
option_entry    ::= string_literal "=" string_literal
                 | string_literal "->" expression
```

**Spec-4.24** `options` constrains a field's value to one of the option
*keys*. The declared `type` of the field MUST be `string` or `enum`. A value
outside the option keys violates the choice set (Spec-10.30).

**Spec-4.25** An option written `key = "label"` has a static label. An option
written `key -> expression` has a computed label. The two forms MAY be mixed
in one `options_def`.

> **Rationale.** `options` attaches a possibly computed label to a choice set;
> `type = enum(…)` is the primary way to declare a closed set of values. The
> two are not alternatives, and `options` does not constrain the field's type.

**Spec-4.26** `optionsFrom = <source name>` binds a field's choice set to a
`source` declared in the same document (§11.2). The source's declared `type`
MUST be `array` whose element type is `object { value: string, label: string }`;
a source of any other declared type is `E-TYPE-02`.

**Spec-4.27** A field that declares `optionsFrom` MUST declare `type` as
`string` or `enum`. A field MUST NOT declare both `options` and `optionsFrom`;
doing so is `E-CONFLICT-06`. A field that declares neither has an empty choice
set and accepts any value of its declared type (Spec-10.31).

**Spec-4.28** When the field's declared `type` is `enum`, every `value` the
source yields MUST be one of the enum's declared option keys; a value that is
not is `E-TYPE-04` at runtime. A source that yields no values leaves the field
with an empty choice set; it is not an error.

> **Rationale.** A choice set that comes from a server is a different fact from
> a choice set that is written down, and a form needs to say which it is. The
> binding is explicit — `optionsFrom` names the source — because a field
> reading a remote list is a materially different thing from a field with a
> static list, and a reader of the document should be able to tell without
> tracing the runtime.

### 4.8 Validation

```ebnf
validate_block  ::= "validate" "{" { [ separator ] validation } "}"
validation      ::= [ "warn" ] constraint
constraint      ::= "required" [ "when" expression ]
                 | "accepted" [ "when" expression ]
                 | "min" "=" expression [ "when" expression ]
                 | "max" "=" expression [ "when" expression ]
                 | "minLength" "=" expression [ "when" expression ]
                 | "maxLength" "=" expression [ "when" expression ]
                 | "pattern" "=" expression [ "when" expression ]
                 | "email" [ "when" expression ]
                 | "phone" [ "when" expression ]
                 | "url" [ "when" expression ]
                 | "unique" "=" path_ref [ "when" expression ]
                 | "notIn" "=" "[" expression "]" [ "when" expression ]
                 | "in" "=" "[" expression "]" [ "when" expression ]
                 | "multipleOf" "=" expression [ "when" expression ]
                 | "equal" "=" path_ref [ "when" expression ]
                 | "notEqual" "=" path_ref [ "when" expression ]
                 | "cross" "=" path_ref "," string_literal [ "when" expression ]
                 | "custom" "=" expression

path_ref        ::= identifier { "." identifier }
```

**Spec-4.29** A `warn` prefix declares the constraint's severity as
`warning` rather than `error` (§10.5). A constraint with no `warn` prefix has
severity `error`.

**Spec-4.30** `path_ref` is used only in validation constraints and refers to a
field path. It is not an expression form; in expression position the same
syntax is built from `selector` (§4.6).

### 4.9 Actions and sources

```ebnf
action_def      ::= "action" identifier block
source_def      ::= "source" identifier block
```

**Spec-4.31** An `action` or `source` block is a named declaration, not an
entity (§7). Its body is an ordinary block whose attributes are the properties
listed in §8.7.

**Spec-4.32** A `source` block MAY declare a `type` attribute describing the
shape of the fetched value. A source without a declared `type` yields
untyped data, and any expression reading a member of it has type `any` and
cannot be statically verified against a field's declared type. A source whose
result is iterated MUST declare a bounded `type` (§6.6).

### 4.10 Output schema

```ebnf
output_block    ::= "output" "{" { [ separator ] output_entry } "}"
output_entry    ::= output_path ":" type_ref
output_path     ::= identifier { "." identifier }
```

**Spec-4.33** The `output` block declares a *projection* of the form's data:
which fields are submitted, and under what type. Every `output_path` MUST
resolve to a declared field, a declared `choice`, or a declared `repeat`. A field
not listed in `output` is not submitted.

**Spec-4.34** The declared type of an output entry MUST match the declared
type of the field it names (§5.2). An output entry whose path names a field
inside a `section` or `page` MUST use the field's own path, because
`section` and `page` do not introduce a data level (Spec-7.14).

> **Rationale.** `output` is a flat projection keyed by field path, matching
> the form's own data model: `section` and `page` do not introduce a data
> level (Spec-7.14), so a nested object literal in `output` could not be
> reconciled with the data it projects.

**Spec-4.35 (absence on the wire).** The output document distinguishes the two
absences. An *applicable* field whose content is `empty` is emitted as an
explicit JSON `null` ("asked, not answered"). An *inapplicable* field is
**omitted**: its key is absent ("not asked"). A consumer can therefore tell the
two apart without any side channel. A field whose content is `unparsed` or
`failed` is invalid (Spec-5.11), blocks submission (§10.4) and never reaches
an output document.

**Spec-4.36 (numbers on the wire).** A `number` or an `integer` value MUST be
serialised as a JSON string carrying the canonical decimal form (Spec-5.32),
and MUST NOT pass through binary floating point. The string MUST be the
canonical decimal form and nothing else. There is no second wire form: a JSON
number cannot carry a decimal128 value without loss, so a runtime that could
emit one would emit a different output document from a runtime that could not,
and Spec-15.6 would have nothing to say.

### 4.11 Localisation

```ebnf
text_block      ::= "text" "{" { [ separator ] text_entry } "}"
text_entry      ::= string_literal ":" text_value
text_value      ::= string_literal
                  | "{" { [ separator ] locale_entry } "}"
locale_entry    ::= string_literal ":" string_literal
```

**Spec-4.37** A `text` entry's value is either a single string (the default
locale's text) or a map of locale tags to strings. In the map form, the
reserved key `"default"` denotes the default-locale text. A key MUST NOT
appear twice within one `text` block; a duplicate is `E-SYN-08`.

**Spec-4.38** A `text` block MAY appear at the top level of a `form` block or
inside any entity block. Text blocks at different levels are merged into one
catalogue; a duplicate key across levels is `E-SYN-08`.

> **Rationale.** A key carries both a default string and its translations in
> one entry — a locale map with a reserved `"default"` key — so that a key
> never has to be repeated, and a duplicate key is an error (Spec-4.37).

### 4.12 Tokens

```ebnf
identifier      ::= letter { letter | digit | "_" }
```

(Repeated from §3.4 for convenience; §3.4 is normative.)

### 4.13 Grammar notes

**Spec-4.39** Where associativity matters, the production order in §4.6 defines
it.

**Spec-4.40** Trailing commas are permitted in `options_def`, `primary`'s
array form, and `source`'s `params` block.

**Spec-4.41** `value` and `default` are mutually exclusive on the same field
(§7.1). Declaring both is `E-CONFLICT-01`.

**Spec-4.42** A `field` with neither `value` nor `default` is an *input field*
(§7.1). A `field` with `value` is a *derived field*.

### 4.14 Keyword resolution table

Soft keywords are resolved by position. This table is normative.

| Keyword | Keyword interpretation | Identifier interpretation |
|---|---|---|
| `type` | followed by `=` → `type_ref` value | otherwise an identifier |
| `options` | followed by `=` → `options_def` value | otherwise an identifier |
| `optionsFrom` | followed by `=` → the attribute | otherwise an identifier |
| `validate` | followed by `{` → `validate` block | otherwise an identifier |
| `text` | followed by `{` → `text` block | otherwise an identifier |
| `output` | followed by `{` → `output` block | otherwise an identifier |
| `action` | followed by an identifier → `action` block | otherwise an identifier |
| `source` | followed by an identifier → `source` block | otherwise an identifier |
| `namespace` | followed by a string literal → `namespace` block | otherwise an identifier |
| `include` | followed by a string literal → include directive | otherwise an identifier |
| `with` | after an `include`, followed by `{` → the arguments of the include | otherwise an identifier |
| `param` | followed by an identifier → a parameter declaration | otherwise an identifier |
| `import` | followed by a string literal → import directive | otherwise an identifier |
| `default` | in a `match` arm, followed by `->` → default arm; otherwise followed by `=` → the attribute | otherwise an identifier |
| `required` | inside a `validate` block → the `required` constraint | otherwise an identifier |
| `accepted` | inside a `validate` block → the `accepted` constraint | otherwise an identifier |
| `known` | after `is` → the `is known` absence test | otherwise an identifier |
| `unknown` | after `is` → the `is unknown` absence test | otherwise an identifier |
| `absent` | after `is` → the `is absent` absence test | otherwise an identifier |
| `empty` | after `is` → the `is empty` absence test | otherwise an identifier |
| `inapplicable` | after `is` → the `is inapplicable` absence test | otherwise the `inapplicable` literal |
| `when` | inside a `validate` block → the guard of the preceding constraint | otherwise an identifier |
| `key` | inside a `match` block → a `key` option of an action or source | otherwise an identifier |
| `value` | followed by `=` → the attribute | otherwise an identifier |
| `default` | followed by `=` → the attribute | otherwise an identifier |
| `relation` | followed by an identifier and `{` → `relation` block | otherwise an identifier |
| `hold` | first token inside a `relation` block, followed by a path → hold clause | otherwise an identifier |
| `overridable` | followed by `=` → the attribute | otherwise an identifier |
| `profile` | after `form name version = "…" ,` followed by `=` → form metadata | otherwise an identifier |
| `strict` | followed by `=` in a `form` block → the strict-submission property | otherwise an identifier |
| `reset` | followed by `=` in a `match` arm or `form` block → the effect | otherwise an identifier |
| `form` | at the start of a document → the `form` block | otherwise an identifier |
| `matches` | after an expression, when the next token is a string literal → the `matches` operator | in a `match` arm pattern, after an expression → the `matches` pattern | otherwise an identifier |

In a block header (§4.17) position resolves everything: an identifier after
the block name or `type_suffix` is a boolean flag (Spec-4.64) and a string
literal is an inline label (Spec-4.65). The table above governs body
position, where header items never appear.

**Spec-4.43** Where a soft keyword could begin either an attribute or a block,
the parser MUST look at the token after the keyword to choose. A `=` means
attribute; `{` or an identifier or a string literal means block. A conforming
parser MUST NOT require the author to disambiguate by other means.

**Spec-4.44** Inside a `validate` block, the constraint keywords `required`,
`accepted`, `min`, `max`, `minLength`, `maxLength`, `pattern`, `email`, `phone`,
`url`, `unique`, `notIn`, `in`, `multipleOf`, `equal`, `notEqual`, `cross`,
`custom`, and the severity keyword `warn` are recognised as keywords. `when` is
recognised as a guard only immediately after a complete constraint.

**Spec-4.45 (projecting a repeat).** An `output` entry that names a `repeat`
projects the repeat's elements as a JSON array, in element order. Each element
is a JSON object whose members are the repeat's children, named by their own
names. The rules of Spec-4.35 and Spec-4.36 apply inside an element exactly as
they apply to a field: an applicable but empty member is an explicit `null`, an
inapplicable member is omitted, and a number is the canonical decimal form as a
JSON string. A `repeat` with no elements projects an empty array.

> **Rationale.** The corpus — more than a hundred converted questionnaires —
> projects repeats, and the analyzer has always accepted such an entry, so a
> runtime that read Spec-4.33 literally would have rejected documents the corpus
> ships. Nothing said what such an entry projects, though, so two runtimes could
> have produced different output documents from the same form, and the numbers
> inside a projected repeat had no specified wire form.

**Spec-4.46 (dates and datetimes on the wire).** A `date` or a `datetime` value
MUST be serialised as a string in RFC 3339 form. A `date` or `datetime` that
was entered as text is serialised as that text, and a date literal is
serialised as `YYYY-MM-DD`. A `date` or `datetime` that the runtime computed —
a **moment**, such as the result of `now()` or `today()` — MUST be serialised
in UTC with exactly three fractional digits, `YYYY-MM-DDTHH:MM:SS.sssZ`; a
runtime MUST NOT omit them, because the output document is compared byte for
byte (Spec-15.6).

> **Rationale.** Both forms are RFC 3339 and denote the same instant, and which
> one appears is a property of the document rather than of the runtime: a value
> that was typed keeps its text, and a computed moment has one canonical form.
> Two implementations that follow this rule produce the same output document from
> the same form, which is what Spec-15.6 asks of them.

### 4.15 Including other documents

A form is usually assembled from parts: an address, a household, a payment. The
`include` directive names another document and merges it into the one that
names it. §2.1 calls a document that may be included a **module**.

```forms
include "./address.forms"

form loan version = "1.0" {
  include "./guarantor.forms" as guarantor
  field amount { type = number }
}
```

**Spec-4.47 (resolution).** The path of an `include` is resolved relative to
the directory of the document that names it. A runtime MUST report a target it
cannot read as `E-REF-03`, naming the path it could not read, and MUST NOT
merge a document it has not read.

**Spec-4.48 (what is merged).** The named file MUST be a document: it MUST
contain exactly one `form` definition (Spec-4.1). The **body** of that form —
its statements — is merged into the body of the including form. The included
form's name and version are not merged: they identify the module, not the form
that includes it. The included document's `namespace` blocks and `import`
directives are not merged either; they belong to the module's own document.

**Spec-4.49 (where it is merged).** An `include` written before the `form`
definition merges at the start of the form body. An `include` written inside
the form body merges at that point in the body. The merged statements keep the
order of the includes, and the including form's own statements follow them.

**Spec-4.50 (the alias).** `include "path" as alias` merges the included
statements into a `group` named `alias`. The names the module declares are
then addressed as `alias.name`, and their paths are `alias.name` (Spec-6.20).
`include "path"` merges them at the level of the statement that names them, so
their names and their paths are unchanged.

**Spec-4.51 (what may be merged).** Only entity blocks — `field`, `group`,
`repeat`, `choice`, `section`, `page` (Spec-7.2) — and `text` blocks
(Spec-12.1) may be merged. A statement of any other form in an included
document is `E-BLOCK-01`. The entries of a merged `text` block join the
including document's catalogue (Spec-12.3).

**Spec-4.52 (the cycle).** A document that includes itself, directly or
through other documents, is `E-REF-04`, reported with the path of the cycle.

**Spec-4.53 (where a nested include lands).** An `include` may be written at
any level of the form body. The declarations of the module it names take the
path of the scope the `include` was written in, followed by the module's own
path: an `include` written inside a `group` named `applicant` puts the
module's `street` at `applicant.street`, and an `include` written there with
the alias `addr` puts it at `applicant.addr.street`. A `section` and a `page`
introduce no data level of their own (Spec-7.14), so an `include` written
inside one keeps the path of the scope around it.

> **Rationale.** A form that is reused is reused in two ways: the same module
> in several forms, and several modules in one form. The first is what a path
> is for; the second is what this section is for.
>
> The merge happens on the tree rather than on the text, because a form is a
> tree and two trees that are spliced textually are not two forms any more.
> Everything downstream — the scope, the dependency graph, the output
> projection, the render intents — reads the tree, so a module that is merged
> is a module that the engine understands like any other part of the form.
>
> The alias is a `group` because a `group` already does the two things the
> alias needs. It introduces a data level, so the module's fields have the
> paths `alias.name` and are addressed that way from the including form; and
> it opens a scope, so a reference the module makes to one of its own fields
> resolves inside the group and keeps meaning what it meant in the module. A
> module that reads its own fields therefore needs no rewriting, and a module
> that reads a field of the including form still finds it, because resolution
> walks outward from the current scope (Spec-6.20).
>
> The other block forms are excluded because they declare the *document*
> rather than a part of it: the `output` block is the form's projection of
> itself, a `relation` ties fields together, a `state` is a named capture,
> and an `action` or a `source` is a call the host makes. Merging two of them
> would give one document two output schemas or two relations over the same
> fields, which is not a composition but a conflict. A module that needs a
> cross-field rule of its own states it in the form that owns the data.
>
> The module's version is not merged because it is not the including form's
> version. What a runtime does with a version it cannot implement is decided
> by Spec-16.2, and a module that is included is part of the form that
> includes it: the form's version is the version of the whole.

### 4.16 Parameterised modules

A module used in more than one place often needs different values in each
place: an applicant's address and an employer's address are the same shape
with the same rules, but they are not the same form. A **parameter** is a name
a module declares and the form that includes it may give a value.

```forms
// address.forms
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
include "./address.forms" as applicant with {
  street_label = "Address of applicant"
}
include "./address.forms" as employer with {
  street_label = "Address of employer"
  street_required = false
}
```

**Spec-4.54 (declaring a parameter).** A `param` declaration names a
parameter of the document that declares it, and MAY give it a value. It MUST
be written at the top level of the form body: a parameter belongs to the
module as a whole, and a declaration written inside a block would read as
though it belonged to that block. A `param` declaration anywhere else is
`E-SYN-09`. Two `param` declarations with the same name in one document are
`E-REF-02`.

**Spec-4.55 (the value of a parameter).** The value of a parameter is the
value supplied at the `include` that names the document declaring it
(Spec-4.56) or, when that `include` supplies none, the value in its `param`
declaration. A parameter's value is therefore a property of the `include` and
not of the document: one document included twice takes two values. A `param`
declaration MAY omit its value, and a parameter whose declaration omits it
MUST be given one by every `include` that names the document; a parameter with
neither a supplied value nor a declared one is `E-REF-06`.

**Spec-4.56 (supplying a value).** `include "path" [as alias] with { name =
value ... }` supplies values to the parameters of the included document. A
name the included document does not declare as a parameter is `E-REF-05`. A
value supplied for a parameter replaces that parameter's declared value at
that `include`; a parameter the `include` does not mention keeps its declared
value.

**Spec-4.57 (what a value may be).** Every value of a parameter MUST be a
literal (Spec-4.5). A supplied value MAY name a parameter of the document
that writes the `include`, because a document's parameters are resolved before
the includes it writes are expanded (Spec-4.58), and the value is therefore a
literal by the time the included document reads it. A value that is neither a
literal nor the name of such a parameter is `E-REF-08`.

**Spec-4.58 (the order of composition).** A document's parameters are
resolved before the `include` statements it writes are expanded. A value
supplied to an included document is therefore a literal by the time that
document is merged, whether it was written as a literal or as the name of a
parameter of the including document.

**Spec-4.59 (substitution).** When a document is merged into the form that
includes it, every reference in it to one of its parameters is replaced by
that parameter's value, and the `param` declarations are removed. The merged
form contains no parameter.

**Spec-4.60 (the scope of a parameter).** A parameter is in scope in the whole
document that declares it. A reference to the name of a parameter is a
reference to the parameter, in whatever scope the reference is written.

**Spec-4.61 (the name of a parameter).** The name of a parameter MUST NOT be
used by any other declaration or binding in the document that declares it: not
by an entity, and not by the binding of a comprehension. A name that breaks
this rule is `E-REF-07`.

**Spec-4.62 (composition leaves no trace).** The merged form is an ordinary
form: it contains no parameter, and a runtime of the merged form is a runtime
of an ordinary form. A runtime MUST NOT report a parameter, and MUST NOT treat
the merged form differently from any other form.

> **Rationale.** The point of a parameter is that one module serves several
> uses, and the second use differs from the first in its values rather than in
> its shape. Without it, the only way to have an employer's address differ
> from an applicant's is to copy the module and edit the copy — which is the
> duplication that composition exists to remove.
>
> The values are substituted when the module is merged, rather than carried
> into the merged form as values the runtime knows about. That choice buys
> the property that matters most: **a composed form is an ordinary form.** The
> merged document contains no trace of the composition, so it is the tree an
> author would have written by hand, and the runtime of the merged form is
> unchanged — the same fields, the same validity states, the same error codes,
> the same output document, the same render intents. A parameter that were a
> runtime value instead would put a new declaration kind into the scope model,
> the type checker and the evaluator of every runtime, for a benefit that the
> composition step already provides: a module on its own is analysed with its
> declared values.
>
> The values are literals because a value is written in the including form's
> scope and lands in the module's scope. A literal has no scope, so it cannot
> be captured by a name the module happens to use, and two implementations
> cannot disagree about what it means. A value that were an expression could
> be captured, and the disagreement would be silent: the merged form would
> parse, analyse and run, and would simply mean something else in each
> runtime.
>
> The name of a parameter is excluded from every other name in the document
> because the substitution is by name. The alternative is a substitution that
> knows about scopes, which would make the composition step depend on the
> scope model of the analyser — and the scope model is what the merged form is
> going to be analysed with, so the composition would have to agree with it
> twice.
>
> A module that needs a value which depends on the form does not need a
> parameter for it. A module may read the fields of the form that includes it,
> because reference resolution walks outward from the current scope
> (Spec-6.20). A parameter is for the values that differ between the uses of
> one module and that are the same in every one of them otherwise: a label, a
> requiredness, a default.

### 4.17 Shorthand forms

FormScript has a shorthand layer for the declarations authors write most.
Every shorthand is **sugar**: it expands during parsing to the same abstract
syntax the long form produces, and no later phase — analysis, evaluation,
validation, rendering, output — can observe which spelling was written. The
long form is never removed and never changes meaning, so every document
written before this section existed keeps working unchanged.

> **Rationale.** The shorthand layer follows the CSS philosophy: the common
case is written positionally, and the uncommon case keeps its full spelling.
In the corpus of 219 forms (~27.8k lines) the same four declarations
dominate — `type =`, `label = t(…)` with a key that usually equals the
field's own data path, `required = true`, and an `output` block that re-lists
every field with its type. Those four are exactly what the header and the
derived projection below shorten.

The header of a `block_def` (§4.2) carries the shorthands, between the block
name and `{`:

```ebnf
type_suffix     ::= ":" type_ref
header_item     ::= identifier        (* boolean flag, Spec-4.64 *)
                 | string_literal     (* inline label, Spec-4.65 *)
```

Header items apply to the seven entity block kinds (`field`, `group`,
`repeat`, `section`, `choice`, `state`, `page`). `action`, `source`,
`relation`, `namespace`, `validate`, `text`, and `output` blocks have no
header.

**Spec-4.63 (positional type).** On `field` and `choice` the header MAY carry
`: type_ref` directly after the block name. It declares the entity's type
exactly as the body's `type = …` typed attribute does (§4.2, §4.4). A block
whose header declares a type and whose body also declares `type` is
`E-CONFLICT-07`. A header type on any other block kind is `E-SYN-10`.

**Spec-4.64 (boolean flags).** A bare identifier in the header declares that
property with the value `true`, exactly as the body attribute `name = true`
would. Only the boolean properties of §8.1 are flag words: `required`,
`hidden`, `readonly`, `overridable`, `inline`. The header ends at the first
token that is neither a flag word nor a string literal; that token begins
the next statement as usual (so `field x: string field y: integer` is two
fields). A flag word that is not valid for the entity is `E-PROP-02` after
expansion, exactly as the body attribute would be. Because the header ends
at a non-flag token, a header-only block that is followed by a statement
beginning with a flag word needs a separator: `field x: string; hidden =
true`. A flag and a body attribute of the same name in one block are
`E-CONFLICT-08`.

**Spec-4.65 (inline label).** A string literal in the header declares the
entity's visible label. It expands to two things: a `text` entry whose key is
the entity's own data path — its name prefixed by its data-bearing ancestors,
the same path `output` uses (Spec-4.33, Spec-6.20; `section` and `page`
introduce no data level) — and a `label = t("<key>")` attribute. The
synthesised `text` entry merges into the document's text catalogue like any
other (Spec-4.38), so a key collision, with another inline label or with a
written `text` entry, is `E-SYN-08`. An inline label supplies default-locale
text only; a form that translates the label writes a `text` block for the key
instead. A header MAY carry at most one string literal (on `page`, the name
is the first string literal per Spec-4.8 and the inline label is a later
one); a second is `E-SYN-11`, and an inline label together with a body
`label` attribute is `E-CONFLICT-08`.

**Spec-4.66 (compact enum options).** In an `enum` type's option list (§4.4)
an option MAY be written as a bare identifier: `enum(r, g, b)`. A
bare-identifier option `r` expands to `"r" = "r"` — the key and the static
label are the identifier's text. Identifier and string forms MAY be mixed in
one list: `enum(yes, no, "other" = "Other (specify)")`. An option whose key
is not a valid identifier (§3.4) uses the string form.

**Spec-4.67 (derived output).** A `form` that declares no `output` block
submits everything: its output is the full projection of every declared
`field`, `choice`, and `repeat`, in declaration order, each at its own data
path and with its declared type, exactly as if the `output` block listed
them all. An `output` block is still written to restrict the projection
(Spec-4.33: a field not listed is not submitted) or to rename it. Before r28
a form with no `output` block projected an empty document; no conforming
corpus document relied on that, because an empty projection submits nothing.

**Spec-4.68 (expansion).** A conforming parser expands every shorthand in
this section before semantic analysis. Two documents, one written with
shorthands and one in the long form, that expand to the same abstract syntax
MUST behave identically under every later rule of this specification. Nodes
produced by expansion carry the source span of the header item or option they
came from, so diagnostics still point at what the author wrote.

**Spec-4.69 (version).** The shorthand forms of this section are introduced
at language version 1.1 (specification r28). A document using any of them
SHOULD declare `version = "1.1"`. A runtime that implements only version 1.0
rejects a document that uses them with a syntax error, because the tokens do
not fit the 1.0 grammar (Spec-16.4).

A worked pair — the corpus form `enketo-group_branch.forms` in both
spellings. Long form:

```forms
form enketo_group_branch version = "1.0", title = "Test: Group Branching NEW" {
  text {
    "group.nodeA": "Enter 'yes' to reveal group"
    "group_2": "Group with relevant binding"
    "group_2.nodeB": "Enter '2' to reveal select1"
    "nodeC": "Select 1 option"
  }
  group group {
    field nodeA {
      type = string
      label = t("group.nodeA")
    }
  }
  group group_2 {
    label = t("group_2")
    when = group.nodeA == "yes"
    field nodeB {
      type = integer
      label = t("group_2.nodeB")
      required = true
    }
  }
  choice nodeC {
    type = enum("..." = "...", "r" = "r", "g" = "g", "b" = "b")
    label = t("nodeC")
    when = group_2.nodeB == 2
  }
  output {
    group.nodeA: string
    group_2.nodeB: integer
    nodeC: enum("..." = "...", "r" = "r", "g" = "g", "b" = "b")
  }
}
```

Shorthand:

```forms
form enketo_group_branch version = "1.1", title = "Test: Group Branching NEW" {
  group group {
    field nodeA: string "Enter 'yes' to reveal group"
  }
  group group_2 "Group with relevant binding" {
    when = group.nodeA == "yes"
    field nodeB: integer required "Enter '2' to reveal select1"
  }
  choice nodeC: enum("..." = "...", r, g, b) "Select 1 option" {
    when = group_2.nodeB == 2
  }
}
```

The two expand to the same abstract syntax: 35 lines to 11, with the
`text` block, four `type =` lines, four `label = t(…)` lines, and the
`output` block all derived.

---

## 5. Type system

### 5.1 The type lattice

```text
              any
               │
     ┌─────────┼───────────┐
     │         │           │
  scalar   composite    display   (presentation plane, Spec-12.9)
     │         │           ▲
     │       ┌─┴─┐         │
     │    object array     └── string ⊂ display
     │
  string number integer boolean date datetime duration enum
  file signature location geo
```

**Spec-5.1** `integer` is a subtype of `number`, and `string` is a subtype of
`display` (Spec-12.9). No other type is a subtype of any other type, and `display`
is not a subtype of `string`.

**Spec-5.2** Every field's `type` is static and MUST be known at compile time.
A runtime MUST reject a document that computes a type dynamically.

**Spec-5.3** The distinguished **error value** (§6.1) has no static type. It is
assignable to any type, propagates through every operator (§6.2), and gives any
field that receives it the content `failed` (§5.2).

### 5.2 Field state: three independent axes and a derived judgement

A field is not "in" one of a small set of states. Three independent questions
are at stake — *what does the field hold?*, *has the user touched it?*, and
*is what it holds acceptable?* — and a single enumeration of them forces
special rules for their combinations (a touched, empty, required field is
`empty` and yet makes the form invalid). The three are therefore stored
separately.

Each field has exactly three **stored** attributes:

| Axis | Values | Set by |
|---|---|---|
| **Content** | `empty`, `value`, `unparsed`, `failed` | input, `default`, a `value` expression, a relation equation |
| **Touched** | `false`, `true` | assignment by a person or by an action's input mapping |
| **Applicability** | `applicable`, `inapplicable` | the `when` property, recomputed every transaction (§8.2) |

and one **derived** judgement, *validity* (§10.4), a pure function of the three
axes and the field's constraints. Validity is never stored, and no field is
ever "in" an invalid state.

| Content | Meaning |
|---|---|
| `empty` | Holds nothing: never assigned and no default, or assigned `null`, `""`, or an empty array |
| `value` | Holds a non-empty value of the declared type. `0`, `0.0`, and `false` are values |
| `unparsed` | *(input fields)* Holds raw input that cannot be coerced to the declared type (§5.3). The raw text is retained |
| `failed` | *(derived fields and relation members)* The computing expression yielded the error value |

**Spec-5.4** `empty` means: `null`, or a string of length 0, or an empty array,
or an empty `choice`. A number equal to `0` and a boolean equal to `false` are
**NOT** empty.

**Spec-5.5** `required` is violated if and only if the field is applicable and
its content is `empty`. A field holding `0` or `false` satisfies `required`; a
form that treats a legitimate `0` as a missing answer is a defect. A boolean
toggle that has never been assigned has content `empty` and reads `null`
(Spec-5.8); a toggle that must read `false` when unticked MUST declare
`default = false`.

**Spec-5.6** `unparsed` content is retained, not discarded. The runtime MUST
keep the raw input so the user does not lose typing on a validation failure.
An `unparsed` field reads as `null` (unknown) to other expressions (Spec-5.8)
and is itself a type finding (`E-EVAL-05`), so a typing error in one field never
poisons its dependants with the error value. The finding is reported against
the field, and the field is invalid (Spec-5.11).

**Spec-5.7 (Touched).** `Touched` becomes `true` on the first assignment by a
person or by an action's input mapping. Defaults, `value` expressions, and
relation equations never set it. It stays `true` until the form is reset, and
it is retained with the field's content in the shadow store (§8.2). Touched
exists to answer one question — *may a violation be shown yet?* (Spec-10.4) —
and affects no data-plane result.

**Spec-5.8 (Read rule).** What an expression sees when it reads a field is a
function of two axes:

| Applicability | Content | An expression reads |
|---|---|---|
| `inapplicable` | any | `inapplicable` |
| `applicable` | `empty`, scalar-typed, **input** field | `null` (unknown) |
| `applicable` | `empty`, produced by a derived field's `value` expression | the absence the expression produced (`null` or `inapplicable`) |
| `applicable` | `empty`, `array`/`repeat`-typed | `[]` |
| `applicable` | `value` | the value |
| `applicable` | `unparsed` | `null` (unknown) |
| `applicable` | `failed` | the error value |

**Spec-5.9** Validity is derived, not stored (§5.2.1). Two consequences
follow. First, "required but empty" and "untouched" are different facts, and a
renderer can ask each independently. Second, a derived value is never "invalid"
in the sense of a stored flag; it is `failed` (a content fact) and judged
invalid (a derived fact).

> **Rationale.** A sum type was being used to encode a product. The product
> is: content (4) × touched (2) × applicability (2). Validity then falls out
> as a *function* of that product and the constraints, which is what lets
> §10.6 reason about it statically. The insight that survives unchanged is the
> one worth keeping: `0` and `false` are values, and a form that clears a
> legitimate `0` is broken.

### 5.2.1 Validity

The derived judgement *validity* is a function of the three stored axes and
the field's constraints. Its domain is exactly four values:

| Validity | Meaning |
|---|---|
| `valid` | No binding constraint of severity `error` fails |
| `invalid` | At least one binding constraint of severity `error` fails, or the field's content is `unparsed` or `failed` (Spec-5.6) |
| `not_applicable` | The field is inapplicable; no constraint was evaluated (§8.3) |
| `pending` | The field is applicable, no binding constraint of severity `error` fails, and at least one constraint is **deferred** |

**Spec-5.10** A constraint **binds** when its guard — absent guard meaning the
literal `true` — evaluates to exactly `true` (Spec-8.2). A constraint whose
guard evaluates to `false` does not bind and is not evaluated. A constraint
whose guard is unknown or inapplicable is **deferred**: it does not bind, it is
not evaluated, and it is not reported as either passing or failing.

**Spec-5.11** The derivation is:

```text
validity(F) =
  not_applicable  if F is inapplicable (§8.2)
  invalid         if F's content is `unparsed` or `failed` (§5.6), or if any
                  binding constraint of F of severity `error` fails
  pending         if F is applicable, no binding constraint of severity `error`
                  fails, and at least one of F's constraints is deferred
  valid           otherwise
```

A constraint of severity `warning` that fails is reported like any other
failure (Spec-10.5) and does not make the field `invalid`: a warning is
guidance, and guidance does not stop a form from being submitted.

**Spec-5.12** A deferred constraint MUST NOT be reported as a violation and
MUST NOT be reported as satisfied. A runtime MUST report deferred constraints
in the transaction's diagnostic output under the code `E-VAL-05`.

**Spec-5.13** A `pending` field does not block submission (Spec-10.13). A
deferred constraint becomes binding when its guard becomes exactly `true`, at
which point the field's validity is recomputed in the same transaction
(Spec-9.6). A runtime MUST NOT treat `pending` as `valid` in any data-plane
result: `$form.valid` is `true` only if no field is `invalid` (§10.4).

**Spec-5.14** `Touched` does not affect validity. It affects only whether a
violation may be *shown* (Spec-10.4). Validity is never stored and is never
`pending` for a field that is not applicable.

> **Rationale.** A constraint whose guard is undetermined is neither
> satisfied nor violated, and that case is common — `required when country in
> ["GB", "IE"]` while `country` is unanswered. Naming it `pending` keeps it
> distinct from both "the constraint failed" and "the constraint passed".

**Spec-5.15 (derived content).** A derived field's content is set from the
result of its `value` expression:

- the error value → content `failed` (§5.6);
- `null` → content `empty`, and the field reads as `null`;
- `inapplicable` → content `empty`, and the field reads as `inapplicable`;
- any other value → content `value`.

The distinction between the two absences is preserved by the read rule of
Spec-5.8, which distinguishes a derived field's `empty` content from an
input field's. This is what lets a derived boolean say "not yet known"
instead of guessing `false`.

> **Rationale.** A derived boolean must distinguish "the user cannot afford
> this" from "we have not computed the payment yet" — the first is a
> `false`, the second is an absence. Without a rule for an absent result, a
> derived field had to collapse to `false`, and a rule that guesses `false` is
> the same defect G10 was written to prevent, one level up.

### 5.3 Coercion

**Spec-5.16** Coercion is permitted in exactly four cases and forbidden
everywhere else:

| From | To | Rule |
|---|---|---|
| `integer` | `number` | Widening; always exact |
| `string` | `number` | Only if the string fully matches `-?\d+(\.\d+)?` |
| `number` | `integer` | Only if exactly representable and finite |
| `string` | `date`/`datetime` | Only if it matches the declared format exactly |

**Spec-5.17** All other conversions are compile-time errors. `E-TYPE-01` is
the code when an operator's operands or a builtin's argument types are not
acceptable; `E-TYPE-02` is the code when a field's `value` or `default`
expression does not match the field's declared type; and `E-TYPE-03` is the
code when a builtin's argument has no permitted conversion to the parameter's
type. In particular there is no `"5" + 1 == "51"`; concatenating a number to a
string requires explicit `toString()`.

**Spec-5.18** A coercion that fails produces the error value, not an exception.
A runtime MUST NOT throw on user input.

### 5.4 Type checking strength

**Spec-5.19** Implementations MUST implement at minimum: type of every literal,
type of every field, arithmetic operand types, comparison operand
compatibility, and the arity and argument types of every built-in function.

**Spec-5.20** Implementations MAY implement full bidirectional inference over
comprehensions. Implementations that do not MUST defer those errors to
evaluation time, and MUST report them as runtime errors, not silently.

**Spec-5.21** A value read from a `source` without a declared `type` has type
`any`. A `value` expression of type `any` assigned to a field of a declared
type MUST be checked at runtime (`E-TYPE-02`).

### 5.5 Absence: unknown and inapplicable

Two values stand for "no usable value", and they mean different things:

| Value | Meaning | Typical sources |
|---|---|---|
| `null` | **Unknown** — the question applies, and has no answer (yet) | an applicable empty field; a `source` that has not resolved; an unresolvable `$` path; an out-of-range index |
| `inapplicable` | **Not applicable** — the question does not apply here | a field or group whose `when` is not `true` (§8.2) |

Collapsing the two is the SQL-`NULL` mistake in a new coat. They differ in
every way that matters to a form: *validation* (an unknown required answer must
be supplied; an inapplicable one must not even be asked), *derivation* (a total
that depends on a question that does not apply is not "unknown yet" — it will
never be known), and *output* (an unanswered question is `null`; one that was
never asked is absent, Spec-4.35).

**Spec-5.22** `null` and `inapplicable` are distinct first-class values.
`isUnknown(inapplicable)` is `false`. Neither equals any value under `==`,
including itself (Spec-6.8).

**Spec-5.23 (propagation and dominance).** A strict operator or builtin
(Spec-6.8) applied to an absent operand yields an absent result. When operands
of both kinds are present, `inapplicable` dominates `null`. The reason is
monotonicity: learning an unknown can change a result, but nothing the user
types can make an inapplicable question apply, so the more final fact wins.
The error value dominates both (Spec-6.9).

**Spec-5.24 (testing for absence).** Absence is tested only with the predicates
`isUnknown`, `isInapplicable`, `isAbsent`, and `isKnown` (§6.4). Because `==` is
strict, `x == null` is itself `null` whenever `x` is, so it can never answer the
question it appears to ask. A comparison of any operand with an absence
literal by `==` or `!=` is therefore a compile-time error (`E-TYPE-07`) whose
message suggests the predicate. The literals remain legal as *values*
(`if (c) null else x`).

**Spec-5.25** Every type admits both absences and the error value. The type
system does not track absence statically (there is no `T?`); the analysis of
§10.6 reasons about it.

### 5.6 The profile: pinning the data plane

Determinism (G1) is a claim about *functions*, and a function is the same
function on two platforms only if its primitives are. Fixing evaluation
*order* is not enough: the primitives — what `0.1 + 0.2` is, how long a string
is, how two strings compare, what "a month later" means — must be pinned too.
They are pinned here, in a named **profile**.

**Spec-5.26** A document MAY declare `profile = "<id>"` in its `form` header
(§4.1). A document without one is read under the default profile of this
specification, `core-2026.1`. A runtime MUST support every profile it claims,
MUST publish the profiles it supports, and MUST reject a document naming any
other with `E-PROF-01`.

**Spec-5.27 (G1/G2 restated).** For a fixed document, profile, sequence of user
actions, environment values (Spec-5.41), and transaction timestamps, every
conforming runtime produces identical *data-plane* results: field content,
touched flags, applicability, validity and its codes, relation and override
state, and output documents. Text shown to a person is the presentation plane
(Spec-12.9) and is outside this guarantee.

**Numbers.**

**Spec-5.28** Under `core-2026.1`, `integer` is a signed 64-bit integer. Every
integer operation is exact; a result outside the range yields the error value
(`E-EVAL-06`). `number` is IEEE 754-2008 **decimal128**: 34 significant decimal
digits, and an **adjusted exponent** — the exponent of the leading significant
digit — in the range −6143…+6144 inclusive. Addition, subtraction,
multiplication, and division are correctly rounded under **round-half-even** to 34
digits; a result whose adjusted exponent falls outside that range yields the
error value (`E-EVAL-06`). Thus `0.1 + 0.2 == 0.3` is `true`, and binary
floating point appears nowhere in the data plane.

**Spec-5.29 (subnormals are not produced).** The range of Spec-5.28 is the
*normal* range of decimal128. IEEE 754-2008 also permits subnormal results
whose adjusted exponent reaches down to −6176; this profile does not produce
them. A result that would require a subnormal is an underflow and yields the
error value (`E-EVAL-06`), exactly as a result beyond the exponent range does.
An implementation MUST NOT silently round such a result to zero.

**Spec-5.30** Arithmetic with a `number` operand yields `number`. `/` always
yields `number` (`7 / 2` is `3.5`; use `floor(a / b)` for integer division).
`%` is the truncated remainder, `a − b × trunc(a / b)`, computed exactly.
`==` and the ordering operators compare numeric value, so `2.0 == 2`.

A numeric literal denotes an exact decimal value, and its kind fixes its type
and its domain. An `int_literal` (§4.5) has type `integer` and MUST denote a
value in that type's domain — a signed 64-bit integer (Spec-5.28). A
`dec_literal` has type `number` and MUST denote a value exactly representable
in that type's domain (Spec-5.28). A literal outside the domain of its own
kind is a lexical error (`E-LEX-06`); a literal whose kind's domain admits it
is never a lexical error, whatever its value.

**Spec-5.31** `round(n [, places [, mode]])`: `places` defaults to `0`; `mode` is
`"half_up"` (the default; ties away from zero) or `"half_even"`.
`round(2.5)` is `3`, `round(-2.5)` is `-3`, `round(2.5, 0, "half_even")` is
`2`, and `round(1.005, 2)` is `1.01`. `ceil` and `floor` are exact.
`avg(arr)` is `sum(arr) / count(arr)` in `number` arithmetic; `avg([])` is the
error value (division by zero).

**Spec-5.32 (canonical decimal form).** The **canonical decimal form** of a
`number` or an `integer` is the single text by which that number is written,
and is defined as follows. Let *d* be the number's significant digits with
trailing zeros removed, and let *a* be its adjusted exponent — the exponent of
its leading digit.

1. Zero is written `0`. The sign of zero is not distinguished.
2. If −6 ≤ *a* ≤ 20 the form is **positional**: an optional leading `-`, then
   the digits of *d* with the zeros that *d* dropped restored on the right, a
   `.` placed so that the units digit falls last, and no trailing zeros in the
   fractional part.
3. Otherwise the form is **scientific**: an optional leading `-`, then the first
   digit of *d*, then a `.` and the remaining digits of *d* when *d* has more
   than one digit, then `E`, then `+` or `-`, then the digits of *a* with no
   leading zeros.

The form carries no `+` sign on a non-negative number, no leading zero before
the point, and no trailing point. Examples: `0`, `1`, `-1`, `0.1`, `123.45`,
`1E+21`, `1.5E+3`, `1E-7`.

The zeros that *d* dropped are restored by rule 2 and absent from rule 3, so a
value has exactly one text: `100` is written `100` and not `1E+2`, and `5.0` is
written `5`. An `integer` is always written without a fractional part, because
its normalised exponent is never negative.

**Spec-5.33 (where the canonical form is used).** A `number` or an `integer`
MUST be written in canonical decimal form wherever it is serialised: in an
output document (Spec-4.36), in a state snapshot (Spec-8.26), and as the
result of the `toString` builtin (§6.4). The `toString` builtin applied to a
`number` or an `integer` yields the canonical decimal form and nothing else.
Two conforming runtimes MUST produce byte-identical text for the same number.

**Text.**

**Spec-5.34** A `string` is a sequence of Unicode scalar values (never a lone
surrogate). Every string that enters the data plane — literals, user input,
`source` results, `$` values — is normalised to **NFC** on entry. Equality is
scalar-by-scalar equality of NFC forms, so `"é"` (U+00E9) equals
`"e\u{0301}"`.

**Spec-5.35** Length is the number of Unicode scalar values of the NFC form.
`len`, `minLength`, `maxLength`, `substring`, `indexOf`, and the bounds of
`string(a..b)` all count scalar values. `graphemeLen(s)` counts extended
grapheme clusters (UAX #29) for authors who want user-perceived length. The
default is the scalar count because grapheme segmentation depends on larger,
more frequently revised tables.

**Spec-5.36** Ordering of strings (`<`, `sort`, `minOf`, `maxOf`) is by scalar
value of the NFC form. Locale-aware collation is a presentation concern and is
not available to data-plane expressions.

**Spec-5.37** `lower` and `upper` use the Unicode default full case mappings
with no locale tailoring (the Turkish dotless *i* rules are not applied).
`trim` removes characters with the Unicode `White_Space` property at both ends.
`slugify(s)` is: NFKD, remove combining marks, `lower`, replace each maximal run
of characters outside `[a-z0-9]` with a single `-`, strip leading and trailing
`-`.

**Time.**

**Spec-5.38** The calendar is proleptic Gregorian. Every `datetime` is an
instant normalised to UTC; a `date` is a calendar date. In
`dateAdd(d, n, unit)`, `unit` is one of `"s"`, `"m"`, `"h"`, `"d"`, `"w"`,
`"mo"`, `"y"` (the duration-literal suffixes of §3.6); months and years are
added first and the day is **clamped to the last valid day**, so
`dateAdd(2026-01-31, 1, "mo")` is `2026-02-28`. `dateDiff(a, b, unit)` counts
whole units from `a` to `b`, truncated toward zero. A 29 February anniversary
is reached on 1 March in non-leap years — a convention, chosen and stated so
that two runtimes cannot differ.

**Pinned tables and environment.**

**Spec-5.39** `core-2026.1` pins **Unicode 16.0** (normalisation, case mapping,
grapheme and regular-expression property data) for the data plane, and **CLDR
46** for the presentation plane (Spec-12.9). A runtime whose platform libraries
implement other versions MUST ship the pinned tables or declare that it cannot
support the profile.

**Spec-5.40** A new profile MAY be published in a MINOR release (§16.1). A
profile is immutable once published; behaviour that must change ships as a new
profile identifier.

**Spec-5.41** `$env`, `$user`, and other `$` values are typed *inputs* of the
determinism contract, as is the transaction timestamp `$now`. They are the
only way a data-plane result can depend on anything outside the document and
the user's actions. A conformance harness supplies them explicitly.

**Spec-5.42** A profile pins the **static-analysis thresholds** as well as the
primitives. `MAX_EXPR_COST` and `MAX_DOC_COST` (§6.6) are properties of the
profile, not of the runtime. A conforming runtime MUST apply the profile's
values and MUST NOT raise them: the set of documents a runtime accepts is part
of its observable behaviour, and two runtimes that accept different documents
are not interchangeable even when they agree on every document they both
accept. A runtime that wishes to accept documents beyond a profile's
thresholds MUST publish a new profile (Spec-5.40).

**Spec-5.43** The profile also pins the **diagnostic order** of §2.5: the
order in which a document's errors are reported is part of the profile, so
that two runtimes produce the same diagnostic list for the same document, in
the same order, with the same codes.

**Spec-5.44 (profile identifiers are immutable).** A published profile
identifier MUST NOT be reused for different content. Before a profile's first
publication its identifier and its content may be re-cut freely; after
publication, any change to its content — including its cost thresholds and its
diagnostic order — MUST ship under a new identifier (Spec-5.40).

**Spec-5.45 (the profile of this specification).** The conformance suite of
§18 is bound to the profile `core-2026.1` as published with this
specification: `MAX_EXPR_COST` = 100,000, `MAX_DOC_COST` = 1,000,000, Unicode
16.0, CLDR 46, decimal128 with round-half-even, and the diagnostic order of
§2.5. A row of §18 whose expected result depends on the profile states so.

**Spec-5.46 (the calendar builtins).** `year(d)`, `month(d)` and `day(d)` are
the UTC year, the UTC month numbered from one, and the UTC day of the month of
`d`. `weekday(d)` is the day of the week numbered from zero: 0 for Sunday
through 6 for Saturday. `age(d)` is the number of whole calendar years between
`d` and the current transaction date, the anniversary following the convention
of Spec-5.38, so a 29 February birth date reaches its anniversary on 1 March in
a non-leap year. A `unit` of `dateAdd` or `dateDiff` that is not one of the
units of Spec-5.38 is the error value.

---

## 6. Expressions

### 6.1 Totality, purity, and the error value

**Spec-6.1 (G4)** Expressions are **total** and **pure**.

- *Total* — every expression terminates and yields a value. There are no loops,
  no recursion, and no unbounded iteration.
- *Pure* — expressions have no side effects. Evaluating an expression cannot
  modify form state, perform I/O, or read a clock other than `now` (§6.4).

**Spec-6.2** An operation that cannot produce a meaningful result — division
by zero, a regular expression that fails to compile at runtime, an out-of-range
conversion — yields the **error value** rather than raising. The error value
propagates through every operator.

**Spec-6.3** When the error value reaches a field's value, that field's content
becomes `failed` (§5.2) and the runtime MUST report `E-EVAL-03` (or the
matching `E-EVAL-*` code) against that field. When the error value reaches the
top level of a transaction without materialising into a field — an
applicability (`when`) expression, for example — the transaction MUST report
the error and MUST NOT commit (`E-EVAL-07`).

> **Rationale.** One rule: failures yield the error value. An expression that
> raises is not total, and out-of-bounds indexing returning `null` while
> division by zero raised was an inconsistency with no principle behind it.

**Spec-6.4** The ONLY permitted non-determinism is `now` (§6.6), which reads
the evaluation timestamp fixed for the current transaction (§9.3). `now` MUST
be stable within a transaction.

> This is the single most important safety property in the language. It is what
> permits a runtime to execute untrusted form documents in a sandbox without
> arbitrary risk, and it is what makes G3 and G4 compatible. Without totality,
> static cost analysis is impossible; without static cost analysis, G8 fails;
> and without G8, "safe to run a user's form" is not a claim anyone can make.

### 6.2 Operator semantics

In this section `T` is `true`, `F` is `false`, `N` is unknown (`null`), `I` is
`inapplicable`, and `E` is the error value.

| Operator | Types | Semantics |
|---|---|---|
| `+` | num,num → num | Addition in the profile's arithmetic (§5.6) |
| `+` | str,str → str | Concatenation; a `display` operand makes the result `display` (Spec-12.9) |
| `+` | any,any | **Compile error** unless both operands agree |
| `-` `*` | num,num → num | Arithmetic |
| `/` | num,num → **number** | Decimal division; a zero divisor yields `E` |
| `%` | num,num → num | Truncated remainder; a zero divisor yields `E` |
| `==` `!=` | any,any → boolean | **Strict**: structural equality of two known values; an absent operand yields absence (Spec-6.8) |
| `<` `<=` `>` `>=` | num,num / date,date / str,str | **Strict** ordered comparison |
| `and` `or` | boolean | **Three-valued**; Spec-6.12 |
| `!` `not` | boolean → boolean | Three-valued negation; Spec-6.12 |
| `? :` | cond, T, T → T | Spec-6.10 |
| `??` | T, T → T | Spec-6.11 |
| `in` | T, array → boolean | Disjunction of equalities; Spec-6.14 |
| `is between` | T, T, T → boolean | Sugar for `x >= a and x <= b`; Spec-6.13 |

**Spec-6.5** `==` on `array` and `object` is structural and order-sensitive for
arrays: it is the conjunction (Spec-6.12) of the length test and the
element-wise `==`. A comparison containing an absent element is absent unless
some pair is definitely unequal.

**Spec-6.6** `+` on a `string` and a `number` is a **compile-time error**, not a
runtime error. This is the most common bug in loosely-typed form languages and
FormScript refuses to permit it.

**Spec-6.7 (G1)** `and` and `or` are symmetric: `a and b` and `b and a` always
produce the same value (Spec-6.12), so evaluation order is unobservable. An
implementation MAY evaluate either operand first, and MAY skip an operand that
cannot change the result; it MUST NOT let that choice change any result. The
static cost counts both operands (§6.6). `x != 0 and 10 / x > 1` is safe at
`x = 0` because `F` absorbs the error from the right operand.

> **Rationale.** The operators are defined by symmetric tables, so `a and b`
> and `b and a` always produce the same value and short-circuiting is an
> unobservable optimisation. Requiring left-to-right short-circuiting *and*
> letting the error value override absence made `and` non-commutative, which
> breaks equational reasoning, makes reordering unsound, and conflicts with
> §9's claim that evaluation order is irrelevant.

**Spec-6.8 (absence propagation).** An operator or builtin is **strict** unless
this specification says otherwise. For a strict operation:

1. If any operand is `E`, the result is `E` (but see absorption in Spec-6.12
   and Spec-6.10).
2. Otherwise, if any operand is absent, the result is absent: `I` if any
   operand is `I`, else `N` (Spec-5.23).
3. Otherwise the operation is evaluated normally.

Arithmetic, comparison, `==`/`!=`, `in`, and every builtin not listed in
Spec-6.28 are strict. `and`, `or`, `!`, `? :`, `??`, and the absence-aware
builtins are not.

**Spec-6.9** The error value takes precedence over absence in every strict
operation (`E + N` is `E`). In `and`/`or` it is absorbed by `F`/`T`
respectively and otherwise dominates absence (Spec-6.12).

**Spec-6.10 (G1)** `c ? a : b` — and its identical statement form
`if (c) a else b` — is: `a` if `c` is `T`; `b` if `c` is `F`; the absence `c`
itself if `c` is `N` or `I` (the result is **not** a branch); `E` if `c` is
`E`. Only the selected branch is evaluated, and MUST NOT be evaluated otherwise,
even when the other branch would produce `E`.

> **Rationale.** A `null` condition sends the result to the absence itself,
> not to the `else` branch. Sending it to the `else` branch is the same
> silent collapse as treating unknown as `false`: a rule whose inputs are not
> yet answered would quietly take the "no" path.

**Spec-6.11 (`??`).** `a ?? b` is `a`, unless `a` is absent (`N` or `I`), an
empty string, or an empty array, in which case it is `b`; if `a` is `E`, the
result is `E`. `??` is the one operator that turns absence into a value
silently, which is its purpose; use it deliberately. `0 ?? "d"` is `0` and
`false ?? "d"` is `false`.

**Spec-6.12 (three-valued logic).** `and`, `or`, and `!` are Kleene
strong three-valued logic, extended so that the two absences are the
"undetermined" value and `E` is absorbed by the dominant value. Stated as
rules:

- `a and b` is `F` if either operand is `F`; otherwise `E` if either is `E`;
  otherwise `I` if either is `I`; otherwise `N` if either is `N`; otherwise `T`.
- `a or b` is `T` if either operand is `T`; otherwise `E` if either is `E`;
  otherwise `I` if either is `I`; otherwise `N` if either is `N`; otherwise `F`.
- `!a` is `F` for `T`, `T` for `F`, and `a` itself for `N`, `I`, and `E`.

As tables (row is the left operand, column the right):

| `and` | T | F | N | I | E |
|---|---|---|---|---|---|
| **T** | T | F | N | I | E |
| **F** | F | F | F | F | F |
| **N** | N | F | N | I | E |
| **I** | I | F | I | I | E |
| **E** | E | F | E | E | E |

| `or` | T | F | N | I | E |
|---|---|---|---|---|---|
| **T** | T | T | T | T | T |
| **F** | T | F | N | I | E |
| **N** | T | N | N | I | E |
| **I** | T | I | I | I | E |
| **E** | T | E | E | E | E |

Both operators are commutative and associative; `T` is the identity of `and`
and `F` of `or`; De Morgan's laws hold. The law of the excluded middle holds
for *known* operands only: `x or !x` is `N` when `x` is `N`. That is the
correct law for an unknown, and the reason an absent condition can no longer
satisfy both a rule and its negation.

**Spec-6.13 (`is between`).** `x is between a and b` is exactly
`x >= a and x <= b` under Spec-6.12. With `x` unknown the result is `N`; with
`x = 10, a = 20, b = null` it is `F`, because one comparison is definitely
false.

**Spec-6.14 (`in`).** `x in [e1, …, en]` is `(x == e1) or … or (x == en)`
under Spec-6.12, and `F` for an empty list. If the right-hand side is itself
absent, the result is that absence.

**Spec-6.15 (the absence tests).** These are the operator forms of the
predicates of Spec-6.28 and have exactly the same semantics:

- `x is known` is `true` iff `x` is a value — neither absent nor the error
  value. It is `false` for `null` and for `inapplicable`, and it is the error
  value for the error value.
- `x is unknown` is `true` iff `x` is `null`; it is `false` for `inapplicable`
  and for a value.
- `x is absent` is `true` iff `x` is `null` or `inapplicable`; it is `false`
  for a value.
- `x is inapplicable` is `true` iff `x` is `inapplicable`; it is `false` for
  `null` and for a value.
- `x is empty` is `true` iff `x` is absent, or is a string of length 0, or is
  an empty array — the semantics of `isEmpty` (Spec-6.28).

Each propagates the error value, exactly like the builtin it mirrors.

**Spec-6.16 (three different questions).** "Known", "absent" and "empty" are
three different questions, and the language answers all three:

| Question | Operator | `null` | `inapplicable` | `""` | `[]` | `0` | `false` |
|---|---|---|---|---|---|---|---|
| Do I have a value? | `x is known` | no | no | yes | yes | yes | yes |
| Is my value missing? | `x is absent` | yes | yes | no | no | no | no |
| Is my value nothing? | `x is empty` | yes | yes | yes | yes | no | no |

`0` and `false` are values, never empty (Spec-5.4). An empty string is
*known* and *empty* but not *absent*: the question was asked and answered with
nothing.

**Spec-6.17 (`??` is empty-aware; the absence tests are not).** `??` treats an
empty string and an empty array as grounds for falling through to its right
operand (Spec-6.11). `is known` does not: an empty string is a known value.
The two are answering different questions, and an author who wants
"fall through if empty" writes `??`; an author who wants "has this been
answered at all" writes `is known`.

**Spec-6.18 (masked errors).** When the error value is absorbed by a dominant
operand in `and` or `or` — `F and E` is `F`, `T or E` is `T` — the **value** of
the expression is unchanged, and the runtime MUST NOT materialise the absorbed
error into a field as `failed` content, because it was not the result of the
expression. The runtime MUST, however, record the absorption and report it as
warning `W-EVAL-01` against the location of the expression.

**Spec-6.19** Absorption affects diagnostics only. It MUST NOT affect the
value of any expression, and therefore MUST NOT affect the determinism
contract (Spec-9.1) or the cross-platform conformance test (Spec-15.6).

> **Rationale.** Absorption is what makes `and` and `or` commutative, and
> commutativity is worth having: it makes reordering sound and equational
> reasoning possible. But absorption alone lets a genuine failure — a
> division by zero, a failed coercion — vanish without trace, which
> contradicts G9. The value stays unchanged and the failure is reported
> separately, so both G6 and G9 hold.

### 6.3 References

```text
email                      field in the current scope
contact.email              sibling/parent field by path
household.members[0].name  indexed list element
employment.status          nested group field
country                    root-level field from anywhere
$env.locale                environment variable
$user.id                   authenticated user attribute
$form.id                   the form's own id
$form.valid                derived boolean: the form is submittable (§10.4)
$form.output               derived value: the projected output document (§4.10)
$action_name.status        derived value: an action's status, `idle | pending | success | error` (§11.2)
$source_name.status        derived value: a source's status, `idle | pending | ready | error` (Spec-11.7)
$now                       current transaction timestamp
$this                      the current list element inside a comprehension
self                       the current subject value (§6.3.1)
```

**Spec-6.20** Reference resolution walks the lexical scope chain: current block,
then enclosing blocks, then form root, then the environment (`$env`).

A **dotted path** names a field when the form has such a field: `group.member` is
the member of the group, and the value of the reference is that field's own
value. A dotted path that names no field is a member access on the value it
starts at, and the value of the reference is that member.

> **Rationale.** The two readings of a dotted path give the same answer most of
> the time, which is why the text could leave it open. They differ when the
> value of the group is not the one the reference means: a guard that reads
> `group.member` and asks whether the member is answered must see the member's
> own answer, and not the group's composition as it stood when the group was
> last composed. The reading that names the field is also the one the
> dependency graph already used, so a guard read the member's own value node
> and was recomputed when that value changed, while the value it actually saw
> came from the group's composition, and a change to the member did not reach
> the guard. Naming the field makes the reference, the graph and the value
> one thing.

**Spec-6.21** An unqualified reference that resolves to nothing is a
compile-time error `E-REF-01`. FormScript does not support dynamic name
lookup; it is exactly the kind of magic that G3 forbids.

**Spec-6.22** `$now` and all `$`-prefixed builtins are read-only.

**Spec-6.23** A `$`-path that does not resolve yields `null` (§6.3). A runtime
MUST report every unresolved `$`-path it evaluated as the warning `W-REF-01`,
naming the path, so that a typo is visible rather than silent. The warning MUST
NOT change the data-plane value, which stays absent. The runtime MUST provide
`$env.locale`; MAY provide `$env.api`, `$env.user.*`, and other
environment-specific values.

#### 6.3.1 The subject value `self`

**Spec-6.24** `self` denotes the **subject value** of the context in which
the expression appears:

| Context | `self` is |
|---|---|
| inside a `validate` block | the current value of the field being validated |
| inside a field's `value` expression | the field's own current value |
| inside a field's `default` expression | the field's own current value (usually `null` at first evaluation) |
| inside a `repeat` element's expression | the value of the enclosing repeat element |
| anywhere else | the error value |

**Spec-6.25** `self` is a hard keyword and MUST NOT be used as a declaration
name.

**Spec-6.26** Within a `repeat`, `self` refers to the current element of that
repeat. Inside a comprehension over that repeat, the bound identifier (or
`$this`) refers to the current element of the comprehension's own iteration.

### 6.4 Built-in functions

```text
TYPE
  toString(x) toNumber(x) toBoolean(x) toDate(x) typeOf(x) isEmpty(x)

ABSENCE
  isUnknown(x) isInapplicable(x) isAbsent(x) isKnown(x)

STRING
  len(s) graphemeLen(s) lower(s) upper(s) trim(s) contains(s, sub)
  startsWith(s, sub) endsWith(s, sub) replace(s, from, to)
  substring(s, start [, len]) indexOf(s, sub) split(s, sep) join(arr, sep)
  matches(s, regex) slugify(s)

NUMERIC
  abs(n) ceil(n) floor(n) round(n [, places [, mode]]) min(a, b) max(a, b)
  avg(arr) clamp(n, lo, hi) pmt(rate, periods, principal)

DATE
  now() today() dateAdd(d, n, unit) dateDiff(a, b, unit)
  year(d) month(d) day(d) weekday(d) isBefore(a, b) isAfter(a, b) age(d)

COLLECTION
  first(arr) last(arr) sort(arr) unique(arr) flatten(arr)
  take(arr, n) skip(arr, n) minOf(arr) maxOf(arr) count(arr) sum(arr)

FORM
  filledFields() isActive(path) shadow(path) isOverridden(path)

CONTEXT
  position()             the 1-based position of the current element in its repeat

PRESENTATION   (these return `display`; Spec-12.9)
  t(key [, args…]) formatDate(d, pattern) formatMoney(n, currency)

LOGIC
  coalesce(a, b, c, ...)   the first argument that is neither absent nor empty
  ifNull(a, b)             b if a is absent (either kind) or empty, else a
  iif(cond, a, b)          ternary, function form (Spec-6.10)
  orDefault(a, fallback)   fallback if a is the error value or absent, else a
```

**Spec-6.27** Builtins MUST be side-effect free and total. A builtin that
would otherwise fail (e.g. `substring` with a negative index) MUST return the
error value or `null` as documented for that builtin, and MUST NOT raise.

**Spec-6.28 (builtins and absence).** Builtins are **strict** (Spec-6.8) except
the following, which are absence-aware: `isEmpty`, `isUnknown`,
`isInapplicable`, `isAbsent`, `isKnown`, `typeOf`, `coalesce`, `ifNull`, `iif`,
`orDefault`, `filledFields`, `isActive`, `shadow`, `isOverridden`, `count`
(one-argument form), and the presentation builtins, which format an absent
argument as the empty string. `isEmpty(x)` is `true` for an absent value, `""`,
and `[]`. `isUnknown(x)` is `true` only for `null`; `isInapplicable(x)` only for
`inapplicable`; `isAbsent(x)` for either; `isKnown(x)` is `true` for a value
that is neither absent nor the error value. The predicates and `isEmpty`
**propagate** the error value (`isKnown(E)` is `E`, not `false`), so a failure
is never mistaken for a missing answer. The one-argument form of `count`
returns `0` for an absent collection: a collection that was never answered
has no elements.

**Spec-6.29** Implementations MUST support every builtin listed here to reach
**Level 2** conformance (§15.1). Additional builtins MAY be added; a document
using a non-standard builtin MUST be rejected by a conforming implementation
unless it declares an extension (§16.2).

**Spec-6.30 (no lambdas).** No builtin takes a function argument. `map`,
`filter`, `reduce`, `count`, `sum`, `any`, and `all` are available in
**comprehension form** only, except for `count(arr)` and `sum(arr)`, which
also have a one-argument builtin form (Spec-4.23).

**Spec-6.31 (deprecated builtins).** `ifNull(a, b)` and `iif(c, a, b)` are
**deprecated**: `ifNull` is exactly `a ?? b` (Spec-6.11) and `iif` is exactly
`c ? a : b` (Spec-6.10). A runtime MUST implement them, MUST NOT remove them
within a major version, and MUST emit warning `W-BUILTIN-01` when a document
uses them. A runtime MAY implement `coalesce` as the variadic form of `??` and
`orDefault` as the `??` that also catches the error value; these two are
recommended over `ifNull` and `iif` and MUST be used in the specification's
own examples.

**Spec-6.32** `pmt(rate, periods, principal)` returns the level payment for a
fully amortising loan. With `r = rate`, `n = periods`, and `P = principal`:

```text
r == 0  →  P / n
r != 0  →  P * r / (1 - (1 + r)^(-n))
```

`periods` MUST be a positive integer. A non-positive `periods` yields the
error value.

**Spec-6.33** The power in `pmt` is defined for integer exponents only, by
left-to-right binary square-and-multiply in `number` arithmetic with each
product correctly rounded (Spec-5.28); `x^(-n)` is `1 / x^n`. Fixing the sequence of
roundings is what lets two runtimes agree on every digit of a payment.

**Spec-6.34** `age(d)` returns the number of whole calendar years between the
date `d` and the current transaction date, in UTC. A `d` in the future yields a
negative value. A 29 February birth date attains its
anniversary on 1 March in non-leap years (Spec-5.38).

**Spec-6.35** `now()` returns the transaction timestamp and is identical to
`$now`. `today()` returns the UTC date of the transaction timestamp.

**Spec-6.36** `t(key, args…)` resolves a text key against the current locale
(§12.2) and formats it with the supplied arguments. It is the only function
that produces user-facing text from a catalogue key. It returns a value of type
`display` (Spec-12.9) and is, with `formatDate` and `formatMoney`, one of the three
presentation builtins.

**Spec-6.37** `filledFields()` returns an array of the paths of all active
fields whose content is `value` (§5.2), in document order. A field whose content
is `unparsed` or `failed` holds no answer, and is not in the list.

**Spec-6.38** `isActive(path)` returns whether the field at `path` is currently
active (§8.2). `shadow(path)` returns the retained value of a field that is
currently inactive, or `null` if it has none (§8.2). The path a form-state
builtin is given is a read of that path (Spec-9.15).

**Spec-6.39** The `matches(s, regex)` builtin and the `pattern` constraint use
the same regular-expression engine, which MUST have **linear-time matching
semantics** (no backtracking, no backreferences, no lookaround). A pattern
that the engine cannot compile is a compile-time error (`E-BOUND-04`).

> **Rationale.** The `pattern` constraint and the `matches` builtin share one
> engine, and that engine has linear-time matching semantics. A backtracking
> engine would break the cost bound of §6.6 — a pathological pattern is an
> unbounded computation — and the linear-time requirement is what makes G8
> true for string operations.

**Spec-6.40 (regular-expression dialect).** The shared engine implements the
syntax of RE2 (linear-time, no backreferences, no lookaround) restricted to:
literals, `.`, character classes, the Perl classes `\d \w \s` (ASCII only),
`\p{…}` for Unicode General_Category and Script properties of the pinned
Unicode version, anchors `^ $`, the word-boundary assertions `\b \B`,
alternation, groups, and the quantifiers `* + ? {m,n}` with their lazy forms.
A property name is a General_Category when it is one of the category codes
(`Lu`, `Nd`, `Zs`, …) or one of their long names (`Letter`, `Uppercase_Letter`,
…), and a Script otherwise (`Latin`, `Greek`, …); the spelling `Script=Latin`
names the same Script. Matching runs over the NFC scalar values of the subject
(Spec-5.34). `matches(s, re)` is `true` if `re` matches *anywhere* in `s`
(anchor it to require a full match), so `"abc" matches "^a"` is `true`.

### 6.5 Comprehensions

```text
map(member in household.members, member.age)
filter(loan in loans, loan.balance > 0)
sum(item in cart, item.price * item.qty)
any(loan in loans, loan.overdue)
all(member in household.members, member.age >= 0)
reduce(total in cart, 0, total + $this.price)
```

**Spec-6.41** `$this` inside a comprehension refers to the bound element. The
bound identifier is scoped to the comprehension body only. `reduce` takes
three arguments: the bound identifier, the iterated collection, the initial
value, and the body.

**Spec-6.42** A collection-typed field (`array`, `repeat`) that is applicable
and `empty` reads as the empty collection `[]` (Spec-5.8), so a comprehension
over it yields the identity of its aggregate: `sum` is `0`, `count` is `0`,
`any` is `false`, `all` is `true`, and `map` and `filter` are `[]`. This is
honest — an empty list really has zero elements — and is what keeps conditional
logic free of null guards.

**Spec-6.43** A comprehension over an **inapplicable** collection yields
`inapplicable`, and over an **unknown** collection (for example a `source` that
has not resolved) yields `null`. An excluded list is not an empty list, and an
unloaded list is not an empty list; neither silently becomes `[]`.

**Spec-6.44 (comprehension bodies).** Each element's body is evaluated under
§6.2. `map` collects the bodies, absent ones included. `filter` and
`count(x in xs, p)` keep or count an element only when `p` is exactly `true`.
`any` and `all` fold the bodies with three-valued `or` and `and`. `sum` and
`reduce` are strict: one absent body makes the result absent (Spec-6.8), so a
total is unknown while any row it covers is unanswered. Write
`ifNull(item.balance, 0)` to say "count an unanswered row as zero" explicitly.

### 6.6 Cost model and limits

**Spec-6.45 (G8)** Every expression has a **statically computable cost**, in
abstract cost units:

| Construct | Cost |
|---|---|
| Literal | 0 |
| Field reference | 1 |
| Binary operator | 1 + cost(left) + cost(right) |
| Function call | 1 + Σ cost(args) |
| Array literal | length |
| Comprehension | cost(body) × maxIterations |
| Every other node | 1 + Σ cost(children) |

**Spec-6.46** `maxIterations` for a comprehension is the declared maximum size
of the iterated collection:

| Iterated expression | maxIterations |
|---|---|
| a `repeat` | its `max` attribute (§8.6) |
| a field of type `array(bound)` | the bound's upper limit (§4.4) |
| a `source` | the upper limit of its declared `type` (§4.9) |
| a field of type `object` | the bound of the member's type |
| anything else | **unbounded** |

**Spec-6.47** A comprehension whose iterated collection is unbounded MUST be
rejected at compile time with `E-COST-01`. A `repeat` used as an iterated
collection MUST therefore declare `max` (§8.6), and an iterated `array` or
`source` MUST declare a bounded type (§4.4, §4.9).

> **Rationale.** Unbounded iteration is rejected outright rather than
> silently capped. A silent cap is a silent degradation, which G9 forbids; a
> cap is also incoherent on its own terms, because a capped expression costs
> the cap, so the cap and the expression limit can never agree about what is
> legal.

**Spec-6.48** An expression whose static cost exceeds `MAX_EXPR_COST` MUST be
rejected at compile time with `E-COST-01`. `MAX_EXPR_COST` is pinned by the
profile (Spec-5.42); the default value of `core-2026.1` is **100,000**.

**Spec-6.49** (document budget). The sum of the static costs of all distinct
expressions in a document MUST NOT exceed `MAX_DOC_COST`. `MAX_DOC_COST` is
pinned by the profile (Spec-5.42); the default value of `core-2026.1` is
**1,000,000**. A document exceeding it MUST be rejected at compile time with
`E-COST-01`.

**Spec-6.50 (the multiplication cliff).** Because the cost of a comprehension
is `cost(body) × maxIterations`, the per-expression ceiling imposes an
implicit ceiling on the size of a `repeat`: a repeat with `max = 1000` and a
body of cost 12 costs 12,000, while the same repeat with `max = 2000` costs
24,000. Authors of
large field-collection forms MUST be able to express a thousand-row repeat. A
profile MUST set `MAX_EXPR_COST` high enough that the multiplication never
becomes an accidental limit on the domain, and a spec revision that lowers it
below the level at which a documented form shape becomes illegal is a MAJOR
change.

> **Rationale.** The cost of a comprehension is `cost(body) × maxIterations`,
> so the per-expression ceiling imposes an implicit ceiling on the size of a
> `repeat`. At 10,000 that made any repeat above roughly 500 rows illegal for
> a non-trivial body — precisely the shape that offline field collection
> needs. The thresholds are profile-pinned (Spec-5.42) because they determine
> which documents a runtime accepts.

**Spec-6.51 (runtime budget).** A runtime MUST enforce a runtime cost budget
per evaluation transaction, defaulting to `max(100,000, document_total_cost)`
units, halting with `E-COST-02` if exceeded. The static limit exists to catch
mistakes at authoring time; the runtime limit exists to bound adversarial
documents that a checker was bypassed on.

> **Rationale.** The document is bounded as well as the expression and the
> transaction, and the runtime budget is a function of the document budget. A
> document that its own limits make unrunnable is a language that can reject
> a valid form.

**Spec-6.52 (G4)** A conforming implementation MUST reject the symbolic forms
`&&` and `||` with `E-LEX-03`. They are not part of the language; accepting
them as aliases would make two spellings of every condition, and the second
spelling is the one that drifts out of style guides.

> **Rationale.** Only the binary symbols are rejected. The ambiguity between
> `&` and `&&` applies to the binary operators only; a prefix `!` has no such
> ambiguity, is universally understood, and is part of the grammar and the
> operator table.

**Spec-6.53** The static cost of a `relation` (§8.8) is the maximum, over its
members, of the cost of the equations retained when that member is held,
because only one holder is active in any transaction. Applicability (`when`)
expressions are ordinary expressions and are costed as such.

**Spec-6.54 (the position of the current element).** `position()` is a builtin
that takes no argument and evaluates to the **1-based position** of the current
element within the enclosing `repeat`: the first element is `1`, the second is
`2`, and so on. When the entity being evaluated is inside more than one
`repeat`, the position is that of the innermost one. An expression evaluated
where there is no enclosing `repeat` has no current element, and `position()`
then evaluates to the error value.

> **Rationale.** A repeating group is a list, and a list without a position
> cannot say "the third row" — to the language every row of a roster is the
> same row. `position()` is the one question that can be asked about a list
> element which is not about its value, and it is asked in the same shape in
> every language that has repeats. The 1-based convention is the one XPath
> uses, so an expression carried over from XPath keeps its meaning. Outside a
> repeat the question has no answer, and the error value is the same treatment
> `self` receives in a context that does not define it (Spec-6.24): saying
> that it cannot be answered is better than answering `1`.

**Spec-6.55 (how a path is read).** A path is read in two parts. The **first**
segment names a declaration: it is resolved in the lexical scope chain
(Spec-6.20) and yields that declaration's **value**. Every **further** segment
names a member of the value the segment before it yielded: `contact.email`
reads the member `email` of the value of `contact`, and
`household.members[0].name` reads the member `name` of the first element of the
value of `household.members`. A runtime MUST NOT resolve a segment after the
first to a declaration. A path that names a field inside a `repeat` without
indexing the element reads no member, and yields `null`, because the value of a
`repeat` is an array and an array has no member named after one of the fields it
holds.

> **Rationale.** A path is a way of reading a *value*, not a way of naming a
> declaration: the same path may read a different value in a different form, and
> the output document is a value. Resolving the later segments by declaration
> would also make a path into a `repeat` silently read one particular element —
> the first — when the author wrote no index, and "the first row" is a question
> only the author can answer.

**Spec-6.56 (the type names `typeOf` returns).** `typeOf(x)` returns the name of
the type of the **value** of `x`. The name MUST be one of `string`, `integer`,
`number`, `boolean`, `array`, `object`, `date`, `null` or `inapplicable`. The
name is the type of the value and not the type the document declares for it: a
decimal whose value has no fractional part is an `integer`, and one whose value
has a fractional part is a `number`. A literal has the type its value has, and
a `date`, a `datetime` or a `duration` literal is its own source text, so the
value of such a literal is a `string`; only a date or a datetime a runtime
computed — a **moment** (Spec-4.46) — is a `date`. The error value propagates:
`typeOf` of a value that failed is the error value and not a name.

> **Rationale.** The names were not stated, so two runtimes answered the same
> question differently: one called a duration literal a `duration` and the other
> called it a `string`, and one called the decimal `1.0` a `number` while the
> other called it an `integer`. The type of the **value** is the one answer both
> runtimes can be made to agree on, because the type a document declares and the
> type of the value in it are two different things: a `date` field holds the
> text that was typed (Spec-4.46), and a decimal written as `1.0` is the integer
> one. A literal is its own source text, so it is a `string` until a runtime
> interprets it, and the error value is propagated as it is by the predicates
> (Spec-6.28), because a failure is not a type.


---

## 7. Entities

FormScript has exactly **six** entity kinds. The original 1.x draft had nine,
two of which (`action`, `source`) are not entities at all but named
declarations, and two of which (`rule`, `transform`) had no coherent definition
across the nine parts. Reducing nine to six is the largest single improvement
in this revision.

| Entity | Purpose | Contributes data? |
|---|---|---|
| `field` | A single value | Yes |
| `group` | A named composite of fields | Yes (as an object) |
| `repeat` | A repeated group | Yes (as an array) |
| `choice` | A constrained selection | Yes (as a value) |
| `section` | Presentation grouping, no data | No |
| `page` | Navigable unit, may hold sections | No |

**Spec-7.1** `state` and `relation` are **not** entities. A `state` is a named
state declaration (§8.3) and a `relation` a declaration tying existing fields
together (§8.8); neither contributes data of its own. `text`, `output`,
`action`, `source`, `validate`, and `namespace` are likewise not entities; they
are block forms (§4.2) that may appear within a document.

**Spec-7.2** The block-kind keywords `field`, `group`, `repeat`, `section`,
`choice`, `state`, and `page` name these seven block forms. Per Spec-3.9, they
may also be used as *declaration names* of other entities.

### 7.1 `field`

A value of one type. Usually a leaf — but a field MAY contain further blocks,
which makes it a **composite field** (§7.6).

```forms
field email {
  type    = string
  label   = "Email address"
  hint    = t("form.email.hint")
  default = $env.user.email
  when    = country != "XX"
}
```

**Spec-7.3** A `field` MAY declare `value` (computed) or `default` (initial,
user-editable), never both. A derived field MAY additionally declare
`overridable = true` (§8.9).

**Spec-7.4** A `field` with `value = expr` is a **derived field**. Its value is
recomputed whenever any referenced value changes. User input to a derived field
MUST be rejected by the runtime (§9.4) unless the field is `overridable`
(§8.9).

**Spec-7.5** A `field` with neither `value` nor `default` is an **input field**.
Its state is owned by the user.

**Spec-7.6** A `field`'s `type` is required. A field without a `type` is
`E-PROP-07` (missing required property).

### 7.2 `group`

A named composite. Contributes an object to the output document.

```forms
group address {
  label = "Address"
  field line1 { type = string, required = true }
  field city  { type = string, required = true }
  field postcode { type = string(2..10), validate { pattern = "^[A-Z0-9 ]+$" } }
}
```

**Spec-7.7** A `group` MAY be `when`-gated. A hidden group's fields are
`inapplicable`: they read as `inapplicable`, contribute nothing to output, and
none of their constraints run (§8.2). This is the correct behaviour: a form must not require a home
address from a user who has no fixed home.

### 7.3 `repeat`

A repeated group — the repeater/list. The workhorse for variable-length data.

```forms
repeat members {
  label  = "Household member"
  min    = 1
  max    = 12
  field name     { type = string, required = true }
  field birthdate { type = date }
  field relationship {
    type    = enum("child" = "Child", "spouse" = "Spouse", "other" = "Other")
    default = "child"
  }
}
```

**Spec-7.8** `min` and `max` bounds are normative. A runtime MUST enforce
`max` and MUST NOT permit a user to add beyond it.

**Spec-7.9** A `repeat` MAY declare `max`. When it does not, the maximum is
**100**. The default exists because the repeat's `max` is the iteration bound
used by the cost model (§6.6): a document whose repeats could not be bounded
could not be costed. The default of 100 is a bound that is finite, and high
enough for the long-tailed repeats that real forms contain.

**Spec-7.10** Every `repeat` MUST have a **stable identity strategy**. The
default is index-based with splice-aware reindexing. Implementations MAY offer
`key = <path>` for UUID-based identity, but MUST document the difference, since
index identity and key identity differ observably when rows are reordered or
deleted from the middle.

**Spec-7.11** Deleting element *i* reindexes all subsequent elements in the
same transaction. Computed values and validation state for affected elements
MUST be recomputed within that transaction, not deferred to the next user
action. Getting this wrong is a visible bug: delete row 1 of 3 and row 2's
computed total silently becomes row 1's.

### 7.4 `choice`

```forms
choice employment_status {
  label   = "Employment status"
  type    = enum("employed" = "Employed", "self" = "Self-employed",
                 "unemployed" = "Unemployed", "retired" = "Retired")
  default = "unemployed"
  when    = user.age is between 16 and 70
}
```

**Spec-7.12** A `choice` renders as a radio group by default and as a select
element when the enum has more than 6 members — a renderer MAY deviate, and MUST
document the threshold.

**Spec-7.13** A `choice` is semantically a `field` whose type is `enum`. The
two forms exist because a choice is the one field type whose *rendering* is
negotiated, and a separate entity lets a renderer and a validator treat it
without a special case on `type`. A `choice` MUST declare `type`, and that
`type` MUST be an `enum` type; the enum's members are the choice's options and
their labels. A `choice` MUST NOT declare `options` or `optionsFrom`: the
option set of a choice is the enum's member list, which is closed and written
down in the document. A form that needs a remote option set declares a `field`
with `optionsFrom` (§4.7), and one that must render as a radio group adds
`render = "radio"`.

> **Rationale.** The enum type carries the members of a closed set, and its
> `ident_option` syntax already carries their labels (§4.4), so a `choice` that
> also declared `options` would state the same set twice. A remote option set is
> a different fact from a closed one, and it belongs to the `field` that
> §4.7 and §8.1 already govern.

### 7.5 `section` and `page`

```forms
page "applicant" {
  label = "Applicant details"
  section basics {
    field first_name { type = string, required = true }
    field last_name  { type = string, required = true }
  }
}
```

**Spec-7.14** `section` and `page` are presentation-only. They MUST NOT appear
in output data and MUST NOT introduce a data level. Neither is a path prefix:
a field inside `section address` is addressed by its own name, relative to the
nearest data-bearing ancestor (Spec-6.20).

**Spec-7.15** A `page` MAY declare `when`, making it skippable. A runtime MUST
skip an unsatisfied page without blocking navigation past it, and MUST NOT count
its fields toward the form's required-field set.

### 7.6 Composite fields

A `field` MAY contain further blocks. A field that does is a **composite field**:
it holds one value of its own type *and* groups questions beneath it.

```forms
field weight {
  type  = number
  label = "Weight"
  field measured_on { type = date }
  field method {
    type = enum("scale" = "Scale", "estimate" = "Estimate")
  }
}
```

**Spec-7.16** A `field` MAY contain blocks. Such a field is a **composite
field**. A composite field holds one value of its declared type, and its
children extend its path: the child `measured_on` of `weight` is
`weight.measured_on`. A composite field's children MAY themselves be composite
fields, to any depth.

**Spec-7.17** A composite field's `when` gates both its own value and every
descendant. When the field is inapplicable (§8.2), its children are
inapplicable too, they read as `inapplicable`, and none of their constraints
run.

**Spec-7.18** A composite field is a `field` for every other purpose. Its own
value is typed, validated and projected like any other field's; it MAY appear in
an `output` entry (§4.10), and each of its children MAY appear in an `output`
entry of its own. The parent and its children are independent entries: an
`output` entry naming the parent does not name its children.

> **Rationale.** A composite field is what a question that has both an answer
> and sub-questions looks like: a vital sign with the date it was taken and the
> method used, a payment with its currency and its date. A `group` cannot hold
> the answer, and a `field` that could not hold children could not hold the
> sub-questions. The composite field keeps both and keeps them addressable: the
> parent's path is a prefix of its children's, so a document that names only the
> parent projects only the parent.

---

## 8. Properties

### 8.1 The complete property table

Properties are set with `key = value` inside a block. All are optional unless
stated. A property not listed for an entity, or not listed at all, is
`E-PROP-01` (unknown property) or `E-PROP-02` (not valid for this entity).

**Common to all entities**

| Property | Type | Default | Meaning |
|---|---|---|---|
| `label` | expression→string | derived | Visible label. ICU-enabled (§12) |
| `hint` | expression→string | none | Supplementary help below the label |
| `help` | expression→string | none | Expandable help, closed by default |
| `when` | bool | `true` | Whether the entity is active (§8.2) |
| `id` | string | auto | Stable machine identifier in output |
| `hidden` | bool literal | `false` | Whether the entity is rendered (§8.12) |

**`field` only**

| Property | Type | Meaning |
|---|---|---|
| `type` | type_ref | **Required.** The field's type |
| `default` | expr | Initial value. User may change |
| `value` | expr | Computed value. Read-only |
| `overridable` | bool literal | With `value`: the person may replace the computed value (§8.9) |
| `required` | bool or expr | Requiredness. Sugar for `validate { required }` or `validate { required when <expr> }` (§8.11) |
| `readonly` | bool | Prevents editing |
| `placeholder` | string | Input hint. MUST NOT replace `label` (§13.2) |
| `autocomplete` | string | HTML autofill token |
| `format` | string | Display format (date pattern, currency) |
| `unit` | string | Measurement unit suffix |
| `options` | options_def | Constrained choice set (§4.7) |
| `optionsFrom` | identifier | Choice set supplied by a `source` (§4.7, §11.2) |
| `validateOn` | enum | When to validate: `blur`, `change`, `submit`, `blur+submit` |
| `render` | string | Renderer hint, e.g. `"textarea"`, `"radio"`, `"checkbox"` |
| `span` | integer | Layout span, 1..`columns` (§8.5) |
| `validate` | block | Constraints (§4.8) |

**`group` only** — `validate` (block)

**`repeat` only** — `min` (int, default 0), `max` (int, default 100),
`addLabel`, `removeLabel`, `key`

**`choice` only** — `type` (required, an `enum` type), `default`, `inline`
(bool), `render`, `readonly` (bool). A `choice` MUST NOT declare `options` or
`optionsFrom` (Spec-7.13); either is `E-PROP-02`.

**`section` only** — `columns` (int, default 1)

**`page` only** — `columns` (int, default 1)

**`state` only** — any member names the state declares

**`form` only** — `title`, `locale`, `version`, `profile`, `strict`, plus the
block forms `text`, `output`, `action`, `source`, `relation`, `match`

### 8.2 The `when` property: applicability

The legacy editor had `visible(if …)`, `required(if …)`, and `readonly(if …)` as
three separate relation constructs. In practice authors used them
interchangeably and implementations disagreed about precedence.

**Spec-8.1 (G5)** FormScript has exactly one visibility gate: `when`.
Dynamic requiredness is `required = <expr>`, dynamic readonlyness is
`readonly = <expr>`. All three are ordinary boolean-valued attributes evaluated
by the same engine, with the same dependency tracking, in the same order.

**Spec-8.2 (definite activation).** An entity is **applicable** if and only if
its own `when` evaluates to exactly `true` and every enclosing entity is
applicable. In every other case — `when` is `false`, unknown, or
`inapplicable` — it is **inapplicable**. (A `when` that yields the error value
is not a quiet case: the transaction fails, Spec-6.3.) This is the
*definite-activation* rule: a thing switches on only when it is definitely on.
The same rule governs dynamic `required` and `readonly` (they bind only when
exactly `true`) and constraint guards (Spec-10.9).

**Spec-8.3** An inapplicable entity:

- is not rendered
- has no constraints evaluated; its validity is `not_applicable` (§10.4)
- is omitted from output (Spec-4.35)
- **reads as `inapplicable` in every expression** (Spec-5.8)
- retains its content and Touched flag in a shadow store, for restoration if it
  becomes applicable again

**Spec-8.4** The shadow store is reachable through the `shadow(path)` builtin
(Spec-6.38) and through no other means; `shadow` returns the retained value if
the retained content was a `value`, and `null` otherwise. The shadow-store rule
is deliberate, and the *read* rule matters as much as the retention rule:
preserving a hidden field's value means a user who toggles a condition back and
forth does not lose their input, which matches how users understand "hide"
(not "delete"). But a hidden field that still drives derived values makes those
values depend on data the user can no longer see or change, which is worse
than losing the input. Hence an inapplicable field reads as `inapplicable`, and
its retained value is reachable only through an explicit `shadow()` call.

> **Rationale.** An inapplicable field reads as the distinct value
> `inapplicable` (§5.5), which propagates strictly, dominates `null`, and is
> omitted — not `null` — in output (Spec-4.35). One value cannot carry both
> "no answer yet" and "this question does not apply": a form that sums
> income over applicants, one of whom is not asked about income, cannot
> otherwise tell a value that should block submission from one that must not.

### 8.3 State capture

```forms
state draft {
  page   = "applicant"
  filled = filledFields()
}
```

**Spec-8.5** `state` declares a named snapshot of runtime state. It is the
supported way to implement save-and-resume without a runtime-specific API. The
body of a `state` block contains attributes whose values are expressions; a
runtime MUST expose the resulting map under the state's name (e.g. `draft`).

**Spec-8.6** A `state` block's members MAY reference the form's fields and the
builtins of §6.4. A `state` block does not declare a data model and MUST NOT
appear in output.

**Spec-8.7 (scope).** A `state` name is a declaration in the form root scope,
wherever the `state` block is written, and is visible to every expression in
the form. A `state` block does not take the scope of the block that encloses
it: its members are resolved in the form root scope, so they read the form's
own fields by name and the fields of an enclosing group only by path.
Referencing a `state` name evaluates its members in the current transaction
and yields an object.

A `state` name MUST NOT shadow a field name or any other declaration of the
form root scope; such a collision is `E-REF-02`. Two `state` blocks with the
same name are two declarations in the same scope, and the second is `E-REF-02`.

> **Rationale.** The sentence used to say that a `state` name is visible
> "exactly as a field name is", and the two halves of it disagreed: a field's
> name lives in the scope that declares it (Spec-6.20), while a `state`'s name
> lives in the form root scope wherever the block is written. A `state` written
> inside a group was therefore visible in two different ways at once. The rule
> is one rule now: a `state` is a form-level thing, so its name is form-wide
> and its members read the form's own fields. The text said nothing about two
> states of the same name, or about a state that shadows something other than a
> field, and both are collisions in one scope.

### 8.4 Effects

Four attributes are *effects*: they instruct the runtime to do something
outside the data model. They are valid on a `form` and inside a `match` arm.

| Property | Type | Meaning |
|---|---|---|
| `navigate` | string | Navigate to the given URL or route |
| `notify` | string | Show a transient message to the user |
| `focus` | path_ref | Move keyboard focus to the named field |
| `reset` | path_ref | Return an overridable field to its computed value, or a relation to its `hold` member (§8.8, §8.9) |

**Spec-8.8** An effect attribute MAY appear only on a `form` block or as the
sole statement of a `match` arm. An effect MUST take effect after the
transaction commits.

### 8.5 Layout hints

FormScript does not specify a layout system (§1.4). It specifies three
hints, which a renderer MAY ignore entirely.

| Property | Applies to | Meaning |
|---|---|---|
| `columns` | `section`, `page` | Number of layout columns, `1` or `2` |
| `span` | `field` | How many columns the field occupies, `1`..`columns` |
| `order` | `field` | Position among siblings; lower sorts first |

**Spec-8.9** A renderer that ignores layout hints is still conformant. A
renderer that honours them MUST honour `span` consistently with `columns`.

### 8.6 Repeat bounds

**Spec-8.10** `min` and `max` on a `repeat` are normative and are enforced by
the runtime. `max` is required (Spec-7.9) because it is the iteration bound
used by the cost model.

### 8.7 Action and source properties

| Property | Applies to | Meaning |
|---|---|---|
| `method` | `action`, `source` | HTTP method. Default `"GET"` for `source`, `"POST"` for `action` |
| `url` | `action`, `source` | **Required.** Request URL expression |
| `when` | `action`, `source` | Guard expression |
| `params` | `source` | Object expression of query parameters |
| `body` | `action` | Request body expression |
| `timeout` | `action`, `source` | Milliseconds |
| `retry` | `action` | Retry count |
| `cache` | `source` | Cache lifetime |
| `type` | `source` | Declared result type (§4.9) |
| `conflict` | `action` | Replay conflict policy; default `skip` (§11.3) |

### 8.8 Relations: mutually dependent fields

One-way dataflow (`value = expr`) cannot express a very common form: *two or
more fields that determine each other, where the person edits whichever one
they have to hand.* Net and gross price. Loan amount and monthly payment. A
percentage and an absolute figure. Neither field is "the derived one"; which
is derived depends on which the person is holding. A `relation` declares
exactly that.

```forms
relation price_link {
  hold net
  gross = net   * (1 + vat_rate / 100)
  net   = gross / (1 + vat_rate / 100)
}
```

**Spec-8.11** A relation names its **members** — input fields — and gives one
equation per member, saying how to compute that member from the others and from
any outside fields. Every member MUST be an input field (no `value`, not
`overridable`), a field MUST belong to at most one relation, every member MUST
have exactly one equation, each equation's type MUST match its member's type,
and `hold` MUST name a member. Any violation is `E-REL-03`.

**Spec-8.12 (held member).** Each relation has a runtime state, its **held**
member, initially the `hold` member. The held member is treated as an input:
its content is whatever the person (or its `default`) put there. Every other
member's content is *computed* from its equation. A transaction that assigns a
member by input first sets the held member to it. Assigning two or more members
of one relation in a single transaction is rejected with `E-REL-02` and the
transaction does not commit.

**Spec-8.13 (causality, checked statically).** For every member `h` of a
relation, consider the dependency graph in which `h`'s equation is removed
(`h` is an input), the equations of the other members are present, and every
*other* relation is fully cut (all of its equations removed, its members
treated as inputs). That graph MUST be acyclic. In addition, the quotient graph
obtained by contracting each relation to a single node MUST be acyclic. A
violation is `E-REL-01`, reported with the member and the cycle. The check is
polynomial — one graph per member — and is what makes the otherwise-cyclic
declaration safe: in any one transaction exactly one holder is active, and the
graph for that holder is a DAG.

**Spec-8.14** Computed members are never Touched (Spec-5.7) and are always
editable. Editing a computed member makes it the held member (Spec-8.12), which
is how a person takes over from the computation.

**Spec-8.15** Constraints apply to every member whether held or computed. A
computed `gross` above its type bound is a violation like any other.

**Spec-8.16** The held member is part of the state snapshot (Spec-9.1).

**Spec-8.17** The language does not require the equations to be inverses of one
another; if they are not, values will differ depending on the holder.

**Spec-8.18 (inconsistency is reported).** A runtime claiming Level 1 or
above MUST report `W-REL-01` when it can prove that two equations of one
relation are not mutually consistent. "Can prove" means one of:

1. the tier-A2 narrowing of §10.6 shows that, for some value in a member's
   declared domain, the two equations disagree; or
2. both equations are affine in the two members — each of the form
   `c₀ + c₁·a + c₂·b` over the profile's decimal arithmetic — and substituting
   one into the other does not yield the identity on the members' declared
   domains.

A runtime that cannot decide MUST NOT report `W-REL-01`. The obligation is
absolute for a runtime that implements tier A2 and conditional only on tier A2
being implemented at all, which a runtime declares under Spec-15.1.

**Spec-8.19 (the warning is not an error).** `W-REL-01` does not prevent
compilation and does not block submission. A relation whose equations are not
inverses is legal: the form is then deterministic — the same input sequence
always yields the same result — but not arithmetically coherent, and the
warning is how the author learns that.

> **Rationale.** One-way functional dataflow cannot express an invertible
> relation; constraint solving can, but is open-ended and non-deterministic in
> general. A relation is the narrow, deterministic middle: it is a *causality
> assignment* in the bond-graph sense — "given which quantity I hold, here is
> how every other one follows" — chosen by the person's last edit, and
> statically proved acyclic for every possible choice.

### 8.9 Overridable derived fields

A *suggested* value — a shipping postcode that starts as the billing postcode,
a due date that starts as invoice date plus thirty days — is a derived value
the person may replace.

**Spec-8.20** `overridable = true` on a field that declares `value = expr`
gives it a source: `computed` or `manual`. The source is initially `computed`.
An input assignment sets it to `manual`, stores the input as the content, and
sets Touched. While `manual`, the result of `expr` is ignored. The effect
`reset = <path>` (or the runtime API) returns the field to `computed`.

**Spec-8.21** `overridable` takes a boolean literal. It without `value` is
`E-CONFLICT-04`.

**Spec-8.22** `isOverridden(path)` is `true` iff the field's source is
`manual`. The source is part of the state snapshot, and the output carries the
effective content.

**Spec-8.23** An overridable field keeps its expression edges in the dependency
graph even while `manual`. This is conservative: cycle detection (Spec-9.4) is
unaffected by the source.

---

### 8.10 State snapshots and save/resume

**Spec-8.24** A runtime MUST be able to export a form's live state as a
**snapshot**, and MUST be able to import a snapshot and restore the form to
the state it describes. Save-and-resume is the reason `state` exists
(Spec-8.5), and an export format that is not specified is not save-and-resume.

**Spec-8.25** A snapshot MUST serialise, for every field: its path, its
content, its `Touched` flag, its applicability, its override source
(Spec-8.20), and — for every relation — its held member (Spec-8.16). The
snapshot MUST also record the current page, the document's `version`
(§16.2), and the profile identifier (§5.6) under which it was taken.

**Spec-8.26** A snapshot MUST be encoded as a single JSON object whose
serialisation is byte-stable across conforming runtimes, so that a snapshot
taken on one platform restores identically on another. The encoding of a
`number` is the canonical decimal form of Spec-4.36; the encoding of a
`date` is ISO 8601; the encoding of a `duration` is the ISO 8601 form of
Spec-4.17.

**Spec-8.27** A runtime MUST reject a snapshot whose document `version` or
`profile` it does not implement, with `E-VER-01`, rather than restoring it
partially.

**Spec-8.28** Restoring a snapshot is a transaction. The restored state MUST
satisfy the same invariants as any other transaction's result, and the
runtime MUST recompute validity in the restored transaction.

### 8.11 The `required` property

**Spec-8.29** The `required` property is **sugar**, not a second mechanism:

- `required = true` is exactly `validate { required }`;
- `required = false` is exactly `validate { required when false }` — a
  constraint whose guard is never satisfied, and which therefore never binds;
- `required = <expression>` is exactly `validate { required when <expression> }`.

A runtime MUST treat the two spellings identically. The property exists
because static requiredness is common and reads better on one line; it is not
a different rule. In particular `required = false` never makes a field
required, and it is the spelling to use when the requirement is carried by
`accepted` instead (Spec-8.31).

**Spec-8.30** A field MUST NOT declare both the `required` property and a
`required` constraint. Doing so is `E-CONFLICT-05`: the two would say the same
thing twice, and two rules that must agree are a place where they will not.

**Spec-8.31** The `accepted` constraint (§10.2.1) is unaffected by this rule.
A field MAY declare `required = false` together with `accepted`, and
`required = false` with `accepted` is the normal spelling for an affirmation
that is required to be `true` rather than merely answered.

### 8.12 Hidden entities

**Spec-8.32** `hidden = true` means the entity is not rendered. `hidden` is a
**presentation-plane** property (Spec-12.9): it says what a person is shown,
and nothing else. A hidden entity is otherwise an ordinary entity — it is
applicable or inapplicable by the rule of §8.2, its value is computed, its
constraints run, and its value is projected into the output document exactly as
a visible entity's would be.

**Spec-8.33** `hidden` is not `when`. A hidden entity is still applicable: it
keeps its value, it is still required if it is `required`, and it is still
projected into the output document. A runtime MUST NOT treat a hidden entity as
inapplicable, and MUST NOT omit it from the output document on account of its
being hidden. What differs is only what a person can see and answer.

Because a hidden entity cannot be answered, a document SHOULD NOT declare
`hidden = true` together with `required = true` on an input field, unless that
field's value comes from a `default` or from a `value` expression (Spec-7.4).

> **Rationale.** `when` already answers "does this question apply?", and it
> answers it in the data plane: an inapplicable field reads as `inapplicable`,
> is omitted from output, and runs no constraints. `hidden` answers a different
> question — "is this question on screen?" — and it answers it only for the
> person. A form that computes a value from another answer and does not show
> that answer needs exactly this: the value must exist in the data plane and
> the question must not appear on screen. Folding `hidden` into `when` would
> have dropped those values from the output document, which is the one thing a
> hidden field is usually there to provide.


## 9. Reactive evaluation model

This section is the heart of the specification. A runtime that implements §9
correctly will behave identically to every other conforming runtime.

### 9.1 The determinism contract

**Spec-9.1 (G1)** For a fixed document `D`, profile `P` (§5.6), environment
`E` (Spec-5.41), and a fixed sequence of user actions `A`, the resulting
sequence of state snapshots is uniquely determined. A snapshot contains, for
every field, its content, Touched flag, and applicability; the held member of
every relation; the source of every overridable field; the status of every
action; and the current page.

**Spec-9.2** `D`, `P`, `E`, and `A` fully determine every data-plane value.
There is no implementation-defined ordering, no dependence on hash-map
iteration order, no dependence on wall-clock time except through `$now`, and no
dependence on locale in the data plane (Spec-12.9).

### 9.2 The dependency graph

**Spec-9.3** The runtime maintains a directed graph whose nodes are:

- **Value nodes** — the content of each input field, and the effective content of
  each overridable derived field (Spec-8.20)
- **Applicability nodes** — the result of each entity's `when`
- **Derived nodes** — the result of each `value`, `required`, `readonly`,
  `options`, constraint-guard, and `validate` expression, and each relation
  equation
- **Collection nodes** — the element set of each `repeat`

An edge `X → Y` exists iff expression `Y` reads node `X`. **A read of a path
`P` is a read of `P`'s value node and also of the applicability nodes of `P`
and of every entity enclosing `P`**, because what an expression sees depends on
both (Spec-5.8).

**Spec-9.4** The graph MUST be acyclic, subject to the relation rule of
Spec-8.13. A cycle is a compile-time error `E-CYCLE-01`, reported with the full
cycle path:

```text
E-CYCLE-01: computed cycle
  a.value → b.value → c.value → a.value
```

Cycle detection is static, via depth-first search with a colouring scheme, and
MUST run before evaluation. Runtime cycle detection alone is insufficient
because a cycle may be unreachable on the first evaluation pass.

**Spec-9.5 (static graph).** The graph is static up to one finite choice: which
member of each relation is held. Spec-8.13 requires every such choice to yield
an acyclic graph, and that is checked at compile time. Applicability never adds
or removes an edge: an inapplicable field changes the *value* a reader sees
(`inapplicable`), not the *set* of things it depends on. Within a transaction
the order is therefore fixed, and a single topological pass reaches the fixed
point (Spec-9.7).

> **Rationale.** A read of a path is a read of the value *and* of the
> applicability of the path and of every entity enclosing it, because what an
> expression sees depends on both (Spec-5.8). Applicability is therefore
> folded into the single topological pass, so that no reader is ever computed
> from a stale applicability. A relation makes the graph depend on its
> holder; Spec-8.13 is the compile-time proof obligation that makes that safe.

### 9.3 Transactions

**Spec-9.6** Evaluation happens in **transactions**. A transaction is created by
any of: user input, action completion, `repeat` mutation, or explicit runtime
API call.

```text
transaction:
  1. FIXED_TIMESTAMP ← $now supplied for this transaction (stable throughout)
  2. APPLY INPUTS:
       for each assigned input field:
         content ← value | empty | unparsed          // §5.2, §5.3
         touched ← true
         if the field is overridable: source ← manual      // §8.9
         if the field is a relation member: held[R] ← field // §8.11
       two members of one relation assigned ⇒ E-REL-02, abort
  3. DIRTY   ← transitive closure of the changed nodes over the dependency graph
  4. ORDER   ← topological sort of DIRTY under the current held[R] choices
                (ties broken by document order)
  5. for node in ORDER:              // deterministic
         value[node] ← evaluate(expr[node], { $now: FIXED_TIMESTAMP })
       // applicability nodes, derived values, constraint guards, and the
       // equations of non-held relation members are all nodes here;
       // an error value reaching a non-field node aborts: E-EVAL-07
  6. VALIDITY ← judge each applicable field (§10.4)
  7. OUTPUT   ← project applicable fields through the `output` block (Spec-4.35)
  8. commit; emit notifications; apply effects (§8.4)
```

**Spec-9.7** Because the graph is static and acyclic (Spec-9.5), step 5
computes a fixed point in a single pass. A runtime MUST NOT iterate step 5 to
convergence.

**Spec-9.8** `$now` MUST return the same value for every evaluation within a
transaction. Reading the clock per-expression would make `created_at` differ
from `updated_at` for reasons the user cannot see.

**Spec-9.9** Tie-breaking in step 4 MUST be by document order — the order in
which nodes appear in the source file. Two implementations that break ties
differently would violate G1.

### 9.4 Derived fields

**Spec-9.10** A field with `value = expr` that is not `overridable` MUST ignore
user input; relation members (§8.8) and overridable fields (§8.9) accept input
by definition. A runtime MUST
either reject the write and report a non-blocking notice, or (in a UI shell)
present the field as read-only. Silently accepting input that is immediately
overwritten is non-conforming.

**Spec-9.11** Derived fields MUST NOT be used as the target of `action` input
mapping. This prevents an action result from fighting the expression.

### 9.5 Structural propagation

**Spec-9.12** Changes to the *shape* of a `repeat` (add, remove, reorder) MUST
recompute, in a single transaction: the repeat's element count, the applicability
of every entity the repeat holds, every derived value whose expression iterates
that repeat, and the validation state of every element. This is the Spec-7.11
requirement stated as an engine rule.

An element that is added to a `repeat` is a new instance of every entity the
repeat holds, so the `when` of each of them is evaluated in the context of that
element, and the answer of that `when` is the answer for that element alone
(Spec-8.2). A repeat therefore cannot hold an element whose guard is not exactly
`true`, and the guard of an element that is added after the answer it reads was
already known is read in the new element rather than carried over from the old
one.

> **Rationale.** The list said what a structural change recomputes, and the
> applicability was not on it. The rule that decides it is Spec-8.2, and it is
> an *if and only if*: an entity is applicable exactly when its own `when` is
> exactly `true` and every enclosing entity is applicable. An entity that was
> added to a repeat without its guard being read is applicable whatever its
> guard says, so the rule and the state contradict each other, and the same
> field with the same guard is inapplicable in one element and applicable in the
> next. A guard belongs to the element it is written in, because a guard reads
> the element's own answers: a repeat of questions whose later questions depend
> on the earlier ones has to behave the way the author wrote it, and the answer
> to "is this question asked in this element?" is the guard read in this
> element.

**Spec-9.13** A runtime MUST NOT evaluate a comprehension over a `repeat`
whose element set is mid-mutation. Structural changes are atomic.

**Spec-9.14 (the count node of a repeat).** A runtime MUST maintain, for each
`repeat`, a node holding the **number of elements** in that repeat, separate
from the collection node, which holds the repeat's *value*. An expression that
reads `position()` (Spec-6.54) reads the count node of its enclosing repeat,
and not the collection node.

> **Rationale.** The collection node holds the value composed of the repeat's
> elements, so a collection node reads the value of each element. An element
> that asks for its own position would then depend on a value that contains it,
> and the graph would have a cycle where the language has none — the position
> of an element does not depend on what the other elements hold. Keeping the
> count apart from the collection keeps the graph acyclic (Spec-9.4) and keeps
> the answer to "which element is this?" independent of the answers to "what do
> the elements hold?".

**Spec-9.15 (the reads of a form-state builtin).** The path a form-state
builtin is given is a read of that path: `isActive(path)`, `shadow(path)`, and
`isOverridden(path)` give the expression that calls them an edge to the path's
value node and to the applicability nodes of the path and of every entity
enclosing it (Spec-9.3), so their answer is the answer of the current
transaction. `filledFields()` reads the state of every field and therefore has
no edge of its own, so its answer is the answer at the moment the calling
expression is evaluated; an expression whose answer must track a change in the
set of filled fields MUST read the fields it cares about.

> **Rationale.** A form-state builtin asks about the form, not about a path of
> the expression, so the static graph cannot see the dependency — and a
> dependency the graph cannot see is a dependency a transaction does not
> recompute. Naming the path in the argument is the one case where the
> dependency is visible, and it is the case where the answer is worth keeping
> current: a form that hides a question and asks whether it is active has to
> be told when the answer changes. `filledFields()` has no such path to name,
> so its answer is the answer of the last evaluation, and the rule for an
> author is the rule for any other read: read what you depend on.

**Spec-9.16 (the transaction journal).** A runtime MAY record a journal of the
transactions it commits, and MUST record one when the host asks for it. The
journal is a chain of entries, oldest first. Each entry MUST carry its position
in the chain, the operation that produced the transaction (an input, a `repeat`
change, a submission, or a restore), the actor the host named for that
transaction or `null` when the host named none, the transaction timestamp
(Spec-9.8), the values the transaction applied with the path each was applied
to, the state nodes the transaction reports as changed, a digest of the form
before the transaction and a digest of it after, the hash of the entry before it
(`null` for the first), and its own hash. An entry's hash MUST cover every other
field of that entry, in a fixed order, so that an entry which is altered,
inserted or removed breaks the chain and a verifier can name the first entry
that does not add up. A runtime MUST NOT invent an actor: an entry for a
transaction whose actor the host did not name says `null`, which is a true
record of a transaction nobody was named for.

> **Rationale.** A snapshot records what the form holds; a journal records how
> it came to hold it. The two answer different questions, and a history
> reconstructed from snapshots cannot answer the one an auditor asks: who
> changed this, in which order, and from what. The chain is what makes the
> history worth keeping, because a history that can be edited in place is
> evidence of nothing. The shape is fixed field by field and in order because a
> journal is compared across runtimes: two runtimes that recorded one script of
> transactions in two shapes would produce two hashes for one history, and
> neither could be checked against the other.

**Spec-9.17** Two runtimes that both record a journal MUST produce the same
entries, in the same order, with the same hashes, for the same document and the
same script of transactions. A runtime that records no journal is not in breach
of this statement; a runtime that records one and disagrees with another is.

---

## 10. Validation model

### 10.1 When validation runs

```text
validateOn = blur | change | submit | blur+submit
```

**Spec-10.1** `blur` (default for most fields) — validate when the field loses
focus. Minimises interruption; the user has finished with the field.

**Spec-10.2** `change` — validate on every keystroke. Correct for fields where
immediate feedback is cheap and useful: checkbox, radio, select, number with a
live range indicator.

**Spec-10.3** `submit` — validate only on submit. Correct for expensive or
password fields.

**Spec-10.4** A field MUST NOT display a validation error before the user has
interacted with it, unless the value came from a `default` that the runtime can
prove invalid. Showing "this field is required" on a pristine form is a defect.

### 10.2 Constraint declarations

```forms
field age {
  type = integer
  validate {
    required when user.age_group == "adult"
    min = 18
    max = 120
  }
}
```

Every constraint in §4.8 is supported. Constraints MAY be conditional via
`when`; a constraint whose `when` is false does not run.

**Spec-10.5** Constraints accumulate. Multiple failing constraints on one field
MUST all be reported, not just the first, so the user can fix everything in one
pass.

**Spec-10.6** `custom = expr` is the escape hatch. The expression MUST return
`true` (valid) or a string (error message) or `null` (valid). Returning a
string is what makes custom errors i18n-friendly (§12.3).

**Spec-10.7** A `custom` constraint is evaluated in the field's own context, so
`self` denotes the field's value (§6.3.1).

### 10.2.1 The `accepted` constraint

A `boolean` field's content is `empty` when it has never been assigned, and
`value` when it holds `true` or `false` (Spec-5.4, Spec-5.5). `false` is
therefore a *value*, not an absence — which means `required` on a `boolean`
cannot mean "must be true".

**Spec-10.8** The `required` constraint on a `boolean` field is satisfied by
`false`. It means "must have been assigned", not "must be true". A form whose
consent must be affirmative MUST use the `accepted` constraint.

**Spec-10.9** The `accepted` constraint binds when its guard is exactly
`true` and **fails** unless the field's content is exactly the boolean `true`.
An unassigned boolean, an `empty` boolean, and a `false` boolean all fail it.
Unlike `required`, `accepted` is not satisfiable by un-ticking the control.

**Spec-10.10** A failure of `accepted` is reported as `E-VAL-04`. The message
MUST be localisable (Spec-12.7) and MUST distinguish "not agreed" from "not
answered".

**Spec-10.11** A `required` constraint on a `boolean` field MUST be reported
at compile time as warning `W-VAL-01`, whose message suggests `accepted`.
A runtime MUST NOT report `W-VAL-01` for a `boolean` field that also declares
`accepted`.

> **Rationale.** `required` on a consent checkbox is satisfiable by ticking
> *and un-ticking* it: the content becomes `false`, `false` is not empty
> (Spec-5.4), so `required` is satisfied (Spec-5.5). This is a hole in the
> content model, not a documentation gap, and it is exactly the kind of bug
> that a "one enumeration" state model hides: a four-state table cannot
> express "assigned `false`" and "assigned `true`" differently from
> "assigned `false`" and "never assigned" without adding a state.

### 10.3 Cross-field validation

```forms
field confirm_email {
  type = string
  validate {
    required
    cross = email, "must match the email address"
  }
}
```

**Spec-10.12** Cross-field constraints participate in the same transaction as
the fields they read, so a form cannot be submitted in an inconsistent state
between two field updates.

### 10.4 Form-level validity

**Spec-10.13** A form is submittable iff every active field is valid and every
active constraint of severity `error` passes, save that a `pending` field does
not block submission unless the form is `strict` (Spec-10.14). A constraint of
severity `warning` that fails is reported and does not block submission
(§10.5).

**Spec-10.14 (strict forms).** A form that declares `strict = true` is
submittable only if every active field is `valid`. A `pending` field (Spec-5.13)
blocks submission under `strict`, because its deferred constraint may yet
fail. A form without `strict` — the default — is submittable when no field is
`invalid`; a `pending` field does not block, and its deferred constraint is
reported as `E-VAL-05` so that the deferral is visible rather than silent.

**Spec-10.15** `strict` is a property of the form, not of a field, and it
affects only the submittability judgement of Spec-10.13. It MUST NOT affect any
data-plane result, the content of any field, or the value of any constraint.

**Spec-10.16** A runtime MUST report the first failing field in document order,
not in click order or dependency order. Users read top to bottom.

**Spec-10.17** The expression `$form.valid` evaluates to the submittability
judgement of Spec-10.13 **computed without the `strict` adjustment of
Spec-10.14**. `strict` governs whether the form MAY be submitted; it MUST NOT
change the value of `$form.valid`, which is a data-plane result (Spec-10.15).

### 10.5 Error severity

```text
severity: error   → blocks submit
severity: warning → does not block submit
```

**Spec-10.18** Every validation message MUST carry a severity. Default is
`error` for all constraints in §4.8. Warnings are declared with a `warn`
prefix: `warn max = 400` (credit-bureau guidance style, e.g. "this is above
typical"). A constraint of severity `warning` that fails is reported under the
code its kind carries (§14.6), with the severity `warning`, and does not make
the field `invalid` (Spec-5.11) and does not block submission (Spec-10.13).


### 10.6 Satisfiability analysis

A field is **satisfiable** if some value of its declared type satisfies all of
its binding constraints. A form is **satisfiable** if there is an assignment
of field values under which the form is submittable.

The analysis has three tiers. They are ordered by *strength*, and each tier is
sound and incomplete: a tier reports a defect only when it can prove one.

**Spec-10.19** An implementation MUST implement tier A1 and SHOULD implement
tier A2. Tier A1 is part of Level 0 conformance (§15.1). An implementation
that does not implement tier A2 MUST declare that fact (Spec-15.1) and MUST
NOT report tier-A2 diagnostics.

**Spec-10.20** No tier may use a general constraint solver. No tier may
search, backtrack, or enumerate values. Every conclusion MUST be derivable
from the rules of this section, so that two conforming implementations reach
the same conclusion on the same document — a compile-time behaviour that
differs between runtimes is a conformance failure, exactly as a data-plane
behaviour that differs is (Spec-15.6).

#### 10.6.1 Tier A1 — local satisfiability

**Spec-10.21** Tier A1 reasons about one field's declared type and its
**unguarded** constraints, and MUST report `E-SAT-01` when the intersection
of their domains is provably empty.

The domain of each construct is:

| Construct | Domain |
|---|---|
| `type = string(lo..hi)` | strings of length `lo`..`hi` (scalars, NFC) |
| `type = number(lo..hi)` | the closed decimal interval `[lo, hi]` of the profile (Spec-5.28) |
| `type = integer(lo..hi)` | the closed integer interval `[lo, hi]` |
| `type = enum(…)` | the finite set of declared option keys |
| `type = array(lo..hi) of T` | arrays of length `lo`..`hi` with elements in `T` |
| `type = object { … }` | objects whose members are in the member domains |
| `type = boolean` | `{true, false}` |
| `type = date` / `datetime` / `duration` / `file` / `signature` / `location` / `geo` | unconstrained within the type's domain |
| `required` | the domain minus the empty content (Spec-5.4) |
| `min` / `max` | the numeric or date interval intersected with the domain |
| `minLength` / `maxLength` | the length interval intersected with the domain |
| `multipleOf = k` | the domain, with a divisibility constraint on numbers |
| `pattern = re` | the domain intersected with the language of `re` |
| `options` | the domain intersected with the option key set |
| `in` / `notIn` | the domain intersected with (resp. reduced by) the listed set |

**Spec-10.22** Tier A1 MUST report the more specific code where one applies:
`E-BOUND-01` when the declared `min` exceeds the declared `max`;
`E-BOUND-02` when the declared `max` exceeds the type's upper bound;
`E-BOUND-03` when the declared `min` exceeds the type's upper bound;
`E-BOUND-05` when a `repeat`'s `min` exceeds its `max`. Only when none of
those applies does tier A1 report `E-SAT-01`.

**Spec-10.23** The emptiness tests tier A1 MUST perform are:

1. *Interval intersection* — for `number`, `integer`, `date`, and length
   bounds. Exact over the profile's decimal domain (Spec-5.28).
2. *Finite-set intersection* — for `enum`, `options`, `in`, `notIn`.
3. *Regular-language intersection with a length range* — for `pattern` against
   a length-bounded string domain. The length range of a regular language is
   computable for the RE2 dialect (Spec-6.40); the intersection of the
   language with the length range is decidable. Where the string domain is
   length-unbounded, a `pattern` constraint can only make the field
   unsatisfiable if the language itself is empty, which is decidable.

**Spec-10.24** Tier A1 MUST NOT report a field unsatisfiable unless the
intersection is provably empty. A construct whose domain tier A1 cannot
express — a `pattern` over an unbounded string domain whose emptiness is not
decidable, a `custom` constraint, a constraint whose guard is not `true` — is
**undetermined at tier A1** and MUST NOT be reported.

**Spec-10.25** A field whose constraints are all **guarded** is satisfiable at
tier A1: a guard that is not exactly `true` means the constraint does not
bind (Spec-5.10), and a constraint that does not bind cannot make a field
unsatisfiable.

#### 10.6.2 Tier A2 — guarded and cross-field satisfiability

**Spec-10.26** Tier A2 reasons about constraints whose guard or target depends
on another field, and MUST consider, for each field `F`:

1. the guards of `F`'s own constraints, narrowed by the tier-A1 domains of the
   fields the guards read;
2. `F`'s cross-field constraints (`equal`, `notEqual`, `cross`);
3. the relations `F` participates in (§8.8), whose equations relate `F`'s
   members.

**Spec-10.27** Tier A2 MUST NOT use the `$` namespace, a `source` whose type
is undeclared or `any` (Spec-5.21), or any expression whose domain tier A2
cannot bound. A field whose satisfiability depends on such an expression is
**undetermined** and MUST NOT be reported.

**Spec-10.28** Tier A2 MUST report:

- `E-SAT-02` — two constraints on the same field have provably disjoint
  domains. This is the cross-constraint form of `E-SAT-01` and is reported in
  preference to it when both apply.
- `E-SAT-03` — a contradiction that spans two fields: a field's constraint
  and another field's constraint together have no joint solution (for example
  `equal = b` on `a` and `notEqual = a` on `b`).
- `W-SAT-01` — a field is **provably dead**: its `when` is the literal
  `false`, so the field can never be applicable and its constraints can never
  run. This is a warning, not an error, because an extension or a later
  revision may reinstate the field.

**Spec-10.29** Tier A2 MUST terminate and MUST be bounded by the size of the
dependency graph (§9.2). Narrowing MUST proceed in document order and MUST
visit each node at most once per field; a cycle in the graph is already
`E-CYCLE-01` and MUST NOT be entered by tier A2.

> **Rationale.** Totality buys satisfiability analysis: a total, statically
> bounded language can decide emptiness for the constraint forms it can
> express. Tier A1 is complete for those forms, tier A2 is sound and
> incomplete, and neither uses a solver — so the conclusion is reproducible
> across implementations. The honest version of the claim is "provable
> emptiness is caught, not all emptiness", and that is worth having: the
> common authoring bug it catches (a `min` above the type's maximum, a
> `pattern` that no value in the length range can match) is exactly the bug
> that produces a form nobody can submit.

### 10.7 The choice set as a constraint

**Spec-10.30 (the choice set constrains the value).** A field whose choice set
is not empty — the option keys of its `options` (Spec-4.24), or the values its
`source` yielded (Spec-4.26) — accepts only values among those keys. A value
that is not among them **violates the choice set**: the field is `invalid`
(Spec-5.11), the violation is reported under `E-VAL-02`, and the value keeps
its content and is projected into the output document (Spec-4.35). The choice
set does not change the field's type: a value among the keys that does not fit
the declared type is a type finding (Spec-5.6), and a value that fits the type
but is not among the keys violates the choice set.

**Spec-10.31 (an empty choice set).** A field whose choice set is empty accepts
any value of its declared type. The choice set is empty when the field declares
neither `options` nor `optionsFrom` (Spec-4.27), when its `source` has not
resolved (Spec-11.7), when its `source` failed (Spec-11.11), and when its
`source` yielded no values (Spec-4.28). A field whose source has not resolved
renders in a pending state (Spec-11.7); that is a state of the presentation
plane (Spec-12.9) and does not make the field invalid.

> **Rationale.** A choice set is a fact about the form, and a value outside it
> is a fact about the answer. Reporting it as a type finding would say the
> value is not a string, which it is; reporting it as nothing would let a form
> carry an answer its own document forbids. The violation is an error, like
> every other constraint that fails, and the value stays in the output so that
> the person who made it can see what was wrong. The empty set is the other
> half of the rule and not an exception to it: a field with no options declares
> no choice, and a field whose source has not answered declares none yet.

### 10.8 A constraint over a field that holds nothing

**Spec-10.32 (the vacuity rule).** A constraint that judges the field's own
value — `min`, `max`, `minLength`, `maxLength`, `pattern`, `email`, `phone`,
`url`, `unique`, `in`, `notIn`, `multipleOf`, and the choice set of
Spec-10.30 — is **vacuous** when the field's content is `empty`: it is not
evaluated, and it neither passes nor fails. `required` and `accepted` judge
whether the field was answered and are evaluated whatever the field holds. A
`custom` constraint is evaluated whatever the field holds, and an absent
result is valid (Spec-10.6).

**Spec-10.33 (a cross-field constraint over an absent value).** `equal`,
`notEqual` and `cross` compare the field's value with the value of another
field. When either value is absent — the field holds nothing (Spec-5.8), or
the other field is inapplicable (§8.2) — the comparison is absent (Spec-5.23)
and the constraint cannot be judged: it is **deferred** (Spec-5.12), it is
reported under `E-VAL-05`, and the field is `pending` (Spec-5.2.1) rather than
`invalid`.

> **Rationale.** A `notEqual` over two unanswered fields is not a difference
> between two values; it is the absence of both. A form that cannot be
> submitted before anybody has typed anything is a form nobody can submit, and
> a field that is merely unanswered is not a wrong answer. Deferring says what
> is true: the comparison cannot be made yet, and the field waits.

---

## 11. Remote data and actions

### 11.1 `action`

```forms
action submit_application {
  method  = "POST"
  url     = $env.api + "/applications"
  when    = $form.valid
  body    = $form.output
  timeout = 15000
  retry   = 2
}
```

**Spec-11.1** An `action` declaration describes a request. It is data, not code.
The runtime owns transport, auth, and serialisation. The legacy editor's
`onSuccess(showSuccessSnackbar)` form — a directive naming an unregistered
function — is removed; effects are handled by `match` over action status, which
is typed and analysable.

**Spec-11.2** An action has a status: `idle | pending | success | error`.
Status is a normal derived value, so a form can branch on it:

```forms
match $submit_application.status {
  "success" -> { navigate = "/receipt" }
  "error"   -> { notify = t("form.submit.failed") }
  default   -> { }
}
```

**Spec-11.3** `retry` MUST use exponential backoff with jitter and MUST cap at
the declared value. An action MUST NOT be retried on a 4xx response.

**Spec-11.4** The body of an action is `$form.output` — the projected output
document (§4.10) — unless the action declares its own `body`.

### 11.2 `source`

```forms
source countries {
  url     = $env.api + "/countries"
  type    = array(0..5000) of string(2..2)
  cache   = "24h"
  when    = user.needs_address == true
  params  = { region: $env.locale, active: true }
}
```

**Spec-11.5** A `source` is a lazily-evaluated, cached remote value. It MUST NOT
be fetched until something references it.

**Spec-11.6** `cache` values: `"none"`, `"5m"`, `"1h"`, `"24h"`, `"7d"`, or an
explicit duration.

**Spec-11.7** Source resolution is asynchronous. A field whose `options` come
from a `source` — that is, a field that declares `optionsFrom` (§4.7) — MUST
render in a pending state until resolution, and MUST handle failure without
trapping the user. An implementation that cannot render a pending state is
non-conforming at Level 3 (§15.1).

**Spec-11.8** A `source` that is iterated MUST declare a bounded `type`
(Spec-6.47).

### 11.3 Offline behaviour

**Spec-11.9** A runtime operating offline MUST preserve unsent submissions in a
durable queue and MUST replay them on reconnect, in submission order.

**Spec-11.10** An action declares a conflict policy for replay via the
`conflict` attribute: `retry`, `skip`, or `fail`. When the attribute is absent
the policy is `skip`, and the action is *unmarked*: a runtime MUST record that
the policy was not chosen explicitly, so that it can be reported. The default
MUST NOT be `retry`. A replayed request that carries a payment instruction
would send it twice, so re-sending MUST be an explicit, chosen behaviour.

**Spec-11.11** A `source` that cannot be reached MUST NOT be queued for later
replay. The offline queue of Spec-11.9 preserves *submissions*, which are
writes; a source is a read. A source that fails to resolve leaves the fields
that depend on it without a choice set, and the failure is reported as
`E-IO-01`. A field whose source failed is not in the state of a field whose
source yielded no values (§4.7): the first carries the failure, the second
does not.

> This is inherited from ODK, where offline field collection is not an edge
> case but the primary case. A forms language that is silent about replay
> semantics will eventually be used to build something that double-submits.

**Spec-11.12 (the identity of a submission).** A document MUST NOT mint the
identity of a submission. The identity of a submission is assigned by the
runtime that sends it; it is not a field, a `state`, or an output entry. A
runtime MUST assign each submission an identity that differs from every other
submission it has sent, and MUST preserve that identity across a retry of the
same submission.

> **Rationale.** An identity that a document computes cannot be trusted to be
> stable. The document is evaluated again in every transaction, so a computed
> identity changes each time the form is opened, and two runtimes evaluating
> the same document can compute different values for it. A retry that recomputes
> the identity produces a second submission rather than a repeat of the first,
> and a server that keys on the identity sees two records where there was one.
> The identity belongs to the act of sending, which is outside the document —
> the same place the offline queue of Spec-11.9 keeps it.

**Spec-11.13 (the identity of a submission on the wire).** The identity that
Spec-11.12 requires a runtime to assign MUST travel with the request it
identifies: in the `Idempotency-Key` header unless the host names another
header, and unchanged on every attempt of the same submission. A runtime MUST
NOT overwrite a header the host has already set, whatever its case, so a host
that owns its wire format keeps it. A receiver that stores the identity beside
the record it created MUST answer a retry carrying the same identity with the
record it already has, and MUST NOT create a second one.

> **Rationale.** An identity that stays inside the runtime is a header nobody
> reads. A request that times out and is retried arrives twice, and a receiver
> with nothing to compare the two cannot tell a repeat from a second
> submission. Spec-11.12 decides who assigns the identity; this statement is the
> half that decides whether the receiver can use it.

**Spec-11.14 (the version a write was based on).** A write MAY carry the version
of the record it was built from. That version MUST travel in the `If-Match`
header unless the host names another header. A server that holds a newer version
MUST refuse the write, and a runtime that receives that refusal MUST report it
as a conflict, distinct from a failure, MUST NOT retry it, and MUST keep a
queued submission that conflicts rather than dropping it.

> **Rationale.** A write that carries no version overwrites whatever the server
> holds, so two hosts that read one record and write it back are one lost update
> and which one is lost is decided by the store. A refused write is refused
> again on every retry, so a conflict is reported and not retried: a policy that
> retried it would turn one lost update into two.

**Spec-11.15 (a submission body is the whole document).** The body of an action
is the whole `$form.output` (Spec-11.4). A submission is therefore a replacement
of the output document and never a patch of it: every applicable field travels
in every submission, and an applicable field that was not answered travels as
`null` (Spec-4.35). A runtime MUST NOT send a delta in place of the document. A
host that wants to change part of a record MUST read the record, merge the
change into it, and submit the result.

> **Rationale.** A delta and a document are different things, and a receiver
> that treats one as the other loses data in a way nobody notices until an
> answer is missing. Naming the body as the whole document has a second effect:
> the same answers produce the same body, whatever the host did before, which is
> what makes two submissions of one form comparable at all.

**Spec-11.16 (a submission the form does not allow).** A runtime MUST NOT send a
submission of a form that is not submittable (Spec-10.13) unless the host asks
for it explicitly, and MUST report the refusal as `E-STATE-02` before a request
is built, so that nothing is minted, sent or queued. A runtime that is not told
whether the form is submittable has not judged it, and MUST NOT refuse on a
judgement it did not make.

> **Rationale.** `submittable` is the engine's answer to "may this form be
> submitted", and until this statement nothing made the sending runtime ask. A
> host could therefore submit a form its own engine called invalid, and the
> refusal, when a host did check, had no code to report: it arrived as
> `E-IO-02`, the same code as a network failure.

---

## 12. Internationalization

### 12.1 Text blocks

```forms
text {
  "form.title": "Loan application"
  "form.greeting": {
    "default": "Welcome"
    "ar": "مرحبا"
    "fr": "Bienvenue"
  }
}
```

**Spec-12.1 (G7)** User-facing text MUST be **externalizable**: a conforming
runtime MUST be able to resolve every user-facing string in a document to a
locale-specific message, and the `text` block is the mechanism by which
translations are supplied.

**Spec-12.2** Authors SHOULD place user-facing strings in `text` blocks and
reference them with `t("key")`. A string literal used directly as a
user-facing value is permitted — the language does not force indirection on
every label — but a Level 0 linter MUST report it as `W-TEXT-01`.

> **Rationale.** Externalization is a runtime obligation, not an authoring
> prohibition: a conforming runtime MUST be able to resolve every user-facing
> string to a locale-specific message, and a string literal used directly as
> a user-facing value is permitted but warned (`W-TEXT-01`). The catalogue
> form merges the default string and the translations into one entry, with a
> reserved `"default"` key, and a duplicate key is an error (Spec-4.37).

**Spec-12.3** The `text` block's entries form a single catalogue. Entries
across all `text` blocks in a document are merged; a key MUST NOT appear twice
in the merged catalogue (`E-SYN-08`).

### 12.2 Locale resolution

**Spec-12.4** `t("key")` resolves against the current locale with this
fallback chain:

```text
exact locale  →  language-only (e.g. "pt" for "pt-BR")  →  "default"  →  key itself
```

Falling back to the key is important: a missing translation must be
*visible*, not silently rendered as an empty string.

### 12.3 ICU MessageFormat

**Spec-12.5 (G7)** Any user-facing text MAY contain ICU MessageFormat
placeholders. The `plural` and `select` forms are REQUIRED at Level 2:

```text
"files.selected": "{count, plural,
    =0 {No files selected}
    one {One file selected}
    other {# files selected}}"

"greeting": "{gender, select, female {She} male {He} other {They}} applied."
```

**Spec-12.6** Runtime implementations MUST use the host platform's CLDR plural
rules, not a hardcoded two-form `one/other` table. Languages with three or six
plural categories — Arabic, Welsh, Russian, Polish — are the reason this is
normative.

### 12.4 Parameterised errors

```forms
validate {
  custom = loan.amount < 1000 ? t("error.amount_too_small", 1000) : true
}
```

**Spec-12.7** Error messages MUST be localisable, including validation errors
produced by built-in constraints. A runtime MUST be able to render
"Field must contain at least {min} characters" in any supported locale.

### 12.5 Formatting

**Spec-12.8** Dates, times, numbers, and currency MUST be formatted through the
host locale's CLDR data. A hardcoded `MM/DD/YYYY` is a conformance violation on
submit.

### 12.6 The two planes

A FormScript document has two **planes**.

The **data plane** is everything a computation can observe: field content,
applicability, validity and its codes, relation and override state, and the
output document. The **presentation plane** is everything a person reads:
labels, hints, help text, validation messages, and formatted numbers, dates and
currency.

**Spec-12.9 (G11)** A data-plane result MUST NOT depend on the presentation
plane, and the presentation plane MUST NOT feed the data plane. The `display`
type marks a presentation-plane value. In particular:

1. The three presentation builtins — `t`, `formatDate` and `formatMoney` — are
   the only functions that produce a `display` value (Spec-6.36).
2. A `display`-typed expression MUST NOT be used in a **data position**. The
   data positions are: a field's `value` or `default`; an output entry's
   value; the operand of an ordering comparison; the operand of `-`, `*`, `/` or
   `%`; and one side of an `==` or `!=` whose other side is not itself
   `display`. Such a use is `E-TYPE-08`, and it is reported in preference to the
   more general `E-TYPE-02`.
3. A data-plane result MUST NOT depend on the locale. Text shown to a person MAY
   differ between locales; the data MUST NOT.

> **Rationale.** The rule is not a restriction on what a renderer may show; it
> is what makes the determinism guarantee of Spec-5.27 non-empty. A form whose
> submitted value depended on the user's locale would produce different data on
> different platforms, and the guarantee that two platforms agree would be an
> assertion rather than a fact.

---

## 13. Accessibility

Accessibility is normative in FormScript, not a library's job. It follows the
pattern of WCAG 2.2 and the practical experience of the GOV.UK error-summary
component.

### 13.1 Requirements

**Spec-13.1 (G6)** A Level 2 implementation MUST satisfy:

| Requirement | Source | Rationale |
|---|---|---|
| Every input has a programmatically associated label | WCAG 3.3.2 (A) | Screen readers announce unlabelled inputs as "edit text" |
| Errors identified in text, not by colour alone | WCAG 1.4.1 (A) | ~8% of men have colour vision deficiency |
| Errors described with a suggestion for correction | WCAG 3.3.3 (AA) | "Invalid" does not help; "Use YYYY-MM-DD" does |
| An error summary on submit, focus moved to it | WCAG 3.3.1 (A) | The established accessible pattern |
| Inline errors linked via `aria-describedby` | WCAG 1.3.1 (A) | Associates message with control |
| Focus visible at 2px minimum contrast | WCAG 2.4.11 (AA) | Keyboard and low-vision users |
| Target size ≥ 24×24 CSS px | WCAG 2.5.8 (AA) | Motor impairment |
| `placeholder` never substitutes for `label` | WCAG 3.3.2 (A) | Placeholder text vanishes on input |
| Change-of-context announced | WCAG 3.2.2 (A) | Page auto-navigation on select is disorienting |

### 13.2 Placeholder prohibition

**Spec-13.2** A `placeholder` MUST NOT be the only user-facing text for a
field. It disappears the moment the user types, taking the instruction with it.

**Spec-13.3** A runtime MUST render `label` and MUST render `placeholder` only
as supplementary information.

### 13.3 Error summary

**Spec-13.4** On a failed submit, a conforming runtime MUST:

1. Render an error summary at the top of the form listing every failing field
2. Move keyboard focus to that summary
3. Announce it to assistive technology (e.g. `role="alert"`, or a live region)
4. Render each summary entry as a link to its field
5. Render the same message inline at the field

**Spec-13.5** Re-failing submission MUST return focus to the summary, not
scroll silently. This is the single most commonly-missed accessibility
requirement in form implementations.

### 13.4 Grouping

**Spec-13.6** `group` and `repeat` MUST be exposed to assistive technology as
labelled regions (`<fieldset>`/`<legend>` or equivalent). A repeated block
MUST expose its item count to the user.

---

## 14. Error catalogue

Every diagnostic a conforming implementation emits MUST use one of these codes.

### 14.1 Lexical

| Code | Message | Notes |
|---|---|---|
| `E-LEX-01` | unterminated string | |
| `E-LEX-02` | invalid escape sequence | |
| `E-LEX-03` | invalid character in source | also: `&&`, `\|\|` |
| `E-LEX-04` | unterminated block comment | |
| `E-LEX-05` | lone carriage return | |
| `E-LEX-06` | numeric literal not exactly representable in the domain of its own kind | Spec-5.30 |

### 14.2 Syntactic

| Code | Message | Notes |
|---|---|---|
| `E-SYN-01` | unexpected token | `expected: "}"` |
| `E-SYN-02` | unexpected end of input | |
| `E-SYN-03` | invalid or repeated separator | |
| `E-SYN-04` | malformed type reference | |
| `E-SYN-05` | malformed `match` arm | |
| `E-SYN-06` | reserved prefix `__` in identifier | |
| `E-SYN-07` | unknown block kind | |
| `E-SYN-08` | duplicate text key | §4.11 |
| `E-SYN-09` | parameter declaration not at the top level of the form body | §4.16 |
| `E-SYN-10` | header type on a block kind that carries no type | Spec-4.63 |
| `E-SYN-11` | more than one inline label in a block header | Spec-4.65 |

### 14.3 Semantic

| Code | Message | Notes |
|---|---|---|
| `E-REF-01` | undefined reference | includes suggestion via edit distance |
| `E-REF-02` | duplicate declaration in scope | |
| `E-REF-03` | include target not found | §4.15 |
| `E-REF-04` | include cycle | §4.15 — reports the cycle's path |
| `E-REF-05` | unknown parameter | §4.16 — the included document declares no such parameter |
| `E-REF-06` | parameter has no value | §4.16 — no value was supplied and none was declared |
| `E-REF-07` | parameter name already used in the document | §4.16 |
| `E-REF-08` | parameter value is not a literal | §4.16 |
| `E-REF-09` | document declares parameters and has not been composed | §4.16 |
| `E-PROP-01` | unknown property | includes near-miss list |
| `E-PROP-02` | property not valid for this entity | |
| `E-PROP-07` | required property missing | `type`, `version` |
| `E-PROP-08` | property value is not a boolean literal | `hidden` |
| `E-EXT-01` | unknown extension namespace | Spec-16.7, Spec-16.8 |
| `E-EXT-02` | two namespaces imported under the same alias | Spec-16.8 |
| `E-EXT-03` | extension version not implemented by this runtime | Spec-16.10 |
| `E-PROF-01` | unknown or unsupported profile | Spec-5.26, Spec-5.44 |
| `E-CONFLICT-04` | `overridable` declared without `value` | Spec-8.21 |
| `E-REL-01` | relation has no acyclic causality assignment | Spec-8.13 — reports the member and the cycle |
| `E-REL-02` | two or more members of one relation assigned in one transaction | §8.11 — the transaction does not commit |
| `E-REL-03` | malformed relation | §8.10 — a member is not an input field, a field is in two relations, a member has no equation, or `hold` does not name a member |
| `E-CONFLICT-01` | `value` and `default` both declared | Spec-4.41 |
| `E-CONFLICT-02` | duplicate `options` entry | |
| `E-CONFLICT-03` | field appears twice in output path | |
| `E-CONFLICT-05` | `required` declared as both a property and a constraint | Spec-8.30 |
| `E-CONFLICT-06` | `options` and `optionsFrom` both declared | Spec-4.27 |
| `E-CONFLICT-07` | header type and body `type` both declared | Spec-4.63 |
| `E-CONFLICT-08` | header flag or inline label duplicates a body attribute | Spec-4.64, Spec-4.65 |
| `E-OUT-01` | output path does not resolve to a declared field | §4.10 |
| `E-BLOCK-01` | block not valid at this level | e.g. `output` inside a `field` |
| `E-VER-01` | document version not implemented by this runtime | §16.2, Spec-8.27 |

### 14.4 Type

| Code | Message | Notes |
|---|---|---|
| `E-TYPE-01` | operator not defined for operand types | Spec-5.16 |
| `E-TYPE-02` | type does not match field declaration | |
| `E-TYPE-03` | coercion not permitted | Spec-5.16 |
| `E-TYPE-04` | `enum` value not among options | runtime |
| `E-TYPE-05` | argument arity mismatch | |
| `E-TYPE-06` | unknown builtin function | |
| `E-TYPE-07` | comparison with an absence literal by `==` or `!=` | Spec-5.24; suggests `is known` / `is unknown` |
| `E-TYPE-08` | presentation-plane value used in a data position | Spec-12.9 |

### 14.5 Constraint

| Code | Message | Notes |
|---|---|---|
| `E-CYCLE-01` | computed cycle | reports full path §9.2 |
| `E-COST-01` | expression exceeds static cost budget | §6.6 |
| `E-COST-02` | evaluation exceeded runtime budget | §6.6 |
| `E-BOUND-01` | `min` exceeds `max` | statically contradictory |
| `E-BOUND-02` | `max` exceeds type bound | Spec-10.22 |
| `E-BOUND-03` | `min` exceeds type bound | Spec-10.22 |
| `E-BOUND-04` | invalid regex in `pattern` | |
| `E-BOUND-05` | `repeat.min` > `repeat.max` | |
| `E-SAT-01` | field provably has no satisfiable value | tier A1, §10.6 |
| `E-SAT-02` | two constraints of one field provably disjoint | tier A2, §10.6 |
| `E-SAT-03` | two fields' constraints provably contradictory | tier A2, §10.6 |

### 14.6 Runtime

| Code | Message | Notes |
|---|---|---|
| `E-EVAL-01` | transaction did not stabilise | defensive; unreachable in a conforming runtime |
| `E-EVAL-02` | null dereference | `?.` prevents |
| `E-EVAL-03` | division by zero | yields the error value §6.3 |
| `E-EVAL-04` | index out of bounds | yields `null` |
| `E-EVAL-06` | numeric result outside the profile's range | Spec-5.28, Spec-5.30 — the error value |
| `E-EVAL-07` | transaction aborted: an error value reached a non-field node | §6.3 — e.g. a `when` expression |
| `E-EVAL-05` | wrong value for field type | raw input retained as `unparsed` content (§5.6); the field is invalid by type finding, and the finding is reported against the field |
| `E-STATE-01` | write to derived field | Spec-7.4 |
| `E-STATE-02` | submission refused: the form is not submittable | Spec-10.13, Spec-11.16, nothing is built, sent or queued |
| `E-IO-01` | source fetch failed | Spec-11.11 — the fields that depend on the source are left without a choice set |
| `E-IO-02` | action failed | includes status |
| `E-IO-03` | action timed out | |
| `E-IO-04` | offline queue full | |
| `E-IO-05` | write refused: the record changed since it was read | Spec-11.14, reported as a conflict and never retried |
| `E-VAL-01` | required field empty | |
| `E-VAL-02` | constraint violated | |
| `E-VAL-03` | cross-field constraint violated | |
| `E-VAL-04` | `accepted` constraint not satisfied | Spec-10.9 — the field is not affirmatively `true` |
| `E-VAL-05` | constraint deferred: it could not be judged | Spec-5.12 — reported, not counted as a failure |

**The code a constraint kind reports.** A runtime MUST report a failing
constraint under the code its kind carries:

| Kind | Code |
|---|---|
| `required` | `E-VAL-01` |
| `accepted` | `E-VAL-04` |
| `equal`, `notEqual`, `cross` | `E-VAL-03` |
| `min`, `max`, `minLength`, `maxLength`, `pattern`, `email`, `phone`, `url`, `unique`, `in`, `notIn`, `multipleOf`, `custom` | `E-VAL-02` |
| the choice set of Spec-10.30 | `E-VAL-02` |

A constraint that is deferred is reported under `E-VAL-05` whatever its kind
(Spec-5.12, Spec-10.33), and a field whose content does not fit its declared
type is reported under `E-EVAL-05` (Spec-5.6).

### 14.7 Warnings

Warnings do not prevent a document from compiling. They MUST still carry a
stable `code`, a `message`, and a `location`.

| Code | Message | Notes |
|---|---|---|
| `W-TEXT-01` | user-facing text is inlined rather than externalized | §12.1 |
| `W-EVAL-01` | error value absorbed by a dominant `and`/`or` operand | Spec-6.18 — the value is unaffected; the failure is reported |
| `W-VAL-01` | `required` on a `boolean` field | Spec-10.11 — suggests `accepted` |
| `W-SAT-01` | field is provably never applicable | Spec-10.28 — a dead field |
| `W-BUILTIN-01` | deprecated builtin used | Spec-6.31 — `ifNull`, `iif` |
| `W-REL-01` | two relation equations are not mutually consistent | Spec-8.17 — tier A2, best-effort |
| `W-REF-01` | a `$`-path did not resolve | Spec-6.23 — the data-plane value stays absent |

### 14.8 Error object format

```json
{
  "code": "E-REF-01",
  "message": "Unknown field 'emial'. Did you mean 'email'?",
  "severity": "error",
  "location": { "line": 42, "column": 8, "file": "application.forms" },
  "path": "applicant.emial",
  "context": { "suggestions": ["email"] }
}
```

**Spec-14.1** `code` and `location` are stable and MUST be emitted.
`message` is for humans and MUST NOT be parsed by tooling.

**Spec-14.2** Implementations MUST emit `context.suggestions` for `E-REF-01`
using edit distance, and `context.near_misses` for `E-PROP-01`. A raw
"unknown identifier" with no suggestion is a diagnosability failure under G5.

**Spec-14.3** A missing required property MUST be reported as `E-PROP-07`, not
as `E-PROP-01`. `E-PROP-01` means "this property does not exist"; `E-PROP-07`
means "this property is required and is absent". The two are different
diagnoses and a linter that reports them identically is not useful.


---

## 15. Conformance levels and the renderer contract

### 15.1 Levels

| Level | Requires | Typical implementation |
|---|---|---|
| **0** | Lexer, parser, semantic analysis, error catalogue | Linter, CI validator |
| **1** | + Reactive engine, validation, output schema (§9, §10) | Headless validator, API backend |
| **2** | + All builtins, i18n, a11y metadata generation | Web renderer, React Native |
| **3** | + `source`, `action`, offline queue, pending states | Full client runtime |
| **4** | + Multi-platform conformance to Spec-15.6 | Shipping product |

**Spec-15.1** An implementation MUST declare its level. It MUST NOT claim a
level whose requirements it does not meet.

### 15.2 Render intents

FormScript emits **intents**, never markup. A renderer maps intents to
platform widgets.

| Intent | Meaning | Reference behaviour |
|---|---|---|
| `RenderTextInput` | Free text | `<input type=text>` |
| `RenderNumberInput` | Numeric, with locale formatting | `<input type=number>` |
| `RenderChoice` | Constrained selection | radio / select |
| `RenderMultiSelect` | Multiple selection | checkbox group / multi-select |
| `RenderDate` | Date entry | date input / picker |
| `RenderToggle` | Boolean | switch / checkbox |
| `RenderFile` | Attachment | file input / camera |
| `RenderSignature` | Signature capture | canvas |
| `RenderLocation` | Geolocation | map picker |
| `RenderGroup` | Labelled composite | fieldset |
| `RenderRepeat` | Add/remove list | repeated fieldset |
| `RenderProgress` | Page progress | progress element |
| `RenderErrorSummary` | Submit failure summary | alert region |
| `RenderMessage` | Inline message | text + aria-live |

**Spec-15.2** A renderer MUST map every intent it receives. An unmapped intent is
a conformance failure, and the runtime MUST surface it as a warning rather than
silently dropping the field.

**Spec-15.3** A renderer MAY map an intent to a different widget, provided the
mapping preserves the intent's accessibility, validation, and keyboard
semantics. A renderer MUST NOT map `RenderChoice` to a control that cannot be
operated by keyboard alone.

### 15.3 Renderer obligations

**Spec-15.4** A Level 2+ renderer MUST:

- Maintain a labelled control for every active field
- Expose field state to assistive technology per §13
- Never render a value in a way that omits its label
- Handle the `pending` source state without trapping focus
- Preserve field identity across re-renders (so focus is not lost mid-typing)

**Spec-15.5** A renderer MUST preserve input focus and cursor position across a
state propagation. A runtime that re-renders the whole form on every keystroke
and loses focus is non-conforming.

### 15.4 Cross-platform conformance test

**Spec-15.6** For a fixed document and a fixed script of transactions, two
conforming runtimes MUST produce identical: field values, validity states,
validation error codes, and output documents.

---

## 16. Versioning and extension

### 16.1 Versioning

**Spec-16.1** The language is versioned `MAJOR.MINOR.PATCH` with SemVer
semantics.

**Spec-16.2** A document declares its target with `form name version = "1.0"`.
A runtime MUST reject a document whose MAJOR version it does not implement, with
`E-VER-01`.

> **Rationale.** One code for two unrelated diagnoses — an unsupported MAJOR
> version and an unknown extension namespace — is the same defect §14.3 was
> created to fix. `E-VER-01` is the version diagnostic; `E-EXT-01` remains
> the extension diagnostic.

**Spec-16.3** Within a major version, MINOR releases MAY add:

- new builtins (§6.4)
- new field properties
- new constraint kinds
- new render intents
- new shorthand forms (§4.17)

**Spec-16.4** A document using a feature newer than the runtime's MINOR version
MUST be rejected, not ignored. Ignoring an unknown `validate` constraint means
a form silently stops enforcing a rule the author believed was active.

### 16.2 Extensions

```text
namespace "com.acme.credit" {
  field score_band {
    type = enum("a" = "A", "b" = "B", "c" = "C")
  }
  validate {
    bureau "fico" { min = 300, max = 850 }
  }
}
```

> The `bureau` constraint above is *extension* syntax. A namespace block's
> contents are defined by the extension, not by this grammar; the core
> grammar constrains only the namespace's own shape (an identifier followed by
> a block). A namespace whose contents use core syntax is parsed as core
> syntax.

```forms
import "com.acme.credit" as credit
```

**Spec-16.5** Extension blocks MUST be namespaced. Unnamespaced unknown syntax
MUST be an error.

**Spec-16.6** An implementation MUST ignore unknown properties inside a known
extension namespace, and MUST report unknown blocks in that namespace. This
split is what allows a newer extension document to degrade usefully on an older
runtime instead of failing wholesale.

**Spec-16.7** A `namespace` block's contents are visible only to documents that
`import` that namespace. A runtime that does not implement a namespace MUST
reject a document that imports it, with `E-EXT-01`.

**Spec-16.8 (resolution).** `import "id" as alias` resolves `id` against, in
order: (1) the `namespace` blocks declared in the same document, then (2) the
runtime's extension registry. The first match wins. If neither resolves, the
import is `E-EXT-01`. A document MUST NOT import two namespaces under the same
alias; that is `E-EXT-02`.

**Spec-16.9 (contribution).** An imported namespace contributes to the form
exactly as core vocabulary does:

- a `field` declared in the namespace is a field of the form, addressable as
  `alias.name`, and participates in the data model, in validity, and in output
  if it is listed in the `output` block;
- a constraint declared in the namespace binds under the rules of Spec-5.10 and
  contributes to validity like any other constraint; a failure is reported as
  `E-VAL-02`, with the constraint kind and the extension identifier in the
  error's `context`;
- a property declared in the namespace is available on the entities the
  extension declares it for.

**Spec-16.10 (versioning).** A `namespace` block MAY declare
`version = "<string>"`. A registry namespace carries the version the runtime
implements. A document that requires a version the runtime does not implement
is rejected with `E-EXT-03`; it MUST NOT be silently downgraded, because a
downgraded extension is a rule that does not mean what the author wrote.

**Spec-16.11 (extensions are part of the form's identity).** An imported
namespace participates in the document's identity for the purposes of §16.2
versioning and Spec-8.27 snapshots: a snapshot taken under one set of imported
namespaces MUST NOT be restored under a different set.

---

## 17. Worked examples

All examples are normative-valid: they parse, type-check, and are acyclic under
§9.2.

> **Note.** The examples in this section are exercised by the conformance
> suite in §18.

### 17.1 Minimal

```forms
form hello version = "1.0" {
  text {
    "form.name_label":  "Your name"
    "form.consent_label": "I agree to the terms"
    "form.name_required": "Please enter your name"
  }

  field name {
    type    = string
    label   = t("form.name_label")
    default = $env.user.display_name
    validate {
      required
      custom = len(self) == 0 ? t("form.name_required") : true
    }
  }
  field consent {
    type  = boolean
    label = t("form.consent_label")
    validate { accepted }
  }
}
```

### 17.2 A loan application — the full feature set

```forms
form loan_application version = "1.0", title = "Loan application" {

  text {
    "form.title":            "Loan application"
    "form.subtitle":         "Takes about 5 minutes"
    "form.reviews":          "{count, plural, =0 {No reviews yet} one {# review} other {# reviews}}"
    "form.submit":           "Submit application"

    "applicant.page":        "Applicant"
    "applicant.section":     "About you"
    "applicant.first_name":  "First name"
    "applicant.last_name":   "Last name"
    "applicant.dob":         "Date of birth"
    "applicant.dob_hint":    "Format: YYYY-MM-DD"
    "applicant.dob_required": "We need your date of birth to check eligibility"

    "address.section":       "Where do you live?"
    "address.country":       "Country"
    "address.postcode":      "Postcode"

    "income.page":           "Income"
    "income.employment":     "Employment status"
    "income.employer":       "Employer"
    "income.annual":         "Annual income"
    "income.payslip":        "Payslip"
    "income.payslip_hint":   "PDF, JPEG or PNG, up to 5 MB"
    "income.extra":          "Employment details"
    "income.job_title":      "Job title"
    "income.years":          "Years in this role"

    "loan.page":             "The loan"
    "loan.amount":           "Loan amount"
    "loan.term":             "Repayment term"
    "loan.rate":             "Annual rate"
    "loan.monthly":          "Monthly payment"
    "loan.affordable":       "I can afford this repayment"
    "loan.guarantor_needed": "A guarantor is required"
    "loan.guarantor":        "Guarantor"
    "loan.guarantor_name":   "Guarantor's full name"
    "loan.guarantor_consent": "The guarantor has agreed"
    "loan.previous":         "Previous loans"
    "loan.lender":           "Lender"
    "loan.balance":          "Outstanding balance"
    "loan.overdue":          "Currently overdue"
    "loan.total_debt":       "Total existing debt"
    "loan.max_advance":      "Maximum advance for you"
    "loan.within_limit":     "Requested amount is within your limit"

    "review.page":           "Review"
    "review.terms":          "I confirm the information above is accurate"
    "review.contact":        "You may contact me about this application"
  }

  source rate_card {
    url    = $env.api + "/rates"
    method = "GET"
    cache  = "1h"
    params = { product: "personal", term_months: term }
    type   = object { annual_rate: number }
  }

  action submit_application {
    method  = "POST"
    url     = $env.api + "/applications"
    when    = $form.valid
    body    = $form.output
    timeout = 15000
    retry   = 2
  }

  state draft {
    currentPage = "applicant"
    filled      = filledFields()
  }

  page "applicant" {
    label = t("applicant.page")
    section identity {
      label = t("applicant.section")
      field first_name {
        type = string
        label = t("applicant.first_name")
        validate { required; minLength = 1 }
      }
      field last_name {
        type = string
        label = t("applicant.last_name")
        validate { required; minLength = 1 }
      }
      field birthdate {
        type = date("YYYY-MM-DD")
        label = t("applicant.dob")
        hint  = t("applicant.dob_hint")
        validate {
          required
          custom = age(self) is between 18 and 75
                    ? true
                    : t("applicant.dob_required")
        }
      }
    }

    section address {
      label = t("address.section")
      field country {
        type    = string
        label   = t("address.country")
        options = [ "GB" = "United Kingdom", "IE" = "Ireland", "FR" = "France" ]
        validate { required }
      }
      field postcode {
        type    = string(2..10)
        label   = t("address.postcode")
        when    = country in ["GB", "IE"]
        validate {
          required when country in ["GB", "IE"]
          pattern  = "^[A-Z0-9][A-Z0-9 ]{1,8}[A-Z0-9]$"
        }
      }
    }
  }

  page "income" {
    label = t("income.page")

    field employment {
      type    = enum("employed" = "Employed",
                     "self"    = "Self-employed",
                     "unemployed" = "Unemployed",
                     "retired" = "Retired")
      label   = t("income.employment")
      default = "employed"
      validate { required }
    }

    field employer {
      type  = string
      label = t("income.employer")
      when  = employment in ["employed", "self"]
      validate {
        required when employment in ["employed", "self"]
        maxLength = 120
      }
    }

    field annual_income {
      type  = number(0..10_000_000)
      unit  = "GBP"
      label = t("income.annual")
      when  = employment in ["employed", "self"]
      validate {
        required when employment in ["employed", "self"]
        min = 6000
        warn max = 250_000
      }
    }

    field payslip {
      type    = file("pdf,jpeg,png", 5MB)
      label   = t("income.payslip")
      hint    = t("income.payslip_hint")
      when    = employment in ["employed", "self"]
      validate { required when employment in ["employed", "self"] }
    }

    group employment_extra {
      label = t("income.extra")
      when  = employment == "employed"

      field job_title {
        type  = string
        label = t("income.job_title")
        validate { required; maxLength = 80 }
      }

      field years_in_role {
        type  = number(0..60)
        label = t("income.years")
        validate {
          required
          min = 0
          max = 60
        }
      }
    }
  }

  page "loan" {
    label = t("loan.page")

    field amount {
      type    = number(500..250_000)
      unit    = "GBP"
      label   = t("loan.amount")
      default = 10000
      validate { required; min = 500; max = 250_000 }
    }

    field term {
      type    = integer(1..40)
      unit    = "months"
      label   = t("loan.term")
      default = 24
      validate { required; min = 1; max = 40 }
    }

    field rate {
      type  = number(0..60)
      unit  = "%"
      label = t("loan.rate")
      value = rate_card.annual_rate
    }

    field monthly_payment {
      type  = number
      unit  = "GBP"
      label = t("loan.monthly")
      value = rate is known ? pmt(rate / 100 / 12, term, amount) : null
    }

    field affordable {
      type  = boolean
      label = t("loan.affordable")
      value = monthly_payment is known and annual_income is known
             ? monthly_payment * 12 <= annual_income * 0.35
             : null
    }

    field guarantor_required {
      type  = boolean
      label = t("loan.guarantor_needed")
      value = annual_income is known ? annual_income < 25_000 : null
    }

    group guarantor {
      label = t("loan.guarantor")
      when  = guarantor_required
      field guarantor_name {
        type  = string
        label = t("loan.guarantor_name")
        validate { required when guarantor_required }
      }
      field guarantor_consent {
        type  = boolean
        label = t("loan.guarantor_consent")
        validate { accepted when guarantor_required }
      }
    }

    repeat previous_loans {
      label = t("loan.previous")
      min   = 0
      max   = 10
      field lender {
        type  = string
        label = t("loan.lender")
        validate { required }
      }
      field balance {
        type  = number(0..1_000_000)
        label = t("loan.balance")
        validate { required; min = 0 }
      }
      field overdue {
        type  = boolean
        label = t("loan.overdue")
      }
    }

    field total_existing_debt {
      type  = number
      label = t("loan.total_debt")
      value = sum(item in previous_loans, item.balance)
    }

    field max_advance {
      type  = number
      label = t("loan.max_advance")
      value = (annual_income * 0.35) - total_existing_debt
    }

    field within_limit {
      type  = boolean
      label = t("loan.within_limit")
      value = max_advance is known and amount is known
             ? amount <= max_advance
             : null
    }
  }

  page "review" {
    label = t("review.page")

    field consent_terms {
      type  = boolean
      label = t("review.terms")
      validate { accepted }
    }

    field consent_contact {
      type  = boolean
      label = t("review.contact")
      validate { accepted }
    }
  }

  output {
    first_name:        string
    last_name:         string
    birthdate:         date
    country:           string
    postcode:          string
    employment:        enum("employed", "self", "unemployed", "retired")
    employer:          string
    annual_income:     number
    amount:            number
    term:              integer
    rate:              number
    monthly_payment:   number
    guarantor.guarantor_name:    string
    guarantor.guarantor_consent: boolean
    total_existing_debt: number
    previous_loans: array(0..10) of object {
      lender:  string
      balance: number
      overdue: boolean
    }
  }
}
```

#### 17.2.1 Why this example is well-formed

Worth stating, because these are exactly the properties a conformance checker
must verify:

1. **Acyclic.** `rate → monthly_payment → affordable` is a chain, and
   `total_existing_debt → max_advance → within_limit` is another. Neither
   feeds back. A form where `affordable` fed into `amount` would be `E-CYCLE-01`.
2. **Guarded.** `annual_income` is `when`-gated off for unemployed applicants,
   yet `guarantor_required` reads it. This is legal and defined: reading an
   *inapplicable* field yields `inapplicable` (Spec-5.8, §8.3), and the
   `is known` guard handles it — `inapplicable` is not `known`, so the guard
   is `false` and `guarantor_required` is `false`. **This is the single most
   common authoring mistake**, and it is why §8.3 specifies a shadow store
   plus an explicit `shadow()` accessor rather than pretending hidden means
   undefined.


3. **Aggregate-safe.** `sum(item in previous_loans, item.balance)` is legal on
   an empty repeat and returns `0` (§6.5), so a first-time applicant with no
   previous loans does not get a null-propagation error.
4. **Cost-bounded.** `previous_loans` is a `repeat` with `max = 10`, so the
   comprehension's iteration bound is 10 and its cost is finite (§6.6).
5. **Scoped correctly.** `section` and `page` introduce neither a scope nor a
   data level (Spec-7.14), so `country` resolves at the form root from inside
   `section address`. `group` and `repeat` do introduce both, so a repeat
   element is addressed as `previous_loans[i].balance`.
6. **Output-aligned.** Every path in the `output` block resolves to a declared
   field, and every declared type matches the field's type (Spec-4.34).

### 17.3 A conditional wizard

```forms
form intake version = "1.0" {

  text {
    "wiz.topic":        "Topic"
    "wiz.summary":      "Describe the problem"
    "wiz.account":      "Account number"
    "wiz.device":       "Device model and OS"
    "wiz.code":         "Verification code"
    "wiz.bad_code":     "That code is not correct"
  }

  page "category" {
    label = "What do you need help with?"
    choice topic {
      type = enum("billing" = "Billing",
                  "technical" = "Technical",
                  "account" = "Account access")
      label = t("wiz.topic")
      validate { required }
    }
  }

  page "details" {
    label = "Details"
    field summary {
      type  = string
      label = t("wiz.summary")
      validate { required; minLength = 20 }
    }
    field account_ref {
      type  = string
      label = t("wiz.account")
      when  = topic == "billing"
      validate { required when topic == "billing" }
    }
    field device_model {
      type  = string
      label = t("wiz.device")
      when  = topic == "technical"
      validate { required when topic == "technical" }
    }
  }

  page "verify" {
    label = "Verification"
    when  = topic in ["billing", "account"]
    field code {
      type  = string(6..6)
      label = t("wiz.code")
      validate {
        required
        pattern = "^[0-9]{6}$"
        custom = self == $env.sent_code ? true : t("wiz.bad_code")
      }
    }
  }
}
```

**Spec-17.1** A `page` with `when = false` MUST be skipped without blocking
navigation, and its fields MUST NOT contribute to form validity (Spec-7.15). The
`verify` page is skipped for technical support, and the user is never blocked
by a code they were never sent.


---

## 18. Grammar conformance suite

A conforming implementation MUST pass every case in this section. This is the
minimum test surface; implementers should extend it.

> **Note.** The cases in this section are the minimum test surface;
> implementers should extend them. They are checked against the normative text
> of this specification by the statement-level checker that accompanies it
> (`npm run verify:spec`), and the reference implementation executes them
> (`npm run conformance`). The evaluation rows of §18.3 **are** executed against
> that reference implementation, and a row that disagrees with a careful reading
> of the normative text is a specification defect. A specification that has never
> been executed is a document; one that has is a contract.

### 18.1 Must parse

These MUST parse without a lexical or syntactic error. They are not required
to be semantically valid; §18.4 covers that.

```forms
form minimal version = "1.0" { }
form a version = "1.0", title = "A", locale = "en-GB" { }
form a version = "1.0" { field x { type = string } }
form a version = "1.0" { field x { type = enum("a" = "A") } }
form a version = "1.0" { field x { type = array(0..200) of string(1..200) } }
form a version = "1.0" { field x { type = object { n: number } } }
form a version = "1.0" { field x { type = array of string } }
form a version = "1.0" { field x { type = number, validate { min = 1; max = 10 } } }
form a version = "1.0" { match $x.status { "ok" -> { } default -> { } } }
form a version = "1.0" { match $x.status { "ok" -> notify = "hi" } }
form a version = "1.0" { text { "k": "v" "k2": { "fr": "V" } } }
form a version = "1.0" { text { "k": { "default": "V" "fr": "V" } } }
form a version = "1.0" { # comment
                         // comment
                         /* block
                            comment */ }
form a version = "1.0" { include "./common.forms" }
form a version = "1.0" { include "./common.forms" as common }
form a version = "1.0" { field x { type = object, value = list.* } }
form a version = "1.0" { field x { type = number, value = 1 + 2 * 3 - 4 / 5 % 6 } }
form a version = "1.0" { field x { type = string, value = a ?? b ?? "fallback" } }
form a version = "1.0" { field x { type = array, value = map(i in list, i * 2) } }
form a version = "1.0" { field x { type = number, value = 1_000_000 } }
form a version = "1.0" { field x { type = number, value = 1.5e-9 } }
form a version = "1.0" { field x { type = string, value = "unicode \u{1F600}" } }
form a version = "1.0" { field x { type = array, value = [1, 2, 3,] } }
form a version = "1.0" { field x { type = object, value = { a: 1, "b": 2 } } }
form a version = "1.0" { field x { type = string, value = list[0].name } }
form a version = "1.0" { field x { type = string, value = self } }
form a version = "1.0" { field x { type = datetime, value = $now } }
form a version = "1.0" { field x { type = string, value = $env.foo.bar } }
form a version = "1.0" { repeat r { min = 1, max = 10, field a { type = string } } }
form a version = "1.0" { page "p" { section s { field x { type = string } } } }
form a version = "1.0" { state d { currentPage = "p" } }
form a version = "1.0" { output { a: string, b: string } }
form a version = "1.0" { action a { method = "POST", url = $env.api } }
form a version = "1.0" { source s { url = $env.api, cache = "1h" } }
form a version = "1.0" { choice c { type = enum("a" = "A"), default = "a" } }
form a version = "1.0" { field x { type = duration, value = 30d } }
form a version = "1.0" { field x { type = duration, value = 6mo } }
form a version = "1.0" { field x { type = string, value = "quote \" backslash \\ tab \t" } }
form a version = "1.0" { field x { type = boolean, value = not y } }
form a version = "1.0" { field x { type = boolean, value = not (a and b) } }
form a version = "1.0" { field x { type = string, optionsFrom = s } }
form a version = "1.0" { source s { url = $env.api } field x { type = string, optionsFrom = s } }
form a version = "1.0" { field x { type = duration, value = PT30M } }
form a version = "1.0" { field x { type = number, value = a-1 } }
form a version = "1.0" { field page { type = string } }
form a version = "1.0" { field type { type = string } }
form a version = "1.0" { repeat r { field x { type = string } } }
form a version = "1.0" { field a { type = number, field b { type = string } } }
form a version = "1.0" { field x { type = string, hidden = true } }
form a version = "1.0" { choice c { type = enum("a" = "A"), readonly = true } }
form a version = "1.1" { field x: string }
form a version = "1.1" { field x: string required }
form a version = "1.1" { field x: integer(0..130) required "Age" }
form a version = "1.1" { field x: string hidden readonly "Name" }
form a version = "1.1" { choice c: enum(yes, no) "Pick one" }
form a version = "1.1" { choice c: enum(yes, "other" = "Other (specify)") }
form a version = "1.1" { group g "G" { field x: string "X" } }
form a version = "1.1" { repeat r "Members" { field x: string } }
form a version = "1.1" { page "p" "P" { field x: string } }
form a version = "1.1" { field x: string "Name" field y: integer "Age" }
```

### 18.2 Must reject

| Input | Code |
|---|---|
| `form a { }` (no version) | `E-SYN-01` |
| `form a version = "1.0" { field x { } }` (no type) | `E-PROP-07` |
| `form a version = "1.0" { field x { type = strng } }` | `E-SYN-04` |
| `form a version = "1.0" { field x { type = number, value = 1; default = 2 } }` | `E-CONFLICT-01` |
| `form a version = "1.0" { field x { type = number, value = "a" } }` | `E-TYPE-02` |
| `form a version = "1.0" { field x { type = number, value = "a" + 1 } }` | `E-TYPE-01` |
| `form a version = "1.0" { field x { type = number, value = 1 && 2 } }` | `E-LEX-03` |
| `form a version = "1.0" { field x { type = number, value = 1 || 2 } }` | `E-LEX-03` |
| `form a version = "1.0" { field a { type = number, value = b } field b { type = number, value = a } }` | `E-CYCLE-01` |
| `form a version = "1.0" { field x { type = string, value = undefined_ref } }` | `E-REF-01` |
| `form a version = "1.0" { field x { type = number, validate { min = 10; max = 5 } } }` | `E-BOUND-01` |
| `form a version = "1.0" { field x { type = string, validate { pattern = "[" } } }` | `E-BOUND-04` |
| `form a version = "1.0" { field x { type = string, value = "unterminated } }` | `E-LEX-01` |
| `form a version = "1.0" { field x { type = number, value = nosuchfn(1) } }` | `E-TYPE-06` |
| `form a version = "1.0" { repeat r { min = 5, max = 2 } }` | `E-BOUND-05` |
| `form a version = "1.0" { field x { type = string, hidden = "yes" } }` (`hidden` is not a boolean literal) | `E-PROP-08` |
| `form a version = "1.0" { field big { type = array } field x { type = array, value = map(i in big, i) } }` (`big` unbounded) | `E-COST-01` |
| `form a version = "1.0" { field big { type = array of string } field x { type = integer, value = count(i in big, i) } }` (`big` unbounded) | `E-COST-01` |
| `form a version = "1.0" { field __x { type = string } }` | `E-SYN-06` |
| `form a version = "1.0" { text { "k": "v" "k": "w" } }` | `E-SYN-08` |
| `form a version = "1.0" { output { nosuchfield: string } }` | `E-OUT-01` |
| `form a version = "1.0" { field x { type = string, value = "bad \q escape" } }` | `E-LEX-02` |
| `form a version = "1.0" { field x { type = string, options = ["a" = "A"], optionsFrom = s } }` | `E-CONFLICT-06` |
| `form a version = "1.0" { source s { url = $env.api } field x { type = number, optionsFrom = s } }` | `E-TYPE-02` |
| `form a version = "1.1" { field x: string { type = string } }` (header type and body `type`) | `E-CONFLICT-07` |
| `form a version = "1.1" { group g: string }` (header type on a group) | `E-SYN-10` |
| `form a version = "1.1" { field x: string "A" "B" }` (two inline labels) | `E-SYN-11` |
| `form a version = "1.1" { field x: string nosuchflag }` (not a flag word; cannot start a statement) | `E-SYN-01` |
| `form a version = "1.1" { field x: string span }` (`span` is not a flag word) | `E-SYN-01` |
| `form a version = "1.1" { field x: string required { required = true } }` | `E-CONFLICT-08` |
| `form a version = "1.1" { field x: string "A" { label = "B" } }` | `E-CONFLICT-08` |
| `form a version = "1.1" { field x: string "X" text { "x": "Y" } }` (inline label key collides with a text entry) | `E-SYN-08` |

### 18.3 Evaluation semantics

| Expression | Expected |
|---|---|
| `null == null` | compile error `E-TYPE-07` — absence literal (Spec-5.24) |
| `x is known` with `x = null` | `false` |
| `x is unknown` with `x = null` | `true` |
| `x is absent` with `x = inapplicable` | `true` |
| `x is known` with `x = inapplicable` | `false` |
| `null ?? "d"` | `"d"` |
| `"" ?? "d"` | `"d"` (empty counts as empty, §5.4) |
| `0 ?? "d"` | `0` |
| `false ?? "d"` | `false` |
| `1/0` | error value; `E-EVAL-03` when materialised |
| `1/0 + 1` | error value (error propagates, Spec-6.9) |
| `null + 1` | `null` (Spec-6.8) |
| `null < 5` | `null` (Spec-6.8) |
| `null != null` | compile error `E-TYPE-07` — absence literal (Spec-5.24) |
| `"abc" matches "^a"` | `true` |
| `sum(i in [], i.x)` | `0` |
| `count(filter(i in [], i))` | `0` |
| `any(i in [], true)` | `false` |
| `map(i in [], i)` | `[]` |
| `"a" + 1` | `E-TYPE-01` (compile time) |
| `1 + 1` | `2` (integer arithmetic) |
| `1 + 1.0` | `2.0` (number arithmetic) |
| `"5" + 1` | `E-TYPE-01` |
| `list[0]` on empty | `null` (not an error) |
| `x is between 18 and 75` with `x = null` | `null` (Spec-6.13) |
| `x is between 18 and 75` with `x = 30` | `true` |
| `x is between 18 and 75` with `x = 18` | `true` — the bounds are inclusive |
| `x is between 18 and 75` with `x = 80` | `false` |
| `a-1` | subtraction — identifiers cannot contain hyphens (§3.6) |
| `position()` at position `1` | `1` (integer) |
| `position()` at position `3` | `3` (integer) |
| `position()` outside a repeat | error value (Spec-6.54) |

> **Note on the `between` row.** `is between` is sugar for `x >= a and x <= b`
> under the three-valued logic of Spec-6.12. With `x = null`, each comparison
> yields `null`, and `null and null` is `null` — not `false`, because `and` is
> Kleene three-valued and `null` is its undetermined value. The result is
> therefore `null`: neither true nor false.

**Note on the totality rows.** Indexing out of bounds, division by zero, and
`between` on `null` all yield a value rather than raising. This keeps the
totality guarantee (§6.1) intact. A runtime that throws on `list[0]` for an
empty list has violated totality, and the consequence is that *every* form
containing a conditional list reference becomes unsafe to evaluate on
incomplete data — which is the normal state of a partially filled form.

### 18.4 Must compile

These documents MUST parse **and** pass semantic analysis with no errors.

```forms
form a version = "1.0" {
  field country { type = string }
  field postcode {
    type = string(2..10)
    when = country in ["GB", "IE"]
    validate { required when country in ["GB", "IE"] }
  }
}

form b version = "1.0" {
  field amount { type = number(0..1000) }
  field monthly {
    type = number
    value = pmt(amount / 100 / 12, 24, amount)
  }
  field affordable {
    type = boolean
    value = monthly is known and monthly * 12 <= amount * 0.35
  }
}

form c version = "1.0" {
  field birthdate { type = date("YYYY-MM-DD") }
  field adult {
    type = boolean
    validate { custom = age(self) is between 18 and 75 ? true : "too young" }
  }
}

form d version = "1.0" {
  source rates { url = $env.api + "/rates", type = object { annual_rate: number } }
  field rate { type = number, value = rates.annual_rate }
  field g { type = number, value = rate is known ? rate * 100 : null }
}

form e version = "1.0" {
  field weight {
    type  = number
    label = "Weight"
    field measured_on { type = date }
    field method {
      type = enum("scale" = "Scale", "estimate" = "Estimate")
    }
  }
  field reported_weight {
    type   = number
    value  = weight
    hidden = true
  }
  choice origin {
    type     = enum("scale" = "Scale", "estimate" = "Estimate")
    readonly = true
  }
  repeat readings {
    field reading { type = number }
  }
  output {
    weight: number
    weight.measured_on: date
    reported_weight: number
  }
}
```

Shorthand forms (§4.17). Each of these MUST parse and compile, and each
shorthand document and the long-form document given with it MUST produce the
same form model: the shorthand's parser expansion (Spec-4.68) supplies what
the long form writes out, and the derived output projection (Spec-4.67)
matches the long form's explicit `output` block.

```forms
form shorthand_a version = "1.1" {
  field name: string required "Full name"
  field age: integer(0..130) "Age"
}

form shorthand_a_long version = "1.1" {
  text {
    "name": "Full name"
    "age": "Age"
  }
  field name {
    type = string
    label = t("name")
    required = true
  }
  field age {
    type = integer(0..130)
    label = t("age")
  }
  output {
    name: string
    age: integer(0..130)
  }
}

form shorthand_b version = "1.1" {
  group address "Address" {
    field line1: string required "Line 1"
    field city: string required "City"
  }
  choice colour: enum(r, g, "other" = "Other") "Colour"
}

form shorthand_b_long version = "1.1" {
  text {
    "address": "Address"
    "address.line1": "Line 1"
    "address.city": "City"
    "colour": "Colour"
  }
  group address {
    label = t("address")
    field line1 {
      type = string
      label = t("address.line1")
      required = true
    }
    field city {
      type = string
      label = t("address.city")
      required = true
    }
  }
  choice colour {
    type = enum("r" = "r", "g" = "g", "other" = "Other")
    label = t("colour")
  }
  output {
    address.line1: string
    address.city: string
    colour: enum("r" = "r", "g" = "g", "other" = "Other")
  }
}
```

### 18.5 The flagship example

**Spec-18.1** The complete §17.2 document MUST parse, pass semantic analysis,
and produce a single well-defined output document for a given input sequence.
A conforming implementation MUST ship this document as a test fixture.

### 18.6 Executing this suite

**Spec-18.2** A conforming implementation MUST pass §18.1–§18.4 against the
same test vectors. The rows in §18.1 and §18.4 are complete documents and MUST
be parsed as written; the rows in §18.2 are single-statement fragments and
MUST be rejected with the stated code. The stated code MUST be the *first*
error reported for the row. An implementation MAY report further errors of the
same stage after it, but the stated code is the row's primary diagnostic.

**Spec-18.3** An implementation MUST treat the §18.2 rows as *errors of the
stated kind*, not merely as rejections. A parser that rejects `type = strng`
with a generic "parse error" has not implemented §14; the code is the
interface. The stated code has to be the *first* error, so that a caller can
act on it without having to know which of the reported errors matters.

> **Rationale.** "Rejected with the stated code" does not say whether the code
> has to be the only one, and the rows decide it. Twenty-three of the
> twenty-four rows yield exactly one code. The remaining one — `options` and
> `optionsFrom` together, naming a source the fragment never declares — yields
> the conflict code first and the unresolved reference second, so a rule of
> "exactly one code" would reject a correct implementation. A rule of "the
> code is among those reported" would accept an implementation that reports
> the stated code *last*, which is not what "the code is the interface" means.
> The first error is the primary diagnostic, and the primary diagnostic is the
> one the row names.

**Spec-18.4** The reference parser for §3 and §4 is a **grammar-level**
artefact: it implements §3 and §4 only, and rejects the
syntactic and lexical rows of §18.2. The semantic rows of §18.2 — undefined
references, type errors, cycles, cost overruns, missing required properties,
unresolvable output paths — require the static analyser of §2.3 and are not
claimed by the reference parser. A conforming implementation MUST implement
both halves.

### 18.7 Multi-document cases

Some rows need more than one document: an `include` names a file, and the file
has to exist. Each row names a directory under `fixtures/includes/` in the
repository that accompanies this specification, and states what an
implementation must do with the document in it. The document that is loaded is
the one named `main.forms`.

| case | expected |
|---|---|
| `plain` | output key `street` |
| `aliased` | output key `addr.line1` |
| `nested` | output key `applicant.street` |
| `nested-aliased` | output key `applicant.addr.street` |
| `nested-section` | output key `street` |
| `missing` | rejected with `E-REF-03` |
| `cycle` | rejected with `E-REF-04` |
| `not-mergeable` | rejected with `E-BLOCK-01` |
| `parameterized` | output document is `{"street":"Main Street"}` |
| `parameterized-supplied` | output document is `{"street":"High Street"}` |
| `parameterized-twice` | output document is `{"applicant.street":"Applicant Street","employer.street":"Employer Street"}` |
| `parameter-unknown` | rejected with `E-REF-05` |
| `parameter-no-value` | rejected with `E-REF-06` |
| `parameter-not-literal` | rejected with `E-REF-08` |
| `parameter-name-clash` | rejected with `E-REF-07` |

The expectations of this table have three forms:

- `output key `path`` — the output document has that key. A dotted path names
  a member of a nested object.
- `output document is `json`` — the output document is exactly that JSON.
- `rejected with `E-XXX-NN`` — the document is rejected with that code, and
  that code is the first error reported (Spec-18.3).

**Spec-18.5** A conforming implementation MUST pass the rows of §18.7 against
the fixture directories published with this specification.

---

## 19. Migration from the legacy form format

For anyone holding a document from the pre-language JSON editor. The mapping is mechanical.

| Legacy | FormScript 1.0 | Note |
|---|---|---|
| `visible(if e)` | `when = e` | also gates output and validation |
| `required(if e)` | `validate { required when e }` | |
| `readonly(if e)` | `readonly = e` | |
| `computed(from a, b)` | `value = <expression using a, b>` | **The big one** — 1.x never let you state *what* to compute, only what to depend on |
| `depends(a, b)` | *(deleted)* | Dependencies are inferred from the expression |
| `onChange(action)` | `match` on `$field.changed` | |
| `onSuccess(f)` | `match` on `$action.status` | |
| `step` | `page` | |
| `source`, `action` | `source`, `action` | Now typed and transport-agnostic |
| `rule` | `validate { custom = ... }` | |
| `transform` | *(deleted)* | Never coherently defined |
| `type = "string"` | `type = string` | Unquoted |
| `minLength = 5` | `validate { minLength = 5 }` | Constraints stay constraints |
| `maxLength = 120` | `validate { maxLength = 120 }` or `type = string(..120)` | |
| `min = 100` | `validate { min = 100 }` | |
| `max = 100` | `validate { max = 100 }` | |
| `visible(if e)` + `required` | `when = e` + `validate { required }` | the legacy format did not tie requiredness to visibility; FormScript 1.0 does |

**Spec-19.1** A migration tool MUST be able to detect the legacy
`computed(from …)` pattern and MUST emit a diagnostic rather than a guess,
because the original expression is not recoverable from the dependency list.

**Spec-19.2** A migration tool MUST emit a diagnostic when a legacy identifier
contains a hyphen, because FormScript 1.0 identifiers may not (§3.6). The tool MUST
suggest an underscore-separated equivalent and MUST check the result for
collisions.

This is the honest answer: The legacy editor's `computed(from price, quantity)`
recorded that `total` depends on `price` and `quantity`, but there was no syntax
anywhere in the nine parts for *what `total` equals*. The language's central
feature was unexpressible. Any automated migration must therefore surface these
as manual work.

---

## 20. Appendix: reserved words

**Hard keywords** — never identifiers; cannot name a declaration, an
attribute, or a field reference:

```text
and   any    as      between  else  false  if    in
inapplicable         is        match  not   null
of    or     self    this      true   warn
```

**Soft keywords** — ordinary identifiers, recognised as keywords only in the
positions listed in §4.14:

```text
absent   action    array     boolean   choice    date      datetime
default  duration  empty     enum      field     file      form
geo      group     hold      import    include   integer   key
known    location  matches   namespace number    object    options
output   overridable page    param     profile   relation  repeat
required reset     section   signature source    state     strict
string   text      type      unknown   validate  value     when
with
```

**Spec-20.1** The hard keyword `not` is the word form of the `!`
operator: `not x` is exactly `!x`, with the same three-valued semantics
(Spec-6.12). A document MAY use either spelling. `not` is reserved because
`and` and `or` are reserved and it would be incoherent to reserve two of the
three words.

**Spec-20.2** This section is the single normative list of reserved words.
§3.5 shows a summary for the reader and MUST agree with this section.

**Spec-20.3** A hard keyword MUST NOT be used as a *declaration* name — that
is, as the identifier of a `field`, `group`, `repeat`, `section`, `page`,
`choice`, or `state` block, nor as an `import` alias.

**Spec-20.4** A soft keyword MAY be used as a declaration name, an attribute
name, and a field reference. The parser resolves the keyword interpretation
by context, per §4.14.

> Spec-20.4 is stated normatively by the keyword-resolution table in §4.14.
> Keyword reservation applies to *operators and literals* only. Form authors
> need to be able to name fields after real-world domain terms — `page`,
> `value`, `type`, `state`, and `default` are all ordinary business words —
> and forbidding them would push authors into `currentPage`-style workarounds
> that make the language worse to read.

**Spec-20.5** The following names are reserved for future use in version 2.x,
so that 3.0 can adopt them without a break: `break`, `case`, `catch`, `for`,
`then`, `while`, `with`.

---

## Appendix: Implementation checklist

A minimal viable runtime, in dependency order:

```text
 1. Lexer                     §3
 2. Parser → AST              §4          → Level 0
 3. Symbol table + scoping    §3.4, §6.3  → Level 0
 4. Type checker              §5          → Level 0
 5. Cycle detector (DFS)      §9.2        → Level 0
 6. Cost analyser             §6.6        → Level 0
 7. Dependency graph builder  §9.2        → Level 1
 8. Transaction engine        §9.3        → Level 1
 9. Validation engine         §10         → Level 1
10. Output serialiser         §4.10       → Level 1
11. Builtin function library  §6.4        → Level 2
12. ICU message engine        §12.3       → Level 2
13. Render-intent emitter     §15.2       → Level 2
14. a11y metadata generator   §13         → Level 2
15. Source/action runtime     §11         → Level 3
16. Offline queue             §11.3       → Level 3
17. Platform renderers        §15.3       → Level 4
```

**Validation harness.** Every case in §18 must pass before claiming Level 0.
The four most commonly-failed checks, in my assessment, are the cycle detector
(§18.2 row 9), the `$` empty-vs-`0` distinction (§18.3 rows 3–5), cost
analysis over unbounded collections (§6.6), and the keyword-resolution table
(§4.14). Build those with care.

---

*End of specification. FormScript 1.1.0, revision r29.*
