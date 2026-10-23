import type { TypeRef } from '@formscript/ast';

export type TypeName =
  | 'any'
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'duration'
  | 'enum'
  | 'file'
  | 'signature'
  | 'location'
  | 'geo'
  | 'object'
  | 'array'
  | 'display';

export interface TypeBound {
  readonly min?: number;
  readonly max?: number;
}

export interface TypeDescriptor {
  readonly name: TypeName;
  /** The element type of an `array`. */
  readonly element?: TypeDescriptor;
  /** The declared keys of an `enum`. */
  readonly options?: readonly string[];
  /** The members of an `object`. */
  readonly members?: Readonly<Record<string, TypeDescriptor>>;
  readonly bound?: TypeBound;
  /** The declared format of a `date`, `datetime` or `duration`. */
  readonly format?: string;
}

export const ANY: TypeDescriptor = { name: 'any' };

export function scalar(name: TypeName): TypeDescriptor {
  return { name };
}

export function arrayOf(element: TypeDescriptor, bound?: TypeBound): TypeDescriptor {
  return { name: 'array', element, ...(bound ? { bound } : {}) };
}

/** The only two proper subtype relations in the lattice (Spec-5.1). */
const SUBTYPES: Readonly<Record<string, readonly string[]>> = {
  integer: ['number'],
  string: ['display'],
};

export function isSubtype(from: TypeDescriptor, to: TypeDescriptor): boolean {
  if (from.name === to.name) return true;
  if (to.name === 'any') return true;
  return (SUBTYPES[from.name] ?? []).includes(to.name);
}

/**
 * Whether a value of type `from` may be used where `to` is expected.
 * `any` is assignable to everything and is checked at runtime (Spec-5.21).
 */
export function isAssignable(from: TypeDescriptor, to: TypeDescriptor): boolean {
  if (from.name === 'any') return true;
  if (to.name === 'any') return true;
  return isSubtype(from, to);
}

/** The most specific type that admits both inputs, or `any` when there is none. */
export function join(left: TypeDescriptor, right: TypeDescriptor): TypeDescriptor {
  if (isSubtype(left, right)) return right;
  if (isSubtype(right, left)) return left;
  return ANY;
}

export function typeOfLiteral(literalKind: string): TypeDescriptor {
  switch (literalKind) {
    case 'integer':
      return scalar('integer');
    case 'number':
      return scalar('number');
    case 'string':
      return scalar('string');
    case 'boolean':
      return scalar('boolean');
    case 'date':
      return scalar('date');
    case 'datetime':
      return scalar('datetime');
    case 'duration':
      return scalar('duration');
    case 'null':
      return ANY;
    case 'inapplicable':
      return ANY;
    default:
      return ANY;
  }
}

/** Converts a parsed type reference into a type descriptor. */
export function typeRefToDescriptor(ref: TypeRef): TypeDescriptor {
  switch (ref.kind) {
    case 'any':
      return ANY;
    case 'scalar':
      return { name: ref.name, ...(ref.bound ? { bound: { ...ref.bound } } : {}) };
    case 'date-like':
      return { name: ref.name, ...(ref.format ? { format: ref.format } : {}) };
    case 'enum':
      return { name: 'enum', options: ref.options.map((option) => option.key) };
    case 'file':
      return { name: 'file' };
    case 'geo':
      return { name: 'geo', ...(ref.bound ? { bound: { ...ref.bound } } : {}) };
    case 'object':
      return {
        name: 'object',
        members: Object.fromEntries(
          ref.members.map((member) => [member.name, typeRefToDescriptor(member.type)]),
        ),
      };
    case 'array':
      return {
        name: 'array',
        element: typeRefToDescriptor(ref.element),
        ...(ref.bound ? { bound: { ...ref.bound } } : {}),
      };
    default:
      return ANY;
  }
}

export function describeType(type: TypeDescriptor): string {
  switch (type.name) {
    case 'array':
      return `array of ${type.element ? describeType(type.element) : 'any'}`;
    case 'enum':
      return `enum(${type.options?.join(', ') ?? ''})`;
    case 'object':
      return 'object';
    default:
      return type.name;
  }
}
