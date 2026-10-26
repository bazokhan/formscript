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

/** A resolver over documents held in memory. */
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

describe('the loader', () => {
  it('merges an included document into the form that names it', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./address.forms"
         field amount { type = number }
         output { street: string, city: string, amount: number }
       }`,
      {
        '/forms/address.forms': `form address version = "1.0" {
          field street { type = string }
          field city { type = string }
        }`,
      },
    );

    expect(result.diagnostics).toHaveLength(0);
    const output = new Engine(result.document).submit().output;
    expect(Object.keys(output ?? {})).toEqual(['street', 'city', 'amount']);
  });

  it('merges an aliased include into a group, so the paths are alias.name', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./address.forms" as addr
         field amount { type = number }
         output { addr.street: string, addr.city: string, amount: number }
       }`,
      {
        '/forms/address.forms': `form address version = "1.0" {
          field street { type = string }
          field city { type = string }
        }`,
      },
    );

    expect(result.diagnostics).toHaveLength(0);
    const output = new Engine(result.document).submit().output;
    expect(Object.keys(output ?? {})).toEqual(['addr.street', 'addr.city', 'amount']);
  });

  it('lets a module read its own fields, under the alias', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./address.forms" as addr
         output { addr.city: string, addr.upper: string }
       }`,
      {
        '/forms/address.forms': `form address version = "1.0" {
          field city { type = string }
          field upper { type = string, value = city }
        }`,
      },
    );

    expect(result.diagnostics).toHaveLength(0);
    expect(analyze(result.document).errors).toHaveLength(0);
    const output = new Engine(result.document).submit().output;
    expect(Object.keys(output ?? {})).toEqual(['addr.city', 'addr.upper']);
  });

  it('merges an include that names another document', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./loan.forms"
         output { addr.city: string }
       }`,
      {
        '/forms/loan.forms': `form loan version = "1.0" {
           include "./address.forms" as addr
         }`,
        '/forms/address.forms': `form address version = "1.0" {
          field city { type = string }
        }`,
      },
    );

    expect(result.diagnostics).toHaveLength(0);
    expect(result.files).toEqual(['/forms/main.forms', '/forms/loan.forms', '/forms/address.forms']);
    const output = new Engine(result.document).submit().output;
    expect(Object.keys(output ?? {})).toEqual(['addr.city']);
  });

  it('reports a target it cannot read', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./missing.forms"
       }`,
      {},
    );

    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]?.code).toBe('E-REF-03');
    expect(result.diagnostics[0]?.location?.file).toBe('/forms/main.forms');
  });

  it('reports a cycle, with the path of the cycle', () => {
    const result = load(
      `form a version = "1.0" {
         include "./b.forms"
       }`,
      {
        '/forms/a.forms': `form a version = "1.0" {
          include "./b.forms"
        }`,
        '/forms/b.forms': `form b version = "1.0" {
          include "./a.forms"
        }`,
      },
      '/forms/a.forms',
    );

    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]?.code).toBe('E-REF-04');
    expect(result.diagnostics[0]?.path).toBe('/forms/a.forms → /forms/b.forms → /forms/a.forms');
  });

  it('reports a block that may not be merged', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./address.forms"
       }`,
      {
        '/forms/address.forms': `form address version = "1.0" {
          field street { type = string }
          output { street: string }
        }`,
      },
    );

    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]?.code).toBe('E-BLOCK-01');
    expect(result.diagnostics[0]?.location?.file).toBe('/forms/address.forms');
  });

  it('names the file a statement came from', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./address.forms"
       }`,
      {
        '/forms/address.forms': `form address version = "1.0" {
          field street { type = string }
        }`,
      },
    );

    const merged = result.document.form.body.statements[0];
    expect(merged?.span.file).toBe('/forms/address.forms');
  });

  it('merges the text of an included document into the catalogue', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./address.forms"
       }`,
      {
        '/forms/address.forms': `form address version = "1.0" {
          field street { type = string, label = t("street.label") }
          text { "street.label": "Street" }
        }`,
      },
    );

    expect(result.diagnostics).toHaveLength(0);
    expect(result.document.form.body.statements).toHaveLength(2);
  });

  it('merges an include written inside a group, at the level of the group', () => {
    const result = load(
      `form loan version = "1.0" {
         group applicant {
           include "./address.forms"
           field name { type = string }
         }
         output { applicant.street: string, applicant.name: string }
       }`,
      {
        '/forms/address.forms': `form address version = "1.0" {
          field street { type = string }
        }`,
      },
    );

    expect(result.diagnostics).toHaveLength(0);
    expect(analyze(result.document).errors).toHaveLength(0);
    const output = new Engine(result.document).submit().output;
    expect(Object.keys(output ?? {})).toEqual(['applicant.street', 'applicant.name']);
  });

  it('merges an aliased include written inside a group, under the alias', () => {
    const result = load(
      `form loan version = "1.0" {
         group applicant {
           include "./address.forms" as addr
         }
         output { applicant.addr.street: string }
       }`,
      {
        '/forms/address.forms': `form address version = "1.0" {
          field street { type = string }
        }`,
      },
    );

    expect(result.diagnostics).toHaveLength(0);
    expect(analyze(result.document).errors).toHaveLength(0);
    const output = new Engine(result.document).submit().output;
    expect(Object.keys(output ?? {})).toEqual(['applicant.addr.street']);
  });

  it('merges an include written inside a section, at the level of the form', () => {
    const result = load(
      `form loan version = "1.0" {
         section details {
           include "./address.forms"
         }
         output { street: string }
       }`,
      {
        '/forms/address.forms': `form address version = "1.0" {
          field street { type = string }
        }`,
      },
    );

    expect(result.diagnostics).toHaveLength(0);
    expect(analyze(result.document).errors).toHaveLength(0);
    const output = new Engine(result.document).submit().output;
    expect(Object.keys(output ?? {})).toEqual(['street']);
  });

  it('records the scope an include was written in', () => {
    const result = load(
      `form loan version = "1.0" {
         group applicant {
           include "./address.forms" as addr
         }
       }`,
      {
        '/forms/address.forms': `form address version = "1.0" {
          field street { type = string }
        }`,
      },
    );

    expect(result.edges).toEqual([
      {
        from: '/forms/main.forms',
        to: '/forms/address.forms',
        prefix: ['applicant'],
        alias: 'addr',
      },
    ]);
  });

  it('merges an include written inside an included document', () => {
    const result = load(
      `form loan version = "1.0" {
         include "./applicant.forms"
         output { person.street: string }
       }`,
      {
        '/forms/applicant.forms': `form applicant version = "1.0" {
          group person {
            include "./address.forms"
          }
        }`,
        '/forms/address.forms': `form address version = "1.0" {
          field street { type = string }
        }`,
      },
    );

    expect(result.diagnostics).toHaveLength(0);
    expect(analyze(result.document).errors).toHaveLength(0);
    const output = new Engine(result.document).submit().output;
    expect(Object.keys(output ?? {})).toEqual(['person.street']);
  });
});
