import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import {DOCS_SITE_URL, FORMSCRIPT_APP_ORIGIN} from './src/siteConstants';

const baseUrl = '/';

const config: Config = {
  title: 'FormScript',
  tagline: 'Versioned JSON forms, visual editor, and multi-runtime previews',
  /** Root `/favicon.ico` — browsers request this by default; see `static/favicon.ico`. */
  favicon: 'favicon.ico',

  url: DOCS_SITE_URL,
  baseUrl,

  /** SVG for clients that prefer it (`type` set explicitly). Regenerate ICO via `scripts/generate-favicon.py`. */
  headTags: [
    {
      tagName: 'link',
      attributes: {
        rel: 'icon',
        type: 'image/svg+xml',
        href: `${baseUrl === '/' ? '' : baseUrl.replace(/\/$/, '')}/favicon.svg`,
      },
    },
  ],

  onBrokenLinks: 'throw',
  onBrokenMarkdownLinks: 'warn',

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          editUrl: undefined,
          routeBasePath: '/',
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    image: 'img/formscript-icon.svg',
    colorMode: {
      defaultMode: 'light',
      disableSwitch: false,
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: 'FormScript',
      logo: {
        alt: 'FormScript',
        src: 'img/formscript-mark.svg',
      },
      items: [
        {
          type: 'docSidebar',
          sidebarId: 'tutorialSidebar',
          position: 'left',
          label: 'Docs',
        },
        {
          href: FORMSCRIPT_APP_ORIGIN,
          label: 'Open app',
          position: 'right',
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Docs',
          items: [
            {label: 'Introduction', to: '/intro'},
            {label: 'Getting started', to: '/getting-started/installation'},
            {label: 'Form schema', to: '/api-reference/form-schema'},
          ],
        },
        {
          title: 'App',
          items: [
            {
              label: 'Run FormScript locally',
              href: FORMSCRIPT_APP_ORIGIN,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
          ],
        },
      ],
      copyright: `© ${new Date().getFullYear()} FormScript · Documentation`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
