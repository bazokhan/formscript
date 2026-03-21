import React, { useState } from 'react';
import type { Condition, ConditionOperator } from '../../types/form';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../ui/dialog';
import { Plus, Trash2, Save } from 'lucide-react';

interface ConditionListEditorProps {
  conditions: Condition[] | undefined;
  onChange: (next: Condition[] | undefined) => void;
  title: string;
}

export const ConditionListEditor: React.FC<ConditionListEditorProps> = ({
  conditions,
  onChange,
  title,
}) => {
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newCondition, setNewCondition] = useState<Partial<Condition>>({
    type: 'value',
    source: '',
    operator: 'equals',
    value: '',
  });

  const list = Array.isArray(conditions) ? conditions : [];

  const handleAdd = () => {
    if (!newCondition.source || !newCondition.operator) return;
    const c: Condition = {
      type: (newCondition.type as 'value' | 'prop') || 'value',
      source: newCondition.source,
      operator: newCondition.operator as ConditionOperator,
      value: newCondition.value ?? '',
    };
    onChange([...list, c]);
    setIsAddOpen(false);
    setNewCondition({ type: 'value', source: '', operator: 'equals', value: '' });
  };

  const removeAt = (index: number) => {
    const next = [...list];
    next.splice(index, 1);
    onChange(next.length ? next : undefined);
  };

  return (
    <div className="space-y-2">
      <div className="flex justify-between items-center">
        <h4 className="text-sm font-medium">{title}</h4>
        <Button type="button" size="sm" variant="outline" onClick={() => setIsAddOpen(true)}>
          <Plus className="mr-2 h-4 w-4" /> Add condition
        </Button>
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">No conditions — visible by default.</p>
      ) : (
        <ul className="space-y-2">
          {list.map((condition, index) => (
            <li
              key={index}
              className="flex items-center justify-between gap-2 rounded-md border p-2 text-sm"
            >
              <span className="min-w-0 break-words">
                <span className="font-medium">{condition.type === 'value' ? 'Field' : 'Prop'}:</span>{' '}
                {condition.source}{' '}
                <span className="font-medium">{condition.operator}</span> {String(condition.value)}
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={() => removeAt(index)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add condition</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Type</label>
              <select
                className="w-full rounded-md border p-2"
                value={newCondition.type}
                onChange={(e) =>
                  setNewCondition({ ...newCondition, type: e.target.value as 'value' | 'prop' })
                }
              >
                <option value="value">Field value</option>
                <option value="prop">Prop value</option>
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Source</label>
              <Input
                value={newCondition.source || ''}
                onChange={(e) => setNewCondition({ ...newCondition, source: e.target.value })}
                placeholder={newCondition.type === 'value' ? 'field name' : 'prop name'}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Operator</label>
              <select
                className="w-full rounded-md border p-2"
                value={newCondition.operator}
                onChange={(e) =>
                  setNewCondition({
                    ...newCondition,
                    operator: e.target.value as ConditionOperator,
                  })
                }
              >
                <option value="equals">Equals</option>
                <option value="notEquals">Not equals</option>
                <option value="contains">Contains</option>
                <option value="notContains">Not contains</option>
                <option value="startsWith">Starts with</option>
                <option value="endsWith">Ends with</option>
                <option value="greaterThan">Greater than</option>
                <option value="lessThan">Less than</option>
                <option value="greaterThanOrEqual">Greater or equal</option>
                <option value="lessThanOrEqual">Less or equal</option>
                <option value="empty">Empty</option>
                <option value="notEmpty">Not empty</option>
                <option value="in">In</option>
                <option value="notIn">Not in</option>
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Value</label>
              <Input
                value={newCondition.value as string}
                onChange={(e) => setNewCondition({ ...newCondition, value: e.target.value })}
                placeholder="Compare to"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsAddOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleAdd}>
              <Save className="mr-2 h-4 w-4" /> Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
