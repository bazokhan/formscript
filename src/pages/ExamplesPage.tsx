import React from 'react';
import { Link } from 'react-router-dom';
import { SHOWCASE_FORMS } from '../data/showcaseForms';
import { Button } from '../components/ui/button';
import { ArrowRight, BookOpen, Eye, Pencil } from 'lucide-react';

export const ExamplesPage: React.FC = () => {
  return (
    <div className="space-y-8">
      <div className="border-b border-border/80 pb-6">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Gallery</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">Example forms</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Seeded JSON you can open in preview or the editor. Use them to exercise validations, runtime props,
          conditions, and async dropdowns.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {SHOWCASE_FORMS.map((form) => (
          <article
            key={form.id}
            className="flex flex-col rounded-2xl border border-border/80 bg-card p-5 shadow-sm transition hover:border-primary/30"
          >
            <h2 className="text-lg font-semibold text-foreground">{form.name}</h2>
            {form.description && <p className="mt-2 flex-1 text-sm text-muted-foreground">{form.description}</p>}
            {form.id === 'showcase-props' && (
              <div className="mt-3 rounded-lg border border-border/60 bg-muted/40 p-3 text-xs text-muted-foreground">
                <p className="font-medium text-foreground">Preview: Props JSON to try</p>
                <p className="mt-1 font-mono text-[11px] leading-relaxed">
                  Member: {'{}'} or {'{"userRole":"user"}'}
                  <br />
                  Admin: {'{"userRole":"admin","isAdmin":true}'}
                </p>
              </div>
            )}
            {form.tags && form.tags.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1">
                {form.tags.map((t) => (
                  <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                    {t}
                  </span>
                ))}
              </div>
            )}
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Button asChild size="sm" className="flex-1 gap-1">
                <Link to={`/preview?formId=${encodeURIComponent(form.id)}`}>
                  <Eye className="h-4 w-4" aria-hidden />
                  Preview
                </Link>
              </Button>
              <Button asChild variant="secondary" size="sm" className="flex-1 gap-1">
                <Link to={`/editor?formId=${encodeURIComponent(form.id)}`}>
                  <Pencil className="h-4 w-4" aria-hidden />
                  Edit
                </Link>
              </Button>
            </div>
          </article>
        ))}
      </div>

      <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20 p-6">
        <h3 className="font-semibold text-foreground">Cross-language contracts</h3>
        <p className="mt-2 text-sm text-muted-foreground">
          The same JSON can drive React, mobile, or server renderers. See the docs for Python and Java
          illustration snippets.
        </p>
        <Button asChild variant="outline" size="sm" className="mt-4 gap-2">
          <Link to="/docs">
            <BookOpen className="h-4 w-4" aria-hidden />
            Documentation
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </Button>
      </div>
    </div>
  );
};
