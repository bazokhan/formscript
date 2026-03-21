import React, { useState, useEffect, useMemo } from 'react';
import {
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
  closestCenter,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useFormBuilder } from '../../context/FormBuilderContext';
import { useToast } from '../../context/ToastContext';
import {
  FieldConfiguration,
  SectionConfiguration,
  FormProp,
  FORM_SCHEMA_VERSION,
  FieldTypeDefinition,
} from '../../types/form';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '../ui/accordion';
import {
  Plus,
  Trash2,
  Save,
  Download,
  ExternalLink,
  Sparkles,
  ChevronLeft,
  Eye,
  Layers,
  GripVertical,
  MoreHorizontal,
  FileJson,
} from 'lucide-react';
import { FieldEditor } from './FieldEditor';
import { SectionEditor } from './SectionEditor';
import { FieldTypeSelect } from './FieldTypeSelect';
import { VanillaFormPreview } from './previews/VanillaFormPreview';
import { lintFormConfiguration, arrayMove, generateId } from '../../utils/form-utils';
import { validateFormConfigurationJson } from '../../lib/validateFormConfiguration';
import { downloadFormJson } from '../../services/localFormPersistence';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { cn } from '../../lib/utils';

function SortableSectionCard({
  section,
  fieldTypes,
  onDelete,
}: {
  section: SectionConfiguration;
  fieldTypes: FieldTypeDefinition[];
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section.id,
  });
  const style = { transform: CSS.Transform.toString(transform), transition };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'mb-1 rounded-xl border border-border/80 bg-card',
        isDragging && 'z-10 opacity-60 ring-2 ring-ring'
      )}
    >
      <details className="group" open>
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-medium text-foreground [&::-webkit-details-marker]:hidden">
          <button
            type="button"
            className="touch-none rounded p-1 text-muted-foreground hover:bg-muted"
            {...attributes}
            {...listeners}
            onClick={(e) => e.preventDefault()}
            aria-label="Drag to reorder section"
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <span className="min-w-0 flex-1 truncate text-left">
            {section.title}
            {section.description && (
              <span className="ml-2 text-sm font-normal text-muted-foreground">({section.description})</span>
            )}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="shrink-0"
            onClick={(e) => {
              e.preventDefault();
              onDelete();
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </summary>
        <div className="border-t border-border/60 px-4 pb-4 pt-2">
          <SectionEditor section={section} fieldTypes={fieldTypes} embedded />
        </div>
      </details>
    </div>
  );
}

function SortableRootFieldCard({
  field,
  onDelete,
}: {
  field: FieldConfiguration;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: field.id,
  });
  const style = { transform: CSS.Transform.toString(transform), transition };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'rounded-xl border border-border/60 bg-muted/10 p-4',
        isDragging && 'z-10 opacity-60 ring-2 ring-ring'
      )}
    >
      <div className="mb-2 flex justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <button
            type="button"
            className="touch-none mt-0.5 rounded p-1 text-muted-foreground hover:bg-muted"
            {...attributes}
            {...listeners}
            aria-label="Drag to reorder field"
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <span className="font-medium">{field.label}</span>
            <span className="ml-2 text-sm text-muted-foreground">({field.name})</span>
            <span className="ml-2 rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{field.type}</span>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={onDelete}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      <FieldEditor field={field} sectionId={null} />
    </div>
  );
}

export const FormEditor: React.FC = () => {
  const {
    currentForm,
    loadingForms,
    errorForms,
    updateForm,
    patchCurrentForm,
    addSection,
    deleteSection,
    addField,
    deleteField,
    getFormJson,
    setFormFromJson,
    fieldTypes,
    props: catalogProps,
    getFormById,
  } = useFormBuilder();

  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const formIdFromUrl = searchParams.get('formId');

  const [activeTab, setActiveTab] = useState<'build' | 'preview' | 'json'>('build');
  const [jsonValue, setJsonValue] = useState('');
  const [jsonLint, setJsonLint] = useState<string[]>([]);
  const [isAddSectionDialogOpen, setIsAddSectionDialogOpen] = useState(false);
  const [isAddFieldDialogOpen, setIsAddFieldDialogOpen] = useState(false);
  const [newSection, setNewSection] = useState<Partial<SectionConfiguration>>({
    title: '',
    description: '',
    fields: [],
    isCollapsible: true,
    isCollapsed: false,
  });
  const [newField, setNewField] = useState<Partial<FieldConfiguration>>({
    type: 'text',
    name: '',
    label: '',
  });
  const [runtimePropsJson, setRuntimePropsJson] = useState('{}');

  const editorSplitLayout = useMediaQuery('(min-width: 1280px)');

  const runtimePropsParsed = useMemo(() => {
    try {
      return JSON.parse(runtimePropsJson) as Record<string, unknown>;
    } catch {
      return null;
    }
  }, [runtimePropsJson]);

  const runtimePropsError =
    runtimePropsJson.trim() && runtimePropsParsed === null ? 'Invalid JSON for runtime props.' : null;

  useEffect(() => {
    if (currentForm) {
      setJsonValue(getFormJson());
      setJsonLint(lintFormConfiguration(currentForm));
    }
  }, [currentForm, getFormJson]);

  useEffect(() => {
    if (formIdFromUrl && (!currentForm || currentForm.id !== formIdFromUrl)) {
      void getFormById(formIdFromUrl);
    }
  }, [formIdFromUrl, getFormById, currentForm]);

  useEffect(() => {
    if (!loadingForms && !currentForm && !formIdFromUrl) {
      navigate('/forms');
    }
  }, [currentForm, loadingForms, navigate, formIdFromUrl]);

  // Wide layout merges Live preview into the Build column — hide orphan "preview" tab selection.
  useEffect(() => {
    if (editorSplitLayout && activeTab === 'preview') {
      setActiveTab('build');
    }
  }, [editorSplitLayout, activeTab]);

  const scrollToLivePreview = () => {
    document.getElementById('editor-live-preview')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );

  const handleSectionDragEnd = (event: DragEndEvent) => {
    if (!currentForm?.sections?.length) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = currentForm.sections.findIndex((s) => s.id === active.id);
    const newIndex = currentForm.sections.findIndex((s) => s.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    patchCurrentForm({ sections: arrayMove(currentForm.sections, oldIndex, newIndex) });
  };

  const handleRootFieldDragEnd = (event: DragEndEvent) => {
    if (!currentForm?.fields?.length) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = currentForm.fields.findIndex((f) => f.id === active.id);
    const newIndex = currentForm.fields.findIndex((f) => f.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    patchCurrentForm({ fields: arrayMove(currentForm.fields, oldIndex, newIndex) });
  };

  const handleAddSection = () => {
    if (!newSection.title) return;

    addSection({
      ...newSection,
      fields: [],
    } as Omit<SectionConfiguration, 'id'>);
    setIsAddSectionDialogOpen(false);
    resetNewSection();
  };

  const handleAddField = () => {
    if (!newField.name || !newField.type || !newField.label) return;

    addField(null, newField as Omit<FieldConfiguration, 'id'>);
    setIsAddFieldDialogOpen(false);
    resetNewField();
  };

  const resetNewSection = () => {
    setNewSection({
      title: '',
      description: '',
      fields: [],
      isCollapsible: true,
      isCollapsed: false,
    });
  };

  const resetNewField = () => {
    setNewField({
      type: 'text',
      name: '',
      label: '',
    });
  };

  const handleExportJson = () => {
    setJsonValue(getFormJson());
    setActiveTab('json');
  };

  const handleImportJson = () => {
    const result = validateFormConfigurationJson(jsonValue);
    if (!result.ok) {
      toast({
        variant: 'destructive',
        title: 'Invalid form JSON',
        description: result.errors.join('; '),
      });
      return;
    }
    setFormFromJson(jsonValue);
    toast({ variant: 'success', title: 'Imported', description: 'Form JSON applied.' });
    setActiveTab('build');
  };

  const handleFormatJson = () => {
    try {
      const parsed = JSON.parse(jsonValue);
      setJsonValue(JSON.stringify(parsed, null, 2));
    } catch {
      toast({ variant: 'destructive', description: 'Cannot format: invalid JSON' });
    }
  };

  const handleSaveForm = () => {
    if (currentForm) {
      void updateForm(currentForm.id, currentForm);
      toast({ variant: 'success', title: 'Saved', description: 'Form synced to local storage.' });
    }
  };

  const addPropFromCatalog = (catalogId: string) => {
    if (!currentForm) return;
    const p = catalogProps.find((c) => c.id === catalogId);
    if (!p) return;
    const next: FormProp = { ...p, id: generateId() };
    patchCurrentForm({ props: [...(currentForm.props || []), next] });
    toast({ description: `Attached prop “${p.name}”.` });
  };

  const removeFormProp = (id: string) => {
    if (!currentForm?.props) return;
    patchCurrentForm({ props: currentForm.props.filter((p) => p.id !== id) });
  };

  if (loadingForms) {
    return <div className="p-6 text-muted-foreground">Loading form…</div>;
  }

  if (errorForms && !currentForm) {
    return <div className="p-6 text-destructive">Error: {errorForms}</div>;
  }

  if (!currentForm) {
    return (
      <div className="p-8 text-center">
        <p className="mb-4 text-muted-foreground">No form selected.</p>
        <Button asChild>
          <Link to="/forms">Go to forms</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Primary toolbar — actions first, title editable */}
      <div className="sticky top-0 z-20 -mx-4 border-b border-border/80 bg-card/95 px-4 py-4 backdrop-blur supports-[backdrop-filter]:bg-card/80 md:-mx-6 md:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <Button variant="ghost" size="icon" className="mt-0.5 shrink-0" asChild aria-label="Back to forms">
              <Link to="/forms">
                <ChevronLeft className="h-5 w-5" />
              </Link>
            </Button>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-xs text-muted-foreground">
                Schema v{currentForm.schemaVersion ?? FORM_SCHEMA_VERSION} · {currentForm.id}
              </p>
              <Input
                className="h-auto border-transparent bg-transparent px-0 text-2xl font-bold tracking-tight shadow-none focus-visible:ring-1 focus-visible:ring-ring"
                value={currentForm.name}
                onChange={(e) => patchCurrentForm({ name: e.target.value })}
                aria-label="Form name"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            <Button size="sm" onClick={handleSaveForm}>
              <Save className="mr-2 h-4 w-4" />
              Save
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                if (editorSplitLayout) {
                  setActiveTab('build');
                  scrollToLivePreview();
                } else {
                  setActiveTab('preview');
                }
              }}
            >
              <Eye className="mr-2 h-4 w-4" />
              Live preview
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" aria-label="More actions">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem asChild>
                  <Link to={`/preview?formId=${encodeURIComponent(currentForm.id)}`} className="flex items-center">
                    <ExternalLink className="mr-2 h-4 w-4" />
                    Full-screen preview
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => downloadFormJson(currentForm, { includeManifest: true })}
                >
                  <Download className="mr-2 h-4 w-4" />
                  Export JSON
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleExportJson}>
                  <FileJson className="mr-2 h-4 w-4" />
                  View raw JSON
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {jsonLint.length > 0 && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-100">
          <p className="font-medium">Lint</p>
          <ul className="mt-1 list-inside list-disc">
            {jsonLint.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'build' | 'preview' | 'json')} className="w-full">
        <TabsList className="mb-2 grid h-auto w-full grid-cols-3 gap-1 sm:w-auto sm:inline-flex xl:grid-cols-2 xl:max-w-md">
          <TabsTrigger value="build" className="gap-2">
            <Layers className="h-4 w-4" aria-hidden />
            Build
          </TabsTrigger>
          <TabsTrigger value="preview" className="gap-2 xl:hidden">
            <Eye className="h-4 w-4" aria-hidden />
            Live preview
          </TabsTrigger>
          <TabsTrigger value="json">JSON</TabsTrigger>
        </TabsList>

        <TabsContent
          value="build"
          className="mt-6 xl:grid xl:grid-cols-[minmax(0,1fr)_min(26rem,38vw)] xl:items-start xl:gap-8 xl:space-y-0"
        >
          <div className="min-w-0 space-y-8">
          {/* 1 — Structure (primary) */}
          <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold tracking-tight">Structure</h3>
                <p className="text-sm text-muted-foreground">Sections and fields — this is what responders see.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="default" onClick={() => setIsAddSectionDialogOpen(true)}>
                  <Plus className="mr-2 h-4 w-4" />
                  Section
                </Button>
                <Button size="sm" variant="outline" onClick={() => setIsAddFieldDialogOpen(true)}>
                  <Plus className="mr-2 h-4 w-4" />
                  Root field
                </Button>
              </div>
            </div>

            <div className="space-y-6">
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sections</h4>
                {currentForm.sections && currentForm.sections.length > 0 ? (
                  <DndContext
                    id="form-editor-sections"
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleSectionDragEnd}
                  >
                    <SortableContext
                      items={currentForm.sections.map((s) => s.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      <div className="w-full space-y-2">
                        {currentForm.sections.map((section) => (
                          <SortableSectionCard
                            key={section.id}
                            section={section}
                            fieldTypes={fieldTypes}
                            onDelete={() => {
                              if (window.confirm('Delete this section and all fields inside it?')) {
                                deleteSection(section.id);
                              }
                            }}
                          />
                        ))}
                      </div>
                    </SortableContext>
                  </DndContext>
                ) : (
                  <p className="rounded-xl border border-dashed bg-muted/20 px-6 py-10 text-center text-sm text-muted-foreground">
                    No sections yet — add one to group fields.
                  </p>
                )}
              </div>

              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Fields outside sections
                </h4>
                {currentForm.fields && currentForm.fields.length > 0 ? (
                  <DndContext
                    id="form-editor-root-fields"
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleRootFieldDragEnd}
                  >
                    <SortableContext
                      items={currentForm.fields.map((f) => f.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      <div className="space-y-4">
                        {currentForm.fields.map((field) => (
                          <SortableRootFieldCard
                            key={field.id}
                            field={field}
                            onDelete={() => {
                              if (window.confirm('Delete this field?')) {
                                deleteField(null, field.id);
                              }
                            }}
                          />
                        ))}
                      </div>
                    </SortableContext>
                  </DndContext>
                ) : (
                  <p className="rounded-xl border border-dashed bg-muted/20 px-6 py-10 text-center text-sm text-muted-foreground">
                    No root-level fields — optional; most forms use sections.
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* 2 — Details & governance (collapsed by default) */}
          <Accordion type="multiple" className="space-y-2">
            <AccordionItem value="details" className="rounded-2xl border border-border/80 bg-card px-4 shadow-sm">
              <AccordionTrigger className="text-base font-semibold hover:no-underline">
                Form details &amp; tags
              </AccordionTrigger>
              <AccordionContent className="pb-4 pt-0">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2 md:col-span-2">
                    <label htmlFor="form-desc" className="text-sm font-medium">
                      Description
                    </label>
                    <Input
                      id="form-desc"
                      value={currentForm.description || ''}
                      onChange={(e) => patchCurrentForm({ description: e.target.value })}
                      placeholder="Short summary for your team"
                    />
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <label htmlFor="form-tags" className="text-sm font-medium">
                      Tags (comma-separated)
                    </label>
                    <Input
                      id="form-tags"
                      value={(currentForm.tags || []).join(', ')}
                      onChange={(e) =>
                        patchCurrentForm({
                          tags: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      placeholder="billing, security, …"
                    />
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="form-owner" className="text-sm font-medium">
                      Owner
                    </label>
                    <Input
                      id="form-owner"
                      value={currentForm.owner || ''}
                      onChange={(e) => patchCurrentForm({ owner: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="form-domain" className="text-sm font-medium">
                      Domain
                    </label>
                    <Input
                      id="form-domain"
                      value={currentForm.domain || ''}
                      onChange={(e) => patchCurrentForm({ domain: e.target.value })}
                    />
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="props" className="rounded-2xl border border-border/80 bg-card px-4 shadow-sm">
              <AccordionTrigger className="text-base font-semibold hover:no-underline">
                Runtime props
              </AccordionTrigger>
              <AccordionContent className="pb-4 pt-0">
                <div className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
                  <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                  <span>
                    Declare props consumers pass at render time. Add from the catalog or manage under{' '}
                    <Link to="/props" className="font-medium text-primary underline-offset-4 hover:underline">
                      Props
                    </Link>
                    .
                  </span>
                </div>
                <div className="mb-3 flex flex-wrap gap-2">
                  <select
                    className="rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) addPropFromCatalog(e.target.value);
                      e.target.value = '';
                    }}
                  >
                    <option value="">Add from catalog…</option>
                    {catalogProps.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.type})
                      </option>
                    ))}
                  </select>
                </div>
                {(currentForm.props?.length ?? 0) === 0 ? (
                  <p className="text-sm text-muted-foreground">No props attached.</p>
                ) : (
                  <ul className="space-y-2">
                    {currentForm.props?.map((p) => (
                      <li
                        key={p.id}
                        className="flex items-center justify-between rounded-lg border border-border/60 bg-muted/10 px-3 py-2 text-sm"
                      >
                        <span>
                          <span className="font-mono font-medium">{p.name}</span>
                          <span className="text-muted-foreground"> · {p.type}</span>
                        </span>
                        <Button type="button" variant="ghost" size="sm" onClick={() => removeFormProp(p.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </AccordionContent>
            </AccordionItem>
          </Accordion>
          </div>

          {/* Wide screens: sticky live preview beside Build */}
          <aside
            id="editor-live-preview"
            className="mt-8 hidden min-w-0 max-h-[calc(100vh-7rem)] flex-col gap-4 overflow-y-auto xl:sticky xl:top-20 xl:mt-0 xl:flex xl:self-start"
          >
            <div className="rounded-2xl border border-primary/20 bg-gradient-to-b from-primary/[0.06] to-card p-4 shadow-sm">
              <h3 className="text-sm font-semibold tracking-tight text-foreground">Live preview</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Updates as you edit — same renderer as the playground.
              </p>
            </div>
            <div className="space-y-2">
              <label htmlFor="editor-runtime-props-split" className="text-sm font-medium">
                Runtime props (JSON)
              </label>
              <Textarea
                id="editor-runtime-props-split"
                className="min-h-[100px] font-mono text-sm"
                value={runtimePropsJson}
                onChange={(e) => setRuntimePropsJson(e.target.value)}
                placeholder='{"userRole":"admin"}'
                spellCheck={false}
              />
              {runtimePropsError && <p className="text-sm text-destructive">{runtimePropsError}</p>}
            </div>
            <div className="overflow-hidden rounded-2xl border border-border/80 bg-card p-4 shadow-sm">
              {runtimePropsParsed ? (
                <VanillaFormPreview form={currentForm} props={runtimePropsParsed} />
              ) : (
                <p className="text-sm text-muted-foreground">Fix props JSON to render the preview.</p>
              )}
            </div>
          </aside>
        </TabsContent>

        <TabsContent value="preview" className="mt-6 space-y-4 xl:hidden">
          <p className="text-sm text-muted-foreground">
            Renders the same configuration as the standalone preview page. Adjust mock props to exercise conditions.
          </p>
          <div className="space-y-2">
            <label htmlFor="editor-runtime-props" className="text-sm font-medium">
              Runtime props (JSON)
            </label>
            <Textarea
              id="editor-runtime-props"
              className="min-h-[120px] font-mono text-sm"
              value={runtimePropsJson}
              onChange={(e) => setRuntimePropsJson(e.target.value)}
              placeholder='{"userRole":"admin"}'
              spellCheck={false}
            />
            {runtimePropsError && <p className="text-sm text-destructive">{runtimePropsError}</p>}
          </div>
          <div className="overflow-hidden rounded-2xl border border-border/80 bg-card p-4 shadow-sm">
            {runtimePropsParsed ? (
              <VanillaFormPreview form={currentForm} props={runtimePropsParsed} />
            ) : (
              <p className="text-sm text-muted-foreground">Fix props JSON to render the preview.</p>
            )}
          </div>
        </TabsContent>

        <TabsContent value="json" className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-semibold">Raw JSON</h3>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void navigator.clipboard.writeText(jsonValue);
                  toast({ description: 'Copied to clipboard.' });
                }}
              >
                Copy
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handleFormatJson}>
                Format
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setJsonValue(getFormJson())}>
                Refresh from editor
              </Button>
            </div>
          </div>
          {errorForms && <p className="text-sm text-destructive">{errorForms}</p>}
          <Textarea
            className="min-h-[420px] font-mono text-sm"
            value={jsonValue}
            onChange={(e) => setJsonValue(e.target.value)}
            spellCheck={false}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={handleImportJson}>
              Import JSON
            </Button>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={isAddSectionDialogOpen} onOpenChange={setIsAddSectionDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add section</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Title</label>
              <Input
                value={newSection.title}
                onChange={(e) => setNewSection({ ...newSection, title: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Description</label>
              <Textarea
                value={newSection.description || ''}
                onChange={(e) => setNewSection({ ...newSection, description: e.target.value })}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={newSection.isCollapsible || false}
                onChange={(e) => setNewSection({ ...newSection, isCollapsible: e.target.checked })}
              />
              Collapsible
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={newSection.isCollapsed || false}
                onChange={(e) => setNewSection({ ...newSection, isCollapsed: e.target.checked })}
              />
              Collapsed by default
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddSectionDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddSection}>
              <Save className="mr-2 h-4 w-4" /> Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isAddFieldDialogOpen} onOpenChange={setIsAddFieldDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add field (root level)</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Name</label>
              <Input
                value={newField.name}
                onChange={(e) => setNewField({ ...newField, name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Label</label>
              <Input
                value={newField.label}
                onChange={(e) => setNewField({ ...newField, label: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Type</label>
              <FieldTypeSelect
                value={newField.type}
                onChange={(t) => setNewField({ ...newField, type: t })}
                fieldTypes={fieldTypes}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddFieldDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddField}>
              <Save className="mr-2 h-4 w-4" /> Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
