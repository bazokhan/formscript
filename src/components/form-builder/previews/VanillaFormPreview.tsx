import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FormConfiguration, FieldConfiguration, SectionConfiguration } from '../../../types/form';
import {
  buildDefaultValuesRecord,
  getFormFieldStructureSignature,
  mergePreviewValuesWithForm,
} from '../../../utils/formPreviewDefaults';
import { cn } from '../../../lib/utils';
import { evaluateConditions } from '../../../utils/form-utils';
import { runFieldValidations } from '../../../renderers/runFieldValidations';
import { useAsyncFieldOptions } from '../../../hooks/useAsyncFieldOptions';

interface VanillaFormPreviewProps {
  form: FormConfiguration;
  props: Record<string, unknown>;
}

/** Coerce preview state to a value React `<input>` / `<textarea>` accept. */
function inputAttrValue(
  formVal: unknown,
  defaultValue: FieldConfiguration['defaultValue']
): string | number {
  const v = formVal !== undefined ? formVal : defaultValue ?? '';
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return '';
}

function AsyncDropdownField({
  field,
  formValues,
  formErrors,
  disabled,
  readOnly,
  onChange,
}: {
  field: FieldConfiguration;
  formValues: Record<string, unknown>;
  formErrors: Record<string, string>;
  disabled: boolean;
  readOnly: boolean;
  onChange: (name: string, v: unknown) => void;
}) {
  const { options, loading, error, isAsync } = useAsyncFieldOptions(field.options);
  const val = formValues[field.name];
  const cls = cn(
    'preview-input',
    field.className,
    formErrors[field.name] && 'preview-input-error'
  );

  if (!field.options) {
    return <p className="text-sm text-destructive">Dropdown requires options or an async config.</p>;
  }

  if (isAsync && loading) {
    return <p className="text-sm text-muted-foreground">Loading options…</p>;
  }
  if (isAsync && error) {
    return <p className="text-sm text-destructive">{error}</p>;
  }

  return (
    <select
      id={field.id}
      name={field.name}
      value={val as string}
      onChange={(e) => onChange(field.name, e.target.value)}
      disabled={disabled || readOnly}
      className={cls}
    >
      <option value="">Select an option</option>
      {options.map((option) => (
        <option key={String(option.value)} value={String(option.value)} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export const VanillaFormPreview: React.FC<VanillaFormPreviewProps> = ({ form, props }) => {
  const [formValues, setFormValues] = useState<Record<string, unknown>>({});
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const fieldsKey = useMemo(() => getFormFieldStructureSignature(form), [form]);
  const lastFormIdRef = useRef<string | null>(null);
  const formRef = useRef(form);
  formRef.current = form;

  // Reset only when switching forms; merge when field set changes — never on unrelated `form` identity updates.
  useEffect(() => {
    const f = formRef.current;
    if (lastFormIdRef.current !== f.id) {
      lastFormIdRef.current = f.id;
      setFormValues(buildDefaultValuesRecord(f));
      setFormErrors({});
      return;
    }
    setFormValues((prev) => mergePreviewValuesWithForm(prev, f));
  }, [form.id, fieldsKey]);

  const handleChange = (name: string, value: unknown) => {
    setFormValues((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    const allFields: FieldConfiguration[] = [];
    if (form.sections) {
      form.sections.forEach((section) => {
        if (isVisible(section)) {
          section.fields.forEach((field) => {
            if (isVisible(field)) allFields.push(field);
          });
        }
      });
    }
    if (form.fields) {
      form.fields.forEach((field) => {
        if (isVisible(field)) allFields.push(field);
      });
    }
    const legacyRequired = (field: FieldConfiguration, value: unknown): string | null => {
      if (field.type === 'checkbox' || field.type === 'switch') {
        return value === true ? null : 'This field is required';
      }
      if (value === undefined || value === null || value === '') return 'This field is required';
      if (Array.isArray(value) && value.length === 0) return 'This field is required';
      return null;
    };

    allFields.forEach((field) => {
      const v = formValues[field.name];
      let msg = runFieldValidations(field, v, formValues, props);
      if (
        !msg &&
        isRequired(field) &&
        !field.validations?.some((x) => x.type === 'required')
      ) {
        msg = legacyRequired(field, v);
      }
      if (msg) errors[field.name] = msg;
    });
    setFormErrors(errors);
    if (Object.keys(errors).length === 0) {
      window.alert('Form submitted successfully: ' + JSON.stringify(formValues, null, 2));
    }
  };

  const isVisible = (item: FieldConfiguration | SectionConfiguration): boolean => {
    if (item.isVisible === undefined) return true;
    if (typeof item.isVisible === 'boolean') return item.isVisible;
    return evaluateConditions(item.isVisible, formValues, props);
  };

  const isDisabled = (field: FieldConfiguration): boolean => {
    if (field.isDisabled === undefined) return false;
    if (typeof field.isDisabled === 'boolean') return field.isDisabled;
    return evaluateConditions(field.isDisabled, formValues, props);
  };

  const isRequired = (field: FieldConfiguration): boolean => {
    if (field.isRequired === undefined) return false;
    if (typeof field.isRequired === 'boolean') return field.isRequired;
    return evaluateConditions(field.isRequired, formValues, props);
  };

  const isReadOnly = (field: FieldConfiguration): boolean => {
    if (field.isReadOnly === undefined) return false;
    if (typeof field.isReadOnly === 'boolean') return field.isReadOnly;
    return evaluateConditions(field.isReadOnly, formValues, props);
  };

  const renderField = (field: FieldConfiguration) => {
    if (!isVisible(field)) return null;

    const fieldProps = {
      id: field.id,
      name: field.name,
      value: inputAttrValue(formValues[field.name], field.defaultValue),
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
        handleChange(field.name, e.target.value),
      disabled: isDisabled(field),
      readOnly: isReadOnly(field),
      placeholder: field.placeholder,
      className: cn('preview-input', field.className, formErrors[field.name] && 'preview-input-error'),
    };

    let fieldElement: React.ReactNode;

    switch (field.type) {
      case 'hidden':
        fieldElement = (
          <input
            type="hidden"
            name={field.name}
            value={String(formValues[field.name] ?? field.defaultValue ?? '')}
          />
        );
        break;
      case 'text':
      case 'email':
      case 'password':
      case 'tel':
      case 'url':
        fieldElement = <input type={field.type} {...fieldProps} />;
        break;
      case 'textarea':
        fieldElement = <textarea {...fieldProps} />;
        break;
      case 'number':
        fieldElement = (
          <input
            type="number"
            {...fieldProps}
            onChange={(e) => handleChange(field.name, Number(e.target.value))}
          />
        );
        break;
      case 'checkbox':
      case 'switch':
        fieldElement = (
          <input
            type="checkbox"
            role={field.type === 'switch' ? 'switch' : undefined}
            {...fieldProps}
            checked={Boolean(formValues[field.name])}
            onChange={(e) => handleChange(field.name, e.target.checked)}
            className={cn('mr-2 accent-primary', field.className)}
          />
        );
        break;
      case 'radio':
        if (Array.isArray(field.options)) {
          fieldElement = (
            <div className="space-y-2">
              {field.options.map((option) => (
                <div key={String(option.value)} className="flex items-center">
                  <input
                    type="radio"
                    id={`${field.id}-${option.value}`}
                    name={field.name}
                    value={String(option.value)}
                    checked={formValues[field.name] === option.value}
                    onChange={(e) => handleChange(field.name, e.target.value)}
                    disabled={isDisabled(field) || option.disabled}
                    className={cn('mr-2 accent-primary', field.className)}
                  />
                  <label htmlFor={`${field.id}-${option.value}`} className="text-foreground">
                    {option.label}
                  </label>
                </div>
              ))}
            </div>
          );
        } else {
          fieldElement = <div className="text-sm text-destructive">Radio requires static options.</div>;
        }
        break;
      case 'dropdown':
        fieldElement = (
          <AsyncDropdownField
            field={field}
            formValues={formValues}
            formErrors={formErrors}
            disabled={isDisabled(field)}
            readOnly={isReadOnly(field)}
            onChange={handleChange}
          />
        );
        break;
      case 'multiselect':
        if (Array.isArray(field.options)) {
          const arr = (Array.isArray(formValues[field.name])
            ? formValues[field.name]
            : []) as string[];
          fieldElement = (
            <select
              multiple
              id={field.id}
              name={field.name}
              value={arr.map(String)}
              onChange={(e) => {
                const selected = Array.from(e.target.selectedOptions).map((o) => o.value);
                handleChange(field.name, selected);
              }}
              disabled={isDisabled(field)}
              className={fieldProps.className}
              size={Math.min(8, field.options.length || 4)}
            >
              {field.options.map((option) => (
                <option key={String(option.value)} value={String(option.value)} disabled={option.disabled}>
                  {option.label}
                </option>
              ))}
            </select>
          );
        } else {
          fieldElement = <div className="text-sm text-destructive">Multiselect requires static options.</div>;
        }
        break;
      case 'date':
        fieldElement = <input type="date" {...fieldProps} />;
        break;
      case 'datetime':
        fieldElement = <input type="datetime-local" {...fieldProps} />;
        break;
      case 'color':
        fieldElement = <input type="color" {...fieldProps} />;
        break;
      case 'range': {
        const min = field.validations?.find((v) => v.type === 'min')?.value;
        const max = field.validations?.find((v) => v.type === 'max')?.value;
        fieldElement = (
          <input
            type="range"
            {...fieldProps}
            min={typeof min === 'number' ? min : undefined}
            max={typeof max === 'number' ? max : undefined}
            onChange={(e) => handleChange(field.name, Number(e.target.value))}
          />
        );
        break;
      }
      case 'file':
        fieldElement = (
          <input
            type="file"
            id={field.id}
            name={field.name}
            disabled={isDisabled(field)}
            className={fieldProps.className}
            onChange={(e) => handleChange(field.name, e.target.files?.[0]?.name ?? '')}
          />
        );
        break;
      default:
        fieldElement = <input type="text" {...fieldProps} />;
    }

    if (field.type === 'hidden') {
      return <React.Fragment key={field.id}>{fieldElement}</React.Fragment>;
    }

    return (
      <div key={field.id} className="mb-4">
        {field.type !== 'checkbox' && field.type !== 'switch' && (
          <label htmlFor={field.id} className="mb-1 block text-sm font-medium text-foreground">
            {field.label}
            {isRequired(field) && <span className="ml-1 text-destructive">*</span>}
          </label>
        )}
        {fieldElement}
        {(field.type === 'checkbox' || field.type === 'switch') && (
          <label htmlFor={field.id} className="ml-2 text-foreground">
            {field.label}
            {isRequired(field) && <span className="ml-1 text-destructive">*</span>}
          </label>
        )}
        {field.helperText && <p className="mt-1 text-sm text-muted-foreground">{field.helperText}</p>}
        {formErrors[field.name] && <p className="mt-1 text-sm text-destructive">{formErrors[field.name]}</p>}
      </div>
    );
  };

  const renderSection = (section: SectionConfiguration) => {
    if (!isVisible(section)) return null;

    return (
      <div key={section.id} className="preview-card mb-6">
        <h3 className="mb-4 text-lg font-medium text-foreground">{section.title}</h3>
        {section.description && (
          <p className="mb-4 whitespace-pre-wrap text-sm text-muted-foreground">{section.description}</p>
        )}
        <div className="space-y-4">{section.fields.map((field) => renderField(field))}</div>
      </div>
    );
  };

  return (
    <div className="preview-card">
      <h2 className="mb-4 text-xl font-bold text-foreground">{form.name}</h2>
      {form.description && <p className="mb-6 text-muted-foreground">{form.description}</p>}

      <form onSubmit={handleSubmit}>
        {form.sections?.map((section) => renderSection(section))}
        {form.fields?.map((field) => renderField(field))}

        <div className="mt-6 flex flex-wrap gap-4">
          <button type="submit" className="preview-btn-primary">
            {form.submitButtonText || 'Submit'}
          </button>
          {form.showResetButton && (
            <button
              type="button"
              className="preview-btn-secondary"
              onClick={() => setFormValues(buildDefaultValuesRecord(form))}
            >
              {form.resetButtonText || 'Reset'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
};
