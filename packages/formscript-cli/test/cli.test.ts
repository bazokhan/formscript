import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BufferedIo } from '../src/io.js';
import { parseAssignment, runCli } from '../src/index.js';

const SPEC = fileURLToPath(
  new URL('../../../FormScript-Language-Specification.md', import.meta.url),
);

const CLEAN = `form demo version = "1.0" {
  field name { type = string }
  field age { type = integer }
  output { name: string; age: integer }
}
`;

const BROKEN = `form demo version = "1.0" {
  field x { type = string, value = missing }
}
`;

const directory = mkdtempSync(join(tmpdir(), 'formscript-cli-'));

function fixture(name: string, source: string): string {
  const path = join(directory, name);
  writeFileSync(path, source, 'utf8');
  return path;
}

const cleanPath = fixture('clean.forms', CLEAN);
const brokenPath = fixture('broken.forms', BROKEN);

const MODULE = `form address version = "1.0" {
  field street { type = string }
  field city { type = string }
}
`;

const WITH_INCLUDE = `form loan version = "1.0" {
  include "./address.forms" as addr
  output { addr.street: string, addr.city: string }
}
`;

const MISSING_INCLUDE = `form loan version = "1.0" {
  include "./absent.forms"
}
`;

fixture('address.forms', MODULE);
const includePath = fixture('include.forms', WITH_INCLUDE);
const missingIncludePath = fixture('missing-include.forms', MISSING_INCLUDE);

function run(...argv: string[]): { code: number; out: string; err: string } {
  const io = new BufferedIo();
  const code = runCli(argv, io);
  return { code, out: io.outText, err: io.errText };
}

describe('the command line', () => {
  it('prints the usage for help', () => {
    const result = run('help');
    expect(result.code).toBe(0);
    expect(result.out).toContain('formscript lint');
  });

  it('fails with no command', () => {
    expect(run().code).toBe(2);
  });

  it('rejects an unknown command', () => {
    const result = run('frobnicate');
    expect(result.code).toBe(2);
    expect(result.err).toContain("unknown command 'frobnicate'");
  });

  it('needs a file for lint', () => {
    expect(run('lint').code).toBe(2);
  });
});

describe('lint', () => {
  it('accepts a clean document', () => {
    const result = run('lint', cleanPath);
    expect(result.code).toBe(0);
    expect(result.out).toContain('0 errors');
  });

  it('reports an undefined reference with its location', () => {
    const result = run('lint', brokenPath);
    expect(result.code).toBe(1);
    expect(result.out).toContain('E-REF-01');
    expect(result.out).toMatch(/broken\.forms:2:\d+/);
  });

  it('reports every diagnostic with --all', () => {
    const result = run('lint', brokenPath, '--all');
    expect(result.code).toBe(1);
    expect(result.out).toContain('E-REF-01');
  });

  it('fails on a file it cannot read', () => {
    const result = run('lint', join(directory, 'absent.forms'));
    expect(result.code).toBe(1);
    expect(result.err).toContain('cannot read');
  });

  it('merges the documents an include names', () => {
    const result = run('lint', includePath);
    expect(result.code).toBe(0);
    expect(result.out).toContain('0 errors');
  });

  it('reports an include it cannot read', () => {
    const result = run('lint', missingIncludePath);
    expect(result.code).toBe(1);
    expect(result.out).toContain('E-REF-03');
  });
});

describe('ast', () => {
  it('prints the parsed document as JSON', () => {
    const result = run('ast', cleanPath);
    expect(result.code).toBe(0);
    const parsed = JSON.parse(result.out) as { kind: string };
    expect(parsed.kind).toBe('document');
  });

  it('needs a file', () => {
    expect(run('ast').code).toBe(2);
  });
});

describe('run', () => {
  it('evaluates a form and prints its output', () => {
    const result = run('run', cleanPath, 'name=Ada', 'age=36');
    expect(result.code).toBe(0);
    expect(result.out).toContain('"name":"Ada"');
  });

  it('prints the field state with --state', () => {
    const result = run('run', cleanPath, 'name=Ada', '--state');
    expect(result.out).toContain('name');
    expect(result.out).toContain('touched');
  });

  it('evaluates a form whose fields come from another document', () => {
    const result = run('run', includePath, 'addr.street=High Street');
    expect(result.code).toBe(0);
    expect(result.out).toContain('"addr.street":"High Street"');
  });

  it('needs a file', () => {
    expect(run('run').code).toBe(2);
  });
});

describe('the catalogue', () => {
  it('lists every error code by category', () => {
    const result = run('errors');
    expect(result.code).toBe(0);
    expect(result.out).toContain('E-REF-01');
    expect(result.out).toContain('codes');
  });
});

describe('the specification tools', () => {
  it('runs the conformance suite', () => {
    const result = run('conformance', SPEC);
    expect(result.code).toBe(0);
    expect(result.out).toContain('18.5');
  });

  it('lints the specification', () => {
    const result = run('spec-lint', SPEC);
    expect(result.code).toBe(0);
    expect(result.out).toContain('errors');
  });

  it('fails on a specification it cannot read', () => {
    expect(run('conformance', join(directory, 'absent.md')).code).toBe(2);
  });
});

describe('an assignment', () => {
  it('splits the path from the raw value', () => {
    expect(parseAssignment('a.b.c=x')).toEqual({ path: ['a', 'b', 'c'], value: 'x' });
  });

  it('keeps the value as text', () => {
    expect(parseAssignment('n=1.50').value).toBe('1.50');
  });

  it('accepts an empty value', () => {
    expect(parseAssignment('n=')).toEqual({ path: ['n'], value: '' });
  });
});
