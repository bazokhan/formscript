import React, { useState, useEffect, useCallback } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Textarea } from '../ui/textarea';
import { Button } from '../ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../ui/sheet';
import { FormikPreview } from './previews/FormikPreview';
import { ReactHookFormPreview } from './previews/ReactHookFormPreview';
import { VanillaFormPreview } from './previews/VanillaFormPreview';
import { FormConfiguration } from '../../types/form';
import { validateFormConfigurationJson } from '../../lib/validateFormConfiguration';
import { useFormBuilder } from '../../context/FormBuilderContext';
import { CodeSample } from '../docs/CodeSample';
import { PREVIEW_VANILLA_SNIPPET } from '../../docs/snippets/previewVanilla';
import { PREVIEW_FORMIK_SNIPPET } from '../../docs/snippets/previewFormik';
import { PREVIEW_RHF_SNIPPET } from '../../docs/snippets/previewRhf';
import { CROSS_LANG_PYTHON_SNIPPET } from '../../docs/snippets/crossLangPython';
import { CROSS_LANG_JAVA_SNIPPET } from '../../docs/snippets/crossLangJava';
import { JSON_CONTRACT_PORTING_SNIPPET } from '../../docs/snippets/jsonContractPorting';
import { Braces, FileJson, LayoutList, Settings2, Sparkles } from 'lucide-react';

/** Desktop: equal halves — preview | code (stacked on small screens). */
const previewCodeSplitLayout =
  'flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8';

const previewCodeSyntaxHeight =
  'max-h-[min(440px,58vh)] lg:max-h-[min(calc(100vh-9rem),820px)]';

export const FormPreview: React.FC = () => {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const formId = searchParams.get('formId');

  const { currentForm, getFormById, getFormJson, loadingForms, errorForms } = useFormBuilder();

  const [formJson, setFormJson] = useState('');
  const [parsedForm, setParsedForm] = useState<FormConfiguration | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [propsParseError, setPropsParseError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('vanilla');
  const [formProps, setFormProps] = useState('{}');
  const [parsedProps, setParsedProps] = useState<Record<string, unknown>>({});
  const [sheetJsonOpen, setSheetJsonOpen] = useState(false);
  const [sheetPropsOpen, setSheetPropsOpen] = useState(false);

  const applyParsedJson = useCallback((json: string) => {
    const result = validateFormConfigurationJson(json);
    if (!result.ok) {
      setParseError(result.errors.join('; '));
      setParsedForm(null);
      return false;
    }
    setParsedForm(result.data);
    setParseError(null);
    return true;
  }, []);

  useEffect(() => {
    const state = location.state as { formJson?: string } | null;
    if (state?.formJson) {
      setFormJson(state.formJson);
      applyParsedJson(state.formJson);
      return;
    }
    if (formId) {
      void getFormById(formId);
      return;
    }
    setFormJson('');
    setParsedForm(null);
    setParseError(null);
  }, [location.key, formId, getFormById, applyParsedJson]);

  useEffect(() => {
    const state = location.state as { formJson?: string } | null;
    if (state?.formJson) return;

    if (!formId || !currentForm || currentForm.id !== formId) return;
    const j = getFormJson();
    setFormJson(j);
    applyParsedJson(j);
  }, [location.key, formId, currentForm, getFormJson, applyParsedJson]);

  const handleParseJson = () => {
    if (applyParsedJson(formJson)) {
      setActiveTab('vanilla');
      setSheetJsonOpen(false);
    }
  };

  const handleParseProps = () => {
    try {
      const parsed = JSON.parse(formProps) as Record<string, unknown>;
      setParsedProps(parsed);
      setPropsParseError(null);
      setSheetPropsOpen(false);
    } catch {
      setPropsParseError('Invalid props JSON format');
    }
  };

  const loadingFromLibrary = Boolean(formId && loadingForms && !parsedForm);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-border/80 pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Playground</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight">Live preview</h2>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground">
            Pick a renderer, then use the side panels for raw JSON and runtime props. Full embed examples live under{' '}
            <span className="font-medium text-foreground">Code &amp; snippets</span> — import from{' '}
            <code className="rounded bg-muted px-1">src/runtime/index.ts</code>.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="gap-2" onClick={() => setSheetJsonOpen(true)}>
            <FileJson className="h-4 w-4" aria-hidden />
            Form JSON
          </Button>
          <Button variant="outline" size="sm" className="gap-2" onClick={() => setSheetPropsOpen(true)}>
            <Settings2 className="h-4 w-4" aria-hidden />
            Props
          </Button>
          <Button asChild variant="outline" size="sm" className="gap-2">
            <Link to="/forms">
              <LayoutList className="h-4 w-4" aria-hidden />
              Forms
            </Link>
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-primary/25 bg-primary/[0.06] p-4 shadow-sm">
        <p className="font-medium text-foreground">Use these renderers on your own site</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Copy the <span className="text-foreground">full TypeScript source</span> (or download a ZIP) — everything
          needed to turn exported JSON into a live form, not just import paths.
        </p>
        <Button asChild className="mt-3" variant="default">
          <Link to="/embed/renderers">Get renderer source — copy or ZIP</Link>
        </Button>
      </div>

      {loadingFromLibrary && (
        <div className="rounded-xl border border-dashed bg-muted/30 px-4 py-8 text-center text-sm text-muted-foreground">
          Loading form from library…
        </div>
      )}

      {formId && errorForms && !parsedForm && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {errorForms}
        </div>
      )}

      <Sheet open={sheetJsonOpen} onOpenChange={setSheetJsonOpen}>
        <SheetContent side="right" className="w-full sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>Form JSON</SheetTitle>
            <SheetDescription>
              Paste or edit configuration, then apply to refresh all renderer previews.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-6 flex flex-1 flex-col gap-4 overflow-hidden">
            <Textarea
              className="min-h-[280px] flex-1 font-mono text-sm"
              value={formJson}
              onChange={(e) => setFormJson(e.target.value)}
              placeholder='Paste form JSON, or use ?formId=… from the library'
              spellCheck={false}
            />
            {parseError && <p className="text-sm text-destructive">{parseError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" type="button" onClick={() => setSheetJsonOpen(false)}>
                Cancel
              </Button>
              <Button type="button" onClick={handleParseJson}>
                Apply to preview
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={sheetPropsOpen} onOpenChange={setSheetPropsOpen}>
        <SheetContent side="right" className="w-full sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Runtime props</SheetTitle>
            <SheetDescription>
              JSON object passed to condition evaluation (e.g. <code className="rounded bg-muted px-1">userRole</code>
              , <code className="rounded bg-muted px-1">isAdmin</code>).
            </SheetDescription>
          </SheetHeader>
          <div className="mt-6 flex flex-col gap-4">
            <Textarea
              className="min-h-[200px] font-mono text-sm"
              value={formProps}
              onChange={(e) => setFormProps(e.target.value)}
              placeholder='{"userRole":"admin","isAdmin":true}'
              spellCheck={false}
            />
            {propsParseError && <p className="text-sm text-destructive">{propsParseError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" type="button" onClick={() => setSheetPropsOpen(false)}>
                Cancel
              </Button>
              <Button type="button" onClick={handleParseProps}>
                Apply props
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="mb-4 flex h-auto flex-wrap gap-1">
          <TabsTrigger value="vanilla" disabled={!parsedForm} className="gap-1.5">
            <Sparkles className="h-3.5 w-3.5" aria-hidden />
            Vanilla
          </TabsTrigger>
          <TabsTrigger value="formik" disabled={!parsedForm}>
            Formik
          </TabsTrigger>
          <TabsTrigger value="react-hook-form" disabled={!parsedForm}>
            React Hook Form
          </TabsTrigger>
          <TabsTrigger value="snippets" className="gap-1.5">
            <Braces className="h-3.5 w-3.5" aria-hidden />
            Code &amp; snippets
          </TabsTrigger>
        </TabsList>

        <TabsContent value="vanilla">
          {parsedForm ? (
            <div className={previewCodeSplitLayout}>
              <div className="min-w-0 rounded-xl border border-border/80 bg-card p-4 shadow-sm">
                <VanillaFormPreview form={parsedForm} props={parsedProps} />
              </div>
              <CodeSample
                className="min-w-0 lg:sticky lg:top-20 lg:self-start"
                syntaxClassName={previewCodeSyntaxHeight}
                title="Full page example (Vanilla renderer)"
                description="Imports FormRendererVanilla from src/runtime — same implementation as this preview."
                code={PREVIEW_VANILLA_SNIPPET}
                language="tsx"
              />
            </div>
          ) : (
            <EmptyState />
          )}
        </TabsContent>

        <TabsContent value="formik">
          {parsedForm ? (
            <div className={previewCodeSplitLayout}>
              <div className="min-w-0 rounded-xl border border-border/80 bg-card p-4 shadow-sm">
                <FormikPreview form={parsedForm} props={parsedProps} />
              </div>
              <CodeSample
                className="min-w-0 lg:sticky lg:top-20 lg:self-start"
                syntaxClassName={previewCodeSyntaxHeight}
                title="Full page example (Formik renderer)"
                description="FormRendererFormik maps to src/components/form-builder/previews/FormikPreview.tsx"
                code={PREVIEW_FORMIK_SNIPPET}
                language="tsx"
              />
            </div>
          ) : (
            <EmptyPreview />
          )}
        </TabsContent>

        <TabsContent value="react-hook-form">
          {parsedForm ? (
            <div className={previewCodeSplitLayout}>
              <div className="min-w-0 rounded-xl border border-border/80 bg-card p-4 shadow-sm">
                <ReactHookFormPreview form={parsedForm} props={parsedProps} />
              </div>
              <CodeSample
                className="min-w-0 lg:sticky lg:top-20 lg:self-start"
                syntaxClassName={previewCodeSyntaxHeight}
                title="Full page example (React Hook Form renderer)"
                description="FormRendererReactHookForm maps to src/components/form-builder/previews/ReactHookFormPreview.tsx"
                code={PREVIEW_RHF_SNIPPET}
                language="tsx"
              />
            </div>
          ) : (
            <EmptyPreview />
          )}
        </TabsContent>

        <TabsContent value="snippets" className="space-y-8">
          <div>
            <h3 className="text-lg font-semibold text-foreground">React: render exported JSON</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Need the <span className="font-medium text-foreground">actual renderer source files</span> (not just
              examples)?{' '}
              <Link to="/embed/renderers" className="font-medium text-primary underline-offset-4 hover:underline">
                Copy or download the full source
              </Link>
              . Below: starter pages that import from <code className="rounded bg-muted px-1">src/runtime/index.ts</code>
              .
            </p>
            <div className="mt-4 space-y-6">
              <CodeSample
                title="Vanilla (no form library)"
                description="Loads JSON, validates, passes form + runtime props."
                code={PREVIEW_VANILLA_SNIPPET}
                language="tsx"
              />
              <CodeSample
                title="Formik"
                description="Same JSON contract; FormRendererFormik wraps the Formik preview implementation."
                code={PREVIEW_FORMIK_SNIPPET}
                language="tsx"
              />
              <CodeSample
                title="React Hook Form"
                description="Same JSON contract; FormRendererReactHookForm wraps the RHF preview implementation."
                code={PREVIEW_RHF_SNIPPET}
                language="tsx"
              />
            </div>
          </div>
          <div>
            <h3 className="text-lg font-semibold text-foreground">JSON contract &amp; porting</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              The export from the builder is the portable artifact — validate once, render in React, mirror types on
              other stacks.
            </p>
            <div className="mt-4 space-y-6">
              <CodeSample
                title="Workflow (schema + validation)"
                code={JSON_CONTRACT_PORTING_SNIPPET}
                language="typescript"
              />
            </div>
          </div>
          <div>
            <h3 className="text-lg font-semibold text-foreground">Other languages (illustrative)</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Same JSON file — model a subset on the server for validation, codegen, or hand-written forms. Not run in
              this app.
            </p>
            <div className="mt-4 space-y-6">
              <CodeSample title="Python (Pydantic-style)" code={CROSS_LANG_PYTHON_SNIPPET} language="python" />
              <CodeSample title="Java (records + Jakarta Validation)" code={CROSS_LANG_JAVA_SNIPPET} language="java" />
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
};

function EmptyState() {
  return (
    <div className="rounded-xl border border-dashed bg-muted/20 px-6 py-14 text-center">
      <p className="text-sm font-medium text-foreground">No form loaded yet</p>
      <p className="mt-2 text-sm text-muted-foreground">
        Open <span className="font-medium">Form JSON</span> to paste configuration, pick a form from{' '}
        <Link to="/forms" className="text-primary underline-offset-4 hover:underline">
          Forms
        </Link>
        , or visit{' '}
        <Link to="/examples" className="text-primary underline-offset-4 hover:underline">
          Examples
        </Link>
        .
      </p>
    </div>
  );
}

function EmptyPreview() {
  return (
    <div className="rounded-xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">
      Load or paste a valid form JSON first.
    </div>
  );
}
