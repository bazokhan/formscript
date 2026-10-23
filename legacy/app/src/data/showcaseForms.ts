import type { FormConfiguration } from '../types/form';
import { FORM_SCHEMA_VERSION } from '../types/form';

/** Curated demos: validations, props/conditions, async options (public API). */
export const SHOWCASE_FORMS: FormConfiguration[] = [
  {
    id: 'showcase-validations',
    schemaVersion: FORM_SCHEMA_VERSION,
    name: 'Showcase: validations',
    description:
      'Required, min/max length, pattern, and custom messages — open in Live preview and try invalid values.',
    tags: ['showcase', 'validation'],
    showResetButton: true,
    sections: [
      {
        id: 'sv-s1',
        title: 'Text rules',
        fields: [
          {
            id: 'sv-f1',
            type: 'text',
            name: 'username',
            label: 'Username',
            placeholder: '3–12 chars, letters and numbers',
            defaultValue: 'demo_user',
            validations: [
              { type: 'required', message: 'Username is required' },
              { type: 'minLength', value: 3, message: 'At least 3 characters' },
              { type: 'maxLength', value: 12, message: 'At most 12 characters' },
              {
                type: 'pattern',
                value: '^[a-zA-Z0-9_]+$',
                message: 'Only letters, numbers, underscore',
              },
            ],
          },
          {
            id: 'sv-f2',
            type: 'email',
            name: 'contactEmail',
            label: 'Contact email',
            validations: [
              { type: 'required', message: 'Email required' },
              {
                type: 'pattern',
                value: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
                message: 'Valid email only',
              },
            ],
          },
          {
            id: 'sv-f3',
            type: 'number',
            name: 'age',
            label: 'Age',
            defaultValue: 21,
            validations: [
              { type: 'min', value: 18, message: 'Must be 18+' },
              { type: 'max', value: 120, message: 'Enter a realistic age' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'showcase-props',
    schemaVersion: FORM_SCHEMA_VERSION,
    name: 'Showcase: props & conditions',
    description:
      'Walkthrough: open Live preview, use the Props button, paste JSON, Apply props. Declared props: userRole (string), isAdmin (boolean).',
    tags: ['showcase', 'props', 'conditions'],
    showResetButton: true,
    submitButtonText: 'Submit (demo)',
    props: [
      {
        id: 'sp-p1',
        name: 'userRole',
        type: 'string',
        description: 'Use "admin" to unlock the admin-only section; anything else (or omit) keeps the member section visible.',
      },
      {
        id: 'sp-p2',
        name: 'isAdmin',
        type: 'boolean',
        description: 'When true, Tier becomes enabled and Internal notes become editable. Omitted or false = locked for the demo.',
      },
    ],
    sections: [
      {
        id: 'sp-s0',
        title: 'How to use this demo',
        description:
          'Props are NOT inputs below — they simulate what your host app passes at render time. In the preview toolbar, open Props, paste JSON, click Apply props, then watch sections and fields change.\n\nPreset A — member view: {}\n(or {"userRole":"user"})\n\nPreset B — admin view:\n{"userRole":"admin","isAdmin":true}\n\nPreset C — see Tier locked: {"userRole":"user","isAdmin":false}',
        fields: [
          {
            id: 'sp-f0',
            type: 'text',
            name: 'displayName',
            label: 'Display name (always on)',
            placeholder: 'Pat',
            helperText:
              'This field is in an unconditional section — it stays visible no matter what props you pass.',
            validations: [{ type: 'required', message: 'Enter a name to try submit validation' }],
          },
        ],
      },
      {
        id: 'sp-s-admin',
        title: 'Admin-only section (prop visibility)',
        description:
          'JSON: section.isVisible = prop "userRole" equals "admin". Hidden with {} or userRole "user".',
        isVisible: [
          { type: 'prop', source: 'userRole', operator: 'equals', value: 'admin' },
        ],
        fields: [
          {
            id: 'sp-f-audit',
            type: 'textarea',
            name: 'auditNote',
            label: 'Audit note',
            placeholder: 'Why was this change approved?',
            helperText: 'You only see this block after Apply props with "userRole":"admin".',
          },
          {
            id: 'sp-f-priority',
            type: 'text',
            name: 'priorityCode',
            label: 'Priority code',
            placeholder: 'P1-URGENT',
            helperText: 'Required only while you are in admin mode (prop userRole equals admin).',
            isRequired: [{ type: 'prop', source: 'userRole', operator: 'equals', value: 'admin' }],
          },
        ],
      },
      {
        id: 'sp-s-member',
        title: 'Member / default section (prop visibility)',
        description:
          'JSON: section.isVisible = prop "userRole" notEquals "admin". Visible with empty props or userRole "user"; hidden when you switch to admin.',
        isVisible: [
          { type: 'prop', source: 'userRole', operator: 'notEquals', value: 'admin' },
        ],
        fields: [
          {
            id: 'sp-f-topic',
            type: 'text',
            name: 'supportTopic',
            label: 'What do you need help with?',
            placeholder: 'Billing, access, bug report…',
            helperText: 'This section disappears when you apply {"userRole":"admin"} (without changing JSON here).',
          },
        ],
      },
      {
        id: 'sp-s-value',
        title: 'Value conditions (other fields, not props)',
        description:
          'The checkbox sets a normal form value. Company name uses isVisible with type "value" on field hasCompany equals true — no props involved.',
        fields: [
          {
            id: 'sp-f-company-toggle',
            type: 'checkbox',
            name: 'hasCompany',
            label: 'I am registering on behalf of a company',
            defaultValue: false,
            helperText: 'Check this to reveal the next field.',
          },
          {
            id: 'sp-f-company',
            type: 'text',
            name: 'companyName',
            label: 'Company legal name',
            placeholder: 'Acme Corp',
            helperText: 'Shown only when the checkbox above is checked (value condition).',
            isVisible: [
              { type: 'value', source: 'hasCompany', operator: 'equals', value: true },
            ],
          },
        ],
      },
      {
        id: 'sp-s-operators',
        title: 'Disabled & read-only from props',
        description:
          'Tier: isDisabled while prop isAdmin is not strictly true (missing counts as false). Internal notes: read-only until isAdmin is true.',
        fields: [
          {
            id: 'sp-f-tier',
            type: 'dropdown',
            name: 'tier',
            label: 'Plan tier',
            helperText:
              'Locked until props include "isAdmin":true. Try Preset A (empty props) vs Preset B in the section above.',
            options: [
              { label: 'Free', value: 'free' },
              { label: 'Pro', value: 'pro' },
              { label: 'Enterprise', value: 'ent' },
            ],
            isDisabled: [{ type: 'prop', source: 'isAdmin', operator: 'notEquals', value: true }],
          },
          {
            id: 'sp-f-internal',
            type: 'textarea',
            name: 'internalNotes',
            label: 'Internal notes',
            placeholder: 'Visible to admins only in real apps — here it is read-only until isAdmin is true.',
            helperText: 'isReadOnly while prop isAdmin is not true.',
            isReadOnly: [{ type: 'prop', source: 'isAdmin', operator: 'notEquals', value: true }],
          },
        ],
      },
    ],
  },
  {
    id: 'showcase-async',
    schemaVersion: FORM_SCHEMA_VERSION,
    name: 'Showcase: async options',
    description:
      'Dropdown loads options from JSONPlaceholder (network required). Works in Vanilla, Formik, and React Hook Form previews.',
    tags: ['showcase', 'async'],
    sections: [
      {
        id: 'sa-s1',
        title: 'Assignee (JSONPlaceholder users)',
        fields: [
          {
            id: 'sa-f1',
            type: 'dropdown',
            name: 'assigneeId',
            label: 'Assignee',
            options: {
              url: 'https://jsonplaceholder.typicode.com/users',
              method: 'GET',
              responseMapping: {
                path: '',
                valueKey: 'id',
                labelKey: 'name',
              },
            },
          },
        ],
      },
    ],
  },
];
