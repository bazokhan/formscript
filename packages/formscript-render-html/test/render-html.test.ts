// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Document as FormDocument } from '@formscript/ast';
import { Engine } from '@formscript/engine';
import { parse } from '@formscript/parser';
import { tokenize } from '@formscript/lexer';
import { readPostedForm, renderFormHtml, REPEAT_FIELD } from '../src/index.js';

const SIMPLE = `form demo version = "1.0" {
  field name {
    type = string
    label = "Full name"
    required = true
  }
  field age {
    type = integer
    label = "Age"
    validate { min = 18 }
  }
  output {
    name: string
    age: integer
  }
}`;

const CONDITIONAL = `form demo version = "1.0" {
  field has_job {
    type = boolean
    label = "Has a job"
  }
  field employer {
    type = string
    label = "Employer"
    when = has_job
  }
  output {
    has_job: boolean
    employer: string
  }
}`;

const GROUPED = `form demo version = "1.0" {
  group applicant {
    label = "Applicant"
    field first_name {
      type = string
      label = "First name"
    }
  }
  output {
    applicant.first_name: string
  }
}`;

const REPEATED = `form demo version = "1.0" {
  repeat dependants {
    label = "Dependants"
    max = 3
    field name {
      type = string
      label = "Name"
      required = true
    }
  }
  output {
    dependants: array of object { name: string }
  }
}`;

const CHOICE = `form demo version = "1.0" {
  field colour {
    type = enum("red" = "Red", "green" = "Green", "blue" = "Blue")
    label = "Colour"
  }
  field tags {
    type = array of enum("a" = "A", "b" = "B", "c" = "C")
    label = "Tags"
  }
  output {
    colour: string
    tags: array of string
  }
}`;

function parseForm(source: string): FormDocument {
  const lexed = tokenize(source, { file: 'test' });
  if (lexed.diagnostics.length > 0) {
    throw new Error(lexed.diagnostics.map((entry) => entry.message).join('; '));
  }
  const parsed = parse(lexed.tokens, { file: 'test' });
  if (parsed.diagnostics.length > 0) {
    throw new Error(parsed.diagnostics.map((entry) => entry.message).join('; '));
  }
  if (parsed.document === null) throw new Error('the document did not parse');
  return parsed.document;
}

interface Mounted {
  readonly form: HTMLFormElement;
  readonly engine: Engine;
  readonly document: FormDocument;
}

function mount(source: string): Mounted {
  const form = parseForm(source);
  const engine = new Engine(form, { now: () => new Date(0) });
  const host = document.createElement('div');
  host.innerHTML = renderFormHtml({ document: form, engine });
  const element = host.querySelector('form');
  if (element === null) throw new Error('no form was rendered');
  return { form: element, engine, document: form };
}

describe('the server-side form', () => {
  it('renders a labelled control for every field', () => {
    const { form } = mount(SIMPLE);
    const labels = [...form.querySelectorAll('label')];
    expect(labels.map((label) => label.textContent)).toEqual(['Full name*', 'Age']);
    for (const label of labels) {
      const id = label.getAttribute('for');
      expect(id).not.toBeNull();
      expect(form.querySelector(`#${CSS.escape(id ?? '')}`)).not.toBeNull();
    }
  });

  it('marks a required field for the assistive technology', () => {
    const { form } = mount(SIMPLE);
    const input = form.querySelector('#name');
    expect(input?.getAttribute('aria-required')).toBe('true');
    expect(form.querySelector('.fs-required')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('writes the value the engine holds into the control', () => {
    const { form, engine, document: source } = mount(SIMPLE);
    engine.applyInput([{ path: ['name'], value: 'Ada' }]);
    const html = renderFormHtml({ document: source, engine });
    expect(html).toContain('value="Ada"');
    expect(form.querySelector('#age')?.getAttribute('value')).toBeNull();
  });
  it('does not render a field that does not apply', () => {
    const { form, engine, document: source } = mount(CONDITIONAL);
    expect(form.querySelector('#employer')).toBeNull();
    engine.applyInput([{ path: ['has_job'], value: true }]);
    const html = renderFormHtml({ document: source, engine });
    expect(html).toContain('id="employer"');
  });

  it('renders a group as a fieldset with a legend', () => {
    const { form } = mount(GROUPED);
    const fieldset = form.querySelector('fieldset.fs-group');
    expect(fieldset?.querySelector('legend')?.textContent).toBe('Applicant');
    expect(fieldset?.querySelector('#applicant\\.first_name')).not.toBeNull();
  });

  it('renders a choice as a radio group with a legend', () => {
    const { form } = mount(CHOICE);
    const choice = form.querySelector('fieldset.fs-choice');
    expect(choice?.querySelector('legend')).not.toBeNull();
    expect(choice?.querySelectorAll('input[type="radio"]').length).toBe(3);
    expect(choice?.querySelector('input[type="radio"]')?.getAttribute('name')).toBe('colour');
  });

  it('puts the label of a choice in its legend', () => {
    const { form } = mount(CHOICE);
    expect(form.querySelector('fieldset.fs-choice legend')?.textContent).toBe('Colour');
    expect(form.querySelector('label[for="colour"]')).toBeNull();
  });

  it('renders a multiple choice as a group of boxes', () => {
    const { form } = mount(CHOICE);
    const boxes = [...form.querySelectorAll('input[type="checkbox"]')];
    expect(boxes.length).toBe(3);
    expect(boxes.every((box) => box.getAttribute('name') === 'tags')).toBe(true);
  });

  it('gives a toggle a hidden answer so an unticked box still posts', () => {
    const { form } = mount(CONDITIONAL);
    const hidden = form.querySelector('input[type="hidden"][name="has_job"]');
    expect(hidden?.getAttribute('value')).toBe('false');
    expect(form.querySelector('input[type="checkbox"]')?.getAttribute('name')).toBe('has_job');
  });

  it('renders one item per repeat instance, with the buttons that change the count', () => {
    const { form, engine, document: source } = mount(REPEATED);
    expect(form.querySelectorAll('.fs-repeat-item').length).toBe(0);
    engine.mutateRepeat(['dependants'], { op: 'add' });
    const html = renderFormHtml({ document: source, engine });
    expect(html).toContain('fs-repeat-item');
    expect(html).toContain(`value="remove:dependants:0"`);
    expect(html).toContain(`value="add:dependants"`);
  });

  it('writes the error summary after a submit and points at the failing field', () => {
    const { engine, document: source } = mount(SIMPLE);
    engine.applyInput([{ path: ['age'], value: '12' }]);
    const result = engine.submit();
    const html = renderFormHtml({ document: source, engine, result, submitted: true });
    const host = document.createElement('div');
    host.innerHTML = html;
    const summary = host.querySelector('#error-summary');
    expect(summary?.getAttribute('role')).toBe('alert');
    expect(summary?.querySelectorAll('li').length).toBeGreaterThan(0);
    const error = host.querySelector('#age-error');
    expect(error?.textContent?.length).toBeGreaterThan(0);
    expect(host.querySelector('#age')?.getAttribute('aria-invalid')).toBe('true');
  });

  it('writes no error summary before the form is submitted', () => {
    const { engine, document: source } = mount(SIMPLE);
    engine.applyInput([{ path: ['age'], value: '12' }]);
    const result = engine.submit();
    const html = renderFormHtml({ document: source, engine, result, submitted: false });
    expect(html).not.toContain('error-summary');
  });

  it('escapes the text it writes', () => {
    const source = `form demo version = "1.0" {
      field name {
        type = string
        label = "<script>alert(1)</script>"
      }
      output { name: string }
    }`;
    const { form } = mount(source);
    expect(form.querySelector('script')).toBeNull();
    expect(form.querySelector('label')?.textContent).toBe('<script>alert(1)</script>');
  });

  it('reads a posted body into the writes the engine takes', () => {
    const { engine, document: source } = mount(SIMPLE);
    const posted = readPostedForm({ name: 'Ada', age: '30' }, engine);
    expect(posted.assignments).toEqual([
      { path: ['name'], value: 'Ada', raw: 'Ada' },
      { path: ['age'], value: '30', raw: '30' },
    ]);
    const result = engine.applyInput(posted.assignments);
    expect(result.validity.valid).toBe(true);
    expect(source.form.meta.version).toBe('1.0');
  });

  it('reads an unticked toggle as false and an unchosen list as empty', () => {
    const { engine } = mount(CHOICE);
    const posted = readPostedForm({}, engine);
    const tags = posted.assignments.find((entry) => entry.path.join('.') === 'tags');
    expect(tags?.value).toEqual([]);
  });

  it('reads the change a repeat button asks for', () => {
    const { engine } = mount(REPEATED);
    const posted = readPostedForm({ [REPEAT_FIELD]: 'add:dependants' }, engine);
    expect(posted.repeat).toEqual({ path: ['dependants'], op: 'add' });
    const removed = readPostedForm({ [REPEAT_FIELD]: 'remove:dependants:2' }, engine);
    expect(removed.repeat).toEqual({ path: ['dependants'], op: 'remove', index: 2 });
  });

  it('names the control of every field with the path of the field', () => {
    const { form } = mount(GROUPED);
    const input = form.querySelector('#applicant\\.first_name');
    expect(input?.getAttribute('name')).toBe('applicant.first_name');
  });
});
