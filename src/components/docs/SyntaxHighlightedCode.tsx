import React, { useSyncExternalStore } from 'react';
import { Highlight, themes, type PrismTheme } from 'prism-react-renderer';
import { cn } from '../../lib/utils';

function subscribeHtmlClass(cb: () => void) {
  const el = document.documentElement;
  const observer = new MutationObserver(cb);
  observer.observe(el, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

function getHtmlHasDarkClass(): boolean {
  return document.documentElement.classList.contains('dark');
}

/** Tracks <html class="dark"> so highlighted blocks follow theme (including system). */
export function useHtmlDarkClass(): boolean {
  return useSyncExternalStore(subscribeHtmlClass, getHtmlHasDarkClass, () => false);
}

const lightTheme: PrismTheme = themes.github;
const darkTheme: PrismTheme = themes.nightOwl;

/** Prism languages bundled with prism-react-renderer (avoid runtime errors on unknown ids). */
const KNOWN_LANGUAGES = new Set([
  'bash',
  'css',
  'javascript',
  'java',
  'json',
  'jsx',
  'markup',
  'python',
  'tsx',
  'typescript',
]);

function normalizeLanguage(lang: string): string {
  if (lang === 'markdown') return 'markup';
  if (KNOWN_LANGUAGES.has(lang)) return lang;
  if (lang === 'shell') return 'bash';
  return 'tsx';
}

export interface SyntaxHighlightedCodeProps {
  code: string;
  /** Prism language id: tsx, typescript, json, python, java, … */
  language?: string;
  className?: string;
}

export function SyntaxHighlightedCode({ code, language = 'tsx', className }: SyntaxHighlightedCodeProps) {
  const isDark = useHtmlDarkClass();
  const theme = isDark ? darkTheme : lightTheme;
  const lang = normalizeLanguage(language);

  return (
    <Highlight theme={theme} code={code.trimEnd()} language={lang}>
      {({ className: preClass, style, tokens, getLineProps, getTokenProps }) => (
        <pre
          className={cn(
            preClass,
            'm-0 max-h-[min(480px,60vh)] overflow-auto p-4 pr-24 text-left text-xs leading-relaxed',
            className
          )}
          style={style}
        >
          {tokens.map((line, i) => (
            <div key={i} {...getLineProps({ line })}>
              {line.map((token, key) => (
                <span key={key} {...getTokenProps({ token })} />
              ))}
            </div>
          ))}
        </pre>
      )}
    </Highlight>
  );
}
