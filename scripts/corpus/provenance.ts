/**
 * The provenance block every converted form carries.
 *
 * A converted form is a derivative of an upstream form. The licences it was
 * published under (Apache-2.0, BSD, MIT, CC0) ask for the licence and the
 * copyright holder to travel with the copy, and for a modified copy to say it
 * was modified. This block does that, in the file itself, so a form copied out
 * of the repository keeps its attribution.
 *
 * The full licence texts are in `THIRD_PARTY_NOTICES.md`; the per-source
 * record is in `corpus/manifest/*-sources.json`.
 */

export interface Provenance {
  readonly licence: string;
  readonly copyright: string;
  readonly licenceEvidence: string;
}

export function provenanceLines(source: Provenance): string[] {
  return [
    `// licence: ${source.licence}`,
    `// copyright: ${source.copyright}`,
    `// licence-evidence: ${source.licenceEvidence}`,
    '// modified: converted from the upstream form to FormScript; see THIRD_PARTY_NOTICES.md',
  ];
}

/** Puts the provenance block after the `converted-from` line of a converted form. */
export function withProvenance(output: string, source: Provenance): string {
  const lines = output.split('\n');
  const at = lines.findIndex((line) => line.startsWith('// converted-from:'));
  if (at < 0) throw new Error('a converted form has no converted-from line');
  lines.splice(at + 1, 0, ...provenanceLines(source));
  return lines.join('\n');
}
