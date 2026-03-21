import axios from 'axios';
import { FieldTypeDefinition, FormConfiguration, FormProp, FORM_SCHEMA_VERSION } from '../types/form';
import { SHOWCASE_FORMS } from '../data/showcaseForms';
import { loadPersistedState, savePersistedState } from './localFormPersistence';
import {
  DEFAULT_FIELD_TYPE_ICON_BY_TYPE,
  resolveFieldTypeIcon,
} from '../lib/fieldTypeIconMeta';

// In-memory cache synced with localStorage (see syncPersist)
let fieldTypes: FieldTypeDefinition[] = [];
let forms: FormConfiguration[] = [];
let props: FormProp[] = [];

function syncPersist(): void {
  savePersistedState({ forms, fieldTypes, props });
}

// Base API URL (to be replaced with actual API URL)
const API_BASE_URL = '/api';

// API endpoints
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const ENDPOINTS = {
  FIELD_TYPES: `${API_BASE_URL}/field-types`,
  FORMS: `${API_BASE_URL}/forms`,
  PROPS: `${API_BASE_URL}/props`,
};

/**
 * Simulates API delay
 * @param ms Milliseconds to delay
 */
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Makes a real API call (commented out for now, will be used later)
 * @param endpoint API endpoint
 * @param method HTTP method
 * @param data Request data
 * @returns Promise with response data
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const apiCall = async <T>(
  endpoint: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  data?: unknown
): Promise<T> => {
  try {
    const response = await axios({
      url: endpoint,
      method,
      data,
    });
    return response.data;
  } catch (error) {
    console.error(`API call error (${method} ${endpoint}):`, error);
    throw error;
  }
};

/**
 * API service for field types
 */
export const fieldTypeService = {
  /**
   * Get all field types
   * @returns Promise with field types
   */
  getAll: async (): Promise<FieldTypeDefinition[]> => {
    try {
      // Simulate API call
      await delay(500);
      // Real API call (commented out for now)
      // return apiCall<FieldTypeDefinition[]>(ENDPOINTS.FIELD_TYPES);
      return fieldTypes;
    } catch (error) {
      console.error('Error fetching field types:', error);
      throw error;
    }
  },

  /**
   * Get a field type by ID
   * @param id Field type ID
   * @returns Promise with field type
   */
  getById: async (id: string): Promise<FieldTypeDefinition | undefined> => {
    try {
      // Simulate API call
      await delay(300);
      // Real API call (commented out for now)
      // return apiCall<FieldTypeDefinition>(`${ENDPOINTS.FIELD_TYPES}/${id}`);
      return fieldTypes.find((fieldType) => fieldType.id === id);
    } catch (error) {
      console.error(`Error fetching field type with ID ${id}:`, error);
      throw error;
    }
  },

  /**
   * Create a new field type
   * @param fieldType Field type to create
   * @returns Promise with created field type
   */
  create: async (fieldType: FieldTypeDefinition): Promise<FieldTypeDefinition> => {
    try {
      // Simulate API call
      await delay(700);
      // Real API call (commented out for now)
      // return apiCall<FieldTypeDefinition>(ENDPOINTS.FIELD_TYPES, 'POST', fieldType);
      fieldTypes.push(fieldType);
      syncPersist();
      return fieldType;
    } catch (error) {
      console.error('Error creating field type:', error);
      throw error;
    }
  },

  /**
   * Update a field type
   * @param id Field type ID
   * @param fieldType Updated field type
   * @returns Promise with updated field type
   */
  update: async (id: string, fieldType: FieldTypeDefinition): Promise<FieldTypeDefinition> => {
    try {
      // Simulate API call
      await delay(700);
      // Real API call (commented out for now)
      // return apiCall<FieldTypeDefinition>(`${ENDPOINTS.FIELD_TYPES}/${id}`, 'PUT', fieldType);
      const index = fieldTypes.findIndex((ft) => ft.id === id);
      if (index === -1) {
        throw new Error(`Field type with ID ${id} not found`);
      }
      fieldTypes[index] = { ...fieldType, id };
      syncPersist();
      return fieldTypes[index];
    } catch (error) {
      console.error(`Error updating field type with ID ${id}:`, error);
      throw error;
    }
  },

  /**
   * Delete a field type
   * @param id Field type ID
   * @returns Promise with success status
   */
  delete: async (id: string): Promise<boolean> => {
    try {
      // Simulate API call
      await delay(500);
      // Real API call (commented out for now)
      // await apiCall(`${ENDPOINTS.FIELD_TYPES}/${id}`, 'DELETE');
      const initialLength = fieldTypes.length;
      fieldTypes = fieldTypes.filter((fieldType) => fieldType.id !== id);
      syncPersist();
      return fieldTypes.length < initialLength;
    } catch (error) {
      console.error(`Error deleting field type with ID ${id}:`, error);
      throw error;
    }
  },
};

/**
 * API service for forms
 */
export const formService = {
  /**
   * Get all forms
   * @returns Promise with forms
   */
  getAll: async (): Promise<FormConfiguration[]> => {
    try {
      // Simulate API call
      await delay(500);
      return forms;
    } catch (error) {
      console.error('Error fetching forms:', error);
      throw error;
    }
  },

  /**
   * Get a form by ID
   * @param id Form ID
   * @returns Promise with form
   */
  getById: async (id: string): Promise<FormConfiguration | undefined> => {
    try {
      // Simulate API call
      await delay(300);
      return forms.find((form) => form.id === id);
    } catch (error) {
      console.error(`Error fetching form with ID ${id}:`, error);
      throw error;
    }
  },

  /**
   * Create a new form
   * @param form Form to create
   * @returns Promise with created form
   */
  create: async (form: FormConfiguration): Promise<FormConfiguration> => {
    try {
      // Simulate API call
      await delay(700);
      forms.push(form);
      syncPersist();
      return form;
    } catch (error) {
      console.error('Error creating form:', error);
      throw error;
    }
  },

  /**
   * Update a form
   * @param id Form ID
   * @param form Updated form
   * @returns Promise with updated form
   */
  update: async (id: string, form: FormConfiguration): Promise<FormConfiguration> => {
    try {
      // Simulate API call
      await delay(700);
      const index = forms.findIndex((f) => f.id === id);
      if (index === -1) {
        throw new Error(`Form with ID ${id} not found`);
      }
      forms[index] = { ...form, id };
      syncPersist();
      return forms[index];
    } catch (error) {
      console.error(`Error updating form with ID ${id}:`, error);
      throw error;
    }
  },

  /**
   * Delete a form
   * @param id Form ID
   * @returns Promise with success status
   */
  delete: async (id: string): Promise<boolean> => {
    try {
      // Simulate API call
      await delay(500);
      const initialLength = forms.length;
      forms = forms.filter((form) => form.id !== id);
      syncPersist();
      return forms.length < initialLength;
    } catch (error) {
      console.error(`Error deleting form with ID ${id}:`, error);
      throw error;
    }
  },
};

/**
 * API service for props
 */
export const propService = {
  /**
   * Get all props
   * @returns Promise with props
   */
  getAll: async (): Promise<FormProp[]> => {
    try {
      // Simulate API call
      await delay(500);
      return props;
    } catch (error) {
      console.error('Error fetching props:', error);
      throw error;
    }
  },

  /**
   * Get a prop by ID
   * @param id Prop ID
   * @returns Promise with prop
   */
  getById: async (id: string): Promise<FormProp | undefined> => {
    try {
      // Simulate API call
      await delay(300);
      return props.find((prop) => prop.id === id);
    } catch (error) {
      console.error(`Error fetching prop with ID ${id}:`, error);
      throw error;
    }
  },

  /**
   * Create a new prop
   * @param prop Prop to create
   * @returns Promise with created prop
   */
  create: async (prop: FormProp): Promise<FormProp> => {
    try {
      // Simulate API call
      await delay(700);
      props.push(prop);
      syncPersist();
      return prop;
    } catch (error) {
      console.error('Error creating prop:', error);
      throw error;
    }
  },

  /**
   * Update a prop
   * @param id Prop ID
   * @param prop Updated prop
   * @returns Promise with updated prop
   */
  update: async (id: string, prop: FormProp): Promise<FormProp> => {
    try {
      // Simulate API call
      await delay(700);
      const index = props.findIndex((p) => p.id === id);
      if (index === -1) {
        throw new Error(`Prop with ID ${id} not found`);
      }
      props[index] = { ...prop, id };
      syncPersist();
      return props[index];
    } catch (error) {
      console.error(`Error updating prop with ID ${id}:`, error);
      throw error;
    }
  },

  /**
   * Delete a prop
   * @param id Prop ID
   * @returns Promise with success status
   */
  delete: async (id: string): Promise<boolean> => {
    try {
      // Simulate API call
      await delay(500);
      const initialLength = props.length;
      props = props.filter((prop) => prop.id !== id);
      syncPersist();
      return props.length < initialLength;
    } catch (error) {
      console.error(`Error deleting prop with ID ${id}:`, error);
      throw error;
    }
  },
};

/**
 * Load from localStorage or seed demo catalog, then persist.
 */
export const initializeData = (): void => {
  const stored = loadPersistedState();
  if (stored) {
    forms = stored.forms;
    let iconsMigrated = false;
    fieldTypes = stored.fieldTypes.map((ft) => {
      const icon = resolveFieldTypeIcon(ft);
      if (icon !== ft.icon) iconsMigrated = true;
      return { ...ft, icon };
    });
    props = stored.props;

    const showcaseById = new Map(SHOWCASE_FORMS.map((f) => [f.id, f]));
    const formsBefore = JSON.stringify(forms);
    forms = forms.map((f) => showcaseById.get(f.id) ?? f);
    const ids = new Set(forms.map((f) => f.id));
    for (const sf of SHOWCASE_FORMS) {
      if (!ids.has(sf.id)) {
        forms.push(sf);
        ids.add(sf.id);
      }
    }
    if (JSON.stringify(forms) !== formsBefore || iconsMigrated) syncPersist();
    return;
  }
  seedMockCatalog();
  syncPersist();
};

/**
 * Seed default field types, props, and sample form (first-run only).
 */
export const seedMockCatalog = (): void => {
  const I = DEFAULT_FIELD_TYPE_ICON_BY_TYPE;
  fieldTypes = [
    {
      id: 'ft-text',
      name: 'Text',
      type: 'text',
      description: 'Single line text input',
      icon: I.text,
      supportsPlaceholder: true,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-textarea',
      name: 'Textarea',
      type: 'textarea',
      description: 'Multi-line text input',
      icon: I.textarea,
      supportsPlaceholder: true,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-dropdown',
      name: 'Dropdown',
      type: 'dropdown',
      description: 'Select one option from a list',
      icon: I.dropdown,
      supportsOptions: true,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
      isAsync: true,
    },
    {
      id: 'ft-multiselect',
      name: 'Multiselect',
      type: 'multiselect',
      description: 'Select multiple options',
      icon: I.multiselect,
      supportsOptions: true,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
      isAsync: true,
    },
    {
      id: 'ft-date',
      name: 'Date',
      type: 'date',
      description: 'Date picker',
      icon: I.date,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-datetime',
      name: 'Datetime',
      type: 'datetime',
      description: 'Date and time picker',
      icon: I.datetime,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-number',
      name: 'Number',
      type: 'number',
      description: 'Numeric input',
      icon: I.number,
      supportsPlaceholder: true,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-checkbox',
      name: 'Checkbox',
      type: 'checkbox',
      description: 'Boolean checkbox',
      icon: I.checkbox,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-radio',
      name: 'Radio',
      type: 'radio',
      description: 'Single choice from visible options',
      icon: I.radio,
      supportsOptions: true,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-switch',
      name: 'Switch',
      type: 'switch',
      description: 'Toggle control',
      icon: I.switch,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-file',
      name: 'File',
      type: 'file',
      description: 'File upload',
      icon: I.file,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-color',
      name: 'Color',
      type: 'color',
      description: 'Color picker',
      icon: I.color,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-range',
      name: 'Range',
      type: 'range',
      description: 'Slider within min/max',
      icon: I.range,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-email',
      name: 'Email',
      type: 'email',
      description: 'Email address',
      icon: I.email,
      supportsPlaceholder: true,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-password',
      name: 'Password',
      type: 'password',
      description: 'Masked password input',
      icon: I.password,
      supportsPlaceholder: true,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-tel',
      name: 'Telephone',
      type: 'tel',
      description: 'Phone number',
      icon: I.tel,
      supportsPlaceholder: true,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-url',
      name: 'URL',
      type: 'url',
      description: 'Web address',
      icon: I.url,
      supportsPlaceholder: true,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-hidden',
      name: 'Hidden',
      type: 'hidden',
      description: 'Not visible; submits a value',
      icon: I.hidden,
      supportsDefaultValue: true,
      supportsValidation: true,
    },
    {
      id: 'ft-custom',
      name: 'Custom',
      type: 'custom',
      description: 'Custom field handled by your renderer',
      icon: I.custom,
      supportsPlaceholder: true,
      supportsHelperText: true,
      supportsDefaultValue: true,
      supportsValidation: true,
      supportsCustomProps: true,
    },
  ];

  // Initialize props
  props = [
    {
      id: '1',
      name: 'userRole',
      type: 'string',
      description: 'The role of the current user',
      defaultValue: 'user',
    },
    {
      id: '2',
      name: 'isAdmin',
      type: 'boolean',
      description: 'Whether the current user is an admin',
      defaultValue: false,
    },
    {
      id: '3',
      name: 'permissions',
      type: 'array',
      description: 'The permissions of the current user',
      defaultValue: [],
    },
  ];

  // Initialize forms with a sample form
  forms = [
    {
      id: '1',
      schemaVersion: FORM_SCHEMA_VERSION,
      name: 'User Profile Form',
      description: 'Form for editing user profile information',
      tags: ['sample', 'profile'],
      owner: 'demo',
      domain: 'identity',
      sections: [
        {
          id: 's1',
          title: 'Personal Information',
          description: 'Basic personal information',
          fields: [
            {
              id: 'f1',
              type: 'text',
              name: 'firstName',
              label: 'First Name',
              placeholder: 'Enter your first name',
              validations: [
                {
                  type: 'required',
                  message: 'First name is required',
                },
              ],
            },
            {
              id: 'f2',
              type: 'text',
              name: 'lastName',
              label: 'Last Name',
              placeholder: 'Enter your last name',
              validations: [
                {
                  type: 'required',
                  message: 'Last name is required',
                },
              ],
            },
            {
              id: 'f3',
              type: 'email',
              name: 'email',
              label: 'Email',
              placeholder: 'Enter your email',
              validations: [
                {
                  type: 'required',
                  message: 'Email is required',
                },
                {
                  type: 'pattern',
                  value: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
                  message: 'Invalid email format',
                },
              ],
            },
          ],
        },
        {
          id: 's2',
          title: 'Address',
          description: 'Your address information',
          fields: [
            {
              id: 'f4',
              type: 'text',
              name: 'street',
              label: 'Street',
              placeholder: 'Enter your street address',
            },
            {
              id: 'f5',
              type: 'text',
              name: 'city',
              label: 'City',
              placeholder: 'Enter your city',
            },
            {
              id: 'f6',
              type: 'dropdown',
              name: 'country',
              label: 'Country',
              options: [
                { label: 'United States', value: 'us' },
                { label: 'Canada', value: 'ca' },
                { label: 'United Kingdom', value: 'uk' },
                { label: 'Australia', value: 'au' },
              ],
            },
          ],
          isVisible: [
            {
              type: 'prop',
              source: 'userRole',
              operator: 'equals',
              value: 'admin',
            },
          ],
        },
      ],
      props: [
        {
          id: 'p1',
          name: 'userRole',
          type: 'string',
          description: 'The role of the current user',
        },
      ],
    },
    ...SHOWCASE_FORMS,
  ];
};

/** @deprecated Use initializeData */
export const initializeMockData = initializeData;