# FormScript marketing

Working material for positioning, landing pages, and campaigns.

This folder is **deliberately separate** from:

- `packages/` and the rest of the implementation (another agent may be editing code)
- `docs/PLAN.md`, `docs/PROGRESS.md`, `docs/ARCHITECTURE.md` (implementation log)
- any runtime-planning documents another agent may add

Iterate here. Do not treat these files as a source of truth for the specification or the packages. When a claim in this folder disagrees with the specification or with `conformance.json`, the specification wins and this folder is updated.

## How to read this folder

| File | Use it for |
|---|---|
| [`POSITIONING.md`](./POSITIONING.md) | What FormScript is, what it is not, how complete the project is |
| [`CLAIMS.md`](./CLAIMS.md) | Honest claim grades: **Now**, **Spec**, **Do not say** |
| [`PAIN-POINTS.md`](./PAIN-POINTS.md) | Exhaustive list of business and individual pains, with copy and boundaries |
| [`PAGES.md`](./PAGES.md) | Landing pages, site structure, and campaign clustering |
| [`DEMONSTRATION.md`](./DEMONSTRATION.md) | The proof that should appear on every commercial page |
| [`RUNTIME.md`](./RUNTIME.md) | Which second runtime would most change the commercial claim |
| [`LIBRARIES.md`](./LIBRARIES.md) | Validation, UI, duplicate layers, versioning — the three questions buyers ask |
| [`COMPARE.md`](./COMPARE.md) | Adjacent tools and what each still owns |

## Iteration rules

1. Add a pain only if it traces to a numbered statement or a documented non-goal.
2. Mark every public sentence **Now**, **Spec**, or **Do not say** using [`CLAIMS.md`](./CLAIMS.md).
3. When the Kotlin (or other) runtime lands, move matching **Spec** rows to **Now**.
4. Do not invent metrics, logos, or competitor scores.
5. Keep this folder self-contained. Link out to the spec and the site; do not duplicate package READMEs here.

## Canonical evidence (do not restated as stronger)

- Conformance level **3** of §15.1, in `conformance.json`. Level 4 is not claimed.
- One runtime in this repository (`platforms: ["node"]`). The playground is that runtime compiled to the browser, not a second implementation. A second implementation — Kotlin — is in `bazokhan/formscript-kotlin`, pinned to the same revision; it is not declared by this repository and does not claim a level either.
- §18 suite executed: 112 rows across all five sections.
- Licence: unpublished, all rights reserved. Packages are `"private": true`.
- Site: https://formscript.trugraph.io
