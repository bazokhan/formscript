import React, { useState } from 'react';
import { Button } from '../ui/button';
import { Check, Copy } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { SyntaxHighlightedCode } from './SyntaxHighlightedCode';

interface CodeSampleProps {
  title?: string;
  /** Short line under the title (e.g. where the imported symbol is implemented). */
  description?: string;
  code: string;
  /** Prism language for highlighting (default: tsx). */
  language?: string;
  className?: string;
  /** Extra classes on the highlighted <pre> (e.g. responsive max-height in side-by-side layout). */
  syntaxClassName?: string;
}

export const CodeSample: React.FC<CodeSampleProps> = ({
  title,
  description,
  code,
  language = 'tsx',
  className,
  syntaxClassName,
}) => {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const copy = () => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    toast({ description: 'Copied to clipboard.' });
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={className}>
      {title && <p className="mb-1 text-sm font-medium text-foreground">{title}</p>}
      {description && <p className="mb-2 text-xs text-muted-foreground">{description}</p>}
      <div className="relative overflow-hidden rounded-lg border border-border/80">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="absolute right-2 top-2 z-10 h-8 gap-1 bg-card/80 text-muted-foreground shadow-sm backdrop-blur-sm dark:bg-card/90"
          onClick={copy}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
        <SyntaxHighlightedCode code={code} language={language} className={syntaxClassName} />
      </div>
    </div>
  );
};
