import React, { useState } from 'react';
import { useFormBuilder } from '../../context/FormBuilderContext';
import { FieldTypeDefinition, FieldType } from '../../types/form';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../ui/dialog';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '../ui/accordion';
import { Plus, Edit, Trash2, Save } from 'lucide-react';
import { FieldTypeIcon, FieldTypeIconPickerDialog } from './fieldTypeIcons';

export const FieldTypeList: React.FC = () => {
  const {
    fieldTypes,
    loadingFieldTypes,
    errorFieldTypes,
    addFieldType,
    updateFieldType,
    deleteFieldType,
  } = useFormBuilder();

  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [iconPickerFor, setIconPickerFor] = useState<null | 'add' | 'edit'>(null);
  const [currentFieldType, setCurrentFieldType] = useState<FieldTypeDefinition | null>(null);
  const [newFieldType, setNewFieldType] = useState<Partial<FieldTypeDefinition>>({
    name: '',
    type: 'text',
    description: '',
    icon: '',
    supportsOptions: false,
    supportsValidation: false,
    supportsPlaceholder: false,
    supportsHelperText: false,
    supportsDefaultValue: false,
    supportsCustomProps: false,
    isAsync: false,
  });

  const handleAddFieldType = async () => {
    if (!newFieldType.name || !newFieldType.type) return;

    await addFieldType(newFieldType as Omit<FieldTypeDefinition, 'id'>);
    setIsAddDialogOpen(false);
    resetNewFieldType();
  };

  const handleEditFieldType = async () => {
    if (!currentFieldType || !currentFieldType.id) return;

    await updateFieldType(currentFieldType.id, currentFieldType);
    setIsEditDialogOpen(false);
    setCurrentFieldType(null);
  };

  const handleDeleteFieldType = async (id: string) => {
    if (window.confirm('Are you sure you want to delete this field type?')) {
      await deleteFieldType(id);
    }
  };

  const resetNewFieldType = () => {
    setNewFieldType({
      name: '',
      type: 'text',
      description: '',
      icon: '',
      supportsOptions: false,
      supportsValidation: false,
      supportsPlaceholder: false,
      supportsHelperText: false,
      supportsDefaultValue: false,
      supportsCustomProps: false,
      isAsync: false,
    });
  };

  const openEditDialog = (fieldType: FieldTypeDefinition) => {
    setCurrentFieldType({ ...fieldType });
    setIsEditDialogOpen(true);
  };

  if (loadingFieldTypes) {
    return <div className="p-4">Loading field types...</div>;
  }

  if (errorFieldTypes) {
    return <div className="p-4 text-red-500">Error: {errorFieldTypes}</div>;
  }

  return (
    <div className="p-4">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-2xl font-bold">Field Types</h2>
        <Button onClick={() => setIsAddDialogOpen(true)}>
          <Plus className="mr-2 h-4 w-4" /> Add Field Type
        </Button>
      </div>

      {fieldTypes.length === 0 ? (
        <div className="text-center p-8 border rounded-md">
          <p className="text-muted-foreground">No field types available. Add your first field type!</p>
        </div>
      ) : (
        <Accordion type="multiple" className="w-full">
          {fieldTypes.map((fieldType) => (
            <AccordionItem key={fieldType.id} value={fieldType.id}>
              <div className="flex items-center">
                <AccordionTrigger className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/50">
                      <FieldTypeIcon name={fieldType.icon} className="text-foreground" size={18} />
                    </span>
                    <span className="font-medium">{fieldType.name}</span>
                    <span className="text-sm text-muted-foreground">({fieldType.type})</span>
                  </div>
                </AccordionTrigger>
                <div className="flex space-x-2 mr-4">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditDialog(fieldType);
                    }}
                  >
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteFieldType(fieldType.id);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <AccordionContent>
                <div className="space-y-2 pl-4">
                  <p className="text-sm text-muted-foreground">{fieldType.description}</p>
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <div className="flex items-center">
                      <span className="text-sm font-medium mr-2">Supports Options:</span>
                      <span>{fieldType.supportsOptions ? 'Yes' : 'No'}</span>
                    </div>
                    <div className="flex items-center">
                      <span className="text-sm font-medium mr-2">Supports Validation:</span>
                      <span>{fieldType.supportsValidation ? 'Yes' : 'No'}</span>
                    </div>
                    <div className="flex items-center">
                      <span className="text-sm font-medium mr-2">Supports Placeholder:</span>
                      <span>{fieldType.supportsPlaceholder ? 'Yes' : 'No'}</span>
                    </div>
                    <div className="flex items-center">
                      <span className="text-sm font-medium mr-2">Supports Helper Text:</span>
                      <span>{fieldType.supportsHelperText ? 'Yes' : 'No'}</span>
                    </div>
                    <div className="flex items-center">
                      <span className="text-sm font-medium mr-2">Supports Default Value:</span>
                      <span>{fieldType.supportsDefaultValue ? 'Yes' : 'No'}</span>
                    </div>
                    <div className="flex items-center">
                      <span className="text-sm font-medium mr-2">Supports Custom Props:</span>
                      <span>{fieldType.supportsCustomProps ? 'Yes' : 'No'}</span>
                    </div>
                    <div className="flex items-center">
                      <span className="text-sm font-medium mr-2">Is Async:</span>
                      <span>{fieldType.isAsync ? 'Yes' : 'No'}</span>
                    </div>
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}

      {/* Add Field Type Dialog */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Field Type</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label htmlFor="name" className="text-sm font-medium">
                Name
              </label>
              <Input
                id="name"
                value={newFieldType.name}
                onChange={(e) => setNewFieldType({ ...newFieldType, name: e.target.value })}
                placeholder="Enter field type name"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="type" className="text-sm font-medium">
                Type
              </label>
              <Input
                id="type"
                value={newFieldType.type}
                onChange={(e) => setNewFieldType({ ...newFieldType, type: e.target.value as FieldType })}
                placeholder="Enter field type identifier"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="description" className="text-sm font-medium">
                Description
              </label>
              <Textarea
                id="description"
                value={newFieldType.description}
                onChange={(e) => setNewFieldType({ ...newFieldType, description: e.target.value })}
                placeholder="Enter field type description"
              />
            </div>
            <div className="space-y-2">
              <span className="text-sm font-medium">Icon</span>
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-muted/50">
                  <FieldTypeIcon name={newFieldType.icon} className="text-foreground" size={20} />
                </span>
                <Button type="button" variant="outline" size="sm" onClick={() => setIconPickerFor('add')}>
                  Choose icon…
                </Button>
                {newFieldType.icon ? (
                  <span className="text-xs font-mono text-muted-foreground">{newFieldType.icon}</span>
                ) : (
                  <span className="text-xs text-muted-foreground">No icon selected</span>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="supportsOptions"
                  checked={newFieldType.supportsOptions}
                  onChange={(e) =>
                    setNewFieldType({ ...newFieldType, supportsOptions: e.target.checked })
                  }
                />
                <label htmlFor="supportsOptions" className="text-sm">
                  Supports Options
                </label>
              </div>
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="supportsValidation"
                  checked={newFieldType.supportsValidation}
                  onChange={(e) =>
                    setNewFieldType({ ...newFieldType, supportsValidation: e.target.checked })
                  }
                />
                <label htmlFor="supportsValidation" className="text-sm">
                  Supports Validation
                </label>
              </div>
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="supportsPlaceholder"
                  checked={newFieldType.supportsPlaceholder}
                  onChange={(e) =>
                    setNewFieldType({ ...newFieldType, supportsPlaceholder: e.target.checked })
                  }
                />
                <label htmlFor="supportsPlaceholder" className="text-sm">
                  Supports Placeholder
                </label>
              </div>
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="supportsHelperText"
                  checked={newFieldType.supportsHelperText}
                  onChange={(e) =>
                    setNewFieldType({ ...newFieldType, supportsHelperText: e.target.checked })
                  }
                />
                <label htmlFor="supportsHelperText" className="text-sm">
                  Supports Helper Text
                </label>
              </div>
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="supportsDefaultValue"
                  checked={newFieldType.supportsDefaultValue}
                  onChange={(e) =>
                    setNewFieldType({ ...newFieldType, supportsDefaultValue: e.target.checked })
                  }
                />
                <label htmlFor="supportsDefaultValue" className="text-sm">
                  Supports Default Value
                </label>
              </div>
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="supportsCustomProps"
                  checked={newFieldType.supportsCustomProps}
                  onChange={(e) =>
                    setNewFieldType({ ...newFieldType, supportsCustomProps: e.target.checked })
                  }
                />
                <label htmlFor="supportsCustomProps" className="text-sm">
                  Supports Custom Props
                </label>
              </div>
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="isAsync"
                  checked={newFieldType.isAsync}
                  onChange={(e) => setNewFieldType({ ...newFieldType, isAsync: e.target.checked })}
                />
                <label htmlFor="isAsync" className="text-sm">
                  Is Async
                </label>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddFieldType}>
              <Save className="mr-2 h-4 w-4" /> Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Field Type Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Field Type</DialogTitle>
          </DialogHeader>
          {currentFieldType && (
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <label htmlFor="edit-name" className="text-sm font-medium">
                  Name
                </label>
                <Input
                  id="edit-name"
                  value={currentFieldType.name}
                  onChange={(e) =>
                    setCurrentFieldType({ ...currentFieldType, name: e.target.value })
                  }
                  placeholder="Enter field type name"
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="edit-type" className="text-sm font-medium">
                  Type
                </label>
                <Input
                  id="edit-type"
                  value={currentFieldType.type}
                  onChange={(e) =>
                    setCurrentFieldType({ ...currentFieldType, type: e.target.value as FieldType })
                  }
                  placeholder="Enter field type identifier"
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="edit-description" className="text-sm font-medium">
                  Description
                </label>
                <Textarea
                  id="edit-description"
                  value={currentFieldType.description || ''}
                  onChange={(e) =>
                    setCurrentFieldType({ ...currentFieldType, description: e.target.value })
                  }
                  placeholder="Enter field type description"
                />
              </div>
              <div className="space-y-2">
                <span className="text-sm font-medium">Icon</span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-muted/50">
                    <FieldTypeIcon name={currentFieldType.icon} className="text-foreground" size={20} />
                  </span>
                  <Button type="button" variant="outline" size="sm" onClick={() => setIconPickerFor('edit')}>
                    Choose icon…
                  </Button>
                  {currentFieldType.icon ? (
                    <span className="text-xs font-mono text-muted-foreground">{currentFieldType.icon}</span>
                  ) : (
                    <span className="text-xs text-muted-foreground">No icon selected</span>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="edit-supportsOptions"
                    checked={currentFieldType.supportsOptions || false}
                    onChange={(e) =>
                      setCurrentFieldType({
                        ...currentFieldType,
                        supportsOptions: e.target.checked,
                      })
                    }
                  />
                  <label htmlFor="edit-supportsOptions" className="text-sm">
                    Supports Options
                  </label>
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="edit-supportsValidation"
                    checked={currentFieldType.supportsValidation || false}
                    onChange={(e) =>
                      setCurrentFieldType({
                        ...currentFieldType,
                        supportsValidation: e.target.checked,
                      })
                    }
                  />
                  <label htmlFor="edit-supportsValidation" className="text-sm">
                    Supports Validation
                  </label>
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="edit-supportsPlaceholder"
                    checked={currentFieldType.supportsPlaceholder || false}
                    onChange={(e) =>
                      setCurrentFieldType({
                        ...currentFieldType,
                        supportsPlaceholder: e.target.checked,
                      })
                    }
                  />
                  <label htmlFor="edit-supportsPlaceholder" className="text-sm">
                    Supports Placeholder
                  </label>
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="edit-supportsHelperText"
                    checked={currentFieldType.supportsHelperText || false}
                    onChange={(e) =>
                      setCurrentFieldType({
                        ...currentFieldType,
                        supportsHelperText: e.target.checked,
                      })
                    }
                  />
                  <label htmlFor="edit-supportsHelperText" className="text-sm">
                    Supports Helper Text
                  </label>
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="edit-supportsDefaultValue"
                    checked={currentFieldType.supportsDefaultValue || false}
                    onChange={(e) =>
                      setCurrentFieldType({
                        ...currentFieldType,
                        supportsDefaultValue: e.target.checked,
                      })
                    }
                  />
                  <label htmlFor="edit-supportsDefaultValue" className="text-sm">
                    Supports Default Value
                  </label>
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="edit-supportsCustomProps"
                    checked={currentFieldType.supportsCustomProps || false}
                    onChange={(e) =>
                      setCurrentFieldType({
                        ...currentFieldType,
                        supportsCustomProps: e.target.checked,
                      })
                    }
                  />
                  <label htmlFor="edit-supportsCustomProps" className="text-sm">
                    Supports Custom Props
                  </label>
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="edit-isAsync"
                    checked={currentFieldType.isAsync || false}
                    onChange={(e) =>
                      setCurrentFieldType({
                        ...currentFieldType,
                        isAsync: e.target.checked,
                      })
                    }
                  />
                  <label htmlFor="edit-isAsync" className="text-sm">
                    Is Async
                  </label>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleEditFieldType}>
              <Save className="mr-2 h-4 w-4" /> Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <FieldTypeIconPickerDialog
        open={iconPickerFor !== null}
        onOpenChange={(open) => {
          if (!open) setIconPickerFor(null);
        }}
        value={iconPickerFor === 'edit' ? currentFieldType?.icon : newFieldType.icon}
        onSelect={(name) => {
          if (iconPickerFor === 'add') setNewFieldType((prev) => ({ ...prev, icon: name }));
          if (iconPickerFor === 'edit' && currentFieldType)
            setCurrentFieldType({ ...currentFieldType, icon: name });
          setIconPickerFor(null);
        }}
      />
    </div>
  );
}; 