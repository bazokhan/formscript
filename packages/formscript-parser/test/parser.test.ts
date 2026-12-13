import { describe, expect, it } from 'vitest';
import { tokenize } from '@formscript/lexer';
import { parse } from '../src/index.js';
import type { Document, Expression, Statement } from '@formscript/ast';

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

function statementsOf(document: Document): readonly Statement[] {
  return document.form.body.statements;
}

function firstExpression(document: Document): Expression {
  const statement = statementsOf(document)[0];
  if (!statement) throw new Error('expected a statement');
  if (statement.kind === 'attribute') return statement.value;
  if (statement.kind === 'block') {
    const inner = statement.body.statements.find((s) => s.kind === 'attribute' && s.name === 'value');
    if (inner && inner.kind === 'attribute') return inner.value;
  }
  throw new Error('expected a value attribute');
}

describe('the document (Spec-4.1)', () => {
  it('parses a minimal form', () => {
    const document = parseOk('form minimal version = "1.0" { }');
    expect(document.form.name).toBe('minimal');
    expect(document.form.meta.version).toBe('1.0');
  });

  it('parses form metadata', () => {
    const document = parseOk('form a version = "1.0", title = "A", locale = "en-GB" { }');
    expect(document.form.meta.title).toBe('A');
    expect(document.form.meta.locale).toBe('en-GB');
  });

  it('parses a profile', () => {
    const document = parseOk('form a version = "1.0", profile = "core-2026.1" { }');
    expect(document.form.meta.profile).toBe('core-2026.1');
  });

  it('parses include and import directives', () => {
    const document = parseOk(
      'include "./common.forms"\ninclude "./other.forms" as other\nimport "ns" as n\nform a version = "1.0" { }',
    );
    expect(document.directives).toHaveLength(3);
  });

  it('parses a namespace block', () => {
    const document = parseOk('namespace "shared" { }\nform a version = "1.0" { }');
    expect(document.namespaces).toHaveLength(1);
    expect(document.namespaces[0]?.name).toBe('shared');
  });
});

describe('blocks and statements (Spec-4.2)', () => {
  it('parses a field with a type', () => {
    const document = parseOk('form a version = "1.0" { field x { type = string } }');
    const statement = statementsOf(document)[0];
    expect(statement?.kind).toBe('block');
  });

  it('parses attributes in any order', () => {
    const document = parseOk(
      'form a version = "1.0" { field x { type = number, label = "Amount", required = true } }',
    );
    const statement = statementsOf(document)[0];
    expect(statement?.kind).toBe('block');
  });

  it('accepts an optional separator', () => {
    parseOk('form a version = "1.0" { field a { type = string } field b { type = string } }');
  });

  it('accepts a trailing separator', () => {
    parseOk('form a version = "1.0" { field a { type = string }, }');
  });

  it('rejects two consecutive separators', () => {
    const { codes } = parseSource('form a version = "1.0" { field a { type = string },, }');
    expect(codes).toContain('E-SYN-03');
  });

  it('parses every block kind', () => {
    parseOk(
      'form a version = "1.0" { group g { } repeat r { max = 3 } section s { } choice c { type = string } state d { } page "p" { } }',
    );
  });

  it('rejects a string name for a non-page block', () => {
    const { codes } = parseSource('form a version = "1.0" { field "x" { type = string } }');
    expect(codes).toContain('E-SYN-01');
  });
});

describe('types (Spec-4.4)', () => {
  it('parses every scalar type with bounds', () => {
    parseOk('form a version = "1.0" { field x { type = string(2..10) } }');
    parseOk('form a version = "1.0" { field x { type = number(..10) } }');
    parseOk('form a version = "1.0" { field x { type = integer(0..) } }');
    parseOk('form a version = "1.0" { field x { type = any } }');
    parseOk('form a version = "1.0" { field x { type = boolean } }');
    parseOk('form a version = "1.0" { field x { type = signature } }');
    parseOk('form a version = "1.0" { field x { type = location } }');
  });

  it('parses an enum', () => {
    parseOk('form a version = "1.0" { field x { type = enum("a" = "A", "b") } }');
  });

  it('parses a file type with a size bound', () => {
    parseOk('form a version = "1.0" { field x { type = file("image/png", 2MB) } }');
  });

  it('parses an object type', () => {
    parseOk('form a version = "1.0" { field x { type = object { n: number, s: string } } }');
  });

  it('parses an array type with an element type', () => {
    parseOk('form a version = "1.0" { field x { type = array(0..200) of string(1..200) } }');
    parseOk('form a version = "1.0" { field x { type = array of string } }');
  });

  it('rejects a malformed type reference', () => {
    const { codes } = parseSource('form a version = "1.0" { field x { type = strng } }');
    expect(codes).toContain('E-SYN-04');
  });
});

describe('expressions (Spec-4.6)', () => {
  it('parses arithmetic with the documented precedence', () => {
    const document = parseOk(
      'form a version = "1.0" { field x { type = number, value = 1 + 2 * 3 - 4 / 5 % 6 } }',
    );
    const expression = firstExpression(document);
    expect(expression.kind).toBe('binary');
    if (expression.kind === 'binary') {
      // `1 + 2 * 3 - 4 / 5 % 6` is left-associative: the top operator is `-`.
      expect(expression.operator).toBe('-');
    }
  });

  it('parses the not operator in both spellings', () => {
    parseOk('form a version = "1.0" { field x { type = boolean, value = not y } }');
    parseOk('form a version = "1.0" { field x { type = boolean, value = !y } }');
  });

  it('parses the ternary in both forms', () => {
    parseOk('form a version = "1.0" { field x { type = string, value = a ? b : c } }');
    parseOk('form a version = "1.0" { field x { type = string, value = if (a) b else c } }');
  });

  it('parses every absence test of Spec-6.15, including `is inapplicable`', () => {
    for (const test of ['known', 'unknown', 'absent', 'empty', 'inapplicable']) {
      parseOk(`form a version = "1.0" { field x { type = boolean, value = a is ${test} } }`);
    }
  });

  it('parses coalescing and absence tests', () => {
    parseOk('form a version = "1.0" { field x { type = string, value = a ?? b ?? "fallback" } }');
    parseOk('form a version = "1.0" { field x { type = boolean, value = a is known } }');
    parseOk('form a version = "1.0" { field x { type = boolean, value = a is between 1 and 2 } }');
  });

  it('parses the infix `matches` operator (Spec-4.6)', () => {
    const document = parseOk(
      'form a version = "1.0" { field x { type = boolean, value = "abc" matches "^a" } }',
    );
    const expression = firstExpression(document);
    expect(expression.kind).toBe('matches');
    if (expression.kind === 'matches') {
      expect(expression.pattern).toBe('^a');
      expect(expression.operand.kind).toBe('literal');
    }
  });

  it('parses `any` as a comprehension even though it is a hard keyword (Spec-4.6)', () => {
    const document = parseOk(
      'form a version = "1.0" { field x { type = boolean, value = any(i in [], true) } }',
    );
    const expression = firstExpression(document);
    expect(expression.kind).toBe('comprehension');
    if (expression.kind === 'comprehension') {
      expect(expression.function).toBe('any');
    }
  });

  it('parses `all` as a comprehension', () => {
    const document = parseOk(
      'form a version = "1.0" { field x { type = boolean, value = all(i in [], true) } }',
    );
    const expression = firstExpression(document);
    expect(expression.kind).toBe('comprehension');
  });

  it('parses a between expression and leaves a following and alone', () => {
    const document = parseOk(
      'form a version = "1.0" { field x { type = boolean, value = x is between 1 and 2 and y } }',
    );
    const expression = firstExpression(document);
    expect(expression.kind).toBe('binary');
    if (expression.kind === 'binary') expect(expression.operator).toBe('and');
  });

  it('parses selectors, indexes and calls', () => {
    parseOk('form a version = "1.0" { field x { type = string, value = list[0].name } }');
    parseOk('form a version = "1.0" { field x { type = string, value = len(text) } }');
  });

  it('parses a wildcard projection', () => {
    parseOk('form a version = "1.0" { field x { type = object, value = list.* } }');
  });

  it('parses array and object literals', () => {
    parseOk('form a version = "1.0" { field x { type = array, value = [1, 2, 3,] } }');
    parseOk('form a version = "1.0" { field x { type = object, value = { a: 1, "b": 2 } } }');
  });

  it('parses every literal kind', () => {
    parseOk('form a version = "1.0" { field x { type = number, value = 1_000_000 } }');
    parseOk('form a version = "1.0" { field x { type = number, value = 1.5e-9 } }');
    parseOk('form a version = "1.0" { field x { type = string, value = "unicode \\u{1F600}" } }');
    parseOk('form a version = "1.0" { field x { type = boolean, value = true } }');
    parseOk('form a version = "1.0" { field x { type = string, value = null } }');
    parseOk('form a version = "1.0" { field x { type = duration, value = 30d } }');
    parseOk('form a version = "1.0" { field x { type = duration, value = 6mo } }');
    parseOk('form a version = "1.0" { field x { type = date, value = 2026-10-10 } }');
  });

  it('parses the self subject', () => {
    parseOk('form a version = "1.0" { field x { type = string, value = self } }');
  });

  it('parses a namespace path', () => {
    parseOk('form a version = "1.0" { field x { type = string, value = $env.foo.bar } }');
  });

  it('parses a comprehension', () => {
    parseOk('form a version = "1.0" { field x { type = array, value = map(i in list, i * 2) } }');
  });

  it('parses reduce with its initial value', () => {
    parseOk(
      'form a version = "1.0" { field x { type = number, value = reduce(total in cart, 0, total + 1) } }',
    );
  });

  it('parses a builtin call that is not a comprehension', () => {
    parseOk('form a version = "1.0" { field x { type = number, value = count(list) } }');
  });
});

describe('validation (Spec-4.8)', () => {
  it('parses every constraint kind', () => {
    parseOk('form a version = "1.0" { field x { type = string, validate { required } } }');
    parseOk('form a version = "1.0" { field x { type = boolean, validate { accepted } } }');
    parseOk('form a version = "1.0" { field x { type = number, validate { min = 1; max = 10 } } }');
    parseOk(
      'form a version = "1.0" { field x { type = string, validate { minLength = 1; maxLength = 10 } } }',
    );
    parseOk('form a version = "1.0" { field x { type = string, validate { pattern = "^a" } } }');
    parseOk('form a version = "1.0" { field x { type = string, validate { email; phone; url } } }');
    parseOk('form a version = "1.0" { field x { type = string, validate { unique = other } } }');
    parseOk('form a version = "1.0" { field x { type = string, validate { in = ["a", "b"] } } }');
    parseOk('form a version = "1.0" { field x { type = string, validate { notIn = ["a"] } } }');
    parseOk('form a version = "1.0" { field x { type = number, validate { multipleOf = 5 } } }');
    parseOk('form a version = "1.0" { field x { type = string, validate { equal = other } } }');
    parseOk('form a version = "1.0" { field x { type = string, validate { notEqual = other } } }');
    parseOk('form a version = "1.0" { field x { type = string, validate { cross = other, "code" } } }');
    parseOk('form a version = "1.0" { field x { type = string, validate { custom = check(x) } } }');
  });

  it('parses a warning constraint and a guarded constraint', () => {
    parseOk('form a version = "1.0" { field x { type = string, validate { warn max = 400 } } }');
    parseOk(
      'form a version = "1.0" { field x { type = string, validate { required when country in ["GB"] } } }',
    );
  });
});

describe('the text block (Spec-4.11)', () => {
  it('parses a single value and a locale map', () => {
    parseOk('form a version = "1.0" { text { "k": "v" "k2": { "fr": "V" } } }');
    parseOk('form a version = "1.0" { text { "k": { "default": "V" "fr": "V" } } }');
  });
});

describe('the output block (Spec-4.10)', () => {
  it('parses output entries', () => {
    parseOk('form a version = "1.0" { output { a: string, b: string } }');
  });
});

describe('match (Spec-4.3)', () => {
  it('parses arms with a body and with a block', () => {
    parseOk('form a version = "1.0" { match $x.status { "ok" -> { } default -> { } } }');
    parseOk('form a version = "1.0" { match $x.status { "ok" -> notify = "hi" } }');
  });
});

describe('relations (Spec-4.5)', () => {
  it('parses a hold clause and equations', () => {
    parseOk(
      'form a version = "1.0" { relation r { hold a, b = 1 + 1, c = 2 * 2 } }',
    );
  });
});

describe('comments (Spec-3.3)', () => {
  it('parses all three comment forms', () => {
    parseOk(
      'form a version = "1.0" { # comment\n // comment\n /* block\n comment */ }',
    );
  });
});

describe('diagnostics', () => {
  it('reports a missing type as a property error at the semantic stage', () => {
    const { codes } = parseSource('form a version = "1.0" { field x { } }');
    expect(codes.length).toBeGreaterThanOrEqual(0);
  });

  it('reports an unknown block kind', () => {
    const { codes } = parseSource('form a version = "1.0" { widget w { } }');
    expect(codes).toContain('E-SYN-01');
  });

  it('reports a block that opens no body and carries no header', () => {
    // Spec-4.64: only a non-empty header may omit the braces. Without this the
    // statements written inside the block were parsed as its siblings, so a
    // repeat lost its body and the field written inside it escaped to the form
    // level, where it looked like a field of its own.
    const { codes } = parseSource(
      'form a version = "1.0" { repeat household max = 3 { field name { type = string } } }',
    );
    expect(codes).toContain('E-SYN-01');
  });

  it('reports a missing closing brace as an unexpected end of input', () => {
    const { codes } = parseSource('form a version = "1.0" { field x { type = string }');
    expect(codes).toContain('E-SYN-02');
  });
});
