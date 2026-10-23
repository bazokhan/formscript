import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

const sidebars: SidebarsConfig = {
  tutorialSidebar: [
    {
      type: 'doc',
      id: 'intro',
      label: 'Introduction',
    },
    {
      type: 'category',
      label: 'Getting Started',
      items: [
        'getting-started/installation',
        'getting-started/quick-start',
        'getting-started/configuration',
      ],
    },
    {
      type: 'category',
      label: 'Components',
      items: [
        'components/form-list',
        'components/form-editor',
        'components/section-editor',
        'components/field-editor',
        'components/form-preview',
      ],
    },
    {
      type: 'category',
      label: 'API Reference',
      items: [
        'api-reference/form-schema',
        'api-reference/section-schema',
        'api-reference/field-schema',
      ],
    },
    {
      type: 'category',
      label: 'Guides',
      items: [
        'guides/creating-forms',
        'guides/conditional-logic',
        'guides/validation',
      ],
    },
    {
      type: 'category',
      label: 'Advanced',
      items: ['advanced/custom-field-types'],
    },
  ],
};

export default sidebars;
