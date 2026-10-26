# Feedback from marketing into the language

This file is a **backlog of questions**, not edits. Another agent owns the specification and the packages. Another agent may be planning the Kotlin runtime. Propose changes here; do not apply them in `FormScript-Language-Specification.md` or `packages/` from a marketing pass.

## Claims the language already answers well

Keep these; they are the commercial spine.

- Spec-4.35 — omitted vs `null` on the wire (the PDF/email drift).
- Spec-5.27 / Spec-15.6 — same document + profile + inputs ⇒ same data plane.
- Spec-11.10 — default conflict `skip` (double-charge).
- Spec-12.9 — two planes (locale must not change stored values).
- Spec-16.4 — unknown newer constraints are rejected, not ignored.
- Spec-8.24–8.27 — snapshots carry version and profile.
- Spec-13.2–13.5 — placeholder ban, error summary, focus.

## Gaps marketing will hit, which the language might need to name more loudly

None of these are “add a visual builder.” They are places a buyer will ask “where is that in the spec?”

1. **Form revision vs language version.** §16 versions the *language*. Git versions the *file*. Buyers will hear “versioning” and mean “application #482 was started on revision 12.” A short non-normative note in §16, or a worked example of binding a snapshot to a document hash, would make the marketing line in [`LIBRARIES.md`](./LIBRARIES.md) safer. Not a new feature: a named non-goal plus a recommended host practice.

2. **Confirmation / PDF / email as projections.** §1.2 names the printable document and the email. The spec specifies the output document, not those projections. A one-paragraph “conforming confirmation is a function of `$form.output`” would let cluster 2 stay honest without promising a PDF engine.

3. **Host obligations for the demo.** Engine does not fetch sources or run actions; the host supplies status and values. That split is correct (Spec-11.1) and invisible on the current site. A “minimal host” appendix (transport, clock, store, `sourceValue` / `actionStatus`) would give the flagship demo a spec hook. **Now written up**: the site has an *Integrations* page that lists the host obligations and the parameter mapping, so the demo can point at it instead of restating it.

4. **Level 4 evidence command (closed).** `formscript level` now claims 4 only when the evidence is there: more than one platform declared, every document of the corpus carrying all four of the things Spec-15.6 names — field values, validity states, error codes and output documents — and the fixtures being the ones of the declared revision. The Kotlin runtime passes the §18 suite, the corpus and the oracle, and is pinned to the same revision. **Now closed as well**: `npm run conformance:cross` runs Spec-15.6 against both binaries — the suite of §18 in the reference implementation, the suite of the second runtime, and the check that both repositories hold the same pinned fixtures — and reports one verdict. What remains is a strengthening, not a gap: the corpus fixtures carry the first implementation's own answers, so a corpus whose answers were read from the **oracle** would catch a shared misreading rather than a divergence. That is a conformance/tooling request, not a language change.

5. **Nested `state` visibility (decided in r17).** Spec-8.7 puts a state’s name in
   the form root scope, and r17 says so in the text rather than in a footnote:
   a `state` is visible form-wide wherever the block is written. Marketing may
   say “the state of the form”, and must not say “state is local to a page”.

6. **Homepage numbers vs reality (fixed).** The stale “twenty packages / 718
   tests” copy is gone from the home page, and
   `scripts/check-site-coverage.ts` now fails the build if a package count or a
   test count comes back onto it. The numbers live on the conformance page,
   where they are explained.

## Language work that would *not* help marketing

- A richer layout system (§1.4 non-goal).
- User-defined functions (breaks G4 and the sandbox story).
- A built-in PDF renderer in the spec (platform markup).
- Back-compat with the deleted Vite/JSON v1 editor.

## How to propose a spec tweak from this folder

1. Write the buyer sentence that is currently untrue or slippery.
2. Point at the nearest Spec-N.N.
3. Say whether you want a normative rule, a non-normative note, or a host-obligation appendix.
4. Leave the actual patch to the implementation agent.
