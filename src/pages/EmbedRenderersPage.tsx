import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Loader2 } from 'lucide-react';
import { Button } from '../components/ui/button';
import { CodeSample } from '../components/docs/CodeSample';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '../components/ui/accordion';
import { useToast } from '../context/ToastContext';
import { EMBEDDABLE_RENDERER_FILES, EMBED_NPM_COMMAND } from '../data/embedRendererSources';

export const EmbedRenderersPage: React.FC = () => {
  const { toast } = useToast();
  const [zipping, setZipping] = useState(false);

  const downloadZip = async () => {
    setZipping(true);
    try {
      const JSZip = (await import('jszip')).default;
      const zip = new JSZip();
      for (const f of EMBEDDABLE_RENDERER_FILES) {
        zip.file(f.path, f.content);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'form-builder-renderer-source.zip';
      a.click();
      URL.revokeObjectURL(url);
      toast({ description: 'ZIP downloaded — merge `src/` into your project.' });
    } catch (e) {
      toast({
        variant: 'destructive',
        description: e instanceof Error ? e.message : 'Could not build ZIP.',
      });
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Embedding</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-foreground">Renderer source for your website</h1>
        <p className="mt-3 text-muted-foreground">
          This is the <span className="font-medium text-foreground">actual TypeScript, CSS, and JSON</span> used to
          render exported form configuration — not repo paths. Copy each file below, or download everything as a ZIP
          and merge <code className="rounded bg-muted px-1">src/</code> into your React project.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          <Link to="/preview" className="font-medium text-primary underline-offset-4 hover:underline">
            Live preview
          </Link>{' '}
          runs this same code.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={() => void downloadZip()} disabled={zipping} className="gap-2">
          {zipping ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Download all as ZIP
        </Button>
      </div>

      <CodeSample
        title="Dependencies to install in your app"
        description="Versions can match this project’s package.json; add Tailwind v4 + theme tokens if you use the bundled CSS as-is."
        code={EMBED_NPM_COMMAND}
        language="bash"
      />

      <div>
        <h2 className="text-lg font-semibold text-foreground">Files ({EMBEDDABLE_RENDERER_FILES.length})</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Expand a row to see the full file with syntax highlighting. Use Copy on each block to grab the source.
        </p>
        <Accordion type="multiple" className="mt-4 w-full rounded-xl border border-border/80 px-4">
          {EMBEDDABLE_RENDERER_FILES.map((f) => (
            <AccordionItem key={f.path} value={f.path}>
              <AccordionTrigger className="text-left text-sm hover:no-underline">
                <code className="break-all font-mono text-xs text-foreground">{f.path}</code>
              </AccordionTrigger>
              <AccordionContent className="pb-4 pt-0">
                <CodeSample code={f.content} language={f.language} />
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </div>
  );
};
