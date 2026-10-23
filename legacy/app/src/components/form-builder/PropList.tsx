import React, { useState } from 'react';
import { useFormBuilder } from '../../context/FormBuilderContext';
import { FormProp } from '../../types/form';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../ui/dialog';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '../ui/accordion';
import { Plus, Edit, Trash2, Save } from 'lucide-react';

type PropType = 'string' | 'number' | 'boolean' | 'array' | 'object';

export const PropList: React.FC = () => {
  const {
    props,
    loadingProps,
    errorProps,
    addProp,
    updateProp,
    deleteProp,
  } = useFormBuilder();

  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [currentProp, setCurrentProp] = useState<FormProp | null>(null);
  const [newProp, setNewProp] = useState<Partial<FormProp>>({
    name: '',
    type: 'string',
    description: '',
    defaultValue: '',
    isRequired: false,
  });

  const handleAddProp = async () => {
    if (!newProp.name || !newProp.type) return;

    await addProp(newProp as Omit<FormProp, 'id'>);
    setIsAddDialogOpen(false);
    resetNewProp();
  };

  const handleEditProp = async () => {
    if (!currentProp || !currentProp.id) return;

    await updateProp(currentProp.id, currentProp);
    setIsEditDialogOpen(false);
    setCurrentProp(null);
  };

  const handleDeleteProp = async (id: string) => {
    if (window.confirm('Are you sure you want to delete this prop?')) {
      await deleteProp(id);
    }
  };

  const resetNewProp = () => {
    setNewProp({
      name: '',
      type: 'string',
      description: '',
      defaultValue: '',
      isRequired: false,
    });
  };

  const openEditDialog = (prop: FormProp) => {
    setCurrentProp({ ...prop });
    setIsEditDialogOpen(true);
  };

  const getDefaultValueInput = (type: string, value: unknown, onChange: (value: unknown) => void) => {
    switch (type) {
      case 'string':
        return (
          <Input
            value={value as string || ''}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Enter default value"
          />
        );
      case 'number':
        return (
          <Input
            type="number"
            value={value as number || ''}
            onChange={(e) => onChange(Number(e.target.value))}
            placeholder="Enter default value"
          />
        );
      case 'boolean':
        return (
          <div className="flex items-center space-x-2">
            <input
              type="checkbox"
              checked={Boolean(value)}
              onChange={(e) => onChange(e.target.checked)}
              id="default-value-checkbox"
            />
            <label htmlFor="default-value-checkbox" className="text-sm">
              Default Value
            </label>
          </div>
        );
      case 'array':
        return (
          <Textarea
            value={Array.isArray(value) ? JSON.stringify(value) : '[]'}
            onChange={(e) => {
              try {
                onChange(JSON.parse(e.target.value));
              } catch {
                onChange([]);
              }
            }}
            placeholder="Enter JSON array"
          />
        );
      case 'object':
        return (
          <Textarea
            value={typeof value === 'object' && value !== null ? JSON.stringify(value) : '{}'}
            onChange={(e) => {
              try {
                onChange(JSON.parse(e.target.value));
              } catch {
                onChange({});
              }
            }}
            placeholder="Enter JSON object"
          />
        );
      default:
        return (
          <Input
            value={value as string || ''}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Enter default value"
          />
        );
    }
  };

  if (loadingProps) {
    return <div className="p-4">Loading props...</div>;
  }

  if (errorProps) {
    return <div className="p-4 text-red-500">Error: {errorProps}</div>;
  }

  return (
    <div className="p-4">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-2xl font-bold">Form Props</h2>
        <Button onClick={() => setIsAddDialogOpen(true)}>
          <Plus className="mr-2 h-4 w-4" /> Add Prop
        </Button>
      </div>

      {props.length === 0 ? (
        <div className="text-center p-8 border rounded-md">
          <p className="text-muted-foreground">No props available. Add your first prop!</p>
        </div>
      ) : (
        <Accordion type="multiple" className="w-full">
          {props.map((prop) => (
            <AccordionItem key={prop.id} value={prop.id}>
              <div className="flex items-center">
                <AccordionTrigger className="flex-1">
                  <div className="flex items-center">
                    <span className="font-medium">{prop.name}</span>
                    <span className="ml-2 text-sm text-muted-foreground">({prop.type})</span>
                  </div>
                </AccordionTrigger>
                <div className="flex space-x-2 mr-4">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditDialog(prop);
                    }}
                  >
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteProp(prop.id);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <AccordionContent>
                <div className="space-y-2 pl-4">
                  <p className="text-sm text-muted-foreground">{prop.description}</p>
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <div className="flex items-center">
                      <span className="text-sm font-medium mr-2">Type:</span>
                      <span>{prop.type}</span>
                    </div>
                    <div className="flex items-center">
                      <span className="text-sm font-medium mr-2">Required:</span>
                      <span>{prop.isRequired ? 'Yes' : 'No'}</span>
                    </div>
                    <div className="col-span-2 flex flex-wrap items-baseline gap-2">
                      <span className="text-sm font-medium">Default value</span>
                      <code className="rounded-md border border-border bg-muted px-2 py-1 text-sm font-mono text-foreground">
                        {typeof prop.defaultValue === 'object'
                          ? JSON.stringify(prop.defaultValue)
                          : String(prop.defaultValue)}
                      </code>
                    </div>
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}

      {/* Add Prop Dialog */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Prop</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label htmlFor="name" className="text-sm font-medium">
                Name
              </label>
              <Input
                id="name"
                value={newProp.name}
                onChange={(e) => setNewProp({ ...newProp, name: e.target.value })}
                placeholder="Enter prop name"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="type" className="text-sm font-medium">
                Type
              </label>
              <Select
                value={newProp.type}
                onValueChange={(value) => setNewProp({ ...newProp, type: value as PropType })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select prop type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="string">String</SelectItem>
                  <SelectItem value="number">Number</SelectItem>
                  <SelectItem value="boolean">Boolean</SelectItem>
                  <SelectItem value="array">Array</SelectItem>
                  <SelectItem value="object">Object</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {newProp.type === 'array' && (
              <div className="space-y-2">
                <label htmlFor="arrayItemType" className="text-sm font-medium">
                  Array Item Type
                </label>
                <Select
                  value={newProp.arrayItemType || 'string'}
                  onValueChange={(value) => setNewProp({ ...newProp, arrayItemType: value })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select array item type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="string">String</SelectItem>
                    <SelectItem value="number">Number</SelectItem>
                    <SelectItem value="boolean">Boolean</SelectItem>
                    <SelectItem value="object">Object</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {newProp.type === 'object' && (
              <div className="space-y-2">
                <label htmlFor="objectSchema" className="text-sm font-medium">
                  Object Schema (JSON)
                </label>
                <Textarea
                  id="objectSchema"
                  value={newProp.objectSchema || '{}'}
                  onChange={(e) => setNewProp({ ...newProp, objectSchema: e.target.value })}
                  placeholder="Enter object schema as JSON"
                  className="font-mono"
                />
                <p className="text-xs text-gray-500">
                  Example: {"{ \"name\": \"string\", \"age\": \"number\" }"}
                </p>
              </div>
            )}
            <div className="space-y-2">
              <label htmlFor="description" className="text-sm font-medium">
                Description
              </label>
              <Textarea
                id="description"
                value={newProp.description || ''}
                onChange={(e) => setNewProp({ ...newProp, description: e.target.value })}
                placeholder="Enter prop description"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="defaultValue" className="text-sm font-medium">
                Default Value
              </label>
              {getDefaultValueInput(newProp.type || 'string', newProp.defaultValue, (value) =>
                setNewProp({ ...newProp, defaultValue: value as string | number | boolean | Record<string, unknown> | unknown[] })
              )}
            </div>
            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="isRequired"
                checked={newProp.isRequired || false}
                onChange={(e) => setNewProp({ ...newProp, isRequired: e.target.checked })}
              />
              <label htmlFor="isRequired" className="text-sm">
                Required
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddProp}>
              <Save className="mr-2 h-4 w-4" /> Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Prop Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Prop</DialogTitle>
          </DialogHeader>
          {currentProp && (
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <label htmlFor="edit-name" className="text-sm font-medium">
                  Name
                </label>
                <Input
                  id="edit-name"
                  value={currentProp.name}
                  onChange={(e) => setCurrentProp({ ...currentProp, name: e.target.value })}
                  placeholder="Enter prop name"
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="edit-type" className="text-sm font-medium">
                  Type
                </label>
                <Select
                  value={currentProp.type}
                  onValueChange={(value) => setCurrentProp({ ...currentProp, type: value as PropType })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select prop type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="string">String</SelectItem>
                    <SelectItem value="number">Number</SelectItem>
                    <SelectItem value="boolean">Boolean</SelectItem>
                    <SelectItem value="array">Array</SelectItem>
                    <SelectItem value="object">Object</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label htmlFor="edit-description" className="text-sm font-medium">
                  Description
                </label>
                <Textarea
                  id="edit-description"
                  value={currentProp.description || ''}
                  onChange={(e) => setCurrentProp({ ...currentProp, description: e.target.value })}
                  placeholder="Enter prop description"
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="edit-defaultValue" className="text-sm font-medium">
                  Default Value
                </label>
                {getDefaultValueInput(currentProp.type, currentProp.defaultValue, (value) =>
                  setCurrentProp({ ...currentProp, defaultValue: value as string | number | boolean | Record<string, unknown> | unknown[] })
                )}
              </div>
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="edit-isRequired"
                  checked={currentProp.isRequired || false}
                  onChange={(e) => setCurrentProp({ ...currentProp, isRequired: e.target.checked })}
                />
                <label htmlFor="edit-isRequired" className="text-sm">
                  Required
                </label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleEditProp}>
              <Save className="mr-2 h-4 w-4" /> Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}; 