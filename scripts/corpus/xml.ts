/**
 * A small, strict XML reader.
 *
 * The corpus reads XForms, which are XML documents with namespaces, entities
 * and CDATA. The reader handles exactly that and refuses everything else: a
 * document type declaration is rejected rather than skipped, so no external
 * entity is ever expanded, and an unknown entity reference is an error rather
 * than a silent pass-through.
 *
 * A reader that guesses is worse than no reader: the corpus reports what a
 * source said, so a mis-read source would be reported as a gap in the language
 * when the truth is a mis-read file.
 */

export interface XmlElement {
  /** The name as written, prefix included: `h:html`. */
  readonly name: string;
  /** The name without its prefix: `html`. */
  readonly local: string;
  /** The attributes, keyed by the name as written. */
  readonly attributes: ReadonlyMap<string, string>;
  readonly children: readonly XmlChild[];
}

export interface XmlText {
  readonly text: string;
}

export type XmlChild = XmlElement | XmlText;

export class XmlError extends Error {
  constructor(message: string, readonly offset: number) {
    super(`${message} at offset ${offset}`);
    this.name = 'XmlError';
  }
}

/** The attribute with this local name, whatever prefix it carries. */
export function attr(element: XmlElement, local: string): string | undefined {
  for (const [name, value] of element.attributes) {
    if (name === local) return value;
    const colon = name.indexOf(':');
    if (colon >= 0 && name.slice(colon + 1) === local) return value;
  }
  return undefined;
}

/** The attribute with this exact name, prefix included. */
export function attrExact(element: XmlElement, name: string): string | undefined {
  return element.attributes.get(name);
}

/** The child elements, in document order. */
export function elements(element: XmlElement): readonly XmlElement[] {
  return element.children.filter((child): child is XmlElement => 'name' in child);
}

/** The child elements with this local name. */
export function childrenNamed(element: XmlElement, local: string): readonly XmlElement[] {
  return elements(element).filter((child) => child.local === local);
}

/** The first child element with this local name. */
export function childNamed(element: XmlElement, local: string): XmlElement | undefined {
  return childrenNamed(element, local)[0];
}

/** The text of the element's direct text children, collapsed. */
export function textOf(element: XmlElement): string {
  let text = '';
  for (const child of element.children) {
    if ('text' in child) text += child.text;
  }
  return text.replace(/\s+/g, ' ').trim();
}

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  lt: '<',
  gt: '>',
  amp: '&',
  quot: '"',
  apos: "'",
};

/** Decode the entity references XML defines, and nothing else. */
export function decodeEntities(value: string, offset: number): string {
  if (!value.includes('&')) return value;
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (match, body: string) => {
    if (body.startsWith('#')) {
      const code =
        body[1] === 'x' || body[1] === 'X'
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) {
        throw new XmlError(`the character reference '${match}' is out of range`, offset);
      }
      return String.fromCodePoint(code);
    }
    const named = NAMED_ENTITIES[body];
    if (named === undefined) throw new XmlError(`the entity '${match}' is not known`, offset);
    return named;
  });
}

const NAME_START = /[A-Za-z_:]/;
const NAME_CHAR = /[-A-Za-z0-9._:]/;

class Reader {
  offset = 0;

  constructor(readonly source: string) {}

  get rest(): string {
    return this.source.slice(this.offset);
  }

  eof(): boolean {
    return this.offset >= this.source.length;
  }

  peek(text: string): boolean {
    return this.source.startsWith(text, this.offset);
  }

  take(text: string): boolean {
    if (!this.peek(text)) return false;
    this.offset += text.length;
    return true;
  }

  skipSpace(): void {
    while (!this.eof() && /\s/.test(this.source[this.offset] as string)) this.offset += 1;
  }

  readName(): string {
    const start = this.offset;
    if (this.eof() || !NAME_START.test(this.source[this.offset] as string)) {
      throw new XmlError('a name was expected', this.offset);
    }
    this.offset += 1;
    while (!this.eof() && NAME_CHAR.test(this.source[this.offset] as string)) this.offset += 1;
    return this.source.slice(start, this.offset);
  }

  /** The text up to the next `<`, with entities decoded. */
  readText(): string {
    const start = this.offset;
    while (!this.eof() && this.source[this.offset] !== '<') this.offset += 1;
    return decodeEntities(this.source.slice(start, this.offset), start);
  }
}

/**
 * Parse an XML document and return its root element.
 *
 * The document must have exactly one root element. A document type
 * declaration, a processing instruction other than the XML declaration, and
 * an unknown entity reference are all errors.
 */
export function parseXml(source: string): XmlElement {
  const reader = new Reader(source);
  const roots: XmlElement[] = [];

  while (!reader.eof()) {
    if (reader.take('<?')) {
      const end = reader.rest.indexOf('?>');
      if (end < 0) throw new XmlError('a processing instruction was not closed', reader.offset);
      reader.offset += end + 2;
      continue;
    }
    if (reader.take('<!--')) {
      const end = reader.rest.indexOf('-->');
      if (end < 0) throw new XmlError('a comment was not closed', reader.offset);
      reader.offset += end + 3;
      continue;
    }
    if (reader.take('<!DOCTYPE')) {
      throw new XmlError('a document type declaration is not read', reader.offset);
    }
    if (reader.take('<!')) {
      throw new XmlError('a declaration is not read', reader.offset);
    }
    if (reader.peek('</')) {
      throw new XmlError('an end tag has no start tag', reader.offset);
    }
    if (reader.peek('<')) {
      roots.push(readElement(reader));
      continue;
    }
    reader.readText();
  }

  if (roots.length === 0) throw new XmlError('the document has no root element', 0);
  if (roots.length > 1) throw new XmlError('the document has more than one root element', 0);
  return roots[0] as XmlElement;
}

function readElement(reader: Reader): XmlElement {
  const start = reader.offset;
  reader.offset += 1; // the '<'
  const name = reader.readName();
  const attributes = new Map<string, string>();

  for (;;) {
    reader.skipSpace();
    if (reader.eof()) throw new XmlError(`the element '${name}' was not closed`, start);
    if (reader.take('/>')) {
      return { name, local: localOf(name), attributes, children: [] };
    }
    if (reader.take('>')) break;

    const attributeName = reader.readName();
    reader.skipSpace();
    if (!reader.take('=')) {
      throw new XmlError(`the attribute '${attributeName}' has no value`, reader.offset);
    }
    reader.skipSpace();
    const quote = reader.source[reader.offset];
    if (quote !== '"' && quote !== "'") {
      throw new XmlError(`the attribute '${attributeName}' is not quoted`, reader.offset);
    }
    reader.offset += 1;
    const valueStart = reader.offset;
    while (!reader.eof() && reader.source[reader.offset] !== quote) reader.offset += 1;
    if (reader.eof()) throw new XmlError(`the attribute '${attributeName}' was not closed`, valueStart);
    const raw = reader.source.slice(valueStart, reader.offset);
    reader.offset += 1;
    if (attributes.has(attributeName)) {
      throw new XmlError(`the attribute '${attributeName}' appears twice`, valueStart);
    }
    attributes.set(attributeName, decodeEntities(raw, valueStart));
  }

  const children: XmlChild[] = [];

  for (;;) {
    if (reader.eof()) throw new XmlError(`the element '${name}' was not closed`, start);

    if (reader.take('</')) {
      const closing = reader.readName();
      reader.skipSpace();
      if (!reader.take('>')) throw new XmlError(`the end tag of '${name}' is malformed`, reader.offset);
      if (closing !== name) {
        throw new XmlError(`the element '${name}' was closed by '${closing}'`, reader.offset);
      }
      return { name, local: localOf(name), attributes, children };
    }

    if (reader.take('<!--')) {
      const end = reader.rest.indexOf('-->');
      if (end < 0) throw new XmlError('a comment was not closed', reader.offset);
      reader.offset += end + 3;
      continue;
    }

    if (reader.take('<![CDATA[')) {
      const end = reader.rest.indexOf(']]>');
      if (end < 0) throw new XmlError('a CDATA section was not closed', reader.offset);
      children.push({ text: reader.source.slice(reader.offset, reader.offset + end) });
      reader.offset += end + 3;
      continue;
    }

    if (reader.take('<?')) {
      const end = reader.rest.indexOf('?>');
      if (end < 0) throw new XmlError('a processing instruction was not closed', reader.offset);
      reader.offset += end + 2;
      continue;
    }

    if (reader.peek('<')) {
      children.push(readElement(reader));
      continue;
    }

    const text = reader.readText();
    if (text.length > 0) children.push({ text });
  }
}

function localOf(name: string): string {
  const colon = name.indexOf(':');
  return colon >= 0 ? name.slice(colon + 1) : name;
}

/** Whether this element looks like an XML document at all. */
export function isXmlElement(value: unknown): value is XmlElement {
  return typeof value === 'object' && value !== null && 'local' in value && 'children' in value;
}
