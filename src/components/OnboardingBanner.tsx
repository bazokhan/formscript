import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from './ui/button';
import { X } from 'lucide-react';

const STORAGE_KEY = 'forms.onboarding.dismissed';

export const OnboardingBanner: React.FC = () => {
  const [visible, setVisible] = useState(() => {
    if (typeof localStorage === 'undefined') return false;
    return !localStorage.getItem(STORAGE_KEY);
  });

  if (!visible) return null;

  const dismiss = () => {
    localStorage.setItem(STORAGE_KEY, '1');
    setVisible(false);
  };

  return (
    <div className="relative mb-8 rounded-xl border border-primary/30 bg-primary/5 px-4 py-4 pr-12 md:px-6">
      <button
        type="button"
        className="absolute right-3 top-3 rounded-md p-1 text-muted-foreground hover:bg-background"
        onClick={dismiss}
        aria-label="Dismiss"
      >
        <X className="h-4 w-4" />
      </button>
      <h2 className="text-lg font-semibold">Welcome to FormScript</h2>
      <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-muted-foreground">
        <li>
          <Link className="text-primary underline-offset-4 hover:underline" to="/forms">
            Create or import a form
          </Link>
        </li>
        <li>
          Edit structure first in the editor — details and props stay in collapsible sections below.
        </li>
        <li>
          Use <strong className="font-medium text-foreground">Preview</strong> on any form card,{' '}
          <strong className="font-medium text-foreground">Live preview</strong> in the editor, or the{' '}
          <Link className="text-primary underline-offset-4 hover:underline" to="/preview">
            full playground
          </Link>{' '}
          — no paste required when the JSON is already in the library.
        </li>
      </ol>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" asChild>
          <Link to="/forms">Go to forms</Link>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <Link to="/docs">Read the contract</Link>
        </Button>
      </div>
    </div>
  );
};
