import React, { useMemo, useRef } from 'react';
import { Formik, Form, Field, ErrorMessage } from 'formik';
import { FormConfiguration, FieldConfiguration, SectionConfiguration } from '../../../types/form';
import {
  buildDefaultValuesRecord,
  getFormFieldStructureSignature,
} from '../../../utils/formPreviewDefaults';
import { cn } from '../../../lib/utils';
import { evaluateConditions } from '../../../utils/form-utils';
import { runFieldValidations } from '../../../renderers/runFieldValidations';
import { useAsyncFieldOptions } from '../../../hooks/useAsyncFieldOptions';

function FormikPreviewDropdown({
  field,
  fieldProps,
}: {
  field: FieldConfiguration;
  fieldProps: {
    name: string;
    disabled: boolean;
    readOnly?: boolean;
    placeholder?: string;
    className?: string;
  };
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
    <Field as="select" {...fieldProps}>
      <option value="">Select an option</option>
      {options.map((option) => (
        <option key={String(option.value)} value={String(option.value)} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </Field>
  );
}

interface FormikPreviewProps {
  form: FormConfiguration;
  props: Record<string, unknown>;
}

export const FormikPreview: React.FC<FormikPreviewProps> = ({ form, props }) => {
  const fieldsKey = useMemo(() => getFormFieldStructureSignature(form), [form]);
  const formRef = useRef(form);
  formRef.current = form;

  const initialValues = useMemo(() => {
    const f = formRef.current;
    const iv = buildDefaultValuesRecord(f);
    const ensure = (fields: FieldConfiguration[]) => {
      fields.forEach((field) => {
        if (iv[field.name] === undefined) iv[field.name] = '';
      });
    };
    f.sections?.forEach((s) => ensure(s.fields));
    f.fields?.forEach((fld) => {
      if (iv[fld.name] === undefined) iv[fld.name] = '';
    });
    return iv;
  }, [form.id, fieldsKey]);

  const isVisible = (
    item: FieldConfiguration | SectionConfiguration,
    values: Record<string, unknown>
  ): boolean => {
    if (item.isVisible === undefined) return true;
    if (typeof item.isVisible === 'boolean') return item.isVisible;
    return evaluateConditions(item.isVisible, values, props);
  };

  const isDisabled = (field: FieldConfiguration, values: Record<string, unknown>): boolean => {
    if (field.isDisabled === undefined) return false;
    if (typeof field.isDisabled === 'boolean') return field.isDisabled;
    return evaluateConditions(field.isDisabled, values, props);
  };

  const isRequired = (field: FieldConfiguration, values: Record<string, unknown>): boolean => {
    if (field.isRequired === undefined) return false;
    if (typeof field.isRequired === 'boolean') return field.isRequired;
    return evaluateConditions(field.isRequired, values, props);
  };

  const isReadOnly = (field: FieldConfiguration, values: Record<string, unknown>): boolean => {
    if (field.isReadOnly === undefined) return false;
    if (typeof field.isReadOnly === 'boolean') return field.isReadOnly;
    return evaluateConditions(field.isReadOnly, values, props);
  };

  const validate = (values: Record<string, unknown>) => {
    const errors: Record<string, string> = {};
    const legacyRequired = (field: FieldConfiguration, value: unknown): string | null => {
      if (field.type === 'checkbox' || field.type === 'switch') {
        return value === true ? null : 'This field is required';
      }
      if (value === undefined || value === null || value === '') return 'This field is required';
      if (Array.isArray(value) && value.length === 0) return 'This field is required';
      return null;
    };
    const collect = (field: FieldConfiguration) => {
      if (!isVisible(field, values)) return;
      let msg = runFieldValidations(field, values[field.name], values, props);
      if (
        !msg &&
        isRequired(field, values) &&
        !field.validations?.some((x) => x.type === 'required')
      ) {
        msg = legacyRequired(field, values[field.name]);
      }
      if (msg) errors[field.name] = msg;
    };
    form.sections?.forEach((section) => {
      if (isVisible(section, values)) section.fields.forEach(collect);
    });
    form.fields?.forEach(collect);
    return errors;
  };

  const renderField = (field: FieldConfiguration, values: Record<string, unknown>) => {
    if (!isVisible(field, values)) return null;

    const fieldProps = {
      name: field.name,
      disabled: isDisabled(field, values),
      readOnly: isReadOnly(field, values),
      placeholder: field.placeholder,
      className: cn('preview-input', field.className),
    };

    let fieldElement;

    switch (field.type) {
      case 'text':
      case 'email':
      case 'password':
      case 'tel':
      case 'url':
        fieldElement = <Field type={field.type} {...fieldProps} />;
        break;
      case 'textarea':
        fieldElement = <Field as="textarea" {...fieldProps} />;
        break;
      case 'number':
        fieldElement = <Field type="number" {...fieldProps} />;
        break;
      case 'checkbox':
        fieldElement = (
          <Field type="checkbox" {...fieldProps} className={cn('mr-2 accent-primary', field.className)} />
        );
        break;
      case 'radio':
        if (Array.isArray(field.options)) {
          fieldElement = (
            <div className="space-y-2">
              {field.options.map((option) => (
                <div key={String(option.value)} className="flex items-center">
                  <Field
                    type="radio"
                    name={field.name}
                    value={String(option.value)}
                    disabled={isDisabled(field, values) || option.disabled}
                    className={cn('mr-2 accent-primary', field.className)}
                  />
                  <label className="text-foreground">{option.label}</label>
                </div>
              ))}
            </div>
          );
        } else {
          fieldElement = <div>Radio field requires options</div>;
        }
        break;
      case 'dropdown':
        if (field.options) {
          fieldElement = <FormikPreviewDropdown field={field} fieldProps={fieldProps} />;
        } else {
          fieldElement = <div>Dropdown field requires options</div>;
        }
        break;
      case 'date':
        fieldElement = <Field type="date" {...fieldProps} />;
        break;
      case 'datetime':
        fieldElement = <Field type="datetime-local" {...fieldProps} />;
        break;
      default:
        fieldElement = <Field type="text" {...fieldProps} />;
    }

    return (
      <div key={field.id} className="mb-4">
        {field.type !== 'checkbox' && (
          <label htmlFor={field.name} className="mb-1 block text-sm font-medium text-foreground">
            {field.label}
            {isRequired(field, values) && <span className="ml-1 text-destructive">*</span>}
          </label>
        )}
        {fieldElement}
        {field.type === 'checkbox' && (
          <label htmlFor={field.name} className="ml-2 text-foreground">
            {field.label}
            {isRequired(field, values) && <span className="ml-1 text-destructive">*</span>}
          </label>
        )}
        {field.helperText && <p className="mt-1 text-sm text-muted-foreground">{field.helperText}</p>}
        <ErrorMessage
          name={field.name}
          component="p"
          className="mt-1 text-sm text-destructive"
        />
      </div>
    );
  };

  const renderSection = (section: SectionConfiguration, values: Record<string, unknown>) => {
    if (!isVisible(section, values)) return null;

    return (
      <div key={section.id} className="preview-card mb-6">
        <h3 className="mb-4 text-lg font-medium text-foreground">{section.title}</h3>
        {section.description && (
          <p className="mb-4 whitespace-pre-wrap text-sm text-muted-foreground">{section.description}</p>
        )}
        <div className="space-y-4">
          {section.fields.map((field) => renderField(field, values))}
        </div>
      </div>
    );
  };

  return (
    <div className="preview-card">
      <h2 className="mb-4 text-xl font-bold text-foreground">{form.name}</h2>
      {form.description && <p className="mb-6 text-muted-foreground">{form.description}</p>}

      <Formik
        key={`${form.id}-${fieldsKey}`}
        initialValues={initialValues}
        validate={validate}
        onSubmit={(values, { setSubmitting }) => {
          alert('Form submitted successfully: ' + JSON.stringify(values, null, 2));
          setSubmitting(false);
        }}
      >
        {({ values, handleReset }) => (
          <Form>
            {/* Render sections */}
            {form.sections?.map((section) => renderSection(section, values))}

            {/* Render fields not in sections */}
            {form.fields?.map((field) => renderField(field, values))}

            <div className="mt-6 flex flex-wrap gap-4">
              <button type="submit" className="preview-btn-primary">
                {form.submitButtonText || 'Submit'}
              </button>
              {form.showResetButton && (
                <button type="button" className="preview-btn-secondary" onClick={handleReset}>
                  {form.resetButtonText || 'Reset'}
                </button>
              )}
            </div>
          </Form>
        )}
      </Formik>
    </div>
  );
}; 