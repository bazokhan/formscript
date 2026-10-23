import { X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { Button } from './button';
import { cn } from '../../lib/utils';

export function ToastViewport() {
  const { toasts, dismiss } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-0 right-0 z-[100] flex max-h-screen w-full flex-col gap-2 p-4 sm:bottom-4 sm:right-4 sm:top-auto sm:max-w-[420px]"
      role="region"
      aria-label="Notifications"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={cn(
            'pointer-events-auto rounded-lg border bg-card p-4 pr-10 shadow-lg',
            t.variant === 'destructive' && 'border-destructive/50 bg-destructive/10',
            t.variant === 'success' && 'border-emerald-500/40 bg-emerald-500/10'
          )}
        >
          <div className="flex justify-between gap-2">
            <div>
              {t.title && <p className="text-sm font-semibold">{t.title}</p>}
              <p className="text-sm text-muted-foreground">{t.description}</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
