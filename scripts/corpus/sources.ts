/**
 * The upstream form definitions the corpus is built from.
 *
 * Every entry is pinned: the URL is immutable (a commit-pinned raw URL or a
 * published FHIR release file) and the manifest records the SHA-256 of the
 * bytes that were actually read. The upstream files are NOT redistributed —
 * they live in the gitignored `corpus/cache/` and only the manifest, our
 * converted output and the report are committed.
 */

export type CorpusKind = 'questionnaire' | 'response';

export interface CorpusSource {
  /** Stable slug; also the cache file's stem and the converted file's stem. */
  readonly id: string;
  /** Human-readable name of the upstream artefact. */
  readonly name: string;
  /** Immutable upstream URL. */
  readonly url: string;
  readonly kind: CorpusKind;
  /** Where the artefact is published: a FHIR release or an implementation guide. */
  readonly release: string;
  /** Licence of the upstream artefact. */
  readonly licence: string;
}

export const FHIR_SOURCES: readonly CorpusSource[] = [
  {
    id: 'r4-questionnaire-example',
    name: 'General questionnaire example (FHIR R4, id 3141)',
    url: 'https://hl7.org/fhir/R4/questionnaire-example.json',
    kind: 'questionnaire',
    release: 'FHIR R4 (v4.0.1)',
    licence: 'HL7 FHIR licence (CC0 for the FHIR specification content)',
  },
  {
    id: 'r4-questionnaire-lifelines',
    name: 'Real-world lifelines questionnaire, taken from the patient (FHIR R4, id f201)',
    url: 'https://hl7.org/fhir/R4/questionnaire-example-f201-lifelines.json',
    kind: 'questionnaire',
    release: 'FHIR R4 (v4.0.1)',
    licence: 'HL7 FHIR licence (CC0 for the FHIR specification content)',
  },
  {
    id: 'r4-questionnaire-bluebook',
    name: 'Neonate record from New South Wales, Australia "My Personal Health Record" (FHIR R4, id bb)',
    url: 'https://hl7.org/fhir/R4/questionnaire-example-bluebook.json',
    kind: 'questionnaire',
    release: 'FHIR R4 (v4.0.1)',
    licence: 'HL7 FHIR licence (CC0 for the FHIR specification content)',
  },
  {
    id: 'r4-questionnaire-gcs',
    name: 'Glasgow Coma Score example form (FHIR R4, id gcs)',
    url: 'https://hl7.org/fhir/R4/questionnaire-example-gcs.json',
    kind: 'questionnaire',
    release: 'FHIR R4 (v4.0.1)',
    licence: 'HL7 FHIR licence (CC0 for the FHIR specification content)',
  },
  {
    id: 'r4-questionnaire-zika',
    name: 'Example instrument for assessing Zika virus exposure potential (FHIR R4)',
    url: 'https://hl7.org/fhir/R4/questionnaire-zika-virus-exposure-assessment.json',
    kind: 'questionnaire',
    release: 'FHIR R4 (v4.0.1)',
    licence: 'HL7 FHIR licence (CC0 for the FHIR specification content)',
  },
  {
    id: 'r4-questionnaire-ussg-fht',
    name: 'LOINC US Surgeon General family history, including value sets (FHIR R4)',
    url: 'https://hl7.org/fhir/R4/questionnaire-profile-example-ussg-fht.json',
    kind: 'questionnaire',
    release: 'FHIR R4 (v4.0.1)',
    licence: 'HL7 FHIR licence (CC0 for the FHIR specification content)',
  },
  {
    id: 'r4-questionnaire-phq9',
    name: 'Questions involved in the PHQ-9 health questionnaire (FHIR R4)',
    url: 'https://hl7.org/fhir/R4/questionnaire-cqf-example.json',
    kind: 'questionnaire',
    release: 'FHIR R4 (v4.0.1)',
    licence: 'HL7 FHIR licence (CC0 for the FHIR specification content)',
  },
  {
    id: 'r5-questionnaire-practitioner-info',
    name: 'Practitioner information questionnaire (FHIR R5)',
    url: 'https://hl7.org/fhir/R5/questionnaire-example-practitioner-info.json',
    kind: 'questionnaire',
    release: 'FHIR R5 (v5.0.0)',
    licence: 'HL7 FHIR licence (CC0 for the FHIR specification content)',
  },
  {
    id: 'r5-questionnaire-child-rel-demo',
    name: 'Child relationship demonstration questionnaire (FHIR R5)',
    url: 'https://hl7.org/fhir/R5/questionnaire-child-rel-demo.json',
    kind: 'questionnaire',
    release: 'FHIR R5 (v5.0.0)',
    licence: 'HL7 FHIR licence (CC0 for the FHIR specification content)',
  },
  {
    id: 'sdc-questionnaire-cardiology',
    name: 'Cardiology form (SDC implementation guide)',
    url: 'https://raw.githubusercontent.com/HL7/sdc/9812d03f3f21def0e2115d368030be53d7186c67/input/resources/Questionnaire-CardiologyForm.json',
    kind: 'questionnaire',
    release: 'HL7 SDC implementation guide',
    licence: 'HL7 SDC IG licence (CC0)',
  },
  {
    id: 'sdc-questionnaire-rxterms',
    name: 'RxTerms questionnaire (SDC implementation guide)',
    url: 'https://raw.githubusercontent.com/HL7/sdc/11f050cb801b6602ab9acb8c5bce72e56a256849/input/resources/Questionnaire-rxterms.json',
    kind: 'questionnaire',
    release: 'HL7 SDC implementation guide',
    licence: 'HL7 SDC IG licence (CC0)',
  },
  {
    id: 'sdc-response-cardiology-maria-santos',
    name: 'Cardiology answers: Maria Santos (SDC implementation guide)',
    url: 'https://raw.githubusercontent.com/HL7/sdc/9812d03f3f21def0e2115d368030be53d7186c67/input/resources/QuestionnaireResponse-Cardiology-MariaSantos.json',
    kind: 'response',
    release: 'HL7 SDC implementation guide',
    licence: 'HL7 SDC IG licence (CC0)',
  },
];

/** The corpus file the fetch step writes into the gitignored cache. */
export function cacheFile(source: CorpusSource): string {
  return `${source.id}.json`;
}
