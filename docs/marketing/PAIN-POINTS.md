# Pain points and campaign lines

Comprehensive inventory. Each row has a pain, a line you can say, a boundary, and a grade ([`CLAIMS.md`](./CLAIMS.md)). Cluster IDs match [`PAGES.md`](./PAGES.md).

When you add a row, name the spec statement if you can (`Spec-4.35`, §15.4, …). If you cannot, it does not belong here yet.

---

## Cluster 1 — One rule, web and API (`/one-rule`)

| Pain | Line | Boundary | Grade |
|---|---|---|---|
| The same eligibility rule means something different on web, mobile, and the API | One document is the rule. Conforming runtimes must return the same data plane | Until a second runtime exists, say Node and browser | **Now** (one engine); **Spec** (two engines) |
| Client and server tests disagree about a boundary | One fixture drives both. §18.3 checks value *and* static type | Fixtures today are this repo’s suite, not the buyer’s app | **Now** |
| Support cannot match a ticket to a rule because each channel has different error text | Diagnostics have stable codes; messages can be translated | Codes are from §14; hosts must not invent parallel strings as the identity | **Now** |
| A new constraint ships to an old app and is silently ignored | A document that uses a feature newer than the runtime is rejected | Not a CDN rollout strategy | **Now** |
| Every new field is a change in four places | Add type, rule, label, output path once | Each new *platform* still needs a renderer | **Now** / **Spec** |

---

## Cluster 2 — The payload is the contract (`/payload`)

| Pain | Line | Boundary | Grade |
|---|---|---|---|
| The PDF or email omits a field the API requires, or includes one the person was never asked | `output` is the allowlist. Inapplicable fields are omitted; asked-but-blank are JSON `null` | Does not generate the PDF | **Now** |
| Over-posting: the client submits fields the contract never promised | Only listed output paths are submitted; types must match | Authorization is still the server | **Now** |
| A wizard page is mistaken for data; moving a field to another step changes the API | `page` and `section` add no scope and no data level | Layout hints are not a layout engine | **Now** |
| Disabled vs hidden vs not-asked all collapse to one stored blank | Omitted = not asked. `null` = asked, not answered | Downstream must honour the distinction | **Now** |
| An unanswered question is stored as `false`, `0`, or “no” | Unknown and inapplicable are distinct; neither becomes false or zero | Do not imply every ORM will preserve this without mapping | **Now** |
| Presentation (formatted money, translated label) leaks into stored data | Data-plane results must not depend on locale; `display` in a data position is `E-TYPE-08` | Renderers may still format for display | **Now** |

---

## Cluster 3 — Money and dates (`/money`)

| Pain | Line | Boundary | Grade |
|---|---|---|---|
| A fee, tax, or repayment is wrong because `0.1 + 0.2` is not `0.3` | decimal128, round-half-even, 34 digits; binary floats are not in the data plane | Displayed currency strings are presentation | **Now** |
| An integer count and a money amount both look like “2” | `1 + 1` is integer; `1 + 1.0` is decimal; the suite checks type | JSON numbers that pass through IEEE-754 are forbidden; strings carry canonical form | **Now** |
| A large product or underflow quietly becomes zero or infinity | Out of range is the error value, not a rounded zero; subnormals are not produced | Hosts must not coerce error to 0 | **Now** |
| Interest, dates, and string length differ between the phone’s ICU and the server’s | Named profile `core-2026.1` pins numeric rules, Unicode, CLDR | **Now** inside one runtime; **Spec** across platforms | **Now** / **Spec** |
| “Works on my machine” because laptops and servers parse dates differently | Profile plus canonical decimal and ISO dates on the wire | Transport still has to not parse the JSON number | **Now** |
| The monthly payment on screen is not the monthly payment stored | Displayed currency is presentation; stored amount is the decimal | Do not claim a particular charting library | **Now** |

---

## Cluster 4 — Stop maintaining the form stack (`/stack`)

What a team can stop *duplicating* once both sides run a conforming runtime:

| Stop duplicating | Why | Grade |
|---|---|---|
| Zod / Yup / Joi / JSON Schema copy of the same fields | The document is the schema and the rules | **Now** |
| A second server DTO validator for those fields | The server evaluates the document | **Now** (Node); **Spec** (other languages) |
| Show/hide in the component and again in the API | `when` is applicability on both sides | **Now** |
| A custom hook per calculated field | `value =` builds the dependency graph | **Now** |
| A hand-written error-code dictionary | Catalogue is fixed and shared | **Now** |
| A separate JSON file of labels (if copy stays in the document) | `text` + `t("key")` | **Now** |
| Per-screen aria wiring and error-summary (if using the DOM renderer) | Level 2 renderer obligations | **Now** (DOM) |
| A decimal library used only so the form’s arithmetic is exact | Evaluator already uses decimal128 | **Now** |

**Do not say** this stack is replaced: React/Vue, design system, form-builder SaaS, autocomplete vendor, payment SDK, PDF engine, non-form backend rules.

Campaign headline: collapse client schema + server schema + visibility `if` + payment formula + label JSON into one `form` block. Not: “delete your UI library.” See [`LIBRARIES.md`](./LIBRARIES.md).

---

## Cluster 5 — Legal, audit, support (`/audit`)

| Pain | Line | Boundary | Grade |
|---|---|---|---|
| Legal cannot read the rule because it is in three codebases | The document is the rule; it diffs in review | Reading ≠ unsupervised authoring | **Now** |
| Support cannot tell which rule was live when an application was decided | Snapshot records document version and profile; restore of an unimplemented pair is rejected | Confirm snapshot export in a demo before promising save/resume UX | **Now** (contract) |
| Two channels produce different error text, so runbooks cannot key off the message | Stable codes | Same as cluster 1 | **Now** |
| A hidden question is still stored | Inapplicable omitted from output | Hosts must not re-insert keys | **Now** |
| An extension (bureau score, country check) is silently weakened on an older runtime | Unknown import / unimplemented extension version is an error; no silent downgrade | You still build the extension registry | **Now** (language) |
| Calculated value the person overrode is recomputed on the server | `overridable` keeps the manual value; it is in the snapshot and the output | Reset is explicit | **Now** |

---

## Cluster 6 — Accessibility (`/a11y`)

These are completion-rate and complaint pains. Buyers pay; individuals do not read the landing page.

| Pain | Line | Boundary | Grade |
|---|---|---|---|
| The form says invalid and does not say how to fix it | Errors are text with a correction hint, inline and in a summary; colour alone is not the error | Every renderer; DOM is implemented | **Now** (DOM); **Spec** (others) |
| After submit, focus is lost; a screen-reader user is not taken to the errors | Failed submit focuses the summary; entries link to fields; a second failure returns focus | Spec-13.4, Spec-13.5 | **Now** (DOM) |
| The label was placeholder text and vanished while typing | Placeholder must not be the only text; label is required | Spec-13.2 | **Now** |
| Radio groups or household repeaters are announced as unlabeled inputs | Groups and repeats are labelled regions; a repeat exposes item count | Spec-13.6 | **Now** (DOM) |
| Keyboard focus jumps out on every keystroke | A renderer that rebuilds the form and drops the caret is non-conforming | Spec-15.5 | **Now** (DOM) |
| They are shouted at on the first keystroke, or a warning is treated as a hard stop | Severity, guarded and deferred constraints; `strict` cannot change the data plane | Need a careful demo | **Now** |

---

## Cluster 7 — Locale and copy (`/i18n`)

| Pain | Line | Boundary | Grade |
|---|---|---|---|
| A translation is missing and the label is blank | Fallback: exact locale → language → `default` → the key itself, so a hole is visible | Do not claim a TMS integration | **Now** |
| Plurals are wrong in Arabic, Polish, Russian | `plural` / `select` use host CLDR, not hardcoded one/other | Host still supplies CLDR data | **Now** (requirement) |
| Same form, another brand, different words, same rules | Labels live in the text catalogue; data plane does not change with locale or brand | Branding CSS is still yours | **Now** |
| A string literal used as a label never gets translated | `W-TEXT-01` from a Level 0 linter | Warning, not a hard error | **Now** |
| Submitted values differ because someone compared formatted strings | Two planes: `t` / `formatDate` / `formatMoney` cannot feed data | Spec-12.9 | **Now** |

---

## Cluster 8 — Offline and remote data (`/offline`)

| Pain | Line | Boundary | Grade |
|---|---|---|---|
| An offline retry sends a payment twice | Default conflict policy is `skip`; re-send must be chosen | Engine does not send HTTP; host does | **Now** (model); **Spec** (wired host) |
| They are offline, submit, and the submission vanishes | Durable queue, replay in submission order | Host supplies the store | **Spec** |
| A rate on screen was computed from a stale cache | Sources declare cache lifetime; failed source ≠ empty source | Engine reads host-supplied values today | **Now** / **Spec** |
| A dropdown waits on the network and traps them, or validates empty while loading | Source has pending state; options empty until resolve | Live fetching is host-side | **Spec** |
| `formscript run` is mistaken for a full client | CLI applies assignments only; it does not mutate repeats, drive actions, or fetch sources | Say this on developer pages | **Now** (limitation) |

---

## Cluster 9 — Tenant / partner authored forms (`/sandbox`)

| Pain | Line | Boundary | Grade |
|---|---|---|---|
| You cannot let customers upload form logic because a general language is a hole | Expressions are total, pure, no I/O, no loops; remote calls are declared and executed by the host | Not a complete multi-tenant product | **Now** |
| A tenant form can spin the CPU forever | Static cost bound; over budget is an error | Bounds are those of the profile | **Now** |
| A tenant uses a feature you do not support; you notice in production | Lint in CI; unknown features and namespaces fail the build | CI is the buyer’s | **Now** |
| You cannot tell whether a form is safe to publish | Analyzer: unresolved names, types, cycles, unsatisfiable constraints, presentation leaking into data | Not a full policy engine | **Now** |
| Two tenants’ extensions collide | Namespaced imports; unknown import rejected | Registry is yours | **Now** |
| Someone ships a form that can never be submitted | Satisfiability (tier A1 required at Level 0) reports empty domains without searching | A2 is optional and must be declared | **Now** |
| A form with a cycle ships and oscillates | Cycles are a compile error | | **Now** |
| A regex is fine in JS and catastrophic elsewhere | Linear-time RE2 subset, specified once | | **Now** |
| Shared blocks (address, consent) are copy-pasted | `include` / `include "…" as alias` | Not a package manager | **Now** |

---

## Cluster 10 — Drafts, devices, versions (`/drafts`)

| Pain | Line | Boundary | Grade |
|---|---|---|---|
| They start on the phone and finish on a laptop; the draft has changed meaning | Snapshot is specified JSON: content, touched, applicability, overrides, page, version, profile; restore recomputes validity | Byte-stable across *conforming* runtimes — **Spec** until two exist | **Now** (contract); **Spec** (cross-runtime) |
| A suggested value cannot be overridden, or the override is lost | `overridable` plus snapshot state | | **Now** |
| An in-flight application is interpreted by a newer form that dropped a field | Snapshot whose version/profile is unimplemented is rejected, not partially restored | No automatic migration | **Now** |
| Form “versioning” is confused with language versioning | Language `version = "1.0"` and profile pin the *function*. Git versions the *document*. The app binds a session to a file | See [`LIBRARIES.md`](./LIBRARIES.md) | **Now** |

---

## Individual (filler) pains, mapped to clusters

Use these as supporting lines on clusters 6–8 and 10, not as a separate consumer site.

- Question they were not supposed to see still blocks submit → cluster 2 / 6 (`when`, inapplicable).
- They cannot tell why submit is disabled → cluster 6 (summary, `$form.valid`).
- Repeat of household members: add/remove, count announced → cluster 6.
- Signature, file, location intents exist; unmapped intent must warn, not drop the field (G9) → cluster 4 / 6. **Now** as intents; widget quality is the renderer’s.
- Save and come back tomorrow → cluster 10.

Do not build a consumer marketing site aimed at people filling forms. They are the symptom the buyer is buying relief from.

---

## Persona → first page

| Persona | First page | Do not lead with |
|---|---|---|
| Head of lending / insurance ops | `/` and cluster 1 | Package APIs |
| Staff engineer, web + API | cluster 4 then 1 | Accessibility essay |
| Accessibility / design system | cluster 6 | Decimal128 |
| Security / platform (tenant forms) | cluster 9 | Visual builder |
| Counsel / compliance | cluster 5 | Playground golf |
| Mobile lead | [`RUNTIME.md`](./RUNTIME.md) + cluster 1 as **Spec** | “We already run on iOS” |

---

## Copy fragments that are safe to reuse

**Promise:** One document. Same values, same validity, same codes, same output. Labels may follow locale. Inability is reported.

**Not this:** A form builder. A UI kit. A general-purpose language. A replacement for your server.

**Proof:** The loan form. Change the income threshold. Watch the guarantor leave the JSON on every execution you show.

**Honesty:** Two runtimes, one specification, and the agreement between them is checked rather than promised.
