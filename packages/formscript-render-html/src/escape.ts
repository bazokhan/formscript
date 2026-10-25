/** Escapes text so that it can be placed in HTML text or in an attribute value. */
export function escapeHtml(text: string): string {
  let out = '';
  for (const character of text) {
    switch (character) {
      case '&':
        out += '&amp;';
        break;
      case '<':
        out += '&lt;';
        break;
      case '>':
        out += '&gt;';
        break;
      case '"':
        out += '&quot;';
        break;
      case "'":
        out += '&#39;';
        break;
      default:
        out += character;
    }
  }
  return out;
}

/** Builds an attribute list; an attribute of no value is written on its own. */
export function attributes(pairs: readonly (readonly [string, string | undefined | null])[]): string {
  let out = '';
  for (const [name, value] of pairs) {
    if (value === undefined || value === null || value === '') continue;
    out += ` ${name}="${escapeHtml(value)}"`;
  }
  return out;
}

/** Joins the parts of a markup fragment. */
export function join(parts: readonly string[]): string {
  return parts.filter((part) => part.length > 0).join('');
}
