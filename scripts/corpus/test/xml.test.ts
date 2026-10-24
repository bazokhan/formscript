import { describe, expect, it } from 'vitest';

import { attr, childNamed, childrenNamed, decodeEntities, parseXml, textOf, XmlError } from '../xml.js';

describe('the XML reader', () => {
  it('reads an element with attributes and text', () => {
    const root = parseXml('<greeting name="world">hello</greeting>');
    expect(root.local).toBe('greeting');
    expect(attr(root, 'name')).toBe('world');
    expect(textOf(root)).toBe('hello');
  });

  it('reads a self-closing element', () => {
    const root = parseXml('<data><field/></data>');
    expect(childrenNamed(root, 'field')).toHaveLength(1);
    expect(textOf(childNamed(root, 'field') as never)).toBe('');
  });

  it('reads a prefixed name and finds an attribute by its local name', () => {
    const root = parseXml('<h:html xmlns:h="http://www.w3.org/1999/xhtml"><h:body/></h:html>');
    expect(root.name).toBe('h:html');
    expect(root.local).toBe('html');
    expect(childNamed(root, 'body')).toBeDefined();
  });

  it('reads a CDATA section', () => {
    const root = parseXml('<label><![CDATA[a < b]]></label>');
    expect(textOf(root)).toBe('a < b');
  });

  it('reads a comment and a processing instruction', () => {
    const root = parseXml('<?xml version="1.0"?><!-- a note --><data/>');
    expect(root.local).toBe('data');
  });

  it('decodes the entities XML defines', () => {
    const root = parseXml('<t>&lt;&gt;&amp;&quot;&apos;&#65;&#x42;</t>');
    expect(textOf(root)).toBe(`<>&"'AB`);
    expect(decodeEntities('a & b', 0)).toBe('a & b');
  });

  it('refuses an entity it does not know', () => {
    expect(() => parseXml('<t>&nope;</t>')).toThrow(XmlError);
  });

  it('refuses a document type declaration rather than reading it', () => {
    expect(() => parseXml('<!DOCTYPE x [<!ENTITY e "x">]><x/>')).toThrow(XmlError);
  });

  it('refuses a document with no root element', () => {
    expect(() => parseXml('<!-- only a comment -->')).toThrow(XmlError);
  });

  it('refuses a document with two root elements', () => {
    expect(() => parseXml('<a/><b/>')).toThrow(XmlError);
  });

  it('refuses an element closed by another name', () => {
    expect(() => parseXml('<a></b>')).toThrow(XmlError);
  });

  it('refuses an attribute that appears twice', () => {
    expect(() => parseXml('<a x="1" x="2"/>')).toThrow(XmlError);
  });

  it('refuses an unquoted attribute value', () => {
    expect(() => parseXml('<a x=1/>')).toThrow(XmlError);
  });

  it('keeps the order of mixed content', () => {
    const root = parseXml('<p>one<b/>two</p>');
    const kinds = root.children.map((child) => ('local' in child ? child.local : 'text'));
    expect(kinds).toEqual(['text', 'b', 'text']);
  });
});
