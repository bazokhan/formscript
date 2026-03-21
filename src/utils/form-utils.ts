import { Condition, ConditionOperator, FormConfiguration } from '../types/form';

/**
 * Evaluates a condition against a value
 * @param operator The condition operator
 * @param conditionValue The value to compare against
 * @param actualValue The actual value to check
 * @returns Whether the condition is satisfied
 */
export const evaluateCondition = (
  operator: ConditionOperator,
  conditionValue: unknown,
  actualValue: unknown
): boolean => {
  switch (operator) {
    case 'equals':
      return actualValue === conditionValue;
    case 'notEquals':
      return actualValue !== conditionValue;
    case 'contains':
      if (typeof actualValue === 'string' && typeof conditionValue === 'string') {
        return actualValue.includes(conditionValue);
      }
      if (Array.isArray(actualValue)) {
        return actualValue.includes(conditionValue);
      }
      return false;
    case 'notContains':
      if (typeof actualValue === 'string' && typeof conditionValue === 'string') {
        return !actualValue.includes(conditionValue);
      }
      if (Array.isArray(actualValue)) {
        return !actualValue.includes(conditionValue);
      }
      return true;
    case 'startsWith':
      if (typeof actualValue === 'string' && typeof conditionValue === 'string') {
        return actualValue.startsWith(conditionValue);
      }
      return false;
    case 'endsWith':
      if (typeof actualValue === 'string' && typeof conditionValue === 'string') {
        return actualValue.endsWith(conditionValue);
      }
      return false;
    case 'greaterThan':
      if (typeof actualValue === 'number' && typeof conditionValue === 'number') {
        return actualValue > conditionValue;
      }
      return false;
    case 'lessThan':
      if (typeof actualValue === 'number' && typeof conditionValue === 'number') {
        return actualValue < conditionValue;
      }
      return false;
    case 'greaterThanOrEqual':
      if (typeof actualValue === 'number' && typeof conditionValue === 'number') {
        return actualValue >= conditionValue;
      }
      return false;
    case 'lessThanOrEqual':
      if (typeof actualValue === 'number' && typeof conditionValue === 'number') {
        return actualValue <= conditionValue;
      }
      return false;
    case 'empty':
      if (actualValue === null || actualValue === undefined) return true;
      if (typeof actualValue === 'string') return actualValue.trim() === '';
      if (Array.isArray(actualValue)) return actualValue.length === 0;
      if (typeof actualValue === 'object') return Object.keys(actualValue as object).length === 0;
      return false;
    case 'notEmpty':
      if (actualValue === null || actualValue === undefined) return false;
      if (typeof actualValue === 'string') return actualValue.trim() !== '';
      if (Array.isArray(actualValue)) return actualValue.length > 0;
      if (typeof actualValue === 'object') return Object.keys(actualValue as object).length > 0;
      return true;
    case 'in':
      if (Array.isArray(conditionValue)) {
        return conditionValue.includes(actualValue);
      }
      return false;
    case 'notIn':
      if (Array.isArray(conditionValue)) {
        return !conditionValue.includes(actualValue);
      }
      return true;
    default:
      return false;
  }
};

/**
 * Evaluates a set of conditions against form values and props
 * @param conditions The conditions to evaluate
 * @param formValues The current form values
 * @param props The current props
 * @returns Whether all conditions are satisfied
 */
export const evaluateConditions = (
  conditions: Condition[],
  formValues: Record<string, unknown>,
  props: Record<string, unknown>
): boolean => {
  return conditions.every((condition) => {
    const { type, source, operator, value } = condition;
    const sourceValue = type === 'value' ? formValues[source] : props[source];
    return evaluateCondition(operator, value, sourceValue);
  });
};

/**
 * Generates a unique ID for form elements
 * @returns A unique ID string
 */
export const generateId = (): string => {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
};

/**
 * Structural / business lint beyond JSON Schema (e.g. empty sections).
 * @param config The form configuration to validate
 * @returns An array of validation errors, empty if valid
 */
export const lintFormConfiguration = (config: FormConfiguration): string[] => {
  const errors: string[] = [];

  if (!config.id) {
    errors.push('Form ID is required');
  }

  if (!config.name) {
    errors.push('Form name is required');
  }

  if (config.schemaVersion === undefined || config.schemaVersion === null) {
    errors.push('schemaVersion is required');
  }

  // Check if there are either sections or fields
  if ((!config.sections || config.sections.length === 0) && (!config.fields || config.fields.length === 0)) {
    errors.push('Form must have at least one section or field');
  }

  // Validate sections
  if (config.sections) {
    config.sections.forEach((section, index) => {
      if (!section.id) {
        errors.push(`Section ${index + 1} must have an ID`);
      }

      if (!section.title) {
        errors.push(`Section ${index + 1} must have a title`);
      }

      if (!section.fields || section.fields.length === 0) {
        errors.push(`Section ${section.title || index + 1} must have at least one field`);
      }

      // Validate fields in section
      if (section.fields) {
        section.fields.forEach((field, fieldIndex) => {
          validateField(field, `Section ${section.title || index + 1}, Field ${fieldIndex + 1}`, errors);
        });
      }
    });
  }

  // Validate fields not in sections
  if (config.fields) {
    config.fields.forEach((field, index) => {
      validateField(field, `Field ${index + 1}`, errors);
    });
  }

  return errors;
};

/**
 * Validates a field configuration
 * @param field The field configuration to validate
 * @param fieldPath The path to the field for error messages
 * @param errors The array of errors to append to
 */
const validateField = (
  field: { id?: string; type?: string; name?: string; label?: string; options?: unknown },
  fieldPath: string,
  errors: string[]
): void => {
  if (!field.id) {
    errors.push(`${fieldPath} must have an ID`);
  }

  if (!field.type) {
    errors.push(`${fieldPath} must have a type`);
  }

  if (!field.name) {
    errors.push(`${fieldPath} must have a name`);
  }

  if (!field.label) {
    errors.push(`${fieldPath} must have a label`);
  }

  // Validate options for fields that require them
  if (['dropdown', 'multiselect', 'radio', 'checkbox'].includes(field.type || '') && !field.options) {
    errors.push(`${fieldPath} of type ${field.type} must have options`);
  }
};

/**
 * Extracts all field names from a form configuration
 * @param config The form configuration
 * @returns An array of field names
 */
export const extractFieldNames = (config: FormConfiguration): string[] => {
  const fieldNames: string[] = [];

  // Extract from sections
  if (config.sections) {
    config.sections.forEach((section) => {
      section.fields.forEach((field) => {
        fieldNames.push(field.name);
      });
    });
  }

  // Extract from fields not in sections
  if (config.fields) {
    config.fields.forEach((field) => {
      fieldNames.push(field.name);
    });
  }

  return fieldNames;
};

/**
 * Extracts all prop names from a form configuration
 * @param config The form configuration
 * @returns An array of prop names
 */
export const extractPropNames = (config: FormConfiguration): string[] => {
  if (!config.props) {
    return [];
  }

  return config.props.map((prop) => prop.name);
};

/**
 * Finds a field by name in a form configuration
 * @param config The form configuration
 * @param fieldName The name of the field to find
 * @returns The field configuration or undefined if not found
 */
export const findFieldByName = (config: FormConfiguration, fieldName: string) => {
  // Check fields not in sections
  if (config.fields) {
    const field = config.fields.find((f) => f.name === fieldName);
    if (field) {
      return field;
    }
  }

  // Check fields in sections
  if (config.sections) {
    for (const section of config.sections) {
      const field = section.fields.find((f) => f.name === fieldName);
      if (field) {
        return field;
      }
    }
  }

  return undefined;
};

/** Reorder array items (e.g. drag-and-drop). */
export function arrayMove<T>(arr: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) {
    return [...arr];
  }
  const next = [...arr];
  const [removed] = next.splice(from, 1);
  next.splice(to, 0, removed);
  return next;
}
