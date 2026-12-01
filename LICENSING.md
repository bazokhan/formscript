# Licensing

This is a plain explanation of how the licences in this repository fit together. It is not legal advice.

## What is under which licence

| Part | Licence |
|---|---|
| FormScript code, specification, documentation, site, examples, tests (everything written for this project) | AGPL-3.0-only. Copyright (C) 2026 Mohamed Elbaz. Full text in `LICENSE`. |
| `corpus/forms/**` (219 converted forms) | Each file keeps the licence of the upstream form it was converted from: Apache-2.0, BSD-2-Clause, BSD-3-Clause, MIT or CC0-1.0. The licence, copyright holder and evidence are in the file header and in `corpus/manifest/*-sources.json`. Full texts and holders are in `THIRD_PARTY_NOTICES.md`. |
| `fixtures/corpus.json`, `fixtures/corpus-forms.json`, `fixtures/spec-oracle.json`, `corpus/reports/**` | Generated from the converted forms. They carry the same upstream licences for the form content they embed; the code and expected values around it are AGPL-3.0-only. |

The upstream originals are not stored here. Only FormScript conversions are, and each says it was modified.

## Can this content be bundled with an AGPL-3.0 project?

Yes for every licence present. The check, licence by licence:

- **CC0-1.0** (HL7, WHO SMART, HL7 implementation guides): public-domain dedication. No conditions. Compatible with AGPL-3.0 (listed as GPL-compatible by the FSF).
- **MIT** (hl7au): permissive. Keep the copyright line and licence text. Compatible.
- **BSD-2-Clause** (pyxform) and **BSD-3-Clause** (Dimagi Vellum): permissive. Keep the copyright, the conditions and the disclaimer. BSD-3 forbids using the Dimagi name to endorse this project; it is not used that way. Compatible.
- **Apache-2.0** (enketo, cqframework, medplum): compatible with GPLv3 and AGPLv3 (one direction: Apache-2.0 content may go into an AGPL-3.0 work, not the other way round). Apache-2.0 asks for the licence text, notices kept, and a statement that files were changed. All three are done: the text and the Medplum NOTICE are in `THIRD_PARTY_NOTICES.md`, and each converted file says it was modified.
- **MPL-2.0** (OpenMRS): no MPL-2.0 file is in this repository. The two OpenMRS documents were rejected as not XForms and nothing of them was kept. If an MPL-2.0 form is added later: MPL-2.0 can be combined with AGPL-3.0 (section 3.3 treats AGPL-3.0 as a Secondary License unless the file says otherwise), the file stays under MPL-2.0, its source must stay available, and the file header must keep the MPL notice.

Mixing these means the whole repository, taken together, is distributed under terms that satisfy all of them. The AGPL applies to the project code. It does not relicense the third-party forms, and the AGPL does not take away anything the upstream licences give. Nobody is asked to do more than any one licence asks.

AGPL section 13: if you run a modified version of this software as a network service, you must offer its users the corresponding source.

## What was removed

13 converted forms (and their 14 source entries) were left out because their licence could not be verified at the origin, or the publisher reserves rights. The list and reasons are in `corpus/manifest/excluded-sources.json`.

## How the licences were checked

For each upstream repository and pinned commit, the LICENSE file at that commit was read. Where the repository has none (most HL7 implementation guides), the licence statement in the guide's own files at that commit was used (`sushi-config.yaml`, the ImplementationGuide resource, or `license.md`). HL7 FHIR core examples follow the FHIR licence page, https://hl7.org/fhir/R4/license.html. The exact file and commit are in `licenceEvidence` for every source.

A repository-level licence is taken to cover the files in the repository, unless a file says otherwise. If a publisher tells you a form is not theirs to license, open an issue and it will be removed.

## Compatibility references

- Apache Software Foundation, Apache License v2.0 and GPL compatibility: https://www.apache.org/licenses/GPL-compatibility
- FSF licence list (CC0, Expat/MIT, modified BSD, FreeBSD): https://www.gnu.org/licenses/license-list.html
- Mozilla, MPL 2.0 with GPL-family licences: https://www.mozilla.org/en-US/MPL/2.0/combining-mpl-and-gpl/
