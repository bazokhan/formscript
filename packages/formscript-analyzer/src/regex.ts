/**
 * The regular-expression dialect of Spec-6.40: the syntax of RE2 — linear-time,
 * no backreferences, no lookaround — restricted to literals, `.`, character
 * classes, the ASCII Perl classes, `\p{…}`, anchors, alternation, groups and
 * the quantifiers with their lazy forms.
 */

const FORBIDDEN: readonly { readonly test: RegExp; readonly reason: string }[] = [
  { test: /\\[1-9]/, reason: 'backreferences are not in the RE2 dialect' },
  { test: /\(\?(?:=|\!|<=|<!)/, reason: 'lookaround is not in the RE2 dialect' },
];

export type PatternVerdict = { readonly ok: true } | { readonly ok: false; readonly reason: string };

export function checkPattern(pattern: string): PatternVerdict {
  for (const rule of FORBIDDEN) {
    if (rule.test.test(pattern)) return { ok: false, reason: rule.reason };
  }

  try {
    new RegExp(pattern);
  } catch (error) {
    return { ok: false, reason: messageOf(error) };
  }

  if (pattern.includes('\\u{')) {
    try {
      new RegExp(pattern, 'u');
    } catch (error) {
      return { ok: false, reason: messageOf(error) };
    }
  }

  return { ok: true };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
