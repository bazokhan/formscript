import { describe, expect, it } from 'vitest';
import { tokenize } from '@formscript/lexer';
import { parse } from '../src/index.js';
import type { Document } from '@formscript/ast';

function parseSource(source: string): { document: Document | null; codes: string[] } {
  const lexed = tokenize(source);
  if (lexed.diagnostics.length > 0) {
    return { document: null, codes: lexed.diagnostics.map((d) => d.code) };
  }
  const result = parse(lexed.tokens);
  return { document: result.document, codes: result.diagnostics.map((d) => d.code) };
}

function parseOk(source: string): Document {
  const { document, codes } = parseSource(source);
  expect(codes, `unexpected diagnostics: ${codes.join(', ')}`).toEqual([]);
  expect(document).not.toBeNull();
  return document as Document;
}

/** Structural equality ignoring source spans: spans differ between spellings. */
function stripSpans(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSpans);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (key === 'span') continue;
      out[key] = stripSpans(entry);
    }
    return out;
  }
  return value;
}

/** The form body, with the synthesised text block normalised to the front. */
function canonical(document: Document): unknown {
  return stripSpans(document.form.body.statements);
}

describe('shorthand forms (§4.17)', () => {
  it('expands a positional type to a type attribute (Spec-4.63)', () => {
    const short = parseOk('form a version = "1.1" { field x: string }');
    const long = parseOk('form a version = "1.1" { field x { type = string } }');
    expect(canonical(short)).toEqual(canonical(long));
  });

  it('expands boolean flags to true attributes (Spec-4.64)', () => {
    const short = parseOk('form a version = "1.1" { field x: string required hidden }');
    const long = parseOk(
      'form a version = "1.1" { field x { type = string, required = true, hidden = true } }',
    );
    expect(canonical(short)).toEqual(canonical(long));
  });

  it('expands an inline label to a text entry and a t() label (Spec-4.65)', () => {
    const short = parseOk('form a version = "1.1" { field name: string required "Full name" }');
    const long = parseOk(`form a version = "1.1" {
      text { "name": "Full name" }
      field name { type = string, required = true, label = t("name") }
    }`);
    expect(canonical(short)).toEqual(canonical(long));
  });

  it('derives inline-label keys from the data path (Spec-4.65)', () => {
    const short = parseOk(
      'form a version = "1.1" { group g "G" { field x: string "X" } }',
    );
    const long = parseOk(`form a version = "1.1" {
      text { "g": "G", "g.x": "X" }
      group g { label = t("g"), field x { type = string, label = t("g.x") } }
    }`);
    expect(canonical(short)).toEqual(canonical(long));
  });

  it('does not let a section or a page into the data path (Spec-4.65, Spec-7.14)', () => {
    const short = parseOk(
      'form a version = "1.1" { section s "S" { field x: string "X" } }',
    );
    const long = parseOk(`form a version = "1.1" {
      text { "s": "S", "x": "X" }
      section s { label = t("s"), field x { type = string, label = t("x") } }
    }`);
    expect(canonical(short)).toEqual(canonical(long));
  });

  it('expands compact enum options (Spec-4.66)', () => {
    const short = parseOk('form a version = "1.1" { choice c: enum(yes, "other" = "Other") }');
    const long = parseOk(
      'form a version = "1.1" { choice c { type = enum("yes" = "yes", "other" = "Other") } }',
    );
    expect(canonical(short)).toEqual(canonical(long));
  });

  it('expands the §18.4 worked pair to the same syntax (Spec-4.68)', () => {
    const short = parseOk(`form enketo_group_branch version = "1.1", title = "Test: Group Branching NEW" {
      group group {
        field nodeA: string "Enter 'yes' to reveal group"
      }
      group group_2 "Group with relevant binding" {
        when = group.nodeA == "yes"
        field nodeB: integer required "Enter '2' to reveal select1"
      }
      choice nodeC: enum("..." = "...", r, g, b) "Select 1 option" {
        when = group_2.nodeB == 2
      }
    }`);
    const long = parseOk(`form enketo_group_branch version = "1.1", title = "Test: Group Branching NEW" {
      text {
        "group.nodeA": "Enter 'yes' to reveal group"
        "group_2": "Group with relevant binding"
        "group_2.nodeB": "Enter '2' to reveal select1"
        "nodeC": "Select 1 option"
      }
      group group {
        field nodeA { type = string, label = t("group.nodeA") }
      }
      group group_2 {
        label = t("group_2")
        when = group.nodeA == "yes"
        field nodeB { type = integer, required = true, label = t("group_2.nodeB") }
      }
      choice nodeC {
        type = enum("..." = "...", "r" = "r", "g" = "g", "b" = "b")
        label = t("nodeC")
        when = group_2.nodeB == 2
      }
    }`);
    expect(canonical(short)).toEqual(canonical(long));
  });

  it('rejects a header type on a group (E-SYN-10)', () => {
    const { codes } = parseSource('form a version = "1.1" { group g: string }');
    expect(codes[0]).toBe('E-SYN-10');
  });

  it('rejects a second inline label (E-SYN-11)', () => {
    const { codes } = parseSource('form a version = "1.1" { field x: string "A" "B" }');
    expect(codes[0]).toBe('E-SYN-11');
  });

  it('rejects an unknown word after the header (E-SYN-01)', () => {
    const { codes } = parseSource('form a version = "1.1" { field x: string nosuchflag }');
    expect(codes[0]).toBe('E-SYN-01');
  });

  it('rejects a non-boolean property word after the header (E-SYN-01)', () => {
    const { codes } = parseSource('form a version = "1.1" { field x: string span }');
    expect(codes[0]).toBe('E-SYN-01');
  });

  it('parses consecutive header-only fields without separators (Spec-4.64)', () => {
    const short = parseOk('form a version = "1.1" { field x: string field y: integer "Y" }');
    const long = parseOk(`form a version = "1.1" {
      text { "y": "Y" }
      field x { type = string }
      field y { type = integer, label = t("y") }
    }`);
    expect(canonical(short)).toEqual(canonical(long));
  });

  it('rejects a header type repeated in the body (E-CONFLICT-07)', () => {
    const { codes } = parseSource('form a version = "1.1" { field x: string { type = string } }');
    expect(codes[0]).toBe('E-CONFLICT-07');
  });

  it('rejects a flag repeated in the body (E-CONFLICT-08)', () => {
    const { codes } = parseSource(
      'form a version = "1.1" { field x: string required { required = true } }',
    );
    expect(codes[0]).toBe('E-CONFLICT-08');
  });

  it('rejects an inline label with a body label (E-CONFLICT-08)', () => {
    const { codes } = parseSource('form a version = "1.1" { field x: string "A" { label = "B" } }');
    expect(codes[0]).toBe('E-CONFLICT-08');
  });

  it('parses a page with a string name and an inline label (Spec-4.8, Spec-4.65)', () => {
    const short = parseOk('form a version = "1.1" { page "p" "P" { field x: string } }');
    const long = parseOk(`form a version = "1.1" {
      text { "p": "P" }
      page "p" { label = t("p"), field x { type = string } }
    }`);
    expect(canonical(short)).toEqual(canonical(long));
  });
});
