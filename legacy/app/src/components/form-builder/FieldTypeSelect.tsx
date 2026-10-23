import * as SelectPrimitive from '@radix-ui/react-select';
import type { FieldType, FieldTypeDefinition } from '../../types/form';
import { Check } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { cn } from '../../lib/utils';
import { FieldTypeIcon } from './fieldTypeIcons';
import { DEFAULT_FIELD_TYPE_ICON_BY_TYPE } from '../../lib/fieldTypeIconMeta';

const I = DEFAULT_FIELD_TYPE_ICON_BY_TYPE;

const FALLBACK: { type: FieldType; label: string; icon: string }[] = [
  { type: 'text', label: 'Text', icon: I.text },
  { type: 'textarea', label: 'Textarea', icon: I.textarea },
  { type: 'dropdown', label: 'Dropdown', icon: I.dropdown },
  { type: 'multiselect', label: 'Multiselect', icon: I.multiselect },
  { type: 'date', label: 'Date', icon: I.date },
  { type: 'datetime', label: 'Datetime', icon: I.datetime },
  { type: 'number', label: 'Number', icon: I.number },
  { type: 'checkbox', label: 'Checkbox', icon: I.checkbox },
  { type: 'radio', label: 'Radio', icon: I.radio },
  { type: 'switch', label: 'Switch', icon: I.switch },
  { type: 'file', label: 'File', icon: I.file },
  { type: 'color', label: 'Color', icon: I.color },
  { type: 'range', label: 'Range', icon: I.range },
  { type: 'email', label: 'Email', icon: I.email },
  { type: 'password', label: 'Password', icon: I.password },
  { type: 'tel', label: 'Telephone', icon: I.tel },
  { type: 'url', label: 'URL', icon: I.url },
  { type: 'hidden', label: 'Hidden', icon: I.hidden },
];

interface FieldTypeSelectProps {
  id?: string;
  value: FieldType | undefined;
  onChange: (t: FieldType) => void;
  fieldTypes: FieldTypeDefinition[];
  className?: string;
}

export function FieldTypeSelect({ id, value, onChange, fieldTypes, className }: FieldTypeSelectProps) {
  const list =
    fieldTypes.length > 0
      ? fieldTypes.map((ft) => ({
          type: ft.type,
          label: ft.name,
          icon: ft.icon,
        }))
      : FALLBACK;

  const selected = list.find((o) => o.type === value);
  const iconName = selected?.icon;

  return (
    <Select value={value} onValueChange={(v) => onChange(v as FieldType)}>
      <SelectTrigger id={id} className={cn('w-full', className)}>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {value ? (
            <FieldTypeIcon name={iconName} className="shrink-0 text-muted-foreground" size={16} />
          ) : null}
          <SelectValue placeholder="Select field type" />
        </div>
      </SelectTrigger>
      <SelectContent>
        {list.map((opt) => (
          <SelectPrimitive.Item
            key={opt.type}
            value={opt.type}
            className={cn(
              'relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50'
            )}
          >
            <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
              <SelectPrimitive.ItemIndicator>
                <Check className="h-4 w-4" />
              </SelectPrimitive.ItemIndicator>
            </span>
            <div className="flex items-center gap-2 pl-0.5">
              <FieldTypeIcon name={opt.icon} className="shrink-0 text-muted-foreground" size={16} />
              <SelectPrimitive.ItemText>{opt.label}</SelectPrimitive.ItemText>
            </div>
          </SelectPrimitive.Item>
        ))}
      </SelectContent>
    </Select>
  );
}
