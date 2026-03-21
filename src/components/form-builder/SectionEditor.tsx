import React, { useState } from 'react';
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
import { useFormBuilder } from '../../context/FormBuilderContext';
import { SectionConfiguration, FieldConfiguration, FieldTypeDefinition } from '../../types/form';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../ui/dialog';
import { Plus, Edit, Trash2, Save, GripVertical } from 'lucide-react';
import { FieldEditor } from './FieldEditor';
import { ConditionListEditor } from './ConditionListEditor';
import { FieldTypeSelect } from './FieldTypeSelect';
import { arrayMove } from '../../utils/form-utils';
import { cn } from '../../lib/utils';

function SortableSectionFieldBlock({
  field,
  sectionId,
}: {
  field: FieldConfiguration;
  sectionId: string;
}) {
  const { deleteField } = useFormBuilder();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: field.id,
  });
  const style = { transform: CSS.Transform.toString(transform), transition };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'rounded-md border border-border/60 p-4 transition-colors hover:bg-muted/30',
        isDragging && 'z-10 opacity-60 ring-2 ring-ring'
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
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
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            if (window.confirm('Are you sure you want to delete this field?')) {
              deleteField(sectionId, field.id);
            }
          }}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      <FieldEditor field={field} sectionId={sectionId} />
    </div>
  );
}

interface SectionEditorProps {
  section: SectionConfiguration;
  fieldTypes: FieldTypeDefinition[];
  /** Hide outer title row when section title is shown by parent (e.g. sortable card). */
  embedded?: boolean;
}

export const SectionEditor: React.FC<SectionEditorProps> = ({ section, fieldTypes, embedded }) => {
  const { updateSection, addField } = useFormBuilder();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );
  const [isAddFieldDialogOpen, setIsAddFieldDialogOpen] = useState(false);
  const [isEditSectionDialogOpen, setIsEditSectionDialogOpen] = useState(false);
  const [newField, setNewField] = useState<Partial<FieldConfiguration>>({
    type: 'text',
    name: '',
    label: '',
  });

  const handleUpdateSection = (updates: Partial<SectionConfiguration>) => {
    updateSection(section.id, updates);
  };

  const handleFieldDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = section.fields.findIndex((f) => f.id === active.id);
    const newIndex = section.fields.findIndex((f) => f.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    updateSection(section.id, { fields: arrayMove(section.fields, oldIndex, newIndex) });
  };

  const handleAddField = () => {
    if (!newField.name || !newField.type || !newField.label) return;

    addField(section.id, newField as Omit<FieldConfiguration, 'id'>);
    setIsAddFieldDialogOpen(false);
    resetNewField();
  };

  const resetNewField = () => {
    setNewField({
      type: 'text',
      name: '',
      label: '',
    });
  };

  return (
    <div className={`space-y-4 ${embedded ? '' : 'pl-4'}`}>
      {!embedded && (
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-medium text-foreground">{section.title}</h3>
            {section.description && <p className="text-sm text-muted-foreground">{section.description}</p>}
          </div>
          <div className="flex space-x-2">
            <Button variant="outline" size="sm" onClick={() => setIsEditSectionDialogOpen(true)}>
              <Edit className="mr-2 h-4 w-4" /> Edit Section
            </Button>
            <Button variant="outline" size="sm" onClick={() => setIsAddFieldDialogOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Add Field
            </Button>
          </div>
        </div>
      )}
      {embedded && (
        <div className="mb-3 flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => setIsEditSectionDialogOpen(true)}>
            <Edit className="mr-2 h-4 w-4" /> Edit section
          </Button>
          <Button variant="outline" size="sm" onClick={() => setIsAddFieldDialogOpen(true)}>
            <Plus className="mr-2 h-4 w-4" /> Add field
          </Button>
        </div>
      )}

      <div className="rounded-lg border bg-muted/20 p-4">
        <p className="mb-3 text-sm font-medium">Visibility</p>
        <div className="mb-3 flex flex-wrap gap-4 text-sm">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="radio"
              name={`vis-${section.id}`}
              checked={section.isVisible === undefined || section.isVisible === true}
              onChange={() => handleUpdateSection({ isVisible: undefined })}
            />
            Show (default)
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="radio"
              name={`vis-${section.id}`}
              checked={section.isVisible === false}
              onChange={() => handleUpdateSection({ isVisible: false })}
            />
            Always hidden
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="radio"
              name={`vis-${section.id}`}
              checked={Array.isArray(section.isVisible)}
              onChange={() => handleUpdateSection({ isVisible: [] })}
            />
            Conditional
          </label>
        </div>
        {Array.isArray(section.isVisible) && (
          <ConditionListEditor
            title="When all match, section is visible"
            conditions={section.isVisible}
            onChange={(next) => {
              if (Array.isArray(next)) handleUpdateSection({ isVisible: next });
            }}
          />
        )}
      </div>

      <div className="space-y-2">
        <div className="flex justify-between items-center">
          <h4 className="text-md font-medium">Fields</h4>
        </div>

        {section.fields.length > 0 ? (
          <DndContext
            id={`section-fields-${section.id}`}
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleFieldDragEnd}
          >
            <SortableContext
              items={section.fields.map((f) => f.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-4">
                {section.fields.map((field) => (
                  <SortableSectionFieldBlock key={field.id} field={field} sectionId={section.id} />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        ) : (
          <div className="rounded-md border border-dashed p-8 text-center">
            <p className="text-muted-foreground">No fields in this section. Add your first field!</p>
          </div>
        )}
      </div>

      {/* Add Field Dialog */}
      <Dialog open={isAddFieldDialogOpen} onOpenChange={setIsAddFieldDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Field to {section.title}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label htmlFor="field-name" className="text-sm font-medium">
                Name
              </label>
              <Input
                id="field-name"
                value={newField.name}
                onChange={(e) => setNewField({ ...newField, name: e.target.value })}
                placeholder="Enter field name (e.g. firstName)"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="field-label" className="text-sm font-medium">
                Label
              </label>
              <Input
                id="field-label"
                value={newField.label}
                onChange={(e) => setNewField({ ...newField, label: e.target.value })}
                placeholder="Enter field label (e.g. First Name)"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="field-type" className="text-sm font-medium">
                Type
              </label>
              <FieldTypeSelect
                id="field-type"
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
              <Save className="mr-2 h-4 w-4" /> Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Section Dialog */}
      <Dialog open={isEditSectionDialogOpen} onOpenChange={setIsEditSectionDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Section</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label htmlFor="section-title" className="text-sm font-medium">
                Title
              </label>
              <Input
                id="section-title"
                value={section.title}
                onChange={(e) => handleUpdateSection({ title: e.target.value })}
                placeholder="Enter section title"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="section-description" className="text-sm font-medium">
                Description
              </label>
              <Textarea
                id="section-description"
                value={section.description || ''}
                onChange={(e) => handleUpdateSection({ description: e.target.value })}
                placeholder="Enter section description"
              />
            </div>
            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="section-collapsible"
                checked={section.isCollapsible || false}
                onChange={(e) => handleUpdateSection({ isCollapsible: e.target.checked })}
              />
              <label htmlFor="section-collapsible" className="text-sm">
                Collapsible
              </label>
            </div>
            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="section-collapsed"
                checked={section.isCollapsed || false}
                onChange={(e) => handleUpdateSection({ isCollapsed: e.target.checked })}
              />
              <label htmlFor="section-collapsed" className="text-sm">
                Collapsed by Default
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditSectionDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => setIsEditSectionDialogOpen(false)}>
              <Save className="mr-2 h-4 w-4" /> Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}; 