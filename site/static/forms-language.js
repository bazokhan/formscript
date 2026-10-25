import { StreamLanguage, HighlightStyle, syntaxHighlighting, tags } from '/assets/editor-bundle.js';

const keywords = new Set([
  'form',
  'field',
  'group',
  'repeat',
  'choice',
  'section',
  'page',
  'state',
  'action',
  'source',
  'namespace',
  'relation',
  'text',
  'include',
  'import',
  'when',
  'validate',
  'output',
  'match',
  'default',
  'and',
  'or',
  'not',
  'in',
  'of',
]);

const literals = new Set(['true', 'false', 'null', 'unknown', 'inapplicable']);

const builtins = new Set([
  'pmt',
  'len',
  't',
  'formatDate',
  'formatMoney',
  'abs',
  'ceil',
  'floor',
  'round',
  'min',
  'max',
  'sum',
  'map',
  'filter',
  'count',
  'now',
  'today',
]);

export function formsLanguage() {
  return StreamLanguage.define({
    name: 'forms',
    startState: () => ({}),
    token(stream) {
      if (stream.match(/\/\/.*/)) return 'comment';
      if (stream.match(/"(?:[^"\\]|\\.)*"/)) return 'string';
      if (stream.match(/\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/)) return 'number';
      if (stream.match(/[{}()[\],.=+\-*/%<>!?:]/)) return 'operator';
      if (stream.match(/[A-Za-z_][\w]*/)) {
        const word = stream.current();
        if (keywords.has(word)) return 'keyword';
        if (literals.has(word)) return 'atom';
        if (builtins.has(word)) return 'builtin';
        return 'variableName';
      }
      stream.next();
      return null;
    },
  });
}

// The editor reads on a dark code surface in either theme, so its colours are
// the ones that read on a dark surface.
const formsHighlightStyle = HighlightStyle.define([
  { tag: tags.comment, color: '#8d9bb0', fontStyle: 'italic' },
  { tag: tags.keyword, color: '#a5b4fc', fontWeight: '600' },
  { tag: tags.string, color: '#5eead4' },
  { tag: tags.number, color: '#fbbf24' },
  { tag: tags.atom, color: '#38bdf8' },
  { tag: tags.standard(tags.variableName), color: '#c4b5fd' },
  { tag: tags.operator, color: '#d7e0ec' },
  { tag: tags.variableName, color: '#d7e0ec' },
]);

export function formsHighlight() {
  return syntaxHighlighting(formsHighlightStyle);
}
