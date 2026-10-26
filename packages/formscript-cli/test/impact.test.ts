import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BufferedIo } from '../src/io.js';
import { runCli } from '../src/index.js';

const MODULE = `form address version = "1.0" {
  field street { type = string }
  field city { type = string }
}
`;

const LOAN = `form loan version = "1.0" {
  include "./modules/address.forms" as addr
  field amount { type = number }
  output { addr.street: string, addr.city: string, amount: number }
}
`;

const APPLICATION = `form application version = "1.0" {
  include "./modules/address.forms"
  output { street: string, city: string }
}
`;

const NESTED = `form loan version = "1.0" {
  group applicant {
    include "./modules/address.forms"
  }
  output { applicant.street: string, applicant.city: string }
}
`;

const root = mkdtempSync(join(tmpdir(), 'formscript-impact-'));

/** Writes a tree of documents and returns its path. */
function tree(name: string, documents: Readonly<Record<string, string>>): string {
  const path = join(root, name);
  for (const [file, source] of Object.entries(documents)) {
    const target = join(path, file);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, source, 'utf8');
  }
  return path;
}

function run(...argv: string[]): { code: number; out: string; err: string } {
  const io = new BufferedIo();
  const code = runCli(argv, io);
  return { code, out: io.outText, err: io.errText };
}

const before = tree('before', {
  'modules/address.forms': MODULE,
  'loan.forms': LOAN,
  'application.forms': APPLICATION,
});

const retyped = tree('retyped', {
  'modules/address.forms': MODULE.replace('field city { type = string }', 'field city { type = number }'),
  'loan.forms': LOAN,
  'application.forms': APPLICATION,
});

const removed = tree('removed', {
  'modules/address.forms': MODULE.replace('  field city { type = string }\n', ''),
  'loan.forms': LOAN,
  'application.forms': APPLICATION,
});

const extended = tree('extended', {
  'modules/address.forms': `form address version = "1.0" {
  field street { type = string }
  field city { type = string }
  field postcode { type = string }
}
`,
  'loan.forms': LOAN,
  'application.forms': APPLICATION,
});

const deleted = tree('deleted', {
  'loan.forms': LOAN,
  'application.forms': APPLICATION,
});

const nestedBefore = tree('nested-before', {
  'modules/address.forms': MODULE,
  'loan.forms': NESTED,
});

const nestedAfter = tree('nested-after', {
  'modules/address.forms': MODULE.replace('field city { type = string }', 'field city { type = number }'),
  'loan.forms': NESTED,
});

const MODULE_WITH_RULES = `form address version = "1.0" {
  field street { type = string }
  field city { type = string, validate { required } }
}
`;

const RULES_BEFORE = tree('rules-before', {
  'modules/address.forms': MODULE_WITH_RULES,
  'loan.forms': LOAN,
});

const RULES_AFTER = tree('rules-after', {
  'modules/address.forms': MODULE_WITH_RULES.replace('validate { required }', 'validate { required; minLength = 2 }'),
  'loan.forms': LOAN,
});

const LABEL_AFTER = tree('label-after', {
  'modules/address.forms': MODULE.replace('field city { type = string }', 'field city { type = string, label = "City" }'),
  'loan.forms': LOAN,
  'application.forms': APPLICATION,
});

const MODULE_WITH_PARAMETER = `form address version = "1.0" {
  param street_default = "Main Street"

  field street { type = string, default = street_default }
}
`;

const MODULE_WITHOUT_PARAMETER = `form address version = "1.0" {
  field street { type = string }
}
`;

const LOAN_SUPPLYING = `form loan version = "1.0" {
  include "./modules/address.forms" as addr with { street_default = "High Street" }
  output { addr.street: string }
}
`;

const LOAN_PLAIN = `form loan version = "1.0" {
  include "./modules/address.forms" as addr
  output { addr.street: string }
}
`;

const APPLICATION_INHERITING = `form application version = "1.0" {
  include "./modules/address.forms"
  output { street: string }
}
`;

const parameterBefore = tree('parameter-before', {
  'modules/address.forms': MODULE_WITH_PARAMETER,
  'loan.forms': LOAN_SUPPLYING,
  'application.forms': APPLICATION_INHERITING,
});

const parameterValueChanged = tree('parameter-value-changed', {
  'modules/address.forms': MODULE_WITH_PARAMETER.replace('"Main Street"', '"Broadway"'),
  'loan.forms': LOAN_SUPPLYING,
  'application.forms': APPLICATION_INHERITING,
});

const parameterRemoved = tree('parameter-removed', {
  'modules/address.forms': MODULE_WITHOUT_PARAMETER,
  'loan.forms': LOAN_SUPPLYING,
  'application.forms': APPLICATION_INHERITING,
});

const parameterRenamed = tree('parameter-renamed', {
  'modules/address.forms': MODULE_WITH_PARAMETER.split('street_default').join('street_fallback'),
  'loan.forms': LOAN_SUPPLYING,
  'application.forms': APPLICATION_INHERITING,
});

const parameterlessBefore = tree('parameterless-before', {
  'modules/address.forms': MODULE_WITHOUT_PARAMETER,
  'loan.forms': LOAN_PLAIN,
  'application.forms': APPLICATION_INHERITING,
});

const parameterAdded = tree('parameter-added', {
  'modules/address.forms': `form address version = "1.0" {
  param street_label = "Street"

  field street { type = string }
}
`,
  'loan.forms': LOAN_PLAIN,
  'application.forms': APPLICATION_INHERITING,
});

const twoLevels = tree('two-levels', {
  'modules/address.forms': MODULE,
  'modules/person.forms': `form person version = "1.0" {
  include "./address.forms"
}
`,
  'loan.forms': `form loan version = "1.0" {
  include "./modules/person.forms"
}
`,
});

describe('the impact report', () => {
  it('lists the modules of a tree and who depends on them', () => {
    const result = run('impact', before);
    expect(result.code).toBe(0);
    expect(result.out).toContain('modules/address.forms');
    expect(result.out).toContain('2 dependents');
    expect(result.out).toContain('loan.forms');
    expect(result.out).toContain('application.forms');
  });

  it('fails when a change breaks a consumer, and names the consumers', () => {
    const result = run('impact', before, retyped);
    expect(result.code).toBe(1);
    expect(result.out).toContain('changed');
    expect(result.out).toContain('city');
    expect(result.out).toContain('application.forms reads city');
    expect(result.out).toContain('loan.forms reads addr.city');
    expect(result.out).toContain('1 breaking change');
  });

  it('fails when a declaration a consumer reads is removed', () => {
    const result = run('impact', before, removed);
    expect(result.code).toBe(1);
    expect(result.out).toContain('removed');
    expect(result.out).toContain('application.forms reads city');
  });

  it('fails when the rules of a declaration change', () => {
    const result = run('impact', RULES_BEFORE, RULES_AFTER);
    expect(result.code).toBe(1);
    expect(result.out).toContain('the rules changed');
    expect(result.out).toContain('1 breaking change');
  });

  it('does not fail when only the label of a declaration changes', () => {
    const result = run('impact', before, LABEL_AFTER);
    expect(result.code).toBe(0);
    expect(result.out).toContain('0 breaking changes');
  });

  it('does not fail when a declaration is only added', () => {
    const result = run('impact', before, extended);
    expect(result.code).toBe(0);
    expect(result.out).toContain('added');
    expect(result.out).toContain('0 breaking changes');
  });

  it('fails when a module is deleted, and names the documents that depended on it', () => {
    const result = run('impact', before, deleted);
    expect(result.code).toBe(1);
    expect(result.out).toContain('removed');
    expect(result.out).toContain('modules/address.forms');
    expect(result.out).toContain('application.forms reads street');
  });

  it('places a module merged inside a group under that group', () => {
    const result = run('impact', nestedBefore, nestedAfter);
    expect(result.code).toBe(1);
    expect(result.out).toContain('loan.forms reads applicant.city');
  });

  it('does not fail when nothing changed', () => {
    const result = run('impact', before, before);
    expect(result.code).toBe(0);
    expect(result.out).toContain('0 breaking changes');
  });

  it('prints the report as JSON', () => {
    const result = run('impact', before, retyped, '--json');
    expect(result.code).toBe(1);
    const report = JSON.parse(result.out) as {
      changes: { name: string; kind: string }[];
      breaking: { uses: { consumer: string; reference: string }[] }[];
    };
    expect(report.changes).toHaveLength(1);
    expect(report.changes[0]?.name).toBe('city');
    expect(report.breaking[0]?.uses.map((use) => use.consumer)).toEqual([
      'application.forms',
      'loan.forms',
    ]);
  });

  it('fails with no tree', () => {
    const result = run('impact');
    expect(result.code).toBe(2);
    expect(result.err).toContain('impact needs a tree');
  });

  it('fails when the value a parameter declares changes, and names the consumer that takes it', () => {
    const result = run('impact', parameterBefore, parameterValueChanged);
    expect(result.code).toBe(1);
    expect(result.out).toContain('street_default');
    expect(result.out).toContain('"Main Street" → "Broadway"');
    expect(result.out).toContain('application.forms takes the declared value of street_default');
    expect(result.out).not.toContain('loan.forms supplies street_default');
  });

  it('fails when a parameter is removed, and names the consumer that supplies it', () => {
    const result = run('impact', parameterBefore, parameterRemoved);
    expect(result.code).toBe(1);
    expect(result.out).toContain('removed');
    expect(result.out).toContain('loan.forms supplies street_default');
    expect(result.out).toContain('application.forms takes the declared value of street_default');
  });

  it('does not report the declarations that read a parameter when the parameter is renamed', () => {
    const result = run('impact', parameterBefore, parameterRenamed, '--json');
    const report = JSON.parse(result.out) as { changes: { name: string; kind: string }[] };
    expect(report.changes.map((change) => change.name).sort()).toEqual([
      'street_default',
      'street_fallback',
    ]);
  });

  it('does not fail when a parameter is only added', () => {
    const result = run('impact', parameterlessBefore, parameterAdded);
    expect(result.code).toBe(0);
    expect(result.out).toContain('added');
    expect(result.out).toContain('0 breaking changes');
  });

  it('tells a document that includes a module from one that reaches it through another', () => {
    const result = run('impact', twoLevels);
    expect(result.code).toBe(0);
    expect(result.out).toContain('includes  modules/person.forms');
    expect(result.out).toContain('reaches   loan.forms');
  });

  it('names the two relations in the report as JSON', () => {
    const result = run('impact', twoLevels, '--json');
    const report = JSON.parse(result.out) as {
      modules: { path: string; consumers: string[]; reachers: string[]; dependents: number }[];
    };
    const address = report.modules.find((module) => module.path === 'modules/address.forms');
    expect(address?.consumers).toEqual(['modules/person.forms']);
    expect(address?.reachers).toEqual(['loan.forms']);
    expect(address?.dependents).toBe(2);
  });
});
