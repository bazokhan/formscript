/** The attribute that carries an element's reconciliation key. */
export const KEY_ATTRIBUTE = 'data-fs-key';

/** A keyed description of one element the renderer owns. */
export interface ElementSpec {
  /** The identity of the element; it survives a re-render (Spec-15.4). */
  readonly key: string;
  /** Builds the element the first time it is needed. */
  readonly create: () => HTMLElement;
  /** Refreshes the element from the engine's current state. */
  readonly update: (element: HTMLElement) => void;
}

/**
 * Reconciles the children of `parent` with `specs`.
 *
 * An element whose key survives is reused and updated in place, so the focus and
 * the caret of the person typing survive a state propagation (Spec-15.5).
 */
export function reconcile(parent: HTMLElement, specs: readonly ElementSpec[]): void {
  const existing = new Map<string, HTMLElement>();
  for (const child of Array.from(parent.children)) {
    const key = child.getAttribute(KEY_ATTRIBUTE);
    if (key !== null) existing.set(key, child as HTMLElement);
  }

  const wanted = new Set(specs.map((spec) => spec.key));
  for (const [key, element] of [...existing]) {
    if (wanted.has(key)) continue;
    element.remove();
    existing.delete(key);
  }

  let cursor = 0;
  for (const spec of specs) {
    let element = existing.get(spec.key);
    if (element === undefined) {
      element = spec.create();
      element.setAttribute(KEY_ATTRIBUTE, spec.key);
    }
    spec.update(element);
    const current = parent.children[cursor] ?? null;
    if (current !== element) parent.insertBefore(element, current);
    cursor += 1;
  }
}

/** Sets a control's value, keeping the caret where it was when the text changed. */
export function setControlValue(input: HTMLInputElement, next: string): void {
  if (input.value === next) return;
  const start = input.selectionStart;
  const end = input.selectionEnd;
  input.value = next;
  if (start === null || end === null) return;
  const length = next.length;
  try {
    input.setSelectionRange(Math.min(start, length), Math.min(end, length));
  } catch {
    // A control whose type has no selection (number, date, checkbox) cannot keep a caret.
  }
}
