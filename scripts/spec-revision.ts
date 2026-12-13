/**
 * The revision the specification is at, read from its own revision history.
 *
 * One function rather than one per script: a fixture that states its revision and
 * a manifest that states another for the same thing is two answers to one
 * question, and the second is the one a reader trusts.
 */
export function specRevision(spec: string): number {
  const start = spec.indexOf('## Revision history');
  if (start < 0) throw new Error('the specification has no revision history');
  const match = /^### r(\d+)\b/m.exec(spec.slice(start));
  if (match === null) throw new Error('the revision history names no revision');
  return Number.parseInt(match[1] as string, 10);
}
