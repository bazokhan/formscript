# The three buyer questions

## Does it eliminate the need for multiple libraries (validation and UI)?

It replaces the pile that *re-implements form behaviour*:

- a client schema (Zod, Yup, Joi, a second JSON Schema)
- a server schema of the same fields
- show/hide logic copied into components
- calculated fields as custom hooks
- a hand-rolled map from failures to messages
- a private JSON file of labels, if copy lives in the document
- per-screen aria wiring *if* you use the DOM renderer

It does **not** replace:

- the application framework (React, Vue, native shells)
- the design system
- HTTP, auth, the database
- a form-builder SaaS
- address autocomplete, payment SDKs, PDF engines
- backend rules that are not about the form (authorization, fraud, inventory)

`@formscript/render` emits fourteen intents. `@formscript/render-dom` maps those intents onto HTML. That is a renderer, not a product UI. Headline **Do not say:** “delete your UI library.” Headline **Now:** “stop maintaining a second schema, a second visibility layer, and a second error dictionary for the same form.”

## Does it eliminate duplicate validation across client and server?

It removes the second *authoring* of those rules, not the second *execution*.

- The browser checks so the person gets immediate feedback.
- The server checks because the browser can be skipped.
- Both execute the same document, so values, validity, error codes, and output match.

Rules that are not part of the form stay on the server.

**Now** for Node and the browser (same engine). **Spec** for a Java or .NET API until a second runtime exists. **Do not say:** “you no longer validate on the server.”

`formscript run` today applies input assignments only. It does not fetch sources or drive actions. A production server still wires `@formscript/runtime` (or equivalent) and its own transport.

## Does it make form versioning easier?

It makes a *session* stick to the language version and the numeric profile it was taken under, and it refuses to restore that session under a different one. It also refuses to ignore a constraint the runtime does not implement (the failure mode where a new rule silently stops existing).

It does **not** migrate a loan application from form revision 12 to revision 13. The document in git is the revision. The application still decides which file an in-flight session belongs to.

Defendable versioning lines:

- A form declares `version = "2.0"`. An unimplemented major version is `E-VER-01`, not a guess.
- A minor feature the runtime does not have is rejected, not dropped.
- A profile id (`core-2026.1`) pins arithmetic and locale data.
- A snapshot will not restore under a different document version, profile, or set of imported extensions (`E-VER-01`, `E-EXT-03`).
- The document is an ordinary file: review, blame, rollback are git.

**Do not say:** automatic migration, a compatibility window between form revisions, or “versioning is solved.” Honest line: an in-flight session cannot be interpreted by a runtime that does not implement the version it was saved under, and a rule the runtime does not know cannot fail open.
