import { StreamLanguage } from '/assets/editor-bundle.js';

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
      if (stream.match(/[{}()\[\],.=+\-*/%<>!?:]/)) return 'operator';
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
