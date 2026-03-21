import React, { useMemo, useRef } from 'react';
import { useForm, Controller, type Control } from 'react-hook-form';
import { FormConfiguration, FieldConfiguration, SectionConfiguration } from '../../../types/form';
import { evaluateConditions } from '../../../utils/form-utils';
import { runFieldValidations } from '../../../renderers/runFieldValidations';
import {
  buildDefaultValuesRecord,
  getFormFieldStructureSignature,
} from '../../../utils/formPreviewDefaults';
import { cn } from '../../../lib/utils';
import { useAsyncFieldOptions } from '../../../hooks/useAsyncFieldOptions';

function RHFPreviewDropdown({
  field,
  commonProps,
  control,
}: {
  field: FieldConfiguration;
  commonProps: {
    disabled: boolean;
    readOnly?: boolean;
    placeholder?: string;
    className: string;
  };
  control: Control<Record<string, unknown>>;
}) {
  const { options, loading, error, isAsync } = useAsyncFieldOptions(field.options);

  if (!field.options) {
    return <div className="text-sm text-destructive">Dropdown requires options or an async config.</div>;
  }
  if (isAsync && loading) {
    return <p className="text-sm text-muted-foreground">Loading options…</p>;
  }
  if (isAsync && error) {
    return <p className="text-sm text-destructive">{error}</p>;
  }

  return (
    <Controller
      name={field.name}
      control={control}
      render={({ field: { onChange, value, name, ref } }) => (
        <select onChange={onChange} value={value as string} name={name} ref={ref} {...commonProps}>
          <option value="">Select an option</option>
          {options.map((option) => (
            <option key={String(option.value)} value={String(option.value)} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    />
  );
}

interface ReactHookFormPreviewProps {
  form: FormConfiguration;
  props: Record<string, unknown>;
}

export const ReactHookFormPreview: React.FC<ReactHookFormPreviewProps> = ({ form, props }) => {
  const fieldsKey = useMemo(() => getFormFieldStructureSignature(form), [form]);
  return (
    <RHFPreviewInner
      key={`${form.id}-${fieldsKey}`}
      form={form}
      fieldsKey={fieldsKey}
      runtimeProps={props}
    />
  );
};

const RHFPreviewInner: React.FC<{
  form: FormConfiguration;
  fieldsKey: string;
  runtimeProps: Record<string, unknown>;
}> = ({ form, fieldsKey, runtimeProps: props }) => {
  const formRef = useRef(form);
  formRef.current = form;

  const defaultValues = useMemo(() => {
    const f = formRef.current;
    const dv = buildDefaultValuesRecord(f);
    const ensure = (fields: FieldConfiguration[]) => {
      fields.forEach((field) => {
        if (dv[field.name] === undefined) dv[field.name] = '';
      });
    };
    f.sections?.forEach((s) => ensure(s.fields));
    f.fields?.forEach((fld) => {
      if (dv[fld.name] === undefined) dv[fld.name] = '';
    });
    return dv;
  }, [form.id, fieldsKey]);

  const {
    control,
    handleSubmit,
    formState: { errors },
    reset,
    watch,
    setError,
    clearErrors,
  } = useForm({
    defaultValues,
  });

  const formValues = watch();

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

  const onSubmit = (data: Record<string, unknown>) => {
    clearErrors();
    const legacyRequired = (field: FieldConfiguration, value: unknown): string | null => {
      if (field.type === 'checkbox' || field.type === 'switch') {
        return value === true ? null : 'This field is required';
      }
      if (value === undefined || value === null || value === '') return 'This field is required';
      if (Array.isArray(value) && value.length === 0) return 'This field is required';
      return null;
    };
    const allFields: FieldConfiguration[] = [];
    form.sections?.forEach((s) => {
      if (isVisible(s)) s.fields.forEach((f) => isVisible(f) && allFields.push(f));
    });
    form.fields?.forEach((f) => isVisible(f) && allFields.push(f));
    let hasErr = false;
    allFields.forEach((field) => {
      const v = data[field.name];
      let msg = runFieldValidations(field, v, data, props);
      if (
        !msg &&
        isRequired(field) &&
        !field.validations?.some((x) => x.type === 'required')
      ) {
        msg = legacyRequired(field, v);
      }
      if (msg) {
        setError(field.name, { type: 'manual', message: msg });
        hasErr = true;
      }
    });
    if (hasErr) return;
    window.alert('Form submitted successfully: ' + JSON.stringify(data, null, 2));
  };

  const renderField = (field: FieldConfiguration) => {
    if (!isVisible(field)) return null;

    const commonProps = {
      disabled: isDisabled(field),
      readOnly: isReadOnly(field),
      placeholder: field.placeholder,
      className: cn('preview-input', field.className, errors[field.name] && 'preview-input-error'),
    };

    let fieldElement;

    switch (field.type) {
      case 'text':
      case 'email':
      case 'password':
      case 'tel':
      case 'url':
        fieldElement = (
          <Controller
            name={field.name}
            control={control}
            render={({ field: { onChange, value, name, ref } }) => (
              <input
                type={field.type}
                onChange={onChange}
                value={value as string}
                name={name}
                ref={ref}
                {...commonProps}
              />
            )}
          />
        );
        break;
      case 'textarea':
        fieldElement = (
          <Controller
            name={field.name}
            control={control}
            render={({ field: { onChange, value, name, ref } }) => (
              <textarea
                onChange={onChange}
                value={value as string}
                name={name}
                ref={ref}
                {...commonProps}
              />
            )}
          />
        );
        break;
      case 'number':
        fieldElement = (
          <Controller
            name={field.name}
            control={control}
            render={({ field: { onChange, value, name, ref } }) => (
              <input
                type="number"
                onChange={(e) => onChange(Number(e.target.value))}
                value={value as number}
                name={name}
                ref={ref}
                {...commonProps}
              />
            )}
          />
        );
        break;
      case 'checkbox':
        fieldElement = (
          <Controller
            name={field.name}
            control={control}
            render={({ field: { onChange, value, name, ref } }) => (
              <input
                type="checkbox"
                onChange={(e) => onChange(e.target.checked)}
                checked={Boolean(value)}
                name={name}
                ref={ref}
                className={cn('mr-2 accent-primary', field.className)}
              />
            )}
          />
        );
        break;
      case 'radio':
        if (Array.isArray(field.options)) {
          fieldElement = (
            <Controller
              name={field.name}
              control={control}
              render={({ field: { onChange, value, name } }) => (
                <div className="space-y-2">
                  {field.options && Array.isArray(field.options) &&
                    field.options.map((option) => (
                      <div key={String(option.value)} className="flex items-center">
                        <input
                          type="radio"
                          id={`${field.id}-${option.value}`}
                          name={name}
                          value={String(option.value)}
                          checked={value === option.value}
                          onChange={() => onChange(option.value)}
                          disabled={isDisabled(field) || option.disabled}
                          className={cn('mr-2 accent-primary', field.className)}
                        />
                        <label htmlFor={`${field.id}-${option.value}`} className="text-foreground">
                          {option.label}
                        </label>
                      </div>
                    ))}
                </div>
              )}
            />
          );
        } else {
          fieldElement = <div>Radio field requires options</div>;
        }
        break;
      case 'dropdown':
        if (field.options) {
          fieldElement = (
            <RHFPreviewDropdown field={field} commonProps={commonProps} control={control} />
          );
        } else {
          fieldElement = <div>Dropdown field requires options</div>;
        }
        break;
      case 'date':
        fieldElement = (
          <Controller
            name={field.name}
            control={control}
            render={({ field: { onChange, value, name, ref } }) => (
              <input
                type="date"
                onChange={onChange}
                value={value as string}
                name={name}
                ref={ref}
                {...commonProps}
              />
            )}
          />
        );
        break;
      case 'datetime':
        fieldElement = (
          <Controller
            name={field.name}
            control={control}
            render={({ field: { onChange, value, name, ref } }) => (
              <input
                type="datetime-local"
                onChange={onChange}
                value={value as string}
                name={name}
                ref={ref}
                {...commonProps}
              />
            )}
          />
        );
        break;
      default:
        fieldElement = (
          <Controller
            name={field.name}
            control={control}
            render={({ field: { onChange, value, name, ref } }) => (
              <input
                type="text"
                onChange={onChange}
                value={value as string}
                name={name}
                ref={ref}
                {...commonProps}
              />
            )}
          />
        );
    }

    return (
      <div key={field.id} className="mb-4">
        {field.type !== 'checkbox' && (
          <label htmlFor={field.id} className="mb-1 block text-sm font-medium text-foreground">
            {field.label}
            {isRequired(field) && <span className="ml-1 text-destructive">*</span>}
          </label>
        )}
        {fieldElement}
        {field.type === 'checkbox' && (
          <label htmlFor={field.id} className="ml-2 text-foreground">
            {field.label}
            {isRequired(field) && <span className="ml-1 text-destructive">*</span>}
          </label>
        )}
        {field.helperText && <p className="mt-1 text-sm text-muted-foreground">{field.helperText}</p>}
        {errors[field.name] && (
          <p className="mt-1 text-sm text-destructive">{errors[field.name]?.message as string}</p>
        )}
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
        <div className="space-y-4">
          {section.fields.map((field) => renderField(field))}
        </div>
      </div>
    );
  };

  return (
    <div className="preview-card">
      <h2 className="mb-4 text-xl font-bold text-foreground">{form.name}</h2>
      {form.description && <p className="mb-6 text-muted-foreground">{form.description}</p>}

      <form onSubmit={handleSubmit(onSubmit)}>
        {/* Render sections */}
        {form.sections?.map((section) => renderSection(section))}

        {/* Render fields not in sections */}
        {form.fields?.map((field) => renderField(field))}

        <div className="mt-6 flex flex-wrap gap-4">
          <button type="submit" className="preview-btn-primary">
            {form.submitButtonText || 'Submit'}
          </button>
          {form.showResetButton && (
            <button type="button" className="preview-btn-secondary" onClick={() => reset(defaultValues)}>
              {form.resetButtonText || 'Reset'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}; 