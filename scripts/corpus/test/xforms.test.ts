import { describe, expect, it } from 'vitest';

import { parseXml } from '../xml.js';
import { readXForms, resolveNodeset, XFormsError, type XForms } from '../xforms.js';
import { Converter } from '../xforms-converter.js';

const FORM = `<h:html xmlns:h="http://www.w3.org/1999/xhtml">
  <h:head>
    <h:title>Test form</h:title>
    <model>
      <instance>
        <data id="test">
          <name/>
          <age/>
          <status/>
          <total/>
          <notes/>
        </data>
      </instance>
      <bind nodeset="/data/name" type="string" required="true()"/>
      <bind nodeset="/data/age" type="int" constraint=". &gt; 0 and . &lt; 120"/>
      <bind nodeset="/data/status" type="string"/>
      <bind nodeset="/data/total" calculate="/data/age * 2" type="int"/>
    </model>
  </h:head>
  <h:body>
    <input ref="/data/name"><label>Name</label></input>
    <input ref="/data/age"><label>Age</label></input>
    <select1 ref="/data/status">
      <label>Status</label>
      <item><label>Open</label><value>open</value></item>
      <item><label>Closed</label><value>closed</value></item>
    </select1>
    <input ref="/data/total"><label>Total</label></input>
  </h:body>
</h:html>`;

function read(source: string = FORM): XForms {
  return readXForms(parseXml(source));
}

function convert(source: string = FORM): { output: string; gaps: readonly { code: string }[] } {
  const form = read(source);
  const converter = new Converter(form);
  converter.setNames('test_form', 'https://example.com/test.xml');
  converter.loadInstanceTexts(parseXml(source));
  return converter.convert();
}

describe('the XForms reader', () => {
  it('reads the title', () => {
    expect(read().title).toBe('Test form');
  });

  it('reads the instance and its root', () => {
    const form = read();
    expect(form.instance.rootName).toBe('data');
    expect(form.instance.children.map((child) => child.name)).toEqual([
      'name',
      'age',
      'status',
      'total',
      'notes',
    ]);
  });

  it('reads the binds with their attributes', () => {
    const form = read();
    expect(form.binds).toHaveLength(4);
    const age = form.binds.find((bind) => bind.path?.join('.') === 'age');
    expect(age?.type).toBe('int');
    expect(age?.constraint).toBe('. > 0 and . < 120');
    expect(age?.required).toBeUndefined();
  });

  it('reads the controls in document order', () => {
    const form = read();
    expect(form.controls.map((control) => control.kind)).toEqual([
      'input',
      'input',
      'select1',
      'input',
    ]);
  });

  it('reads the options of a choice', () => {
    const form = read();
    const status = form.controls.find((control) => control.path?.join('.') === 'status');
    expect(status?.items).toEqual([
      { label: 'Open', value: 'open' },
      { label: 'Closed', value: 'closed' },
    ]);
  });

  it('reads the labels', () => {
    const form = read();
    expect(form.controls[0]?.label).toBe('Name');
  });

  it('refuses a document that is not an XForm', () => {
    expect(() => read('<form><obs/></form>')).toThrow(XFormsError);
  });
});

describe('resolving a nodeset', () => {
  it('drops the instance root from an absolute nodeset', () => {
    expect(resolveNodeset('/data/a/b', [], 'data')).toEqual(['a', 'b']);
  });

  it('resolves a relative nodeset against the node it is written against', () => {
    expect(resolveNodeset('../c', ['a', 'b'], 'data')).toEqual(['a', 'c']);
  });

  it('refuses an absolute nodeset that names another root', () => {
    expect(resolveNodeset('/other/a', [], 'data')).toBeNull();
  });
});

describe('the XForms converter', () => {
  it('writes a form with a name and a title', () => {
    expect(convert().output).toContain('form test_form version = "1.0", title = "Test form" {');
  });

  it('writes a field for each question', () => {
    const output = convert().output;
    expect(output).toContain('field name {');
    expect(output).toContain('field age_ {');
  });

  it('writes the type the source declared', () => {
    const output = convert().output;
    expect(output).toContain('type = integer');
    expect(output).toContain('type = string');
  });

  it('writes a choice for a single selection', () => {
    const output = convert().output;
    expect(output).toContain('choice status {');
    expect(output).toContain('type = enum("open" = "Open", "closed" = "Closed")');
  });

  it('carries a required question over', () => {
    expect(convert().output).toContain('required = true');
  });

  it('carries a constraint over, with the node itself as the subject', () => {
    const output = convert().output;
    expect(output).toContain('custom = self > 0 and self < 120');
  });

  it('carries a calculation over, and lets the calculation decide the type', () => {
    const output = convert().output;
    expect(output).toContain('value = age_ * 2');
    expect(output).toContain('type = integer');
  });

  it('puts the labels in the text block', () => {
    const output = convert().output;
    expect(output).toContain('"name": "Name"');
    expect(output).toContain('label = t("name")');
  });

  it('lists the outputs', () => {
    expect(convert().output).toContain('name: string');
  });

  it('records no gap for a form it can carry over whole', () => {
    expect(convert().gaps).toHaveLength(0);
  });

  it('records a gap for a behaviour it cannot say', () => {
    const source = FORM.replace(
      '<bind nodeset="/data/age" type="int" constraint=". &gt; 0 and . &lt; 120"/>',
      '<bind nodeset="/data/age" type="int" constraint="position(..) = 1"/>',
    );
    const gaps = convert(source).gaps;
    expect(gaps.map((gap) => gap.code)).toContain('XFORM-XPATH-UNSUPPORTED');
  });

  it('records a gap for a node the form does not have', () => {
    const source = FORM.replace(
      '<bind nodeset="/data/name" type="string" required="true()"/>',
      '<bind nodeset="/data/name" type="string" required="true()" relevant="/data/missing = 1"/>',
    );
    const gaps = convert(source).gaps;
    expect(gaps.map((gap) => gap.code)).toContain('XFORM-XPATH-UNRESOLVED');
  });
});
