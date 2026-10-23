import React, { useState } from 'react';
import { useFormBuilder } from '../../context/FormBuilderContext';
import {
  type AsyncConfig,
  FieldConfiguration,
  FieldType,
  FieldOption,
  FieldValidation,
} from '../../types/form';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Plus, Trash2, Save } from 'lucide-react';
import { ConditionListEditor } from './ConditionListEditor';

interface FieldEditorProps {
  field: FieldConfiguration;
  sectionId: string | null;
}

export const FieldEditor: React.FC<FieldEditorProps> = ({ field, sectionId }) => {
  const { updateField } = useFormBuilder();
  const [activeTab, setActiveTab] = useState('basic');
  const [isAddOptionDialogOpen, setIsAddOptionDialogOpen] = useState(false);
  const [isAddValidationDialogOpen, setIsAddValidationDialogOpen] = useState(false);
  const [newOption, setNewOption] = useState<FieldOption>({
    label: '',
    value: '',
    disabled: false,
  });
  const [newValidation, setNewValidation] = useState<Partial<FieldValidation>>({
    type: 'minLength',
    message: '',
    value: '',
  });

  const asyncOptionsConfig: AsyncConfig | null =
    field.options !== undefined && !Array.isArray(field.options) ? field.options : null;

  const handleUpdateField = (updates: Partial<FieldConfiguration>) => {
    updateField(sectionId, field.id, updates);
  };

  const handleAddOption = () => {
    if (!newOption.label || newOption.value === undefined) return;

    const currentOptions = Array.isArray(field.options) ? field.options : [];
    handleUpdateField({
      options: [...currentOptions, newOption],
    });
    setIsAddOptionDialogOpen(false);
    setNewOption({
      label: '',
      value: '',
      disabled: false,
    });
  };

  const handleRemoveOption = (index: number) => {
    if (!Array.isArray(field.options)) return;

    const newOptions = [...field.options];
    newOptions.splice(index, 1);
    handleUpdateField({ options: newOptions });
  };

  const handleAddValidationRule = () => {
    if (!newValidation.type || !newValidation.message) return;
    const rule: FieldValidation = {
      type: newValidation.type as FieldValidation['type'],
      message: newValidation.message,
      value:
        newValidation.type === 'required'
          ? undefined
          : newValidation.value === '' || newValidation.value === undefined
            ? undefined
            : newValidation.type === 'pattern'
              ? String(newValidation.value)
              : Number(newValidation.value),
    };
    const validations = [...(field.validations || [])];
    if (rule.type === 'required') {
      const without = validations.filter((v) => v.type !== 'required');
      handleUpdateField({ validations: [...without, rule] });
    } else {
      handleUpdateField({ validations: [...validations, rule] });
    }
    setIsAddValidationDialogOpen(false);
    setNewValidation({ type: 'minLength', message: '', value: '' });
  };

  return (
    <div className="mt-2">
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="mb-4">
          <TabsTrigger value="basic">Basic</TabsTrigger>
          <TabsTrigger value="options">Options</TabsTrigger>
          <TabsTrigger value="validation">Validation</TabsTrigger>
          <TabsTrigger value="conditions">Conditions</TabsTrigger>
          <TabsTrigger value="advanced">Advanced</TabsTrigger>
        </TabsList>

        <TabsContent value="basic" className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label htmlFor={`${field.id}-name`} className="text-sm font-medium">
                Name
              </label>
              <Input
                id={`${field.id}-name`}
                value={field.name}
                onChange={(e) => handleUpdateField({ name: e.target.value })}
                placeholder="Field name"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor={`${field.id}-label`} className="text-sm font-medium">
                Label
              </label>
              <Input
                id={`${field.id}-label`}
                value={field.label}
                onChange={(e) => handleUpdateField({ label: e.target.value })}
                placeholder="Field label"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor={`${field.id}-type`} className="text-sm font-medium">
                Type
              </label>
              <select
                id={`${field.id}-type`}
                className="w-full p-2 border rounded-md"
                value={field.type}
                onChange={(e) => handleUpdateField({ type: e.target.value as FieldType })}
              >
                <option value="text">Text</option>
                <option value="textarea">Textarea</option>
                <option value="dropdown">Dropdown</option>
                <option value="multiselect">Multiselect</option>
                <option value="date">Date</option>
                <option value="datetime">Datetime</option>
                <option value="number">Number</option>
                <option value="checkbox">Checkbox</option>
                <option value="radio">Radio</option>
                <option value="switch">Switch</option>
                <option value="file">File</option>
                <option value="email">Email</option>
                <option value="password">Password</option>
                <option value="tel">Telephone</option>
                <option value="url">URL</option>
              </select>
            </div>
            <div className="space-y-2">
              <label htmlFor={`${field.id}-placeholder`} className="text-sm font-medium">
                Placeholder
              </label>
              <Input
                id={`${field.id}-placeholder`}
                value={field.placeholder || ''}
                onChange={(e) => handleUpdateField({ placeholder: e.target.value })}
                placeholder="Field placeholder"
              />
            </div>
            <div className="space-y-2 col-span-2">
              <label htmlFor={`${field.id}-helper-text`} className="text-sm font-medium">
                Helper Text
              </label>
              <Input
                id={`${field.id}-helper-text`}
                value={field.helperText || ''}
                onChange={(e) => handleUpdateField({ helperText: e.target.value })}
                placeholder="Helper text"
              />
            </div>
            <div className="space-y-2 col-span-2">
              <label htmlFor={`${field.id}-default-value`} className="text-sm font-medium">
                Default Value
              </label>
              <Input
                id={`${field.id}-default-value`}
                value={
                  field.defaultValue !== undefined
                    ? typeof field.defaultValue === 'object'
                      ? JSON.stringify(field.defaultValue)
                      : String(field.defaultValue)
                    : ''
                }
                onChange={(e) => {
                  let value: string | number | boolean = e.target.value;
                  if (field.type === 'number') {
                    value = Number(e.target.value);
                  } else if (field.type === 'checkbox' || field.type === 'switch') {
                    value = e.target.value === 'true';
                  }
                  handleUpdateField({ defaultValue: value });
                }}
                placeholder="Default value"
              />
            </div>
            <div className="flex items-center gap-2 col-span-2">
              <input
                type="checkbox"
                id={`${field.id}-pii`}
                checked={field.pii || false}
                onChange={(e) => handleUpdateField({ pii: e.target.checked })}
              />
              <label htmlFor={`${field.id}-pii`} className="text-sm">
                Contains PII (governance)
              </label>
            </div>
            <div className="space-y-2 col-span-2">
              <label htmlFor={`${field.id}-sensitivity`} className="text-sm font-medium">
                Sensitivity
              </label>
              <select
                id={`${field.id}-sensitivity`}
                className="w-full rounded-md border p-2"
                value={field.sensitivity || 'none'}
                onChange={(e) =>
                  handleUpdateField({
                    sensitivity: e.target.value as FieldConfiguration['sensitivity'],
                  })
                }
              >
                <option value="none">None</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="options" className="space-y-4">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-medium">Options</h3>
            <Button size="sm" onClick={() => setIsAddOptionDialogOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Add Option
            </Button>
          </div>

          {Array.isArray(field.options) && field.options.length > 0 ? (
            <div className="space-y-2">
              {field.options.map((option, index) => (
                <div key={index} className="flex items-center justify-between p-2 border rounded-md">
                  <div>
                    <span className="font-medium">{option.label}</span>
                    <span className="ml-2 text-sm text-muted-foreground">({option.value})</span>
                    {option.disabled && (
                      <span className="ml-2 rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">
                        Disabled
                      </span>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveOption(index)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-md border p-8 text-center">
              <p className="text-muted-foreground">No options available. Add your first option!</p>
            </div>
          )}

          <div className="mt-4">
            <h4 className="text-md font-medium mb-2">Async Options</h4>
            <div className="flex items-center space-x-2 mb-2">
              <input
                type="checkbox"
                id={`${field.id}-is-async`}
                checked={!Array.isArray(field.options) && field.options !== undefined}
                onChange={(e) => {
                  if (e.target.checked) {
                    handleUpdateField({
                      options: {
                        url: '',
                        method: 'GET',
                        responseMapping: {
                          path: 'data',
                          valueKey: 'id',
                          labelKey: 'name',
                        },
                      },
                    });
                  } else {
                    handleUpdateField({ options: [] });
                  }
                }}
              />
              <label htmlFor={`${field.id}-is-async`} className="text-sm">
                Use Async Options
              </label>
            </div>

            {asyncOptionsConfig && (
              <div className="space-y-4 p-4 border rounded-md">
                <div className="space-y-2">
                  <label htmlFor={`${field.id}-async-url`} className="text-sm font-medium">
                    URL
                  </label>
                  <Input
                    id={`${field.id}-async-url`}
                    value={asyncOptionsConfig.url}
                    onChange={(e) =>
                      handleUpdateField({
                        options: { ...asyncOptionsConfig, url: e.target.value },
                      })
                    }
                    placeholder="API URL"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor={`${field.id}-async-method`} className="text-sm font-medium">
                    Method
                  </label>
                  <select
                    id={`${field.id}-async-method`}
                    className="w-full p-2 border rounded-md"
                    value={asyncOptionsConfig.method}
                    onChange={(e) =>
                      handleUpdateField({
                        options: {
                          ...asyncOptionsConfig,
                          method: e.target.value as 'GET' | 'POST' | 'PUT' | 'DELETE',
                        },
                      })
                    }
                  >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                    <option value="PUT">PUT</option>
                    <option value="DELETE">DELETE</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label
                    htmlFor={`${field.id}-async-response-path`}
                    className="text-sm font-medium"
                  >
                    Response Path
                  </label>
                  <Input
                    id={`${field.id}-async-response-path`}
                    value={asyncOptionsConfig.responseMapping.path}
                    onChange={(e) =>
                      handleUpdateField({
                        options: {
                          ...asyncOptionsConfig,
                          responseMapping: {
                            ...asyncOptionsConfig.responseMapping,
                            path: e.target.value,
                          },
                        },
                      })
                    }
                    placeholder="e.g. data.items"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label
                      htmlFor={`${field.id}-async-value-key`}
                      className="text-sm font-medium"
                    >
                      Value Key
                    </label>
                    <Input
                      id={`${field.id}-async-value-key`}
                      value={asyncOptionsConfig.responseMapping.valueKey || ''}
                      onChange={(e) =>
                        handleUpdateField({
                          options: {
                            ...asyncOptionsConfig,
                            responseMapping: {
                              ...asyncOptionsConfig.responseMapping,
                              valueKey: e.target.value,
                            },
                          },
                        })
                      }
                      placeholder="e.g. id"
                    />
                  </div>
                  <div className="space-y-2">
                    <label
                      htmlFor={`${field.id}-async-label-key`}
                      className="text-sm font-medium"
                    >
                      Label Key
                    </label>
                    <Input
                      id={`${field.id}-async-label-key`}
                      value={asyncOptionsConfig.responseMapping.labelKey || ''}
                      onChange={(e) =>
                        handleUpdateField({
                          options: {
                            ...asyncOptionsConfig,
                            responseMapping: {
                              ...asyncOptionsConfig.responseMapping,
                              labelKey: e.target.value,
                            },
                          },
                        })
                      }
                      placeholder="e.g. name"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="validation" className="space-y-4">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-medium">Validations</h3>
            <Button type="button" size="sm" onClick={() => setIsAddValidationDialogOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Add validation
            </Button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id={`${field.id}-required`}
                checked={field.validations?.some((v) => v.type === 'required') || false}
                onChange={(e) => {
                  const validations = field.validations || [];
                  if (e.target.checked) {
                    handleUpdateField({
                      validations: [
                        ...validations.filter((v) => v.type !== 'required'),
                        { type: 'required', message: 'This field is required' },
                      ],
                    });
                  } else {
                    handleUpdateField({
                      validations: validations.filter((v) => v.type !== 'required'),
                    });
                  }
                }}
              />
              <label htmlFor={`${field.id}-required`} className="text-sm">
                Required
              </label>
            </div>

            {(field.validations || []).filter((v) => v.type !== 'required').length > 0 ? (
              <ul className="space-y-2">
                {(field.validations || [])
                  .map((v, idx) => ({ v, idx }))
                  .filter(({ v }) => v.type !== 'required')
                  .map(({ v, idx }) => (
                    <li
                      key={`${v.type}-${idx}`}
                      className="flex items-center justify-between rounded-md border p-2 text-sm"
                    >
                      <span>
                        <span className="font-medium">{v.type}</span>
                        {v.value !== undefined && v.value !== '' && (
                          <span className="text-muted-foreground"> = {String(v.value)}</span>
                        )}
                        <span className="text-muted-foreground"> — {v.message}</span>
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          const validations = [...(field.validations || [])];
                          validations.splice(idx, 1);
                          handleUpdateField({ validations });
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No extra rules beyond “Required”.</p>
            )}
          </div>
        </TabsContent>

        <TabsContent value="conditions" className="space-y-6">
          <ConditionListEditor
            title="Visibility"
            conditions={typeof field.isVisible === 'boolean' ? undefined : field.isVisible}
            onChange={(next) => handleUpdateField({ isVisible: next })}
          />
          <ConditionListEditor
            title="Disabled"
            conditions={typeof field.isDisabled === 'boolean' ? undefined : field.isDisabled}
            onChange={(next) => handleUpdateField({ isDisabled: next })}
          />
          <ConditionListEditor
            title="Required"
            conditions={typeof field.isRequired === 'boolean' ? undefined : field.isRequired}
            onChange={(next) => handleUpdateField({ isRequired: next })}
          />
          <ConditionListEditor
            title="Read-only"
            conditions={typeof field.isReadOnly === 'boolean' ? undefined : field.isReadOnly}
            onChange={(next) => handleUpdateField({ isReadOnly: next })}
          />
        </TabsContent>

        <TabsContent value="advanced" className="space-y-4">
          <div className="space-y-4">
            <div className="space-y-2">
              <label htmlFor={`${field.id}-class-name`} className="text-sm font-medium">
                CSS Class Name
              </label>
              <Input
                id={`${field.id}-class-name`}
                value={field.className || ''}
                onChange={(e) => handleUpdateField({ className: e.target.value })}
                placeholder="CSS class name"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor={`${field.id}-dependencies`} className="text-sm font-medium">
                Dependencies (comma-separated field names)
              </label>
              <Input
                id={`${field.id}-dependencies`}
                value={(field.dependencies || []).join(', ')}
                onChange={(e) =>
                  handleUpdateField({
                    dependencies: e.target.value
                      .split(',')
                      .map((dep) => dep.trim())
                      .filter(Boolean),
                  })
                }
                placeholder="Field dependencies"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor={`${field.id}-custom-props`} className="text-sm font-medium">
                Custom Props (JSON)
              </label>
              <Textarea
                id={`${field.id}-custom-props`}
                value={field.customProps ? JSON.stringify(field.customProps, null, 2) : ''}
                onChange={(e) => {
                  try {
                    const customProps = JSON.parse(e.target.value);
                    handleUpdateField({ customProps });
                  } catch (error) {
                    // Invalid JSON, don't update
                  }
                }}
                placeholder="Custom props as JSON"
                className="font-mono"
              />
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Add Option Dialog */}
      <Dialog open={isAddOptionDialogOpen} onOpenChange={setIsAddOptionDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Option</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label htmlFor="option-label" className="text-sm font-medium">
                Label
              </label>
              <Input
                id="option-label"
                value={newOption.label}
                onChange={(e) => setNewOption({ ...newOption, label: e.target.value })}
                placeholder="Option label"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="option-value" className="text-sm font-medium">
                Value
              </label>
              <Input
                id="option-value"
                value={newOption.value as string}
                onChange={(e) => setNewOption({ ...newOption, value: e.target.value })}
                placeholder="Option value"
              />
            </div>
            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="option-disabled"
                checked={newOption.disabled || false}
                onChange={(e) => setNewOption({ ...newOption, disabled: e.target.checked })}
              />
              <label htmlFor="option-disabled" className="text-sm">
                Disabled
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddOptionDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddOption}>
              <Save className="mr-2 h-4 w-4" /> Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isAddValidationDialogOpen} onOpenChange={setIsAddValidationDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add validation rule</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Type</label>
              <select
                className="w-full rounded-md border p-2"
                value={newValidation.type}
                onChange={(e) =>
                  setNewValidation({
                    ...newValidation,
                    type: e.target.value as FieldValidation['type'],
                  })
                }
              >
                <option value="minLength">Min length</option>
                <option value="maxLength">Max length</option>
                <option value="min">Min (number)</option>
                <option value="max">Max (number)</option>
                <option value="pattern">Pattern (regex string)</option>
                <option value="custom">Custom (message only)</option>
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Message</label>
              <Input
                value={newValidation.message || ''}
                onChange={(e) => setNewValidation({ ...newValidation, message: e.target.value })}
                placeholder="Shown when validation fails"
              />
            </div>
            {newValidation.type !== 'pattern' &&
              newValidation.type !== 'custom' &&
              newValidation.type !== 'required' && (
                <div className="space-y-2">
                  <label className="text-sm font-medium">Value</label>
                  <Input
                    value={newValidation.value != null ? String(newValidation.value) : ''}
                    onChange={(e) =>
                      setNewValidation({
                        ...newValidation,
                        value:
                          newValidation.type === 'min' ||
                          newValidation.type === 'max' ||
                          newValidation.type === 'minLength' ||
                          newValidation.type === 'maxLength'
                            ? Number(e.target.value)
                            : e.target.value,
                      })
                    }
                    type={
                      newValidation.type === 'min' ||
                      newValidation.type === 'max' ||
                      newValidation.type === 'minLength' ||
                      newValidation.type === 'maxLength'
                        ? 'number'
                        : 'text'
                    }
                  />
                </div>
              )}
            {newValidation.type === 'pattern' && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Regex</label>
                <Input
                  value={String(newValidation.value ?? '')}
                  onChange={(e) =>
                    setNewValidation({ ...newValidation, value: e.target.value })
                  }
                  placeholder="^[a-z]+$"
                  className="font-mono"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsAddValidationDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleAddValidationRule}>
              <Save className="mr-2 h-4 w-4" /> Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}; 