import { UNKNOWN, type Applicability, type Content } from '@formscript/types';

export type OverrideSource = 'computed' | 'manual';

/** The three stored axes of a field, plus its value and override source. */
export interface FieldRuntime {
  readonly content: Content;
  readonly touched: boolean;
  readonly applicability: Applicability;
  /** The value the field holds; the absence for an empty derived field. */
  readonly value: unknown;
  /** The retained raw input of an `unparsed` field (Spec-5.6). */
  readonly raw: string | null;
  readonly source: OverrideSource;
}

export function initialRuntime(): FieldRuntime {
  return {
    content: 'empty',
    touched: false,
    applicability: 'applicable',
    value: UNKNOWN,
    raw: null,
    source: 'computed',
  };
}

export function cloneRuntime(runtime: FieldRuntime): FieldRuntime {
  return { ...runtime };
}

/** The runtime state of a form: the content, touched flag and applicability of every field, the repeat counts, the relation holders and the override sources. */
export class RuntimeState {
  private readonly cells = new Map<string, FieldRuntime[]>();
  private readonly repeatCounts = new Map<string, number>();
  private readonly holders = new Map<string, string>();
  private readonly shadow = new Map<string, unknown>();

  cellCount(key: string): number {
    return this.cells.get(key)?.length ?? 0;
  }

  get(key: string, index: number): FieldRuntime {
    const cell = this.cells.get(key);
    const runtime = cell?.[index];
    return runtime ?? initialRuntime();
  }

  set(key: string, index: number, runtime: FieldRuntime): void {
    const cell = this.cells.get(key) ?? [];
    while (cell.length <= index) cell.push(initialRuntime());
    cell[index] = runtime;
    this.cells.set(key, cell);
  }

  /** Grows a cell to a count, keeping the values it already holds. */
  resize(key: string, count: number): void {
    const cell = this.cells.get(key) ?? [];
    while (cell.length < count) cell.push(initialRuntime());
    cell.length = count;
    this.cells.set(key, cell);
  }

  /** Removes the elements at an index and shifts the rest down (Spec-7.11). */
  splice(key: string, index: number, count: number): void {
    const cell = this.cells.get(key) ?? [];
    cell.splice(index, count);
    this.cells.set(key, cell);
  }

  /** Swaps two elements of a cell. */
  swap(key: string, left: number, right: number): void {
    const cell = this.cells.get(key) ?? [];
    const first = cell[left];
    const second = cell[right];
    if (first === undefined || second === undefined) return;
    cell[left] = second;
    cell[right] = first;
    this.cells.set(key, cell);
  }

  keys(): readonly string[] {
    return [...this.cells.keys()];
  }

  repeatCount(key: string): number {
    return this.repeatCounts.get(key) ?? 0;
  }

  setRepeatCount(key: string, count: number): void {
    this.repeatCounts.set(key, count);
  }

  repeatKeys(): readonly string[] {
    return [...this.repeatCounts.keys()];
  }

  holderOf(relation: string): string | null {
    return this.holders.get(relation) ?? null;
  }

  setHolder(relation: string, member: string): void {
    this.holders.set(relation, member);
  }

  holderEntries(): ReadonlyMap<string, string> {
    return this.holders;
  }

  /** The retained value of an inapplicable field (Spec-8.4). */
  shadowOf(key: string, index: number): unknown {
    const retained = this.shadow.get(`${key}#${index}`);
    if (retained !== undefined) return retained;
    const runtime = this.get(key, index);
    return runtime.content === 'value' ? runtime.value : null;
  }

  retainShadow(key: string, index: number, value: unknown): void {
    this.shadow.set(`${key}#${index}`, value);
  }

  clearShadow(key: string, index: number): void {
    this.shadow.delete(`${key}#${index}`);
  }
}
