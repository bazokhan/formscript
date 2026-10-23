import { serializeValue } from '@formscript/engine';
import type {
  RenderDeclaration,
  RenderFileIntent,
  RenderIntent,
  RenderNumberInputIntent,
  RenderTextInputIntent,
} from '@formscript/render';
import { CHOICE_SELECT_THRESHOLD } from '@formscript/a11y';
import { setControlValue } from './dom.js';

/** An option of a choice set, with the label a person reads. */
export interface ResolvedOption {
  readonly value: string;
  readonly label: string;
}

/** The control a field renders as. */
export interface FormWidget {
  /** The element that carries the control's identity and its description. */
  readonly element: HTMLElement;
  /** The inputs the person types into, in tab order. */
  readonly inputs: readonly HTMLInputElement[];
  /** `for` when the label points at the element, `legend` when the element carries it. */
  readonly labelStyle: 'for' | 'legend';
  /** The element that carries the label, when the label is not a `for` label. */
  readonly labelHost?: HTMLElement;
  /** The value the person entered; `undefined` when nothing was chosen. */
  read(): unknown;
  /** Writes the engine's value into the control. */
  write(value: unknown): void;
}

/** Everything a widget builder needs. */
export interface WidgetContext {
  readonly doc: Document;
  /** The DOM id of the control. */
  readonly id: string;
  readonly declaration: RenderDeclaration;
  readonly intent: RenderIntent;
  /** The choice set, already materialised. */
  readonly options: readonly ResolvedOption[];
  /** The label of the blank option of a select. */
  readonly blankLabel: string;
}

/** The text a control shows for a value the engine holds. */
export function displayText(value: unknown): string {
  const serialised = serializeValue(value);
  if (serialised === null || serialised === undefined) return '';
  if (typeof serialised === 'string') return serialised;
  if (typeof serialised === 'boolean') return serialised ? 'true' : 'false';
  if (typeof serialised === 'number') return String(serialised);
  return JSON.stringify(serialised);
}

function textInput(ctx: WidgetContext, type: string): HTMLInputElement {
  const input = ctx.doc.createElement('input');
  input.type = type;
  input.className = 'fs-input';
  input.id = ctx.id;
  return input;
}

function plainTextWidget(ctx: WidgetContext): FormWidget {
  const input = textInput(ctx, 'text');
  return {
    element: input,
    inputs: [input],
    labelStyle: 'for',
    read: () => input.value,
    write: (value) => setControlValue(input, displayText(value)),
  };
}

function textWidget(ctx: WidgetContext, intent: RenderTextInputIntent): FormWidget {
  const input = textInput(ctx, 'text');
  const placeholder = intent.placeholder;
  if (placeholder !== undefined) input.placeholder = placeholder;
  return {
    element: input,
    inputs: [input],
    labelStyle: 'for',
    read: () => input.value,
    write: (value) => setControlValue(input, displayText(value)),
  };
}

function numberWidget(ctx: WidgetContext, intent: RenderNumberInputIntent): FormWidget {
  const input = textInput(ctx, 'number');
  input.step = 'any';
  input.inputMode = 'decimal';
  const placeholder = intent.placeholder;
  if (placeholder !== undefined) input.placeholder = placeholder;
  return {
    element: input,
    inputs: [input],
    labelStyle: 'for',
    read: () => input.value,
    write: (value) => setControlValue(input, displayText(value)),
  };
}

function toggleWidget(ctx: WidgetContext): FormWidget {
  const input = textInput(ctx, 'checkbox');
  input.className = 'fs-toggle';
  return {
    element: input,
    inputs: [input],
    labelStyle: 'for',
    read: () => input.checked,
    write: (value) => {
      const next = value === true;
      if (input.checked !== next) input.checked = next;
    },
  };
}

/** The date a control shows: the calendar day, or the minute for a datetime. */
function dateText(value: unknown, datetime: boolean): string {
  const text = displayText(value);
  if (text.length === 0) return '';
  return datetime ? text.slice(0, 16) : text.slice(0, 10);
}

function dateWidget(ctx: WidgetContext): FormWidget {
  const type = ctx.declaration.type;
  const datetime = type !== undefined && type.kind === 'date' && type.name === 'datetime';
  const input = textInput(ctx, datetime ? 'datetime-local' : 'date');
  return {
    element: input,
    inputs: [input],
    labelStyle: 'for',
    read: () => input.value,
    write: (value) => setControlValue(input, dateText(value, datetime)),
  };
}

function optionElements(
  ctx: WidgetContext,
  kind: 'radio' | 'checkbox',
): { readonly host: HTMLElement; readonly inputs: HTMLInputElement[] } {
  const host = ctx.doc.createElement('fieldset');
  host.className = 'fs-choice';
  const legend = ctx.doc.createElement('legend');
  legend.className = 'fs-label';
  host.append(legend);
  const inputs: HTMLInputElement[] = [];
  for (const option of ctx.options) {
    const label = ctx.doc.createElement('label');
    label.className = 'fs-option';
    const input = ctx.doc.createElement('input');
    input.type = kind;
    input.name = `${ctx.id}-${kind}`;
    input.value = option.value;
    input.className = 'fs-choice-input';
    label.append(input, ctx.doc.createTextNode(` ${option.label}`));
    host.append(label);
    inputs.push(input);
  }
  return { host, inputs };
}

function radioWidget(ctx: WidgetContext): FormWidget {
  const { host, inputs } = optionElements(ctx, 'radio');
  host.id = ctx.id;
  return {
    element: host,
    inputs,
    labelStyle: 'legend',
    labelHost: host.querySelector('legend') ?? undefined,
    read: () => {
      for (const input of inputs) if (input.checked) return input.value;
      return undefined;
    },
    write: (value) => {
      const text = displayText(value);
      for (const input of inputs) input.checked = input.value === text;
    },
  };
}

function selectWidget(ctx: WidgetContext, multiple: boolean): FormWidget {
  const select = ctx.doc.createElement('select');
  select.className = 'fs-select';
  select.id = ctx.id;
  if (multiple) select.multiple = true;
  const blank = ctx.doc.createElement('option');
  blank.value = '';
  blank.textContent = ctx.blankLabel;
  select.append(blank);
  for (const option of ctx.options) {
    const element = ctx.doc.createElement('option');
    element.value = option.value;
    element.textContent = option.label;
    select.append(element);
  }
  return {
    element: select,
    inputs: [],
    labelStyle: 'for',
    read: () => {
      if (multiple) {
        return Array.from(select.selectedOptions).map((option) => option.value);
      }
      return select.value === '' ? '' : select.value;
    },
    write: (value) => {
      if (multiple) {
        const chosen = Array.isArray(value) ? value.map((entry) => displayText(entry)) : [];
        for (const option of Array.from(select.options)) {
          option.selected = option.value !== '' && chosen.includes(option.value);
        }
        return;
      }
      const text = displayText(value);
      if (select.value !== text) select.value = text;
    },
  };
}

function checkboxWidget(ctx: WidgetContext): FormWidget {
  const { host, inputs } = optionElements(ctx, 'checkbox');
  host.id = ctx.id;
  return {
    element: host,
    inputs,
    labelStyle: 'legend',
    labelHost: host.querySelector('legend') ?? undefined,
    read: () => inputs.filter((input) => input.checked).map((input) => input.value),
    write: (value) => {
      const chosen = Array.isArray(value) ? value.map((entry) => displayText(entry)) : [];
      for (const input of inputs) input.checked = chosen.includes(input.value);
    },
  };
}

function fileWidget(ctx: WidgetContext, intent: RenderFileIntent): FormWidget {
  const input = textInput(ctx, 'file');
  const mime = intent.mime;
  if (mime !== undefined) input.accept = mime;
  return {
    element: input,
    inputs: [input],
    labelStyle: 'for',
    read: () => input.files?.[0]?.name ?? '',
    write: () => {
      // A file control cannot be written to; the name of the chosen file is the value.
    },
  };
}

/** A canvas when the host has one, a text control when it has not. */
function signatureWidget(ctx: WidgetContext): FormWidget {
  const canvas = ctx.doc.createElement('canvas');
  canvas.id = ctx.id;
  canvas.className = 'fs-signature';
  canvas.width = 320;
  canvas.height = 120;
  canvas.setAttribute('role', 'img');
  const context = canvas.getContext?.('2d') ?? null;
  if (context === null) return signatureFallback(ctx);
  let drawn = false;
  const paint = (event: MouseEvent): void => {
    const bounds = canvas.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    if (!drawn) {
      context.beginPath();
      context.moveTo(x, y);
      drawn = true;
    } else {
      context.lineTo(x, y);
    }
    context.stroke();
  };
  canvas.addEventListener('mousedown', (event) => {
    drawn = false;
    paint(event);
  });
  canvas.addEventListener('mousemove', (event) => {
    if (event.buttons === 1) paint(event);
  });
  return {
    element: canvas,
    inputs: [],
    labelStyle: 'for',
    read: () => {
      try {
        return canvas.toDataURL('image/png');
      } catch {
        return '';
      }
    },
    write: (value) => {
      const text = displayText(value);
      if (text.length === 0 || !text.startsWith('data:image')) return;
      const view = ctx.doc.defaultView;
      if (view === null || view === undefined) return;
      const image = new view.Image();
      image.addEventListener('load', () => {
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0);
      });
      image.src = text;
    },
  };
}

function signatureFallback(ctx: WidgetContext): FormWidget {
  const input = textInput(ctx, 'text');
  input.className = 'fs-input fs-signature-text';
  return {
    element: input,
    inputs: [input],
    labelStyle: 'for',
    read: () => input.value,
    write: (value) => setControlValue(input, displayText(value)),
  };
}

function locationWidget(ctx: WidgetContext): FormWidget {
  const host = ctx.doc.createElement('div');
  host.className = 'fs-location';
  host.id = ctx.id;
  const latitude = ctx.doc.createElement('input');
  latitude.type = 'number';
  latitude.step = 'any';
  latitude.className = 'fs-input';
  latitude.placeholder = 'latitude';
  const longitude = ctx.doc.createElement('input');
  longitude.type = 'number';
  longitude.step = 'any';
  longitude.className = 'fs-input';
  longitude.placeholder = 'longitude';
  const button = ctx.doc.createElement('button');
  button.type = 'button';
  button.className = 'fs-button';
  button.textContent = 'Use my location';
  button.addEventListener('click', () => {
    const view = ctx.doc.defaultView;
    const geolocation = view?.navigator?.geolocation;
    if (!geolocation || view === null || view === undefined) return;
    geolocation.getCurrentPosition((position) => {
      latitude.value = String(position.coords.latitude);
      longitude.value = String(position.coords.longitude);
      latitude.dispatchEvent(new view.Event('input', { bubbles: true }));
    });
  });
  host.append(latitude, longitude, button);
  return {
    element: host,
    inputs: [latitude, longitude],
    labelStyle: 'for',
    read: () => {
      if (latitude.value === '' && longitude.value === '') return undefined;
      return {
        latitude: latitude.value === '' ? null : Number(latitude.value),
        longitude: longitude.value === '' ? null : Number(longitude.value),
      };
    },
    write: (value) => {
      if (value === null || typeof value !== 'object') return;
      const record = value as { latitude?: unknown; longitude?: unknown };
      setControlValue(latitude, record.latitude === null || record.latitude === undefined ? '' : displayText(record.latitude));
      setControlValue(longitude, record.longitude === null || record.longitude === undefined ? '' : displayText(record.longitude));
    },
  };
}

/** Builds the control an intent maps to (§15.2). */
export function createWidget(ctx: WidgetContext): FormWidget {
  const intent = ctx.intent;
  switch (intent.intent) {
    case 'RenderTextInput':
      return textWidget(ctx, intent);
    case 'RenderNumberInput':
      return numberWidget(ctx, intent);
    case 'RenderToggle':
      return toggleWidget(ctx);
    case 'RenderDate':
      return dateWidget(ctx);
    case 'RenderChoice':
      return ctx.options.length > CHOICE_SELECT_THRESHOLD ? selectWidget(ctx, false) : radioWidget(ctx);
    case 'RenderMultiSelect':
      return ctx.options.length > CHOICE_SELECT_THRESHOLD ? selectWidget(ctx, true) : checkboxWidget(ctx);
    case 'RenderFile':
      return fileWidget(ctx, intent);
    case 'RenderSignature':
      return signatureWidget(ctx);
    case 'RenderLocation':
      return locationWidget(ctx);
    default:
      return plainTextWidget(ctx);
  }
}
