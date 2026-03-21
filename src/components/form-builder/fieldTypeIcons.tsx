import { useMemo, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  AlignLeft,
  Asterisk,
  Braces,
  Brackets,
  Calendar,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  CircleDot,
  EyeOff,
  FileQuestion,
  FileText,
  FormInput,
  Hash,
  Image as ImageIcon,
  KeyRound,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Lock,
  Mail,
  MapPin,
  Paperclip,
  Palette,
  Phone,
  ScrollText,
  SlidersHorizontal,
  ToggleLeft,
  ToggleRight,
  Type,
  Upload,
} from 'lucide-react';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { cn } from '../../lib/utils';

/** Curated Lucide icons for field types; stored value is the export name (e.g. `FormInput`). Keep names in sync with `src/lib/fieldTypeIconMeta.ts`. */
export const FIELD_TYPE_ICON_ENTRIES: { name: string; Icon: LucideIcon }[] = [
  { name: 'FormInput', Icon: FormInput },
  { name: 'Type', Icon: Type },
  { name: 'AlignLeft', Icon: AlignLeft },
  { name: 'ScrollText', Icon: ScrollText },
  { name: 'List', Icon: List },
  { name: 'ListOrdered', Icon: ListOrdered },
  { name: 'ListChecks', Icon: ListChecks },
  { name: 'ChevronDown', Icon: ChevronDown },
  { name: 'Calendar', Icon: Calendar },
  { name: 'CalendarClock', Icon: CalendarClock },
  { name: 'Hash', Icon: Hash },
  { name: 'CheckSquare', Icon: CheckSquare },
  { name: 'CircleDot', Icon: CircleDot },
  { name: 'ToggleLeft', Icon: ToggleLeft },
  { name: 'ToggleRight', Icon: ToggleRight },
  { name: 'Upload', Icon: Upload },
  { name: 'Palette', Icon: Palette },
  { name: 'SlidersHorizontal', Icon: SlidersHorizontal },
  { name: 'Mail', Icon: Mail },
  { name: 'Lock', Icon: Lock },
  { name: 'KeyRound', Icon: KeyRound },
  { name: 'Phone', Icon: Phone },
  { name: 'Link2', Icon: Link2 },
  { name: 'EyeOff', Icon: EyeOff },
  { name: 'Brackets', Icon: Brackets },
  { name: 'Braces', Icon: Braces },
  { name: 'MapPin', Icon: MapPin },
  { name: 'Image', Icon: ImageIcon },
  { name: 'Paperclip', Icon: Paperclip },
  { name: 'FileText', Icon: FileText },
  { name: 'Asterisk', Icon: Asterisk },
];

const FIELD_TYPE_ICON_MAP: Record<string, LucideIcon> = Object.fromEntries(
  FIELD_TYPE_ICON_ENTRIES.map((e) => [e.name, e.Icon])
);

const FallbackIcon = FileQuestion;

export function FieldTypeIcon({
  name,
  className,
  size = 16,
}: {
  name?: string;
  className?: string;
  size?: number;
}) {
  const Icon = (name && FIELD_TYPE_ICON_MAP[name]) || FallbackIcon;
  return <Icon className={className} size={size} aria-hidden />;
}

export function FieldTypeIconPickerDialog({
  open,
  onOpenChange,
  value,
  onSelect,
  title = 'Choose icon',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string | undefined;
  onSelect: (iconName: string) => void;
  title?: string;
}) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FIELD_TYPE_ICON_ENTRIES;
    return FIELD_TYPE_ICON_ENTRIES.filter((e) => e.name.toLowerCase().includes(q));
  }, [query]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setQuery('');
      }}
    >
      <DialogContent className="max-h-[min(90vh,520px)] gap-0 overflow-hidden p-0 sm:max-w-md">
        <DialogHeader className="border-b border-border px-6 py-4">
          <DialogTitle>{title}</DialogTitle>
          <p className="text-sm text-muted-foreground">
            Pick a Lucide icon. The name is saved with the field type for previews elsewhere.
          </p>
          <Input
            className="mt-3"
            placeholder="Search by name…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </DialogHeader>
        <div className="max-h-[280px] overflow-y-auto px-4 py-3">
          <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-6">
            <button
              type="button"
              title="No icon"
              onClick={() => {
                onSelect('');
                onOpenChange(false);
              }}
              className={cn(
                'flex aspect-square flex-col items-center justify-center rounded-md border border-dashed border-border text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground',
                !value && 'ring-2 ring-primary ring-offset-2 ring-offset-background'
              )}
            >
              ∅
              <span className="mt-0.5 px-0.5 text-center leading-tight">None</span>
            </button>
            {filtered.map(({ name, Icon }) => (
              <button
                key={name}
                type="button"
                title={name}
                onClick={() => {
                  onSelect(name);
                  onOpenChange(false);
                }}
                className={cn(
                  'flex aspect-square flex-col items-center justify-center rounded-md border border-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground',
                  value === name && 'border-primary bg-primary/10 text-foreground ring-1 ring-primary'
                )}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden />
                <span className="mt-0.5 max-w-full truncate px-0.5 text-[9px] leading-tight text-center">
                  {name}
                </span>
              </button>
            ))}
          </div>
          {filtered.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">No icons match that search.</p>
          )}
        </div>
        <DialogFooter className="border-t border-border px-6 py-3 sm:justify-end">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
