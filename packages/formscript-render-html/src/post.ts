import type { Assignment, Engine } from '@formscript/engine';
import { enclosingRepeat, type FieldModel, type FormModel } from '@formscript/engine';

/** The body a browser posts; a name may carry one value or several. */
export interface PostedBody {
  readonly [name: string]: string | string[] | undefined;
}

/** The change a repeat button asks for. */
export interface RepeatAction {
  readonly path: readonly string[];
  readonly op: 'add' | 'remove';
  /** The index the item is removed from; absent when one is added. */
  readonly index?: number;
}

/** What a posted body asks the engine to do. */
export interface PostedForm {
  /** The writes the body carries, in document order. */
  readonly assignments: readonly Assignment[];
  /** The change to the shape of a repeat, if the body asks for one. */
  readonly repeat: RepeatAction | null;
}

/** The name the repeat buttons post under. */
export const REPEAT_FIELD = '__fs_repeat';

/** The parts of a location control, which post under their own names. */
const LOCATION_PARTS = ['latitude', 'longitude'] as const;

/** The path of a field without the indices of the repeats it sits in. */
function modelPathOf(path: readonly string[]): string[] {
  return path.filter((segment) => !/^\d+$/.test(segment));
}

/** The instance paths of an entity: one per repeat instance it has. */
function instancePaths(
  entity: FieldModel,
  model: FormModel,
  counts: ReadonlyMap<string, number>,
): readonly (readonly string[])[] {
  const repeat = enclosingRepeat(model, entity.path);
  if (repeat === null) return [entity.path];
  const count = counts.get(repeat.path.join('.')) ?? 0;
  const expanded: string[][] = [];
  for (const repeatPath of instancePaths(repeat, model, counts)) {
    for (let index = 0; index < count; index += 1) {
      expanded.push([...repeatPath, String(index), ...entity.path.slice(repeat.path.length)]);
    }
  }
  return expanded;
}

/** The last value of a posted name. */
function lastValue(value: string | string[] | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (Array.isArray(value)) return value.length === 0 ? undefined : value[value.length - 1];
  return value;
}

/** The values of a posted name, without the empty ones. */
function listValue(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  const values = Array.isArray(value) ? value : [value];
  return values.filter((entry) => entry.length > 0);
}

/** The number a control posted, or `null` when it posted nothing. */
function numberValue(text: string | undefined): number | null {
  if (text === undefined || text.length === 0) return null;
  const parsed = Number(text);
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * Reads a posted body into the writes the engine takes.
 *
 * The body is read against the model, so a checkbox that was not ticked still
 * writes `false` and a multiple choice that chose nothing still writes an
 * empty list.
 */
export function readPostedForm(body: PostedBody, engine: Engine): PostedForm {
  const model = engine.model;
  const counts = new Map<string, number>();
  for (const repeat of engine.exportSnapshot().repeats) counts.set(repeat.path, repeat.count);

  const posted = new Map<string, string | string[] | undefined>();
  for (const [name, value] of Object.entries(body)) {
    if (name === REPEAT_FIELD) continue;
    posted.set(name, value);
  }
  const assignments: Assignment[] = [];
  const entities = model.entities.filter(
    (entity) => entity.kind === 'field' || entity.kind === 'choice',
  );

  for (const entity of entities) {
    const type = entity.type?.name;
    const isLocation = type === 'location' || type === 'geo';
    for (const instancePath of instancePaths(entity, model, counts)) {
      const name = instancePath.join('.');
      const raw = posted.get(name);
      if (isLocation) {
        const latitude = numberValue(lastValue(posted.get(`${name}.latitude`)));
        const longitude = numberValue(lastValue(posted.get(`${name}.longitude`)));
        if (latitude === null && longitude === null && raw === undefined) continue;
        assignments.push({
          path: instancePath,
          value: { latitude, longitude },
        });
        continue;
      }
      if (type === 'boolean') {
        const text = lastValue(raw);
        assignments.push({ path: instancePath, value: text === 'true' });
        continue;
      }
      if (type === 'array') {
        assignments.push({ path: instancePath, value: listValue(raw) });
        continue;
      }
      if (raw === undefined) continue;
      const text = lastValue(raw);
      if (text === undefined) continue;
      assignments.push({ path: instancePath, value: text, raw: text });
    }
  }

  return { assignments, repeat: readRepeatAction(body[REPEAT_FIELD]) };
}

/** The change the body asks a repeat to make. */
export function readRepeatAction(value: string | string[] | undefined): RepeatAction | null {
  const text = lastValue(value);
  if (text === undefined) return null;
  const parts = text.split(':');
  const op = parts[0];
  const path = parts[1];
  if (path === undefined) return null;
  if (op === 'add') return { path: path.split('.'), op: 'add' };
  if (op === 'remove') {
    const index = parts[2];
    if (index === undefined) return null;
    return { path: path.split('.'), op: 'remove', index: Number(index) };
  }
  return null;
}

/** The paths a posted body carries, without the indices of the repeats. */
export function postedModelPaths(body: PostedBody): string[][] {
  const paths: string[][] = [];
  for (const name of Object.keys(body)) {
    if (name === REPEAT_FIELD) continue;
    const segments = name.split('.');
    const last = segments[segments.length - 1];
    if (last !== undefined && (LOCATION_PARTS as readonly string[]).includes(last)) {
      paths.push(modelPathOf(segments.slice(0, -1)));
      continue;
    }
    paths.push(modelPathOf(segments));
  }
  return paths;
}
