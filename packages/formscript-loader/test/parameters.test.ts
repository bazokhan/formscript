import { describe, expect, it } from 'vitest';

import { analyze } from '@formscript/analyzer';
import { Engine } from '@formscript/engine';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';

import { resolveIncludes, type SourceResolver } from '../src/index.js';

/** A canonical path, resolved the way a file system would resolve it. */
function canonical(from: string, target: string): string {
  const base = from.slice(0, from.lastIndexOf('/'));
  const parts = `${base}/${target}`.split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      out.pop();
      continue;
    }
    out.push(part);
  }
  return `/${out.join('/')}`;
}

function resolverOf(files: Readonly<Record<string, string>>): SourceResolver {
  return {
    resolve: canonical,
    read: (path) => files[path],
  };
}

function parseSource(source: string, file: string) {
  const lexed = tokenize(source, { file });
  expect(lexed.diagnostics).toHaveLength(0);
  const parsed = parse(lexed.tokens, { file });
  expect(parsed.diagnostics).toHaveLength(0);
  expect(parsed.document).not.toBeNull();
  return parsed.document!;
}

function load(main: string, files: Readonly<Record<string, string>>, path = '/forms/main.forms') {
  const document = parseSource(main, path);
  return resolveIncludes(document, { path, resolver: resolverOf(files) });
}

const MODULE = `form address version = "1.0" {
  param street_default = "Main Street"

  field street {
    type    = string
    default = street_default
  }
}`;

describe('a parameter', () => {
  it('takes the value the including form supplies', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./address.forms" with { street_default = "High Street" }
         output { street: string }
       }`,
      { '/forms/address.forms': MODULE },
    );

    expect(result.diagnostics).toHaveLength(0);
    const output = new Engine(result.document).submit().output;
    expect(output).toEqual({ street: 'High Street' });
  });

  it('keeps the value it declares when the including form supplies none', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./address.forms"
         output { street: string }
       }`,
      { '/forms/address.forms': MODULE },
    );

    expect(result.diagnostics).toHaveLength(0);
    const output = new Engine(result.document).submit().output;
    expect(output).toEqual({ street: 'Main Street' });
  });

  it('gives one module two values when it is included twice', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./address.forms" as applicant with { street_default = "Applicant Street" }
         include "./address.forms" as employer with { street_default = "Employer Street" }
         output { applicant.street: string, employer.street: string }
       }`,
      { '/forms/address.forms': MODULE },
    );

    expect(result.diagnostics).toHaveLength(0);
    const output = new Engine(result.document).submit().output;
    expect(output).toEqual({
      'applicant.street': 'Applicant Street',
      'employer.street': 'Employer Street',
    });
  });

  it('may be given the value of a parameter of the including document', () => {
    const result = load(
      `form loan version = "1.0" {
         param street_default = "Main Street"
         include "./address.forms" with { street_default = street_default }
         output { street: string }
       }`,
      { '/forms/address.forms': MODULE },
    );

    expect(result.diagnostics).toHaveLength(0);
    const output = new Engine(result.document).submit().output;
    expect(output).toEqual({ street: 'Main Street' });
  });

  it('leaves no trace in the merged form', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./address.forms" with { street_default = "High Street" }
         output { street: string }
       }`,
      { '/forms/address.forms': MODULE },
    );

    expect(result.diagnostics).toHaveLength(0);
    expect(JSON.stringify(result.document)).not.toContain('street_default');
    expect(analyze(result.document).errors).toHaveLength(0);
  });

  it('rejects a name the module does not declare', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./address.forms" with { street_label = "High Street" }
       }`,
      { '/forms/address.forms': MODULE },
    );

    expect(result.diagnostics.map((entry) => entry.code)).toEqual(['E-REF-05']);
  });

  it('rejects a parameter that has no value at all', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./address.forms"
       }`,
      {
        '/forms/address.forms': `form address version = "1.0" {
          param street_default
          field street { type = string }
        }`,
      },
    );

    expect(result.diagnostics.map((entry) => entry.code)).toEqual(['E-REF-06']);
  });

  it('rejects a value that is not a literal', () => {
    const result = load(
      `form loan version = "1.0" {
         field street { type = string }
         include "./address.forms" with { street_default = street }
       }`,
      { '/forms/address.forms': MODULE },
    );

    expect(result.diagnostics.map((entry) => entry.code)).toEqual(['E-REF-08']);
  });

  it('rejects a parameter whose name is also a declaration', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./address.forms"
       }`,
      {
        '/forms/address.forms': `form address version = "1.0" {
          param street = "Main Street"
          field street { type = string }
        }`,
      },
    );

    expect(result.diagnostics.map((entry) => entry.code)).toEqual(['E-REF-07']);
  });

  it('rejects a parameter declared inside a block', () => {
    const lexed = tokenize(
      `form loan version = "1.0" {
         group g {
           param street_default = "Main Street"
         }
       }`,
      { file: '/forms/main.forms' },
    );
    const parsed = parse(lexed.tokens, { file: '/forms/main.forms' });
    expect(parsed.diagnostics.map((entry) => entry.code)).toEqual(['E-SYN-09']);
  });

  it('is not a declaration of the form that was never composed', () => {
    const document = parseSource(
      `form loan version = "1.0" {
         param street_default = "Main Street"
         field street { type = string }
       }`,
      '/forms/main.forms',
    );
    expect(analyze(document).errors.map((entry) => entry.code)).toEqual(['E-REF-09']);
  });
});
