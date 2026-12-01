# Contributing

Thanks for helping. Keep it small and checked.

1. Open an issue first for anything bigger than a fix, so the change fits the specification.
2. `npm install`, then `npm run verify:all` must pass before you open a pull request. It checks the specification, types, the tutorial, the docs, lint and the tests.
3. Changes to the language start in `FormScript-Language-Specification.md`, with a conformance row, before the code.
4. No dead code, and one source for each fact.
5. Do not add forms to `corpus/` unless their licence is verified at the origin (the LICENSE file at a pinned commit) and recorded with the source. See `LICENSING.md`.

By contributing you agree that your contribution is licensed under AGPL-3.0-only, the same as the project.

## Before a release

`npm run release:check` runs everything `verify:all` runs, then the conformance suite, the site build and the accessibility sweep of every built page (`npm run a11y`, which needs a Chrome or Chromium; set `FORMSCRIPT_CHROME` to its path if it is not found). Run it, and the cross-runtime check against the Kotlin runtime (`npm run conformance:cross`), before you publish anything. CI runs the same steps, plus a Docker build of the site image.

The site embeds an analytics script only when `FORMSCRIPT_ANALYTICS_SCRIPT_URL` and `FORMSCRIPT_ANALYTICS_WEBSITE_ID` are both set at build time. When they are unset, analytics is simply off and nothing else changes.

