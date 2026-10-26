# Site structure and campaigns

## Docs vs commercial front door

Keep the guide, package reference, specification, playground, and examples. They are doing a different job. A buyer who must read 343 statements to learn why the language exists will leave.

Add the commercial explanation as a **front door on the same site**. Move today’s homepage content to `/docs` (or keep current guide URLs and link them from the new `/`).

A second domain is worth it only when a separate team is running campaigns. Two sites will drift the moment the conformance numbers change. The docs site is already generated from the repo with coverage gates; commercial pages should live in this `marketing/` folder as copy first, then be implemented on the site by whoever owns `site/` — not by colliding with an in-flight code agent.

## Three pages that must exist

| Page | Job |
|---|---|
| `/` | The pain, the promise, and the live proof ([`DEMONSTRATION.md`](./DEMONSTRATION.md)) |
| `/compare` | Honest account of what adjacent tools own ([`COMPARE.md`](./COMPARE.md)) |
| `/docs` … | What exists today (getting started, language, packages, spec, conformance, playground) |

## Homepage content (in order)

1. **The story in the buyer’s words** — the rule lives in four places; they disagree; that is an incident.
2. **The promise** — one document; same values, validity, codes, output; labels may vary by locale; inability is reported, not hidden.
3. **The live proof** — loan file: income, computed payment, guarantor appears or disappears. Columns: document | HTML form | output JSON. Under that, a second runtime fed the same answers, and a line that says they match. Editing the threshold moves all three.
4. **Who it is for** — website + API already, phone or signed document next. Lending, insurance, onboarding, clinical intake.
5. **What it is not** — not a form builder, not a UI kit, not a place to write arbitrary code.
6. **What you can stand behind today** — the same values, the same validity, the same error codes and the same output, whichever runtime runs it: the Node engine and the JVM engine agree, and the agreement is checked on every build.
7. **Two links** — open this form in the playground; run it from the command line.

Do not put this prose on the package pages. The reference stays a reference.

## Ten campaign / landing clusters

More than ten splits one proof across too many URLs. Each page ends on the same loan demonstration. The pain changes; the evidence should not.

| # | Slug (suggested) | Cluster | Primary grade |
|---|---|---|---|
| 1 | `/one-rule` or `/` | One rule, web and API — duplicate validation, stable codes | **Now** (Node + browser); **Spec** for JVM |
| 2 | `/payload` | The payload is the contract — output allowlist, `null` vs omitted, pages that do not change JSON | **Now** |
| 3 | `/money` | Money and dates that match — decimal128, integer vs number, profile | **Now** |
| 4 | `/stack` | Stop maintaining the form stack — library table, UI-library boundary in the first screen | **Now** with a hard boundary |
| 5 | `/audit` | Legal can read the rule — document in review, codes, snapshot version and profile | **Now** as contract |
| 6 | `/a11y` | Accessible by construction — error summary, labels, focus, placeholder ban | **Now** for DOM renderer; **Spec** for others |
| 7 | `/i18n` | Every locale, same answers — catalogue, plurals, two planes, missing key visible | **Now** |
| 8 | `/offline` | Offline without a double charge — queue, `skip` default, pending sources | **Spec** for host transport; model **Now** |
| 9 | `/sandbox` | Forms other people are allowed to write — totality, cost, CI lint, namespaces | **Now** |
| 10 | `/drafts` | Drafts that survive a device change — snapshots, version refusal, no silent migration | **Spec** across two runtimes |

Copy for each cluster lives in [`PAIN-POINTS.md`](./PAIN-POINTS.md).

## What to put on each page (template)

1. One-sentence pain.
2. One-sentence promise, graded.
3. The loan (or a one-field excerpt of it) showing *this* pain.
4. Boundary box: what is not claimed.
5. Link to `/docs` for the engineer; link to `/compare` if the buyer arrived with a tool in mind.

## Implementation note for later (not this pass)

When someone implements these pages in `site/`, they should:

- keep `scripts/check-site-coverage.ts` honest (commercial pages are extra, not a replacement for package/API coverage)
- show `render-dom` on `/`, not only source + JSON
- the stale “twenty packages / 718 tests” copy is gone from the home page, and
  `scripts/check-site-coverage.ts` now fails the build if a package count or a
  test count comes back onto it — the numbers belong on the conformance page

That implementation is out of scope for this folder while another agent owns the code.


## Published URLs (1.0)

- Product home: /`/
- Docs home: /docs/
- Campaigns: /one-rule/, /payload/, /money/, /stack/, /audit/, /a11y/, /i18n/, /offline/, /sandbox/, /drafts/, /compare/
- Brand: FormScript specification 1.0 (not draft, not 2.0).

