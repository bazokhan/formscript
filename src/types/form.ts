export type FieldType = 
  | 'text'
  | 'textarea'
  | 'dropdown'
  | 'multiselect'
  | 'date'
  | 'datetime'
  | 'number'
  | 'checkbox'
  | 'radio'
  | 'switch'
  | 'file'
  | 'color'
  | 'range'
  | 'password'
  | 'email'
  | 'tel'
  | 'url'
  | 'hidden'
  | 'custom';

export type ConditionOperator = 
  | 'equals'
  | 'notEquals'
  | 'contains'
  | 'notContains'
  | 'startsWith'
  | 'endsWith'
  | 'greaterThan'
  | 'lessThan'
  | 'greaterThanOrEqual'
  | 'lessThanOrEqual'
  | 'empty'
  | 'notEmpty'
  | 'in'
  | 'notIn';

export type ConditionType = 'value' | 'prop';

export interface Condition {
  type: ConditionType;
  source: string; // Field name or prop name
  operator: ConditionOperator;
  value: unknown;
}

export interface AsyncConfig {
  url: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: Record<string, unknown>;
  responseMapping: {
    path: string; // JSON path to extract data
    valueKey?: string; // For options, the key to use as value
    labelKey?: string; // For options, the key to use as label
  };
}

export interface FieldOption {
  label: string;
  value: string | number | boolean;
  disabled?: boolean;
}

/** JSON `pattern` rules store regex as string; UI may use RegExp at runtime */
export type FieldValidationValue = string | number | RegExp;

export interface FieldValidation {
  type: 'required' | 'min' | 'max' | 'minLength' | 'maxLength' | 'pattern' | 'custom';
  value?: FieldValidationValue;
  message: string;
  condition?: Condition; // Conditional validation
}

export interface FieldConfiguration {
  id: string;
  type: FieldType;
  name: string;
  label: string;
  placeholder?: string;
  helperText?: string;
  defaultValue?: string | number | boolean | string[] | Record<string, unknown>;
  options?: FieldOption[] | AsyncConfig;
  validations?: FieldValidation[];
  isVisible?: boolean | Condition[];
  isDisabled?: boolean | Condition[];
  isRequired?: boolean | Condition[];
  isReadOnly?: boolean | Condition[];
  className?: string;
  style?: Record<string, string>;
  dependencies?: string[]; // Fields that this field depends on
  customProps?: Record<string, unknown>;
  /** Marks field as containing personally identifiable information (governance / observability) */
  pii?: boolean;
  /** Data sensitivity tier for downstream policy engines */
  sensitivity?: 'none' | 'low' | 'medium' | 'high';
}

export interface SectionConfiguration {
  id: string;
  title: string;
  description?: string;
  fields: FieldConfiguration[];
  isVisible?: boolean | Condition[];
  isCollapsible?: boolean;
  isCollapsed?: boolean;
  className?: string;
  style?: Record<string, string>;
}

export interface FormProp {
  id: string;
  name: string;
  type: 'string' | 'number' | 'boolean' | 'object' | 'array';
  description?: string;
  defaultValue?: string | number | boolean | Record<string, unknown> | unknown[];
  isRequired?: boolean;
  arrayItemType?: string; // Type of items in an array
  objectSchema?: string; // JSON schema for object type
}

export const FORM_SCHEMA_VERSION = 1 as const;

export interface FormConfiguration {
  id: string;
  /** Contract version for consumers and governance tooling */
  schemaVersion: number;
  name: string;
  description?: string;
  /** Free-form labels for search and governance (e.g. team, product) */
  tags?: string[];
  /** Owning team or user identifier */
  owner?: string;
  /** Business domain or system (e.g. billing, security) */
  domain?: string;
  sections?: SectionConfiguration[];
  fields?: FieldConfiguration[]; // Fields not in any section
  props?: FormProp[];
  submitButtonText?: string;
  cancelButtonText?: string;
  showResetButton?: boolean;
  resetButtonText?: string;
  className?: string;
  style?: Record<string, string>;
}

export interface FieldTypeDefinition {
  id: string;
  name: string;
  type: FieldType;
  description?: string;
  icon?: string;
  defaultConfiguration?: Partial<FieldConfiguration>;
  supportsOptions?: boolean;
  supportsValidation?: boolean;
  supportsPlaceholder?: boolean;
  supportsHelperText?: boolean;
  supportsDefaultValue?: boolean;
  supportsCustomProps?: boolean;
  customPropsSchema?: Record<string, unknown>;
  isAsync?: boolean;
} 