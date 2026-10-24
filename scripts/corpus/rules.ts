/**
 * The rules the corpus converter applies that do not need the source document.
 *
 * They are separated so they can be tested directly: the identifier rules are
 * the ones that decide whether a converted document is even legal FormScript,
 * and the regular-expression rule decides whether a source constraint can be
 * carried over at all.
 */

const HARD_KEYWORDS = new Set([
  'and', 'any', 'as', 'between', 'else', 'false', 'if', 'in', 'inapplicable',
  'is', 'match', 'not', 'null', 'of', 'or', 'self', 'this', 'true', 'warn',
]);

/**
 * A FormScript identifier from an arbitrary FHIR linkId.
 *
 * Spec-3.4: an identifier is a letter followed by letters, digits and
 * underscores. Spec-3.5: it must not begin with two underscores. Spec-20.3: a
 * hard keyword may not name a declaration.
 */
export function toIdentifier(raw: string): string {
  let name = raw.replace(/[^A-Za-z0-9_]/g, '_');
  if (name.length === 0) name = 'f';
  if (!/^[A-Za-z_]/.test(name)) name = `f_${name}`;
  if (name.startsWith('__')) name = `f${name}`;
  if (HARD_KEYWORDS.has(name)) name = `${name}_`;
  return name;
}

/**
 * Whether a regular expression survives the move from FHIR to FormScript.
 *
 * FormScript's `pattern` constraint and its `matches` builtin share one
 * engine, and that engine is RE2 (Spec-6.40): linear time, no backreferences,
 * no lookaround. FHIR's regular expressions are ECMA-flavoured, so some of
 * them cannot be expressed at all.
 */
export function isRe2Compatible(pattern: string): boolean {
  if (/\(\?(=|!|<=|<!)/.test(pattern)) return false;
  if (/\\[1-9]/.test(pattern)) return false;
  if (/\\x[0-9a-fA-F]{2}/.test(pattern)) return false;
  if (/\\c[A-Za-z]/.test(pattern)) return false;
  if (/\(\?P</.test(pattern)) return false;
  return true;
}
