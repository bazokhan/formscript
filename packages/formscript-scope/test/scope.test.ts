import { describe, expect, it } from 'vitest';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import type { Document } from '@formscript/ast';
import { buildScopes, resolveReference, scopeChain } from '../src/index.js';

function parseOk(source: string): Document {
  const lexed = tokenize(source);
  expect(lexed.diagnostics.map((entry) => entry.code)).toEqual([]);
  const result = parse(lexed.tokens);
  expect(result.diagnostics.map((entry) => entry.code)).toEqual([]);
  if (result.document === null) throw new Error('expected a document');
  return result.document;
}

describe('buildScopes', () => {
  it('collects every declaration with its path', () => {
    const { declarations } = buildScopes(
      parseOk('form a version = "1.0" { field x { type = string } group g { field y { type = number } } }'),
    );
    expect(declarations.map((entry) => entry.path.join('.'))).toEqual(['x', 'g', 'g.y']);
  });

  it('records the declared type of a field', () => {
    const { declarations } = buildScopes(
      parseOk('form a version = "1.0" { field x { type = number(1..10) } }'),
    );
    expect(declarations[0]?.type?.name).toBe('number');
    expect(declarations[0]?.type?.bound?.min).toBe(1);
    expect(declarations[0]?.type?.bound?.max).toBe(10);
  });

  it('records the max of a repeat', () => {
    const { declarations } = buildScopes(
      parseOk('form a version = "1.0" { repeat r { max = 3 } }'),
    );
    expect(declarations[0]?.max).toBe(3);
  });

  it('gives a field inside a section its own path (Spec-7.14)', () => {
    const { declarations } = buildScopes(
      parseOk('form a version = "1.0" { section address { field postcode { type = string } } }'),
    );
    expect(declarations.map((entry) => entry.path.join('.'))).toEqual(['postcode']);
  });

  it('gives a field inside a page its own path (Spec-7.14)', () => {
    const { declarations } = buildScopes(
      parseOk('form a version = "1.0" { page "loan" { field term { type = integer } } }'),
    );
    expect(declarations.map((entry) => entry.path.join('.'))).toEqual(['term']);
  });

  it('keeps a group\'s own data level (Spec-7.14)', () => {
    const { declarations } = buildScopes(
      parseOk('form a version = "1.0" { section s { group g { field y { type = number } } } }'),
    );
    expect(declarations.map((entry) => entry.path.join('.'))).toEqual(['g', 'g.y']);
  });

  it('reports a duplicate declaration in the same scope', () => {
    const { duplicates } = buildScopes(
      parseOk('form a version = "1.0" { field x { type = string } field x { type = string } }'),
    );
    expect(duplicates.map((entry) => entry.name)).toEqual(['x']);
  });

  it('does not report a declaration that shadows an outer one', () => {
    const { duplicates } = buildScopes(
      parseOk('form a version = "1.0" { field x { type = string } group g { field x { type = string } } }'),
    );
    expect(duplicates).toEqual([]);
  });

  it('reports a duplicate inside a nested scope', () => {
    const { duplicates } = buildScopes(
      parseOk('form a version = "1.0" { group g { field x { type = string } field x { type = string } } }'),
    );
    expect(duplicates.map((entry) => entry.path.join('.'))).toEqual(['g.x']);
  });
});

describe('a state declaration (Spec-7.1, Spec-8.5, Spec-8.7)', () => {
  it('declares the state in the root scope without a data level', () => {
    const { declarations, root } = buildScopes(
      parseOk('form a version = "1.0" { field x { type = string } state draft { page = "applicant" } }'),
    );
    expect(declarations.map((entry) => entry.path.join('.'))).toEqual(['x', 'draft', 'draft.page']);
    expect(root.declarations.get('draft')?.kind).toBe('state');
  });

  it('declares the members of a state in its own scope', () => {
    const { root } = buildScopes(
      parseOk('form a version = "1.0" { state draft { page = "applicant" } }'),
    );
    const state = root.declarations.get('draft');
    expect(state?.scope.declarations.get('page')?.kind).toBe('state-member');
  });

  it('reports a state that shadows a field name and keeps the field', () => {
    const { duplicates, root } = buildScopes(
      parseOk('form a version = "1.0" { field name { type = string } state name { page = "applicant" } }'),
    );
    expect(duplicates.map((entry) => entry.name)).toEqual(['name']);
    expect(root.declarations.get('name')?.kind).toBe('field');
  });

  it('declares a nested state in the root scope (Spec-8.7)', () => {
    const { root } = buildScopes(
      parseOk('form a version = "1.0" { group g { state draft { page = "applicant" } } }'),
    );
    expect(root.declarations.get('draft')?.kind).toBe('state');
  });

  it('resolves the members of a state in the root scope, not the enclosing one (Spec-8.7)', () => {
    const { root } = buildScopes(
      parseOk('form a version = "1.0" { group g { field x { type = string } state draft { page = "applicant" } } }'),
    );
    const members = root.declarations.get('draft')?.scope ?? root;
    expect(resolveReference(members, ['x'])).toBeNull();
    expect(resolveReference(members, ['g', 'x'])?.name).toBe('x');
  });

  it('reports two states of the same name as a duplicate (Spec-8.7)', () => {
    const { duplicates } = buildScopes(
      parseOk(
        'form a version = "1.0" { group g { state draft { page = "one" } } group h { state draft { page = "two" } } }',
      ),
    );
    expect(duplicates.map((entry) => entry.name)).toEqual(['draft']);
  });
});

describe('resolveReference', () => {
  it('finds a declaration in the same scope', () => {
    const { root } = buildScopes(
      parseOk('form a version = "1.0" { field x { type = string } }'),
    );
    expect(resolveReference(root, ['x'])?.name).toBe('x');
  });

  it('finds a declaration in an outer scope', () => {
    const { root } = buildScopes(
      parseOk('form a version = "1.0" { field x { type = string } group g { field y { type = number } } }'),
    );
    const group = root.declarations.get('g');
    expect(group).toBeDefined();
    const inner = resolveReference(group?.scope ?? root, ['x']);
    expect(inner?.name).toBe('x');
  });

  it('finds a nested declaration by path', () => {
    const { root } = buildScopes(
      parseOk('form a version = "1.0" { group g { field y { type = number } } }'),
    );
    expect(resolveReference(root, ['g', 'y'])?.name).toBe('y');
  });

  it('returns null for an unknown name', () => {
    const { root } = buildScopes(
      parseOk('form a version = "1.0" { field x { type = string } }'),
    );
    expect(resolveReference(root, ['nope'])).toBeNull();
  });
});

describe('scopeChain', () => {
  it('walks from a scope to the root', () => {
    const { root } = buildScopes(
      parseOk('form a version = "1.0" { group g { field y { type = number } } }'),
    );
    const group = root.declarations.get('g');
    const chain = scopeChain(group?.scope ?? root);
    expect(chain.length).toBeGreaterThanOrEqual(2);
    expect(chain[chain.length - 1]).toBe(root);
  });
});
