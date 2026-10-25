/**
 * Checks the colour pairs of the site against WCAG AA, before the site is built.
 *
 * The axe sweep measures the rendered pages, but it needs a browser and a built
 * site, so it runs after the build and cannot stop a bad commit. This script
 * reads the theme tokens and the rules that paint the site, and checks the
 * pairs the design depends on, so a colour that drifts fails the build in a
 * second.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CAMPAIGNS } from './site-data.js';

const ROOT = process.cwd();
const CSS = join(ROOT, 'site', 'static', 'styles.css');

/** A colour, with the alpha it is mixed with. */
interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

/** One rule of the stylesheet. */
interface Rule {
  readonly selector: string;
  readonly declarations: Map<string, string>;
}

/** A pair of colours the site puts together, and the ratio they must reach. */
interface Pair {
  readonly name: string;
  readonly foreground: string;
  readonly background: string;
  /** The scope the colours come from; the theme's own tokens when it is empty. */
  readonly scope?: string;
  readonly minimum: number;
}

/** One theme of the site: its tokens, and the tokens its scopes override. */
interface Theme {
  readonly name: string;
  readonly tokens: Map<string, string>;
  readonly scopes: Map<string, Map<string, string>>;
}

/** The scopes whose colours differ from the theme's own tokens. */
const SCOPES = ['.code-dark', '.cta-band'] as const;

/* ------------------------------------------------------------------ parsing */

/** The index of the brace that closes the one at `open`. */
function closingBrace(source: string, open: number): number {
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    const character = source[index];
    if (character === '{') depth += 1;
    else if (character === '}') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  throw new Error('the stylesheet has an unbalanced brace');
}

/** The body of the rule whose selector is exactly `selector`. */
function ruleBody(source: string, selector: string): string {
  const index = source.indexOf(`${selector} {`);
  if (index < 0) throw new Error(`the stylesheet has no ${selector} rule`);
  const open = source.indexOf('{', index);
  return source.slice(open + 1, closingBrace(source, open));
}

/** The custom properties a block declares. */
function customProperties(body: string): Map<string, string> {
  const properties = new Map<string, string>();
  for (const declaration of body.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon < 0) continue;
    const name = declaration.slice(0, colon).trim();
    const value = declaration.slice(colon + 1).trim();
    if (name.startsWith('--') && value !== '') properties.set(name, value);
  }
  return properties;
}

/** Every rule of the stylesheet, with the at-rules it sits in as part of its selector. */
function rules(source: string): readonly Rule[] {
  const found: Rule[] = [];
  const walk = (body: string, prefix: string): void => {
    let index = 0;
    while (index < body.length) {
      const open = body.indexOf('{', index);
      if (open < 0) break;
      const selector = body.slice(index, open).trim();
      const close = closingBrace(body, open);
      const inner = body.slice(open + 1, close);
      if (selector.startsWith('@')) walk(inner, `${prefix}${selector} `);
      else found.push({ selector: `${prefix}${selector}`, declarations: customProperties(inner) });
      index = close + 1;
    }
  };
  walk(source.replace(/\/\*[\s\S]*?\*\//g, ''), '');
  return found;
}

/** The tokens a scope declares in one theme. */
function scopeTokens(all: readonly Rule[], scope: string, dark: boolean): Map<string, string> {
  const properties = new Map<string, string>();
  for (const rule of all) {
    if (!rule.selector.includes(scope)) continue;
    if (rule.selector.includes('[data-theme="dark"]') !== dark) continue;
    for (const [name, value] of rule.declarations) properties.set(name, value);
  }
  return properties;
}

/** One theme: the tokens of its block, and the tokens its scopes override. */
function theme(source: string, all: readonly Rule[], name: string, selector: string, dark: boolean): Theme {
  const scopes = new Map<string, Map<string, string>>();
  for (const scope of SCOPES) scopes.set(scope, scopeTokens(all, scope, dark));
  return { name, tokens: customProperties(ruleBody(source, selector)), scopes };
}

/* ------------------------------------------------------------------ colours */

/** Splits on a separator that is not inside brackets. */
function splitTop(value: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const character of value) {
    if (character === '(') depth += 1;
    else if (character === ')') depth -= 1;
    if (character === separator && depth === 0) {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += character;
  }
  parts.push(current.trim());
  return parts;
}

/** A colour written as a hex digit. */
function hex(value: string): Rgb {
  const digits = value.slice(1);
  if (digits.length === 3) {
    const parts = [...digits].map((digit) => Number.parseInt(digit + digit, 16));
    return { r: parts[0] ?? 0, g: parts[1] ?? 0, b: parts[2] ?? 0, a: 1 };
  }
  const number = Number.parseInt(digits, 16);
  if (!Number.isFinite(number)) throw new Error(`cannot read the colour ${value}`);
  return { r: (number >> 16) & 255, g: (number >> 8) & 255, b: number & 255, a: 1 };
}

/** A colour written as `rgb(r g b / a)`. */
function rgb(value: string): Rgb {
  const inner = value.slice(4, -1).trim();
  const slash = inner.indexOf('/');
  const parts = (slash < 0 ? inner : inner.slice(0, slash)).split(/[\s,]+/).filter((part) => part !== '');
  const alpha = slash < 0 ? 1 : Number.parseFloat(inner.slice(slash + 1).trim());
  const channels = parts.map((part) => Number.parseFloat(part));
  return {
    r: channels[0] ?? 0,
    g: channels[1] ?? 0,
    b: channels[2] ?? 0,
    a: Number.isFinite(alpha) ? alpha : 1,
  };
}

/** A colour written as `color-mix(in srgb, A p%, B)`. */
function mix(value: string, current: Theme, scope: string | undefined): Rgb {
  const parts = splitTop(value.slice('color-mix('.length, -1), ',');
  const first = parts[1];
  const second = parts[2];
  if (first === undefined || second === undefined) throw new Error(`cannot read the mix ${value}`);
  const match = /^(.*?)\s*([\d.]+)%$/.exec(first.trim());
  const colour = match?.[1];
  const percent = Number.parseFloat(match?.[2] ?? '0');
  if (colour === undefined || !Number.isFinite(percent)) throw new Error(`cannot read the mix ${value}`);
  const from = resolve(colour, current, scope);
  const to = resolve(second, current, scope);
  const weight = percent / 100;
  return {
    r: from.r * weight + to.r * (1 - weight),
    g: from.g * weight + to.g * (1 - weight),
    b: from.b * weight + to.b * (1 - weight),
    a: 1,
  };
}

/** The colour an expression names, in one theme and one scope. */
function resolve(expression: string, current: Theme, scope: string | undefined): Rgb {
  const value = expression.trim();
  if (value.startsWith('var(') || value.startsWith('--')) {
    const inner = value.startsWith('var(') ? value.slice(4, -1).trim() : value;
    const comma = inner.indexOf(',');
    const name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
    const fallback = comma < 0 ? undefined : inner.slice(comma + 1).trim();
    const scoped = scope === undefined ? undefined : current.scopes.get(scope)?.get(name);
    const token = scoped ?? current.tokens.get(name);
    if (token !== undefined) return resolve(token, current, scope);
    if (fallback !== undefined) return resolve(fallback, current, scope);
    throw new Error(`the stylesheet has no ${name}`);
  }
  if (value.startsWith('#')) return hex(value);
  if (value.startsWith('rgb(')) return rgb(value);
  if (value.startsWith('color-mix(')) return mix(value, current, scope);
  if (value === 'white') return { r: 255, g: 255, b: 255, a: 1 };
  if (value === 'black') return { r: 0, g: 0, b: 0, a: 1 };
  if (value === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  throw new Error(`cannot read the colour ${value}`);
}

/** The colour that is painted: a translucent colour over what is behind it. */
function composite(foreground: Rgb, background: Rgb): Rgb {
  if (foreground.a >= 1) return foreground;
  const alpha = foreground.a;
  return {
    r: foreground.r * alpha + background.r * (1 - alpha),
    g: foreground.g * alpha + background.g * (1 - alpha),
    b: foreground.b * alpha + background.b * (1 - alpha),
    a: 1,
  };
}

/** The relative luminance of a colour, as WCAG 2 defines it. */
function luminance(colour: Rgb): number {
  const channel = (value: number): number => {
    const part = value / 255;
    return part <= 0.03928 ? part / 12.92 : Math.pow((part + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(colour.r) + 0.7152 * channel(colour.g) + 0.0722 * channel(colour.b);
}

/** The contrast ratio of two colours, from 1 to 21. */
function contrast(foreground: Rgb, background: Rgb): number {
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/* ------------------------------------------------------------------ the pairs */

/** The body text colours, and the surfaces they sit on. */
const TEXT_TOKENS = ['--text', '--text-soft', '--text-faint'];
const SURFACE_TOKENS = ['--bg', '--bg-alt', '--surface', '--surface-2', '--surface-3'];

/** The colours of the code: the syntax palette and the two that frame it. */
const CODE_TOKENS = [
  '--code-text',
  '--code-muted',
  '--hl-comment',
  '--hl-string',
  '--hl-number',
  '--hl-keyword',
  '--hl-builtin',
  '--hl-title',
  '--hl-tag',
  '--hl-attr',
];

/** The colours of the output document. */
const JSON_TOKENS = ['--json-key', '--json-string', '--json-number', '--json-null'];

/** The pairs the design depends on, in one theme. */
function pairs(dark: boolean): readonly Pair[] {
  const list: Pair[] = [];
  const add = (foreground: string, background: string, scope?: string, minimum = 4.5): void => {
    const name = scope === undefined ? `${foreground} on ${background}` : `${foreground} on ${background} in ${scope}`;
    list.push({ name, foreground, background, scope, minimum });
  };

  for (const foreground of TEXT_TOKENS) {
    for (const background of SURFACE_TOKENS) add(foreground, background);
  }

  // The links, the ink on the brand, and the state colours.
  for (const background of ['--bg', '--surface', '--surface-2', '--brand-soft']) add('--brand', background);
  for (const background of ['--bg', '--surface']) add('--brand-strong', background);
  for (const background of ['--brand', '--brand-strong']) add('--brand-contrast', background);
  for (const background of ['--surface', '--surface-2', '--surface-3', '--bad-soft']) add('--bad', background);
  for (const background of ['--surface', '--surface-2', '--surface-3']) add('--warn', background);

  // The code: the syntax palette on the code background, and the dark surfaces.
  for (const foreground of CODE_TOKENS) {
    if (foreground === '--code-text' || foreground === '--code-muted') continue;
    add(foreground, '--code-bg');
  }
  for (const foreground of JSON_TOKENS) {
    add(foreground, '--code-bg');
    add(foreground, '--surface');
  }
  for (const foreground of CODE_TOKENS) {
    add(foreground, '--code-surface', '.code-dark');
    add(foreground, '--code-surface-2', '.code-dark');
  }

  // The campaign cards: the accent, mixed so that it reads on the page.
  for (const campaign of CAMPAIGNS) {
    const accent = dark
      ? `color-mix(in srgb, ${campaign.accent} 70%, white)`
      : `color-mix(in srgb, ${campaign.accent} 85%, black)`;
    list.push({ name: `the ${campaign.slug} accent on the page`, foreground: accent, background: '--bg', minimum: 4.5 });
  }

  // The band at the foot of the page: white on both ends of its gradient.
  add('#ffffff', '--band-from', '.cta-band');
  add('#ffffff', '--band-to', '.cta-band');
  add('rgb(255 255 255 / 86%)', '--band-from', '.cta-band');
  add('rgb(255 255 255 / 86%)', '--band-to', '.cta-band');
  add('#312e81', '#ffffff');

  return list;
}

/* ------------------------------------------------------------------ the check */

function main(): void {
  const source = readFileSync(CSS, 'utf8');
  const all = rules(source);
  const themes: readonly Theme[] = [
    theme(source, all, 'light', ':root', false),
    theme(source, all, 'dark', ':root[data-theme="dark"]', true),
  ];

  const problems: string[] = [];
  let checks = 0;

  for (const current of themes) {
    for (const pair of pairs(current.name === 'dark')) {
      checks += 1;
      const background = resolve(pair.background, current, pair.scope);
      const foreground = composite(resolve(pair.foreground, current, pair.scope), background);
      const ratio = contrast(foreground, background);
      if (ratio < pair.minimum) {
        problems.push(`${current.name}: ${pair.name} is ${ratio.toFixed(2)}:1, below ${pair.minimum}:1`);
      }
    }
  }

  for (const problem of problems) process.stdout.write(`contrast: ${problem}\n`);
  process.stdout.write(
    `contrast: ${checks} pairs checked in ${themes.length} themes, ${problems.length} below the minimum\n`,
  );
  if (problems.length > 0) process.exitCode = 1;
}

main();
