/**
 * The XForms reader.
 *
 * It turns an XML document into the parts of an XForm the converter needs: the
 * primary data instance, the binds that attach behaviour to instance nodes,
 * the body controls that give those nodes a shape, and the translations that
 * give them words.
 *
 * Paths are the thing this module exists to get right. An XForm addresses its
 * data with XPath, so a control says `ref="/data/household/member"` or
 * `ref="member"`, and the converter has to know which instance node each of
 * those means before it can write a FormScript reference.
 */

import {
  attr,
  attrExact,
  childNamed,
  childrenNamed,
  elements,
  textOf,
  type XmlElement,
} from './xml.js';

export class XFormsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'XFormsError';
  }
}

/* ------------------------------------------------------------------ *
 * The instance
 * ------------------------------------------------------------------ */

export interface InstanceNode {
  readonly name: string;
  /** The path below the instance root element, e.g. `['household', 'member']`. */
  readonly path: readonly string[];
  readonly parent: InstanceNode | null;
  readonly children: readonly InstanceNode[];
  /** True when the parent holds more than one child with this name. */
  readonly multiValued: boolean;
}

export interface Instance {
  /** The name of the instance root element, e.g. `data`. */
  readonly rootName: string;
  readonly children: readonly InstanceNode[];
  readonly byPath: ReadonlyMap<string, InstanceNode>;
}

/* ------------------------------------------------------------------ *
 * Binds
 * ------------------------------------------------------------------ */

export interface XBind {
  /** The nodeset as written. */
  readonly nodeset: string;
  /** The instance path it addresses, when it addresses the primary instance. */
  readonly path: readonly string[] | null;
  readonly type: string | undefined;
  readonly required: string | undefined;
  readonly constraint: string | undefined;
  readonly relevant: string | undefined;
  readonly readonly: string | undefined;
  readonly calculate: string | undefined;
  readonly default: string | undefined;
  readonly label: string | undefined;
  readonly hint: string | undefined;
  /** True when the nodeset names a secondary instance rather than the data. */
  readonly secondary: boolean;
}

/* ------------------------------------------------------------------ *
 * Controls
 * ------------------------------------------------------------------ */

export type XControlKind =
  | 'input'
  | 'select1'
  | 'select'
  | 'textarea'
  | 'trigger'
  | 'upload'
  | 'output'
  | 'group'
  | 'repeat';

export interface XItem {
  readonly label: string;
  readonly value: string;
}

/** The `<itemset>` of a select: where its options come from. */
export interface XItemset {
  /** The node-set as written. */
  readonly nodeset: string;
  /** The items the node-set names, when it could be resolved. */
  readonly items: readonly XItem[];
  /** Why the node-set could not be resolved, when it could not. */
  readonly unresolved: string | null;
}

export interface XControl {
  readonly kind: XControlKind;
  readonly element: XmlElement;
  /** The ref as written. */
  readonly ref: string;
  /** The instance path the control addresses, when it addresses the primary instance. */
  readonly path: readonly string[] | null;
  readonly label: string | null;
  readonly hint: string | null;
  readonly items: readonly XItem[];
  /** The `<itemset>` of a select whose options come from elsewhere. */
  readonly itemset: XItemset | null;
  readonly children: readonly XControl[];
}

/* ------------------------------------------------------------------ *
 * The document
 * ------------------------------------------------------------------ */

export interface XForms {
  readonly title: string;
  readonly instance: Instance;
  readonly binds: readonly XBind[];
  readonly controls: readonly XControl[];
  /** The itext entries: id → language → text. */
  readonly texts: ReadonlyMap<string, ReadonlyMap<string, string>>;
  readonly languages: readonly string[];
  readonly secondaryInstances: readonly string[];
  readonly hasModel: boolean;
  readonly hasBody: boolean;
}

const CONTROL_KINDS: ReadonlySet<string> = new Set([
  'input',
  'select1',
  'select',
  'textarea',
  'trigger',
  'upload',
  'output',
  'group',
  'repeat',
]);

/**
 * The instance path a nodeset or ref names.
 *
 * An absolute nodeset starts at the instance root element, which is not a data
 * node in its own right, so the first segment is dropped. A relative ref is
 * resolved against the path of the node that holds it.
 */
export function resolveNodeset(
  nodeset: string,
  base: readonly string[],
  rootName: string,
): readonly string[] | null {
  const trimmed = nodeset.trim();
  if (trimmed.length === 0) return null;

  if (trimmed.startsWith('/')) {
    const segments = trimmed.slice(1).split('/').filter((s) => s.length > 0);
    if (segments.length === 0) return null;
    if (segments[0] !== rootName) return null;
    return segments.slice(1);
  }

  let path = [...base];
  for (const segment of trimmed.split('/')) {
    if (segment.length === 0) continue;
    if (segment === '.') continue;
    if (segment === '..') {
      if (path.length === 0) return null;
      path = path.slice(0, -1);
      continue;
    }
    path = [...path, segment];
  }
  return path;
}

/** Whether a nodeset names a secondary instance rather than the primary data. */
export function isSecondaryNodeset(nodeset: string): boolean {
  return /^instance\s*\(/i.test(nodeset.trim()) || nodeset.trim().startsWith('instance(');
}

function readInstance(model: XmlElement): Instance {
  const instances = childrenNamed(model, 'instance');
  const primary = instances.find((instance) => !attr(instance, 'id')) ?? instances[0];

  if (primary === undefined) {
    throw new XFormsError('the model declares no instance');
  }

  const root = elements(primary)[0];
  if (root === undefined) {
    throw new XFormsError('the primary instance is empty');
  }

  const byPath = new Map<string, InstanceNode>();

  const build = (element: XmlElement, parent: InstanceNode | null, path: readonly string[]): InstanceNode => {
    const siblings = parent === null ? [] : parent.children.filter((c) => c.name === element.local);
    const node: InstanceNode = {
      name: element.local,
      path,
      parent,
      children: [],
      multiValued: siblings.length > 1,
    };
    const children = elements(element).map((child) =>
      build(child, node, [...path, child.local]),
    );
    byPath.set(path.join('.'), node);
    for (const child of children) byPath.set(child.path.join('.'), child);
    return { ...node, children };
  };

  const children = elements(root).map((child) => build(child, null, [child.local]));

  return { rootName: root.local, children, byPath };
}

function readTexts(model: XmlElement): {
  texts: Map<string, Map<string, string>>;
  languages: string[];
} {
  const texts = new Map<string, Map<string, string>>();
  const languages: string[] = [];

  for (const itext of childrenNamed(model, 'itext')) {
    for (const translation of childrenNamed(itext, 'translation')) {
      const lang = attr(translation, 'lang') ?? 'default';
      if (!languages.includes(lang)) languages.push(lang);
      for (const text of childrenNamed(translation, 'text')) {
        const id = attr(text, 'id');
        if (id === undefined) continue;
        const values = childrenNamed(text, 'value');
        const plain = values.find((value) => attr(value, 'form') === undefined);
        const chosen = plain ?? values[0];
        if (chosen === undefined) continue;
        const entry = texts.get(id) ?? new Map<string, string>();
        if (!entry.has(lang)) entry.set(lang, textOf(chosen));
        texts.set(id, entry);
      }
    }
  }

  return { texts, languages };
}

/** The text of an itext id in the best language available. */
export function textFor(
  texts: ReadonlyMap<string, ReadonlyMap<string, string>>,
  id: string,
  preferred: readonly string[],
): string | null {
  const entry = texts.get(id);
  if (entry === undefined) return null;
  for (const lang of preferred) {
    const value = entry.get(lang);
    if (value !== undefined && value.length > 0) return value;
  }
  for (const value of entry.values()) {
    if (value.length > 0) return value;
  }
  return null;
}

/** The itext id a `jr:itext('...')` or `id('...')` reference names. */
export function itextRef(value: string): string | null {
  const match = /(?:jr:itext|itext|id)\s*\(\s*'([^']+)'\s*\)/.exec(value);
  return match === null ? null : (match[1] as string);
}

function readLabel(
  element: XmlElement,
  texts: ReadonlyMap<string, ReadonlyMap<string, string>>,
  languages: readonly string[],
): string | null {
  const label = childNamed(element, 'label');
  if (label === undefined) return null;

  const ref = attr(label, 'ref');
  if (ref !== undefined) {
    const id = itextRef(ref);
    if (id !== null) return textFor(texts, id, languages);
    return null;
  }

  const inline = textOf(label);
  return inline.length > 0 ? inline : null;
}

function readHint(
  element: XmlElement,
  texts: ReadonlyMap<string, ReadonlyMap<string, string>>,
  languages: readonly string[],
): string | null {
  const hint = childNamed(element, 'hint');
  if (hint === undefined) return null;
  const ref = attr(hint, 'ref');
  if (ref !== undefined) {
    const id = itextRef(ref);
    if (id !== null) return textFor(texts, id, languages);
    return null;
  }
  const inline = textOf(hint);
  return inline.length > 0 ? inline : null;
}

function readItems(element: XmlElement): readonly XItem[] {
  const items: XItem[] = [];
  for (const item of childrenNamed(element, 'item')) {
    const label = childNamed(item, 'label');
    const value = childNamed(item, 'value');
    items.push({
      label: label === undefined ? '' : textOf(label),
      value: value === undefined ? '' : textOf(value),
    });
  }
  return items;
}

/**
 * The `<itemset>` of a select.
 *
 * An itemset is a child element, not an attribute: it names the node-set the
 * options come from, and the `value` and `label` children say which part of
 * each item is the value and which is the label.
 */
function readItemset(
  element: XmlElement,
  roots: ReadonlyMap<string, XmlElement>,
  texts: ReadonlyMap<string, ReadonlyMap<string, string>>,
  languages: readonly string[],
): XItemset | null {
  const child = childNamed(element, 'itemset');
  if (child === undefined) return null;

  const nodeset = attr(child, 'nodeset') ?? attr(child, 'node-set') ?? '';
  if (nodeset.length === 0) return null;

  const value = childNamed(child, 'value');
  const label = childNamed(child, 'label');
  const valueRef = value === undefined ? null : (attr(value, 'ref') ?? null);
  const labelRef = label === undefined ? null : (attr(label, 'ref') ?? null);

  const resolved = resolveItemset(nodeset, roots, texts, languages, valueRef, labelRef);
  return { nodeset, items: resolved.items, unresolved: resolved.unresolved };
}

/** The items a static itemset names, and why it could not be resolved when it could not. */
function resolveItemset(
  nodeset: string,
  roots: ReadonlyMap<string, XmlElement>,
  texts: ReadonlyMap<string, ReadonlyMap<string, string>>,
  languages: readonly string[],
  valueRef: string | null,
  labelRef: string | null,
): { readonly items: readonly XItem[]; readonly unresolved: string | null } {
  const match = /^instance\s*\(\s*['"]([^'"]+)['"]\s*\)\s*(.*)$/.exec(nodeset.trim());
  if (match === null) {
    return { items: [], unresolved: 'the node-set does not name a secondary instance' };
  }
  const id = match[1] ?? '';
  const rest = (match[2] ?? '').trim();

  if (rest.includes('[')) {
    return { items: [], unresolved: 'the node-set filters its items' };
  }
  if (/[a-zA-Z_][\w.-]*\s*\(/.test(rest)) {
    return { items: [], unresolved: 'the node-set computes its items' };
  }

  const root = roots.get(id);
  if (root === undefined) {
    return { items: [], unresolved: `the secondary instance '${id}' is not in the document` };
  }

  const segments = rest.split('/').filter((segment) => segment.length > 0);
  if (segments.length === 0) {
    return { items: [], unresolved: 'the node-set names the instance itself' };
  }

  // The last segment names the items themselves; the ones before it name the
  // node that holds them.
  const itemName = segments[segments.length - 1] as string;
  let element = root;
  for (const segment of segments.slice(0, -1)) {
    if (element.local !== segment) {
      const next = elements(element).find((child) => child.local === segment);
      if (next === undefined) {
        return { items: [], unresolved: `the node-set names '${segment}', which the instance does not hold` };
      }
      element = next;
    }
  }

  const items: XItem[] = [];
  for (const item of elements(element).filter((child) => child.local === itemName)) {
    items.push({
      value: itemText(item, valueRef, texts, languages),
      label: itemText(item, labelRef, texts, languages),
    });
  }
  if (items.length === 0) {
    return { items: [], unresolved: `the node-set names no '${itemName}'` };
  }
  return { items, unresolved: null };
}

/** The text an item holds under a reference, relative to the item. */
function itemText(
  item: XmlElement,
  ref: string | null,
  texts: ReadonlyMap<string, ReadonlyMap<string, string>>,
  languages: readonly string[],
): string {
  if (ref === null) return textOf(item);

  const itext = /^jr:itext\(\s*['"]?([^'")]+)['"]?\s*\)$/.exec(ref);
  if (itext !== null) {
    const named = itext[1] ?? '';
    const quoted = ref.includes("'") || ref.includes('"');
    const holder = quoted ? undefined : elements(item).find((child) => child.local === named);
    const id = holder === undefined ? named : textOf(holder);
    return textFor(texts, id, languages) ?? '';
  }

  const child = elements(item).find((candidate) => candidate.local === ref);
  return child === undefined ? '' : textOf(child);
}

function readControls(
  body: XmlElement,
  base: readonly string[],
  rootName: string,
  texts: ReadonlyMap<string, ReadonlyMap<string, string>>,
  languages: readonly string[],
  roots: ReadonlyMap<string, XmlElement>,
): readonly XControl[] {
  const controls: XControl[] = [];

  for (const element of elements(body)) {
    const kind = element.local;
    if (!CONTROL_KINDS.has(kind)) continue;

    const ref = attr(element, 'ref') ?? attr(element, 'nodeset') ?? '';
    const path = ref.length > 0 ? resolveNodeset(ref, base, rootName) : null;

    const groupBase = path ?? base;

    controls.push({
      kind: kind as XControlKind,
      element,
      ref,
      path,
      label: readLabel(element, texts, languages),
      hint: readHint(element, texts, languages),
      items: readItems(element),
      itemset: readItemset(element, roots, texts, languages),
      children: readControls(element, groupBase, rootName, texts, languages, roots),
    });
  }

  return controls;
}

/**
 * Read an XForm.
 *
 * A document that has neither a model nor a body is not an XForm, and saying so
 * is more useful than converting half of it.
 */
export function readXForms(root: XmlElement): XForms {
  const model = findDescendant(root, 'model');
  const body = findDescendant(root, 'body');

  if (model === undefined || body === undefined) {
    throw new XFormsError(
      `the document has ${model === undefined ? 'no model' : 'no body'}; it is not an XForm`,
    );
  }

  const instance = readInstance(model);
  const { texts, languages } = readTexts(model);

  const binds: XBind[] = [];
  for (const element of childrenNamed(model, 'bind')) {
    const nodeset = attr(element, 'nodeset') ?? '';
    binds.push({
      nodeset,
      path: isSecondaryNodeset(nodeset) ? null : resolveNodeset(nodeset, [], instance.rootName),
      type: attr(element, 'type'),
      required: attr(element, 'required'),
      constraint: attr(element, 'constraint'),
      relevant: attr(element, 'relevant'),
      readonly: attr(element, 'readonly'),
      calculate: attr(element, 'calculate'),
      default: attr(element, 'default'),
      label: attr(element, 'label'),
      hint: attr(element, 'hint'),
      secondary: isSecondaryNodeset(nodeset),
    });
  }

  const secondaryInstances = childrenNamed(model, 'instance')
    .map((instance) => attr(instance, 'id'))
    .filter((id): id is string => id !== undefined);

  const roots = new Map<string, XmlElement>();
  for (const secondary of childrenNamed(model, 'instance')) {
    const id = attr(secondary, 'id');
    if (id === undefined) continue;
    const root = elements(secondary)[0];
    if (root === undefined) continue;
    roots.set(id, root);
  }

  const title = findDescendant(root, 'title');
  const preferred = languages.length > 0 ? [languages[0] as string] : [];

  return {
    title: title === undefined ? '' : textOf(title),
    instance,
    binds,
    controls: readControls(body, [], instance.rootName, texts, preferred, roots),
    texts,
    languages,
    secondaryInstances,
    hasModel: true,
    hasBody: true,
  };
}

/** The first descendant with this local name, in document order. */
export function findDescendant(root: XmlElement, local: string): XmlElement | undefined {
  for (const child of elements(root)) {
    if (child.local === local) return child;
    const found = findDescendant(child, local);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** Every descendant with this local name, in document order. */
export function findDescendants(root: XmlElement, local: string): readonly XmlElement[] {
  const found: XmlElement[] = [];
  for (const child of elements(root)) {
    if (child.local === local) found.push(child);
    found.push(...findDescendants(child, local));
  }
  return found;
}

/** The namespace-prefixed attribute of an element, if it carries one. */
export function prefixedAttr(element: XmlElement, prefix: string): string | undefined {
  return attrExact(element, `${prefix}:constraintMsg`);
}
