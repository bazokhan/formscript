import type { FieldType } from '../types/form';

/** Lucide export names allowed for field types (must match `fieldTypeIcons.tsx` entries). */
export const FIELD_TYPE_ICON_NAMES: readonly string[] = [
  'FormInput',
  'Type',
  'AlignLeft',
  'ScrollText',
  'List',
  'ListOrdered',
  'ListChecks',
  'ChevronDown',
  'Calendar',
  'CalendarClock',
  'Hash',
  'CheckSquare',
  'CircleDot',
  'ToggleLeft',
  'ToggleRight',
  'Upload',
  'Palette',
  'SlidersHorizontal',
  'Mail',
  'Lock',
  'KeyRound',
  'Phone',
  'Link2',
  'EyeOff',
  'Brackets',
  'Braces',
  'MapPin',
  'Image',
  'Paperclip',
  'FileText',
  'Asterisk',
] as const;

const ICON_SET = new Set(FIELD_TYPE_ICON_NAMES);

/** Default icon per field `type` when none is set or legacy value is unknown. */
export const DEFAULT_FIELD_TYPE_ICON_BY_TYPE: Record<FieldType, string> = {
  text: 'FormInput',
  textarea: 'ScrollText',
  dropdown: 'ChevronDown',
  multiselect: 'ListChecks',
  date: 'Calendar',
  datetime: 'CalendarClock',
  number: 'Hash',
  checkbox: 'CheckSquare',
  radio: 'CircleDot',
  switch: 'ToggleLeft',
  file: 'Upload',
  color: 'Palette',
  range: 'SlidersHorizontal',
  password: 'Lock',
  email: 'Mail',
  tel: 'Phone',
  url: 'Link2',
  hidden: 'EyeOff',
  custom: 'Brackets',
};

const LEGACY_ICON_ALIASES: Record<string, string> = {
  'text-cursor': 'FormInput',
  'chevron-down': 'ChevronDown',
  'calendar-clock': 'CalendarClock',
  calendar: 'Calendar',
};

/**
 * Map stored icon strings to a known Lucide name. Handles legacy kebab-case and a few aliases.
 */
export function normalizeFieldTypeIcon(icon?: string | null): string | undefined {
  if (!icon?.trim()) return undefined;
  const t = icon.trim();
  if (ICON_SET.has(t)) return t;
  const legacy = LEGACY_ICON_ALIASES[t.toLowerCase()];
  if (legacy && ICON_SET.has(legacy)) return legacy;
  const pascal = t
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join('');
  if (ICON_SET.has(pascal)) return pascal;
  return undefined;
}

export function resolveFieldTypeIcon(ft: { type: FieldType; icon?: string }): string {
  const normalized = normalizeFieldTypeIcon(ft.icon);
  if (normalized) return normalized;
  if (ft.icon === 'text') {
    return ft.type === 'textarea' ? 'ScrollText' : 'FormInput';
  }
  return DEFAULT_FIELD_TYPE_ICON_BY_TYPE[ft.type] ?? 'FormInput';
}
