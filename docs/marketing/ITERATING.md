# How to iterate this folder

## Ownership

| Area | Who | This folder |
|---|---|---|
| Packages, spec text, site generator | Other agent(s) | Do not edit |
| Kotlin / second runtime plan | Other agent | Read [`RUNTIME.md`](./RUNTIME.md); do not create a competing plan under `docs/` or `packages/` |
| Positioning, pages, campaigns | Here | Edit freely |

If you need a fact from the repo, *read* `conformance.json`, the spec, or `docs/PROGRESS.md`. Do not append marketing notes to those files.

## A change cycle

1. New pain or landing idea → add a row to [`PAIN-POINTS.md`](./PAIN-POINTS.md) with a grade.
2. If the grade is unclear → [`CLAIMS.md`](./CLAIMS.md) and the spec.
3. If the language is the problem → [`LANGUAGE-FEEDBACK.md`](./LANGUAGE-FEEDBACK.md), not a silent spec edit.
4. If the page map changes → [`PAGES.md`](./PAGES.md).
5. If the proof changes (second runtime green) → [`DEMONSTRATION.md`](./DEMONSTRATION.md), [`RUNTIME.md`](./RUNTIME.md), then promote **Spec** rows.

## Definition of done for a campaign page

- One pain, one promise, one boundary box.
- The loan demonstration (or a strict excerpt) is on the page.
- Every sentence graded.
- No metric that is not produced by `formscript level`, `conformance`, or a cited spec statement.
- Link into `/docs` for engineers; never replace the reference.

## Files you may add here later

- `copy/` drafts of actual homepage HTML or markdown destined for `site/content/` (still not applied until the site owner takes them).
- Screenshots of the three-column demo, once someone builds it.
- A `changelog.md` of claim promotions (Spec → Now).

Do not add runtime design docs, Kotlin package scaffolds, or implementation todos that belong in `docs/PLAN.md`.
