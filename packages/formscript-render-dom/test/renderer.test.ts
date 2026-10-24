// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { Document as FormDocument } from '@formscript/ast';
import { Engine } from '@formscript/engine';
import { parse } from '@formscript/parser';
import { tokenize } from '@formscript/lexer';
import { renderForm, type RenderedForm } from '../src/index.js';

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
  choice delivery {
    label = "Delivery"
    type = enum("standard" = "Standard", "express" = "Express", "collect" = "Collect in store")
  }
  output {
    delivery: enum("standard", "express", "collect")
  }
}`;

const WIDE_CHOICE = `form demo version = "1.0" {
  choice colour {
    label = "Colour"
    type = enum(
      "red" = "Red",
      "green" = "Green",
      "blue" = "Blue",
      "yellow" = "Yellow",
      "black" = "Black",
      "white" = "White",
      "grey" = "Grey"
    )
  }
  output {
    colour: enum("red", "green", "blue", "yellow", "black", "white", "grey")
  }
}`;

const DERIVED = `form demo version = "1.0" {
  field name {
    type = string
    label = "Full name"
  }
  field greeting {
    type = string
    label = "Greeting"
    value = "Hello, " + name
  }
  output {
    name: string
    greeting: string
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
  readonly container: HTMLElement;
  readonly engine: Engine;
  readonly rendered: RenderedForm;
}

function mount(source: string): Mounted {
  const form = parseForm(source);
  const engine = new Engine(form, { now: () => new Date(0) });
  const container = document.createElement('div');
  document.body.append(container);
  const rendered = renderForm({ container, document: form, engine });
  return { container, engine, rendered };
}

function typeInto(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function change(input: HTMLInputElement | HTMLSelectElement): void {
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

beforeEach(() => {
  document.body.replaceChildren();
});

describe('the live form', () => {
  it('renders a labelled control for every field', () => {
    const { container } = mount(SIMPLE);
    const inputs = container.querySelectorAll('input');
    expect(inputs.length).toBe(2);
    expect(inputs[0]?.type).toBe('text');
    expect(inputs[1]?.type).toBe('number');
    const labels = container.querySelectorAll('label.fs-label');
    expect(labels[0]?.textContent).toContain('Full name');
    expect((labels[0] as HTMLLabelElement | undefined)?.htmlFor).toBe(inputs[0]?.id);
    expect(labels[1]?.textContent).toContain('Age');
  });

  it('sends what the person types to the engine', () => {
    const { container, engine } = mount(SIMPLE);
    const input = container.querySelector('input') as HTMLInputElement;
    typeInto(input, 'Ada');
    expect(engine.output?.name).toBe('Ada');
  });

  it('shows the validation message at the field once it has been touched', () => {
    const { container } = mount(SIMPLE);
    const age = container.querySelectorAll('input')[1] as HTMLInputElement;
    typeInto(age, '5');
    const error = container.querySelectorAll('.fs-error')[1] as HTMLParagraphElement;
    expect((error.textContent ?? '').length).toBeGreaterThan(0);
    expect(age.getAttribute('aria-invalid')).toBe('true');
  });

  it('renders the error summary, focuses it and links to the field', () => {
    const { container, rendered } = mount(SIMPLE);
    const result = rendered.submit();
    expect(result.validity.valid).toBe(false);

    const summary = container.querySelector('#error-summary') as HTMLElement;
    expect(summary.hidden).toBe(false);
    expect(summary.getAttribute('role')).toBe('alert');
    expect(document.activeElement).toBe(summary);

    const links = summary.querySelectorAll('a');
    expect(links.length).toBeGreaterThan(0);
    const target = links[0]?.getAttribute('href') ?? '';
    expect(target.startsWith('#')).toBe(true);
    expect(document.getElementById(target.slice(1))).not.toBeNull();
  });

  it('renders the same message inline at the field after a failed submit', () => {
    const { container, rendered } = mount(SIMPLE);
    rendered.submit();
    const error = container.querySelector('.fs-error') as HTMLParagraphElement;
    expect((error.textContent ?? '').length).toBeGreaterThan(0);
  });

  it('returns the focus to the summary when the submission fails again', () => {
    const { container, rendered } = mount(SIMPLE);
    rendered.submit();
    const summary = container.querySelector('#error-summary') as HTMLElement;
    (container.querySelector('input') as HTMLInputElement).focus();
    rendered.submit();
    expect(document.activeElement).toBe(summary);
  });

  it('removes a field whose condition is not met, and brings it back', () => {
    const { container } = mount(CONDITIONAL);
    expect(container.querySelectorAll('input').length).toBe(1);
    const toggle = container.querySelector('input[type=checkbox]') as HTMLInputElement;
    toggle.checked = true;
    change(toggle);
    expect(container.querySelectorAll('input').length).toBe(2);
    toggle.checked = false;
    change(toggle);
    expect(container.querySelectorAll('input').length).toBe(1);
  });

  it('renders a group as a labelled region', () => {
    const { container } = mount(GROUPED);
    const fieldset = container.querySelector('fieldset.fs-group') as HTMLFieldSetElement;
    expect(fieldset).not.toBeNull();
    expect(fieldset.querySelector('legend')?.textContent).toContain('Applicant');
    expect(fieldset.querySelector('input')?.getAttribute('aria-label')).toBeNull();
  });

  it('renders a repeat with its item count, and adds and removes items', () => {
    const { container } = mount(REPEATED);
    const count = container.querySelector('.fs-count') as HTMLParagraphElement;
    expect(count.textContent).toContain('0 items');

    const add = container.querySelector('.fs-repeat .fs-button') as HTMLButtonElement;
    add.click();
    expect(container.querySelectorAll('.fs-repeat-item').length).toBe(1);
    expect((container.querySelector('.fs-count') as HTMLParagraphElement).textContent).toContain(
      '1 item',
    );

    const remove = container.querySelector('.fs-remove') as HTMLButtonElement;
    remove.click();
    expect(container.querySelectorAll('.fs-repeat-item').length).toBe(0);
  });

  it('keeps the values of a repeat in the engine', () => {
    const { container, engine } = mount(REPEATED);
    const add = container.querySelector('.fs-repeat .fs-button') as HTMLButtonElement;
    add.click();
    const input = container.querySelector('.fs-repeat-item input') as HTMLInputElement;
    typeInto(input, 'Ada');
    const output = engine.output?.dependants as { name: string }[] | undefined;
    expect(output?.[0]?.name).toBe('Ada');
  });

  it('renders a choice as a radio group, and as a select above six options', () => {
    const narrow = mount(CHOICE).container;
    expect(narrow.querySelectorAll('input[type=radio]').length).toBe(3);
    expect(narrow.querySelector('select')).toBeNull();

    const wide = mount(WIDE_CHOICE).container;
    expect(wide.querySelectorAll('input[type=radio]').length).toBe(0);
    expect(wide.querySelector('select')).not.toBeNull();
  });

  it('sends the choice the person made to the engine', () => {
    const { container, engine } = mount(CHOICE);
    const radio = container.querySelector('input[type=radio]') as HTMLInputElement;
    radio.checked = true;
    change(radio);
    expect(engine.output?.delivery).toBe('standard');
  });

  it('does not let the person edit a derived field', () => {
    const { container } = mount(DERIVED);
    const inputs = container.querySelectorAll('input');
    const greeting = inputs[1] as HTMLInputElement;
    expect(greeting.readOnly).toBe(true);
    expect(greeting.disabled).toBe(false);
    expect(greeting.getAttribute('aria-readonly')).toBe('true');
  });

  it('does not show a required error on a pristine form', () => {
    const { container } = mount(SIMPLE);
    const error = container.querySelector('.fs-error') as HTMLParagraphElement;
    expect(error.textContent).toBe('');
    expect(error.getAttribute('role')).toBeNull();
    const name = container.querySelector('input') as HTMLInputElement;
    expect(name.getAttribute('aria-invalid')).toBeNull();
  });

  it('keeps repeat-row validation messages on their own row', () => {
    const { container, rendered } = mount(REPEATED);
    const add = container.querySelector('.fs-repeat .fs-button') as HTMLButtonElement;
    add.click();
    add.click();
    rendered.submit();
    const errors = [...container.querySelectorAll('.fs-repeat-item .fs-error')];
    expect(errors.length).toBe(2);
    expect(errors.every((node) => (node.textContent ?? '').length > 0)).toBe(true);
    // Each row has its own message node — they do not share one element.
    expect(errors[0]).not.toBe(errors[1]);
  });

  it('keeps the focus and the caret when the state propagates', () => {
    const { container } = mount(SIMPLE);
    const input = container.querySelector('input') as HTMLInputElement;
    input.focus();
    input.value = 'Ad';
    input.setSelectionRange(2, 2);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(2);
  });

  it('keeps the identity of a control across a re-render', () => {
    const { container } = mount(SIMPLE);
    const before = container.querySelector('input') as HTMLInputElement;
    (container.querySelectorAll('input')[1] as HTMLInputElement).value = '30';
    (container.querySelectorAll('input')[1] as HTMLInputElement).dispatchEvent(
      new Event('input', { bubbles: true }),
    );
    const after = container.querySelector('input') as HTMLInputElement;
    expect(after).toBe(before);
  });

  it('shows the value the engine computes for a derived field', () => {
    const { container } = mount(DERIVED);
    const name = container.querySelector('input') as HTMLInputElement;
    typeInto(name, 'Ada');
    const greeting = container.querySelectorAll('input')[1] as HTMLInputElement;
    expect(greeting.value).toBe('Hello, Ada');
  });
});

describe('Spec-8.32 — a hidden entity', () => {
  const HIDDEN = `form demo version = "1.0" {
  field secret {
    type = string
    label = "Secret"
    hidden = true
  }
  field shown {
    type = string
    label = "Shown"
  }
  output {
    secret: string
    shown: string
  }
}`;

  it('does not render a hidden field', () => {
    const { container } = mount(HIDDEN);
    expect(container.querySelectorAll('input').length).toBe(1);
    expect(container.textContent).not.toContain('Secret');
  });

  it('keeps the value of a hidden field in the data plane', () => {
    const { engine } = mount(HIDDEN);
    engine.applyInput([{ path: ['secret'], value: 'x' }]);
    expect(engine.output?.secret).toBe('x');
  });
});

describe('Spec-7.16 — a composite field', () => {
  const COMPOSITE = `form demo version = "1.0" {
  field weight {
    type = number
    label = "Weight"
    field measured_on {
      type = date
      label = "Measured on"
    }
  }
  output {
    weight: number
    weight.measured_on: date
  }
}`;

  it('renders the control of the field and the questions beneath it', () => {
    const { container } = mount(COMPOSITE);
    const inputs = container.querySelectorAll('input');
    expect(inputs.length).toBe(2);
    expect(inputs[0]?.type).toBe('number');
    expect(inputs[1]?.type).toBe('date');
    expect(container.textContent).toContain('Measured on');
  });

  it('keeps the value of the child in the output document', () => {
    const { container, engine } = mount(COMPOSITE);
    const date = container.querySelectorAll('input')[1] as HTMLInputElement;
    typeInto(date, '2026-10-24');
    expect(engine.output?.['weight.measured_on']).toBe('2026-10-24');
  });
});

describe('a read-only choice', () => {
  it('marks the choice as not editable', () => {
    const { container } = mount(`form demo version = "1.0" {
  choice origin {
    label = "Origin"
    type = enum("scale" = "Scale", "estimate" = "Estimate")
    readonly = true
  }
  output {
    origin: enum("scale", "estimate")
  }
}`);
    const radios = container.querySelectorAll('input[type=radio]');
    expect(radios.length).toBe(2);
    expect(radios[0]?.getAttribute('aria-readonly')).toBe('true');
  });
});
