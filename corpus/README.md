# The FormScript corpus

Real-world forms, converted to FormScript and checked by the reference
toolchain. The corpus is the instrument: it is how we find out where the
language stops being able to say what a form says.

## What is in here

| path | what it is |
|---|---|
| `manifest/fhir-sources.json` | every upstream form, pinned by URL and SHA-256 |
| `forms/fhir/*.forms` | the converted FormScript documents |
| `reports/fhir-conversion.json` | every gap the converter recorded, with the FHIR path that caused it |
| `reports/response-replay.json` | a real answer set pushed through a converted form, and what came out |
| `reports/corpus-report.md` | the human-readable report, regenerated from the documents themselves |
| `cache/` | the upstream files, fetched fresh. **Not committed.** |

The upstream files (the original questionnaires and XForms) are not stored
here. `npm run corpus:fetch` reads them from the pinned URLs and checks the
bytes it receives against the hash in the manifest. What is stored is the
FormScript conversion of each one. A conversion is a derivative of its
upstream form, so it keeps the upstream licence: the header of every converted
form names the licence, the copyright holder and where the licence was read,
and says the form was modified. The full texts are in
[`../THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md), the reasoning in
[`../LICENSING.md`](../LICENSING.md), and the forms that were left out, with
the reason for each, in `manifest/excluded-sources.json`.

## The tiers

The corpus grows in two tiers.

**Tier 1 — the breadth tier (here now).** Seventy-three sources, published by
thirteen organisations — HL7, the World Health Organization, Australia's
digital health agency, and the national and research bodies that build
questionnaires on top of the specification — covering thirty-one domains.
They are converted mechanically by `scripts/corpus/convert-fhir.ts`: the
specification examples, the WHO SMART guidelines for antenatal care and child
development, the Australian child-health assessment forms, the US Core
screening instruments, the Dutch advance-care-planning form, the research
forms from the FHIR SIRB profile, and more. Every one of them is a real form,
published by the body that uses it.

Each source is pinned to the commit it was read at, and every loss is
recorded as a *gap*.

**Tier 2 — the sweep.** A mechanical pass over hundreds of real form
definitions from other ecosystems, published as a count: *N in, M parsed, K
rejected with a code*. It comes later.

## The rules

1. **The upstream files are never committed.** Only the manifest and the converted forms travel, and a source whose licence cannot be verified at its origin is not converted.
2. **Every loss is recorded.** A conversion that silently drops a constraint
   is worse than no conversion at all.
3. **The report is generated from the documents, not from the converter's
   own account of them.** `npm run corpus:report` re-reads every converted
   document and runs it through the lexer, the parser, the analyzer and the
   engine before it writes a word.
4. **The corpus is a gate.** `scripts/corpus/test/corpus.test.ts` checks
   every converted document on every `npm test`.

## The commands

```text
npm run corpus:fetch     # read the upstream files, refresh the manifest
npm run corpus:convert   # convert them, write the gap log
npm run corpus:replay    # push a real answer set through a converted form
npm run corpus:report    # re-check every document and write the report
npm run corpus           # all four, in order
```

## The gap vocabulary

A gap is a place where the source form said something and FormScript could
not say it. Gaps come in two kinds:

- **lossy** — something meaningful was dropped. The converted form is a
  faithful form that is missing a piece.
- **informational** — something was dropped that does not change what the
  form means, such as a coding system that qualified an option key.

The vocabulary and the counts are in `reports/corpus-report.md`. The codes
are stable: `GAP-TYPE-QUANTITY` always means the same thing, so a gap count
can be compared over time.
