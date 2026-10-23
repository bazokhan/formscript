import React, { useState, useRef } from 'react';
import { useFormBuilder } from '../../context/FormBuilderContext';
import { useToast } from '../../context/ToastContext';
import { FormConfiguration, FORM_SCHEMA_VERSION } from '../../types/form';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../ui/dialog';
import { Plus, Edit, Trash2, Download, Upload, Search, Eye, Save } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { downloadFormJson, readFormFile } from '../../services/localFormPersistence';
import { validateFormConfigurationJson } from '../../lib/validateFormConfiguration';

export const FormList: React.FC = () => {
  const {
    forms,
    loadingForms,
    errorForms,
    createForm,
    getFormById,
    deleteForm,
  } = useFormBuilder();

  const { toast } = useToast();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [newForm, setNewForm] = useState<Partial<FormConfiguration>>({
    name: '',
    description: '',
    schemaVersion: FORM_SCHEMA_VERSION,
    sections: [],
    fields: [],
  });

  const handleAddForm = async () => {
    const name = newForm.name?.trim();
    if (!name) return;

    await createForm({
      ...newForm,
      name,
      schemaVersion: newForm.schemaVersion ?? FORM_SCHEMA_VERSION,
    });
    setIsAddDialogOpen(false);
    resetNewForm();
    toast({ variant: 'success', title: 'Created', description: 'Form created.' });
  };

  const handleDeleteForm = async (id: string) => {
    if (window.confirm('Are you sure you want to delete this form?')) {
      await deleteForm(id);
      toast({ description: 'Form deleted.' });
    }
  };

  const handleSelectForm = async (id: string) => {
    await getFormById(id);
    navigate('/editor');
  };

  const openPreview = (formId: string) => {
    navigate(`/preview?formId=${encodeURIComponent(formId)}`);
  };

  const resetNewForm = () => {
    setNewForm({
      name: '',
      description: '',
      schemaVersion: FORM_SCHEMA_VERSION,
      sections: [],
      fields: [],
    });
  };

  const handleImportFile: React.ChangeEventHandler<HTMLInputElement> = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await readFormFile(file);
      const result = validateFormConfigurationJson(text);
      if (!result.ok) {
        toast({
          variant: 'destructive',
          title: 'Invalid JSON',
          description: result.errors.join('; '),
        });
        return;
      }
      const { id: _id, ...rest } = result.data;
      await createForm({
        ...rest,
        name: `${rest.name} (imported)`,
        schemaVersion: rest.schemaVersion ?? FORM_SCHEMA_VERSION,
      });
      toast({ variant: 'success', title: 'Imported', description: 'Form added from file.' });
    } catch {
      toast({ variant: 'destructive', description: 'Could not read file.' });
    }
    e.target.value = '';
  };

  const filtered = forms.filter((f) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    if (f.name.toLowerCase().includes(q)) return true;
    if (f.description?.toLowerCase().includes(q)) return true;
    if (f.tags?.some((t) => t.toLowerCase().includes(q))) return true;
    return false;
  });

  if (loadingForms) {
    return <div className="p-6 text-muted-foreground">Loading forms…</div>;
  }

  if (errorForms) {
    return <div className="p-6 text-destructive">Error: {errorForms}</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-border/80 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Library</p>
          <h2 className="mt-1 text-3xl font-bold tracking-tight">Forms</h2>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground">
            Open the editor to change structure, or preview instantly — data already lives here as JSON.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={fileInputRef} type="file" accept=".json,application/json" className="hidden" onChange={handleImportFile} />
          <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
            <Upload className="mr-2 h-4 w-4" /> Import
          </Button>
          <Button size="sm" onClick={() => setIsAddDialogOpen(true)}>
            <Plus className="mr-2 h-4 w-4" /> Create form
          </Button>
        </div>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder="Search by name, description, or tag…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-muted/20 p-12 text-center">
          <p className="font-medium text-foreground">No forms match</p>
          <p className="mt-2 text-sm text-muted-foreground">Create a form or import JSON to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((form) => (
            <div
              key={form.id}
              className="flex flex-col rounded-2xl border border-border/80 bg-card p-5 shadow-sm transition hover:border-primary/35 hover:shadow-md"
            >
              <div className="mb-3 flex justify-between gap-2">
                <h3 className="text-lg font-semibold leading-tight">{form.name}</h3>
                <div className="flex shrink-0 gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Edit"
                    onClick={() => handleSelectForm(form.id)}
                  >
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Preview"
                    onClick={() => openPreview(form.id)}
                  >
                    <Eye className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Download JSON"
                    onClick={() => downloadFormJson(form, { includeManifest: true })}
                  >
                    <Download className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Delete"
                    onClick={() => handleDeleteForm(form.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              {form.description && <p className="mb-2 line-clamp-2 text-sm text-muted-foreground">{form.description}</p>}
              {form.tags && form.tags.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1">
                  {form.tags.map((t) => (
                    <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-xs">
                      {t}
                    </span>
                  ))}
                </div>
              )}
              <p className="mb-4 text-xs text-muted-foreground">
                v{form.schemaVersion} · {form.sections?.length || 0} sections · {form.fields?.length || 0} root fields
              </p>
              <div className="mt-auto flex flex-col gap-2 sm:flex-row">
                <Button className="flex-1" onClick={() => openPreview(form.id)}>
                  <Eye className="mr-2 h-4 w-4" />
                  Preview
                </Button>
                <Button variant="secondary" className="flex-1" onClick={() => handleSelectForm(form.id)}>
                  Edit
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create form</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label htmlFor="form-name" className="text-sm font-medium">
                Name
              </label>
              <Input
                id="form-name"
                value={newForm.name}
                onChange={(e) => setNewForm({ ...newForm, name: e.target.value })}
                placeholder="Form name"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="form-description" className="text-sm font-medium">
                Description
              </label>
              <Textarea
                id="form-description"
                value={newForm.description || ''}
                onChange={(e) => setNewForm({ ...newForm, description: e.target.value })}
                placeholder="Optional description"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddForm}>
              <Save className="mr-2 h-4 w-4" /> Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
