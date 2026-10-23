import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { 
  FieldTypeDefinition, 
  FormConfiguration, 
  FormProp, 
  FieldConfiguration, 
  SectionConfiguration 
} from '../types/form';
import { fieldTypeService, formService, propService, initializeData } from '../services/api';
import { validateFormConfigurationJson } from '../lib/validateFormConfiguration';
import { FORM_SCHEMA_VERSION } from '../types/form';
import { generateId } from '../utils/form-utils';

interface FormBuilderContextType {
  // Field Types
  fieldTypes: FieldTypeDefinition[];
  loadingFieldTypes: boolean;
  errorFieldTypes: string | null;
  getFieldTypes: () => Promise<void>;
  addFieldType: (fieldType: Omit<FieldTypeDefinition, 'id'>) => Promise<void>;
  updateFieldType: (id: string, fieldType: FieldTypeDefinition) => Promise<void>;
  deleteFieldType: (id: string) => Promise<void>;
  
  // Forms
  forms: FormConfiguration[];
  currentForm: FormConfiguration | null;
  loadingForms: boolean;
  errorForms: string | null;
  getForms: () => Promise<void>;
  getFormById: (id: string) => Promise<void>;
  createForm: (form: Omit<Partial<FormConfiguration>, 'id'> & { name: string }) => Promise<void>;
  updateForm: (id: string, form: FormConfiguration) => Promise<void>;
  deleteForm: (id: string) => Promise<void>;
  /** Merge into current form in memory (auto-save persists). */
  patchCurrentForm: (partial: Partial<FormConfiguration>) => void;
  
  // Form Editing
  addSection: (section: Omit<SectionConfiguration, 'id'>) => void;
  updateSection: (id: string, section: Partial<SectionConfiguration>) => void;
  deleteSection: (id: string) => void;
  addField: (sectionId: string | null, field: Omit<FieldConfiguration, 'id'>) => void;
  updateField: (sectionId: string | null, id: string, field: Partial<FieldConfiguration>) => void;
  deleteField: (sectionId: string | null, id: string) => void;
  
  // Props
  props: FormProp[];
  loadingProps: boolean;
  errorProps: string | null;
  getProps: () => Promise<void>;
  addProp: (prop: Omit<FormProp, 'id'>) => Promise<void>;
  updateProp: (id: string, prop: FormProp) => Promise<void>;
  deleteProp: (id: string) => Promise<void>;
  
  // Form JSON
  getFormJson: () => string;
  setFormFromJson: (json: string) => void;
}

const FormBuilderContext = createContext<FormBuilderContextType | undefined>(undefined);

export const FormBuilderProvider = ({ children }: { children: ReactNode }) => {
  // Field Types State
  const [fieldTypes, setFieldTypes] = useState<FieldTypeDefinition[]>([]);
  const [loadingFieldTypes, setLoadingFieldTypes] = useState(false);
  const [errorFieldTypes, setErrorFieldTypes] = useState<string | null>(null);
  
  // Forms State
  const [forms, setForms] = useState<FormConfiguration[]>([]);
  const [currentForm, setCurrentForm] = useState<FormConfiguration | null>(null);
  const [loadingForms, setLoadingForms] = useState(false);
  const [errorForms, setErrorForms] = useState<string | null>(null);
  
  // Props State
  const [props, setProps] = useState<FormProp[]>([]);
  const [loadingProps, setLoadingProps] = useState(false);
  const [errorProps, setErrorProps] = useState<string | null>(null);
  
  // Load persisted catalog or seed demo data
  useEffect(() => {
    initializeData();
    getFieldTypes();
    getForms();
    getProps();
  }, []);
  
  // Field Types Methods
  const getFieldTypes = async () => {
    setLoadingFieldTypes(true);
    setErrorFieldTypes(null);
    try {
      const data = await fieldTypeService.getAll();
      setFieldTypes(data);
    } catch (error) {
      setErrorFieldTypes('Failed to load field types');
      console.error('Error loading field types:', error);
    } finally {
      setLoadingFieldTypes(false);
    }
  };
  
  const addFieldType = async (fieldType: Omit<FieldTypeDefinition, 'id'>) => {
    setLoadingFieldTypes(true);
    setErrorFieldTypes(null);
    try {
      const newFieldType = await fieldTypeService.create({
        ...fieldType,
        id: generateId(),
      });
      setFieldTypes((prev) => [...prev, newFieldType]);
    } catch (error) {
      setErrorFieldTypes('Failed to add field type');
      console.error('Error adding field type:', error);
    } finally {
      setLoadingFieldTypes(false);
    }
  };
  
  const updateFieldType = async (id: string, fieldType: FieldTypeDefinition) => {
    setLoadingFieldTypes(true);
    setErrorFieldTypes(null);
    try {
      const updatedFieldType = await fieldTypeService.update(id, fieldType);
      setFieldTypes((prev) =>
        prev.map((ft) => (ft.id === id ? updatedFieldType : ft))
      );
    } catch (error) {
      setErrorFieldTypes('Failed to update field type');
      console.error('Error updating field type:', error);
    } finally {
      setLoadingFieldTypes(false);
    }
  };
  
  const deleteFieldType = async (id: string) => {
    setLoadingFieldTypes(true);
    setErrorFieldTypes(null);
    try {
      const success = await fieldTypeService.delete(id);
      if (success) {
        setFieldTypes((prev) => prev.filter((ft) => ft.id !== id));
      }
    } catch (error) {
      setErrorFieldTypes('Failed to delete field type');
      console.error('Error deleting field type:', error);
    } finally {
      setLoadingFieldTypes(false);
    }
  };
  
  // Forms Methods
  const getForms = async () => {
    setLoadingForms(true);
    setErrorForms(null);
    try {
      const data = await formService.getAll();
      setForms(data);
    } catch (error) {
      setErrorForms('Failed to load forms');
      console.error('Error loading forms:', error);
    } finally {
      setLoadingForms(false);
    }
  };
  
  const getFormById = async (id: string) => {
    setLoadingForms(true);
    setErrorForms(null);
    try {
      const form = await formService.getById(id);
      if (form) {
        setCurrentForm(form);
      } else {
        setErrorForms(`Form with ID ${id} not found`);
      }
    } catch (error) {
      setErrorForms('Failed to load form');
      console.error('Error loading form:', error);
    } finally {
      setLoadingForms(false);
    }
  };
  
  const createForm = async (form: Omit<Partial<FormConfiguration>, 'id'> & { name: string }) => {
    setLoadingForms(true);
    setErrorForms(null);
    try {
      const newForm = await formService.create({
        ...form,
        id: generateId(),
        schemaVersion: form.schemaVersion ?? FORM_SCHEMA_VERSION,
        name: form.name,
        sections: form.sections ?? [],
        fields: form.fields ?? [],
      });
      setForms((prev) => [...prev, newForm]);
      setCurrentForm(newForm);
    } catch (error) {
      setErrorForms('Failed to create form');
      console.error('Error creating form:', error);
    } finally {
      setLoadingForms(false);
    }
  };
  
  const updateForm = async (id: string, form: FormConfiguration) => {
    setLoadingForms(true);
    setErrorForms(null);
    try {
      const updatedForm = await formService.update(id, form);
      setForms((prev) =>
        prev.map((f) => (f.id === id ? updatedForm : f))
      );
      if (currentForm?.id === id) {
        setCurrentForm(updatedForm);
      }
    } catch (error) {
      setErrorForms('Failed to update form');
      console.error('Error updating form:', error);
    } finally {
      setLoadingForms(false);
    }
  };
  
  const patchCurrentForm = (partial: Partial<FormConfiguration>) => {
    setCurrentForm((prev) => (prev ? { ...prev, ...partial } : null));
  };

  const deleteForm = async (id: string) => {
    setLoadingForms(true);
    setErrorForms(null);
    try {
      const success = await formService.delete(id);
      if (success) {
        setForms((prev) => prev.filter((f) => f.id !== id));
        if (currentForm?.id === id) {
          setCurrentForm(null);
        }
      }
    } catch (error) {
      setErrorForms('Failed to delete form');
      console.error('Error deleting form:', error);
    } finally {
      setLoadingForms(false);
    }
  };

  // Auto-save draft to localStorage-backed store (no loading spinner)
  useEffect(() => {
    if (!currentForm) return;
    const handle = window.setTimeout(() => {
      void formService.update(currentForm.id, currentForm).then((updated) => {
        setForms((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
      });
    }, 500);
    return () => window.clearTimeout(handle);
  }, [currentForm]);
  
  // Form Editing Methods
  const addSection = (section: Omit<SectionConfiguration, 'id'>) => {
    if (!currentForm) return;
    
    const newSection: SectionConfiguration = {
      ...section,
      id: generateId(),
    };
    
    const updatedForm = {
      ...currentForm,
      sections: [...(currentForm.sections || []), newSection],
    };
    
    setCurrentForm(updatedForm);
  };
  
  const updateSection = (id: string, section: Partial<SectionConfiguration>) => {
    if (!currentForm || !currentForm.sections) return;
    
    const updatedSections = currentForm.sections.map((s) =>
      s.id === id ? { ...s, ...section } : s
    );
    
    const updatedForm = {
      ...currentForm,
      sections: updatedSections,
    };
    
    setCurrentForm(updatedForm);
  };
  
  const deleteSection = (id: string) => {
    if (!currentForm || !currentForm.sections) return;
    
    const updatedSections = currentForm.sections.filter((s) => s.id !== id);
    
    const updatedForm = {
      ...currentForm,
      sections: updatedSections,
    };
    
    setCurrentForm(updatedForm);
  };
  
  const addField = (sectionId: string | null, field: Omit<FieldConfiguration, 'id'>) => {
    if (!currentForm) return;
    
    const newField: FieldConfiguration = {
      ...field,
      id: generateId(),
    };
    
    if (sectionId) {
      // Add field to a section
      if (!currentForm.sections) return;
      
      const updatedSections = currentForm.sections.map((s) => {
        if (s.id === sectionId) {
          return {
            ...s,
            fields: [...s.fields, newField],
          };
        }
        return s;
      });
      
      const updatedForm = {
        ...currentForm,
        sections: updatedSections,
      };
      
      setCurrentForm(updatedForm);
    } else {
      // Add field directly to the form
      const updatedForm = {
        ...currentForm,
        fields: [...(currentForm.fields || []), newField],
      };
      
      setCurrentForm(updatedForm);
    }
  };
  
  const updateField = (sectionId: string | null, id: string, field: Partial<FieldConfiguration>) => {
    if (!currentForm) return;
    
    if (sectionId) {
      // Update field in a section
      if (!currentForm.sections) return;
      
      const updatedSections = currentForm.sections.map((s) => {
        if (s.id === sectionId) {
          const updatedFields = s.fields.map((f) =>
            f.id === id ? { ...f, ...field } : f
          );
          return {
            ...s,
            fields: updatedFields,
          };
        }
        return s;
      });
      
      const updatedForm = {
        ...currentForm,
        sections: updatedSections,
      };
      
      setCurrentForm(updatedForm);
    } else {
      // Update field directly in the form
      if (!currentForm.fields) return;
      
      const updatedFields = currentForm.fields.map((f) =>
        f.id === id ? { ...f, ...field } : f
      );
      
      const updatedForm = {
        ...currentForm,
        fields: updatedFields,
      };
      
      setCurrentForm(updatedForm);
    }
  };
  
  const deleteField = (sectionId: string | null, id: string) => {
    if (!currentForm) return;
    
    if (sectionId) {
      // Delete field from a section
      if (!currentForm.sections) return;
      
      const updatedSections = currentForm.sections.map((s) => {
        if (s.id === sectionId) {
          return {
            ...s,
            fields: s.fields.filter((f) => f.id !== id),
          };
        }
        return s;
      });
      
      const updatedForm = {
        ...currentForm,
        sections: updatedSections,
      };
      
      setCurrentForm(updatedForm);
    } else {
      // Delete field directly from the form
      if (!currentForm.fields) return;
      
      const updatedForm = {
        ...currentForm,
        fields: currentForm.fields.filter((f) => f.id !== id),
      };
      
      setCurrentForm(updatedForm);
    }
  };
  
  // Props Methods
  const getProps = async () => {
    setLoadingProps(true);
    setErrorProps(null);
    try {
      const data = await propService.getAll();
      setProps(data);
    } catch (error) {
      setErrorProps('Failed to load props');
      console.error('Error loading props:', error);
    } finally {
      setLoadingProps(false);
    }
  };
  
  const addProp = async (prop: Omit<FormProp, 'id'>) => {
    setLoadingProps(true);
    setErrorProps(null);
    try {
      const newProp = await propService.create({
        ...prop,
        id: generateId(),
      });
      setProps((prev) => [...prev, newProp]);
    } catch (error) {
      setErrorProps('Failed to add prop');
      console.error('Error adding prop:', error);
    } finally {
      setLoadingProps(false);
    }
  };
  
  const updateProp = async (id: string, prop: FormProp) => {
    setLoadingProps(true);
    setErrorProps(null);
    try {
      const updatedProp = await propService.update(id, prop);
      setProps((prev) =>
        prev.map((p) => (p.id === id ? updatedProp : p))
      );
    } catch (error) {
      setErrorProps('Failed to update prop');
      console.error('Error updating prop:', error);
    } finally {
      setLoadingProps(false);
    }
  };
  
  const deleteProp = async (id: string) => {
    setLoadingProps(true);
    setErrorProps(null);
    try {
      const success = await propService.delete(id);
      if (success) {
        setProps((prev) => prev.filter((p) => p.id !== id));
      }
    } catch (error) {
      setErrorProps('Failed to delete prop');
      console.error('Error deleting prop:', error);
    } finally {
      setLoadingProps(false);
    }
  };
  
  // Form JSON Methods
  const getFormJson = () => {
    if (!currentForm) return '';
    return JSON.stringify(currentForm, null, 2);
  };
  
  const setFormFromJson = (json: string) => {
    const result = validateFormConfigurationJson(json);
    if (!result.ok) {
      setErrorForms(result.errors.join('; '));
      return;
    }
    setErrorForms(null);
    setCurrentForm(result.data);
  };
  
  const value = {
    // Field Types
    fieldTypes,
    loadingFieldTypes,
    errorFieldTypes,
    getFieldTypes,
    addFieldType,
    updateFieldType,
    deleteFieldType,
    
    // Forms
    forms,
    currentForm,
    loadingForms,
    errorForms,
    getForms,
    getFormById,
    createForm,
    updateForm,
    deleteForm,
    patchCurrentForm,
    
    // Form Editing
    addSection,
    updateSection,
    deleteSection,
    addField,
    updateField,
    deleteField,
    
    // Props
    props,
    loadingProps,
    errorProps,
    getProps,
    addProp,
    updateProp,
    deleteProp,
    
    // Form JSON
    getFormJson,
    setFormFromJson,
  };
  
  return (
    <FormBuilderContext.Provider value={value}>
      {children}
    </FormBuilderContext.Provider>
  );
};

export const useFormBuilder = () => {
  const context = useContext(FormBuilderContext);
  if (context === undefined) {
    throw new Error('useFormBuilder must be used within a FormBuilderProvider');
  }
  return context;
}; 