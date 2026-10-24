import { describe, expect, it } from 'vitest';

import { parseXPath, renderXPath, xpathTypeOf, type PathResolver, type XPathType } from '../xpath.js';

interface Node {
  readonly path: readonly string[];
  readonly type: XPathType;
  readonly multiValued: boolean;
}

function resolverFor(nodes: readonly Node[]): PathResolver {
  const byPath = new Map(nodes.map((node) => [node.path.join('.'), node]));
  return {
    referenceFor: (path) => (byPath.has(path.join('.')) ? path.join('.') : null),
    multiValuedAt: (path) => byPath.get(path.join('.'))?.multiValued ?? false,
    typeAt: (path) => byPath.get(path.join('.'))?.type ?? 'unknown',
    parentOf: (path) => (path.length === 0 ? null : path.slice(0, -1)),
    rootName: 'data',
  };
}

const NODES: readonly Node[] = [
  { path: ['age'], type: 'integer', multiValued: false },
  { path: ['name'], type: 'string', multiValued: false },
  { path: ['tags'], type: 'string', multiValued: true },
  { path: ['child', 'age'], type: 'integer', multiValued: false },
  { path: ['child', 'name'], type: 'string', multiValued: false },
];

function render(source: string, base: readonly string[] = []): string | null {
  return renderXPath(source, base, resolverFor(NODES)).expression;
}

describe('the XPath parser', () => {
  it('reads a path, a number and a string', () => {
    expect(() => parseXPath('/data/age')).not.toThrow();
    expect(() => parseXPath('42')).not.toThrow();
    expect(() => parseXPath("'text'")).not.toThrow();
  });

  it('reads a function call with arguments', () => {
    expect(() => parseXPath('count(/data/age)')).not.toThrow();
  });

  it('refuses an expression it cannot read', () => {
    expect(() => parseXPath('/data/age =')).toThrow();
  });
});

describe('the XPath translator', () => {
  it('writes the context node as self', () => {
    expect(render('.', ['age'])).toBe('age');
  });

  it('turns an equality into a comparison', () => {
    expect(render("/data/name = 'x'")).toBe('name == "x"');
  });

  it('drops the instance root from an absolute path', () => {
    expect(render('/data/child/age')).toBe('child.age');
  });

  it('resolves a relative path against the node it is written against', () => {
    expect(render('../name', ['child', 'age'])).toBe('child.name');
  });

  it('writes a comparison of a number against a quoted number as a number', () => {
    expect(render(". > '14'", ['age'])).toBe('age > 14');
  });

  it('writes a function FormScript has under another name', () => {
    expect(render('string-length(/data/name) > 3')).toBe('len(name) > 3');
    expect(render('boolean(/data/name)')).toBe('toBoolean(name)');
  });

  it('writes a selected over one value as a comparison', () => {
    expect(render("selected(/data/name, 'x')")).toBe('name == "x"');
  });

  it('writes a selected over many values as a membership test', () => {
    expect(render("selected(/data/tags, 'x')")).toBe('any(answer in tags, answer == "x")');
  });

  it('writes a comparison over many values as a membership test', () => {
    expect(render("/data/tags = 'x'")).toBe('any(answer in tags, answer == "x")');
  });

  it('writes a conjunction of two comparisons', () => {
    expect(render("/data/age = 1 and /data/name = 'x'")).toBe('age == 1 and name == "x"');
  });

  it('converts a string beside a number the way XPath does', () => {
    expect(render('/data/name > 0')).toBe('orDefault(toNumber(name), 0) > 0');
  });

  it('refuses a function FormScript has no counterpart for', () => {
    const result = renderXPath('last()', [], resolverFor(NODES));
    expect(result.expression).toBeNull();
    expect(result.reason).toContain('last');
    expect(result.unsupportedFunction).toBe('last');
  });

  it('writes the position of the current element', () => {
    expect(render('position()')).toBe('position()');
    expect(render('position(..)')).toBe('position()');
    expect(renderXPath('position(..)', [], resolverFor(NODES)).type).toBe('integer');
  });

  it('writes a regular expression as a match', () => {
    expect(render("regex(/data/name, '^[a-z]+$')")).toBe('matches(name, "^[a-z]+$")');
  });

  it('writes an integer conversion as a truncation', () => {
    const result = renderXPath('int(/data/age)', [], resolverFor(NODES));
    expect(result.expression).toBe('floor(toNumber(age))');
    expect(result.notes).toHaveLength(1);
    expect(result.notes[0]?.code).toBe('XFORM-INT-TRUNCATION');
  });

  it('counts the values a node holds', () => {
    expect(render('count-selected(/data/tags)')).toBe('count(tags)');
    expect(render("count-selected(/data/tags, 'x')")).toBe('count(filter(answer in tags, answer == "x"))');
  });

  it('refuses to count the values of a node that holds one', () => {
    const result = renderXPath('count-selected(/data/name)', [], resolverFor(NODES));
    expect(result.expression).toBeNull();
  });

  it('refuses a predicate', () => {
    const result = renderXPath('/data/age[1]', [], resolverFor(NODES));
    expect(result.expression).toBeNull();
  });

  it('reports a node it cannot name', () => {
    const result = renderXPath('/data/missing = 1', [], resolverFor(NODES));
    expect(result.expression).toBeNull();
    expect(result.unresolved).toHaveLength(1);
  });

  it('knows what kind of value an expression produces', () => {
    expect(renderXPath('/data/age = 1', [], resolverFor(NODES)).type).toBe('boolean');
    expect(renderXPath('/data/age', [], resolverFor(NODES)).type).toBe('integer');
    expect(renderXPath("'text'", [], resolverFor(NODES)).type).toBe('string');
  });
});

describe('the type of a FormScript type name', () => {
  it('names the kinds an expression can produce', () => {
    expect(xpathTypeOf('integer')).toBe('integer');
    expect(xpathTypeOf('number')).toBe('number');
    expect(xpathTypeOf('string')).toBe('string');
    expect(xpathTypeOf('boolean')).toBe('boolean');
    expect(xpathTypeOf('date')).toBe('date');
    expect(xpathTypeOf('datetime')).toBe('datetime');
    expect(xpathTypeOf('enum("a" = "A")')).toBe('string');
    expect(xpathTypeOf('array(0..10) of string')).toBe('unknown');
    expect(xpathTypeOf(undefined)).toBe('unknown');
  });
});
