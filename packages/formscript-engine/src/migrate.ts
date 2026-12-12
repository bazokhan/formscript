import type { Document } from '@formscript/ast';
import type { TypeDescriptor } from '@formscript/types';
import { Engine, type FormSnapshot, type SnapshotField } from './engine.js';
import { buildFormModel } from './model.js';

/**
 * Moving stored answers from one revision of a document to the next.
 *
 * A snapshot names fields by path and index, so a revision that keeps a field
 * keeps its answer; a revision that removes one, changes its type or shortens a
 * repeat leaves the answer with nowhere to go. This module moves what it can,
 * and says in a machine-readable list exactly what it could not move and why.
 *
 * It never guesses: an answer is carried only when the target document declares
 * the same path with the same type. Everything else is a loss with a reason,
 * because a silently dropped answer is the failure this exists to prevent.
 */

export type SnapshotLossReason = 'removed' | 'type-changed' | 'repeat-shortened';

export interface SnapshotLoss {
  /** The path of the field whose answer did not travel. */
  readonly path: string;
  /** The repeat instance, or 0 for a field outside a repeat. */
  readonly index: number;
  readonly reason: SnapshotLossReason;
  readonly detail: string;
}

export interface SnapshotMigration {
  /** A snapshot the target document can restore. */
  readonly snapshot: FormSnapshot;
  readonly losses: readonly SnapshotLoss[];
  readonly from: { readonly version: string; readonly profile: string };
  readonly to: { readonly version: string; readonly profile: string };
  /** Why the migrated snapshot cannot be restored at all, when that happens. */
  readonly refusal: string | null;
}

function sameType(left: TypeDescriptor | null, right: TypeDescriptor | null): boolean {
  if (left === null || right === null) return left === right;
  if (left.name !== right.name) return false;
  if (left.format !== right.format) return false;
  if (JSON.stringify(left.bound ?? null) !== JSON.stringify(right.bound ?? null)) return false;
  if (JSON.stringify(left.options ?? null) !== JSON.stringify(right.options ?? null)) return false;
  if ((left.element === undefined) !== (right.element === undefined)) return false;
  if (left.element && right.element && !sameType(left.element, right.element)) return false;
  const leftMembers = Object.keys(left.members ?? {});
  const rightMembers = Object.keys(right.members ?? {});
  if (leftMembers.length !== rightMembers.length) return false;
  for (const key of leftMembers) {
    const a = left.members?.[key];
    const b = right.members?.[key];
    if (!a || !b || !sameType(a, b)) return false;
  }
  return true;
}

/**
 * The repeat a field sits in, or `null` when it sits outside every repeat.
 *
 * A field inside a repeat keeps its own path in a snapshot and carries the
 * instance index, so the repeat it belongs to has to come from the model and
 * not from the path: an answer that lived in a repeat must never be carried
 * into a field of the same name that now sits outside one.
 */
function enclosingRepeatPath(
  model: ReturnType<typeof buildFormModel>,
  path: string,
): string | null {
  const entity = model.byKey.get(path);
  const repeat = entity?.repeatPath ?? null;
  return repeat === null || repeat.length === 0 ? null : repeat.join('.');
}

/**
 * Migrates `snapshot` from the document it was taken from to `to`.
 *
 * The result restores into `new Engine(to)`; `losses` lists every answer that
 * could not travel, in document order.
 */
export function migrateSnapshot(
  snapshot: FormSnapshot,
  from: Document,
  to: Document,
): SnapshotMigration {
  const fromModel = buildFormModel(from);
  const target = new Engine(to);
  const toModel = target.model;
  const losses: SnapshotLoss[] = [];

  // A snapshot names a field by its own path and an instance index, and the
  // model does not say which repeat an instance index belongs to. Until that is
  // settled, an answer that lived in a repeat cannot be told apart from a
  // top-level answer of the same name, so the migration refuses rather than
  // carrying it into the wrong field. The source snapshot comes back unchanged.
  const sourceRepeats = fromModel.entities.filter((entity) => entity.kind === 'repeat');
  if (sourceRepeats.length > 0) {
    return {
      snapshot,
      losses: [],
      from: { version: snapshot.version, profile: snapshot.profile },
      to: { version: toModel.version, profile: toModel.profile },
      refusal: `answers inside a repeat are not migrated yet: ${sourceRepeats
        .map((entity) => `'${entity.key}'`)
        .join(', ')}`,
    };
  }

  // 1. A repeat the target document does not have, or one it has with a smaller
  //    maximum, decides how many instances survive.
  const counts = new Map<string, number>();
  const repeats = snapshot.repeats.flatMap((repeat) => {
    const entity = toModel.byKey.get(repeat.path);
    if (!entity || entity.kind !== 'repeat') {
      losses.push({
        path: repeat.path,
        index: 0,
        reason: 'removed',
        detail: 'the target document declares no repeat at this path',
      });
      return [];
    }
    const max = entity.declaration?.max ?? null;
    const count = max === null ? repeat.count : Math.min(repeat.count, max);
    if (count < repeat.count) {
      losses.push({
        path: repeat.path,
        index: count,
        reason: 'repeat-shortened',
        detail: `the target document allows ${max} element(s) and the snapshot holds ${repeat.count}`,
      });
    }
    counts.set(repeat.path, count);
    return [{ path: repeat.path, count }];
  });

  // 2. Every field answer is carried only when the target declares the same path
  //    with the same type, inside a repeat instance that survived.
  const fields: SnapshotField[] = [];
  for (const field of snapshot.fields) {
    const entity = toModel.byKey.get(field.path);
    if (!entity || (entity.kind !== 'field' && entity.kind !== 'choice')) {
      losses.push({
        path: field.path,
        index: field.index,
        reason: 'removed',
        detail: 'the target document declares no field at this path',
      });
      continue;
    }
    const fromEntity = fromModel.byKey.get(field.path);
    if (!fromEntity || !sameType(fromEntity.type, entity.type)) {
      losses.push({
        path: field.path,
        index: field.index,
        reason: 'type-changed',
        detail: `the type changed from ${fromEntity?.type?.name ?? 'unknown'} to ${entity.type?.name ?? 'unknown'}`,
      });
      continue;
    }
    const fromRepeat = enclosingRepeatPath(fromModel, field.path);
    const toRepeat = enclosingRepeatPath(toModel, field.path);
    if (fromRepeat !== toRepeat) {
      losses.push({
        path: field.path,
        index: field.index,
        reason: 'removed',
        detail:
          fromRepeat === null
            ? `the answer now sits inside the repeat '${toRepeat}' and was not moved into it`
            : `the repeat '${fromRepeat}' no longer holds this field`,
      });
      continue;
    }
    const repeat = enclosingRepeatPath(toModel, field.path);
    const count = repeat === null ? null : counts.get(repeat);
    if (count !== undefined && count !== null && field.index >= count) continue;
    fields.push(field);
  }

  const relations = snapshot.relations.filter((relation) =>
    toModel.relations.some((declared) => declared.name === relation.name),
  );

  const migrated: FormSnapshot = {
    version: toModel.version,
    profile: toModel.profile,
    page: snapshot.page,
    fields,
    relations,
    repeats,
  };

  // 3. The target is the judge: a snapshot it refuses is not a migration.
  const restored = target.restore(migrated);
  const refusal = restored.committed
    ? null
    : (restored.diagnostics.map((item) => item.message).join('; ') || 'the target refused the snapshot');

  return {
    snapshot: migrated,
    losses,
    from: { version: snapshot.version, profile: snapshot.profile },
    to: { version: toModel.version, profile: toModel.profile },
    refusal,
  };
}
