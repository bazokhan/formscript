/**
 * Checks the colour pairs of the site against WCAG AA, before the site is built.
 *
 * The axe sweep measures the rendered pages, but it needs a browser and a built
 * site, so it runs after the build and cannot stop a bad commit. This script
 * reads the stylesheet and finds the pairs the stylesheet itself puts together:
 * every rule that paints a colour, and the surface it is painted on, which is
 * the background of the rule itself, of the rules that enclose it, and of the
 * page. A colour that drifts fails the build in a second.
 *
 * The surface of a rule is the background its element really sits on, so the
 * selectors of the stylesheet have to name the elements that enclose them: a
 * rule that paints a label inside a toolbar has to name the toolbar, or the
 * gate reads the page for the surface and the pair it checks is not the pair
 * the page shows.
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
  /** The selector list of the rule, one entry per selector. */
  readonly parts: readonly string[];
  readonly declarations: Map<string, string>;
  /** The place of the rule in the stylesheet, for the order of the overrides. */
  readonly order: number;
}

/** One theme of the site. */
interface Theme {
  readonly name: string;
  readonly tokens: Map<string, string>;
}

/** A colour pair the stylesheet puts together, in one theme. */
interface Pair {
  /** The rule the pair comes from. */
  readonly rule: string;
  readonly foreground: string;
  /** The layers of the surface, the first one on top. */
  readonly background: readonly string[];
  /** The token overrides that reach the rule. */
  readonly overrides: Map<string, string>;
  readonly theme: string;
  /** The ratio the pair has to reach. */
  readonly minimum: number;
}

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

/** The declarations of a rule body. */
function declarationsOf(body: string): Map<string, string> {
  const declarations = new Map<string, string>();
  for (const declaration of body.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon < 0) continue;
    const name = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim();
    if (name !== '' && value !== '') declarations.set(name, value);
  }
  return declarations;
}

/** Every rule of the stylesheet. */
function rules(source: string): readonly Rule[] {
  const found: Rule[] = [];
  let order = 0;
  const walk = (body: string): void => {
    let index = 0;
    while (index < body.length) {
      const open = body.indexOf('{', index);
      if (open < 0) break;
      const head = body.slice(index, open).trim();
      const close = closingBrace(body, open);
      const inner = body.slice(open + 1, close);
      if (head.startsWith('@')) walk(inner);
      else {
        found.push({
          parts: head.split(',').map((part) => part.trim()),
          declarations: declarationsOf(inner),
          order: order++,
        });
      }
      index = close + 1;
    }
  };
  walk(source.replace(/\/\*[\s\S]*?\*\//g, ''));
  return found;
}

/**
 * How specific a selector is.
 *
 * The count of the names, the classes, the attributes and the pseudo-classes is
 * what tells two rules apart; the elements barely do.
 */
function specificity(selector: string): number {
  const names = selector.match(/[.#[:]/g);
  return names === null ? 0 : names.length;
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
  // The alpha is a number or a percentage, and the old form carries it fourth.
  const written = slash < 0 ? parts[3] : inner.slice(slash + 1).trim();
  const alpha =
    written === undefined
      ? 1
      : written.endsWith('%')
        ? Number.parseFloat(written) / 100
        : Number.parseFloat(written);
  const channels = parts.slice(0, 3).map((part) => Number.parseFloat(part));
  return {
    r: channels[0] ?? 0,
    g: channels[1] ?? 0,
    b: channels[2] ?? 0,
    a: Number.isFinite(alpha) ? alpha : 1,
  };
}

/** The colours CSS names by word. */
const NAMED = new Map<string, Rgb>([
  ['white', { r: 255, g: 255, b: 255, a: 1 }],
  ['black', { r: 0, g: 0, b: 0, a: 1 }],
  ['red', { r: 255, g: 0, b: 0, a: 1 }],
  ['green', { r: 0, g: 128, b: 0, a: 1 }],
  ['blue', { r: 0, g: 0, b: 255, a: 1 }],
  ['gray', { r: 128, g: 128, b: 128, a: 1 }],
  ['grey', { r: 128, g: 128, b: 128, a: 1 }],
  ['silver', { r: 192, g: 192, b: 192, a: 1 }],
  ['transparent', { r: 0, g: 0, b: 0, a: 0 }],
]);

/** The colour a part of a gradient starts with, when it starts with one. */
function leadingColour(part: string): string | undefined {
  const value = part.trim();
  if (value === '') return undefined;
  if (value.startsWith('#')) return value.split(/\s+/)[0];
  const open = value.indexOf('(');
  if (open > 0 && /^(rgb|rgba|hsl|hsla|color|color-mix|var|lab|lch|oklab|oklch)$/.test(value.slice(0, open))) {
    let depth = 0;
    for (let index = open; index < value.length; index += 1) {
      if (value[index] === '(') depth += 1;
      else if (value[index] === ')') {
        depth -= 1;
        if (depth === 0) return value.slice(0, index + 1);
      }
    }
    return value;
  }
  const word = value.split(/\s+/)[0] ?? '';
  return NAMED.has(word.toLowerCase()) ? word.toLowerCase() : undefined;
}

/**
 * The colours a gradient is made of.
 *
 * A gradient is a colour at every point of it, so the text on it must read on
 * each of its stops.
 */
function stops(value: string): readonly string[] {
  const open = value.indexOf('(');
  if (open < 0) return [];
  const inner = value.slice(open + 1, value.lastIndexOf(')'));
  const found: string[] = [];
  for (const part of splitTop(inner, ',')) {
    const colour = leadingColour(part);
    if (colour !== undefined) found.push(colour);
  }
  return found;
}

/** The tokens a rule sees: the theme's own, and the ones its scope overrides. */
interface Context {
  readonly theme: Theme;
  readonly overrides: Map<string, string>;
  /** The accent a page carries, when the rule reads one. */
  readonly accent?: string;
}

/**
 * A colour written as `color-mix(in srgb, A p%, B)`.
 *
 * CSS mixes the colours with their alpha, so a mix with a transparent colour
 * is a translucent colour and not a dark one.
 */
function mix(value: string, context: Context): Rgb {
  const parts = splitTop(value.slice('color-mix('.length, -1), ',');
  const first = parts[1];
  const second = parts[2];
  if (first === undefined || second === undefined) throw new Error(`cannot read the mix ${value}`);
  const match = /^(.*?)\s*([\d.]+)%$/.exec(first.trim());
  const colour = match?.[1];
  const percent = Number.parseFloat(match?.[2] ?? '0');
  if (colour === undefined || !Number.isFinite(percent)) throw new Error(`cannot read the mix ${value}`);
  const from = resolve(colour, context);
  const to = resolve(second, context);
  const weight = percent / 100;
  const alpha = from.a * weight + to.a * (1 - weight);
  if (alpha === 0) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: (from.r * from.a * weight + to.r * to.a * (1 - weight)) / alpha,
    g: (from.g * from.a * weight + to.g * to.a * (1 - weight)) / alpha,
    b: (from.b * from.a * weight + to.b * to.a * (1 - weight)) / alpha,
    a: alpha,
  };
}

/** The colour an expression names. */
function resolve(expression: string, context: Context): Rgb {
  const value = expression.trim();
  if (value.startsWith('var(') || value.startsWith('--')) {
    const inner = value.startsWith('var(') ? value.slice(4, -1).trim() : value;
    const comma = inner.indexOf(',');
    const name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
    const fallback = comma < 0 ? undefined : inner.slice(comma + 1).trim();
    const scoped = context.overrides.get(name);
    const token = scoped ?? context.theme.tokens.get(name);
    if (token !== undefined) return resolve(token, context);
    if ((name === '--pain' || name === '--page-accent') && context.accent !== undefined) {
      return resolve(context.accent, context);
    }
    if (fallback !== undefined) return resolve(fallback, context);
    throw new Error(`the stylesheet has no ${name}`);
  }
  if (value.startsWith('#')) return hex(value);
  if (value.startsWith('rgb(')) return rgb(value);
  if (value.startsWith('color-mix(')) return mix(value, context);
  const named = NAMED.get(value.toLowerCase());
  if (named !== undefined) return named;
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

/** A colour written as a hex digit, so a failure names the colours it compared. */
function hexOf(colour: Rgb): string {
  const part = (value: number): string => Math.round(value).toString(16).padStart(2, '0');
  return `#${part(colour.r)}${part(colour.g)}${part(colour.b)}`;
}

/* ------------------------------------------------------------------ the cascade */

/** The rules of the stylesheet, with the cascade of one theme resolved. */
class Cascade {
  private readonly index: Map<string, Rule[]>;

  constructor(
    private readonly all: readonly Rule[],
    readonly theme: Theme,
  ) {
    this.index = new Map();
    for (const rule of all) {
      for (const part of rule.parts) {
        const list = this.index.get(part) ?? [];
        list.push(rule);
        this.index.set(part, list);
      }
    }
  }

  /** The tokens the theme's own root declares. */
  get tokens(): Map<string, string> {
    const tokens = new Map<string, string>();
    for (const [name, value] of this.winners(':root')) {
      if (name.startsWith('--')) tokens.set(name, value);
    }
    return tokens;
  }

  /**
   * The declarations that apply to a selector in this theme.
   *
   * The theme's own rules win over the plain ones, and the more specific rule
   * wins over the less specific one.
   */
  declarations(selector: string): Map<string, string> {
    const found = new Map<string, string>();
    for (const [name, value] of this.winners(selector)) found.set(name, value);
    return found;
  }

  /** The winning value of every property a selector sets. */
  private winners(selector: string): Map<string, string> {
    const winners = new Map<string, { value: string; rank: number }>();
    for (const { rule, matched } of this.candidates(selector)) {
      const rank = specificity(matched) * 100000 + rule.order;
      for (const [property, value] of rule.declarations) {
        const current = winners.get(property);
        if (current !== undefined && current.rank >= rank) continue;
        winners.set(property, { value, rank });
      }
    }
    const found = new Map<string, string>();
    for (const [property, winner] of winners) found.set(property, winner.value);
    return found;
  }

  /** The rules that can set a property of a selector in this theme. */
  private candidates(selector: string): readonly { rule: Rule; matched: string }[] {
    const found: { rule: Rule; matched: string }[] = [];
    for (const rule of this.index.get(selector) ?? []) found.push({ rule, matched: selector });
    // The theme's own block qualifies the root itself, and every other rule.
    const qualified =
      selector === ':root' ? `:root[data-theme="${this.theme.name}"]` : `:root[data-theme="${this.theme.name}"] ${selector}`;
    for (const rule of this.index.get(qualified) ?? []) found.push({ rule, matched: qualified });
    return found;
  }
}

/* ------------------------------------------------------------------ the pairs */

/** The layers of a background declaration, the first one on top. */
function layersOf(declaration: string | undefined): string[] {
  if (declaration === undefined) return [];
  return splitTop(declaration, ',').filter((layer) => layer !== '');
}

/** The compounds of a selector, the child combinator dropped. */
function compoundsOf(selector: string): string[] {
  return selector
    .replace(/>/g, ' ')
    .split(/\s+/)
    .filter((compound) => compound !== '');
}

/** The selectors that enclose a selector, the outermost first. */
function ancestorsOf(selector: string): string[] {
  const compounds = compoundsOf(selector);
  const ancestors: string[] = [];
  for (let length = compounds.length - 1; length > 0; length -= 1) {
    ancestors.unshift(compounds.slice(0, length).join(' '));
  }
  return ancestors;
}

/** A selector without its state, so the rule of the resting state can be found. */
function restingOf(selector: string): string {
  return selector.replace(/:(hover|focus|focus-visible|focus-within|active|visited|target)\b/g, '');
}

/** Whether a selector paints something that is not text. */
function isGraphic(selector: string): boolean {
  return selector.includes('::');
}

/**
 * The colours a layer of a surface is made of.
 *
 * A layer is either a colour or a gradient, and a gradient is made of stops.
 */
function coloursOf(layer: string, context: Context): readonly Rgb[] {
  const value = layer.trim();
  if (value === 'none' || value === 'transparent') return [];
  if (value.includes('gradient(')) {
    const found: Rgb[] = [];
    for (const stop of stops(value)) {
      try {
        found.push(resolve(stop, context));
      } catch {
        // A stop that is a position rather than a colour.
      }
    }
    return found;
  }
  return [resolve(value, context)];
}

/**
 * The colours a surface can be under the text.
 *
 * The layers are painted the first one on top, and a translucent layer shows
 * the layer below it, so the colours are put together from the bottom up.
 */
function surfacesOf(layers: readonly string[], context: Context): readonly Rgb[] {
  let acc: readonly Rgb[] = [{ r: 255, g: 255, b: 255, a: 1 }];
  for (let index = layers.length - 1; index >= 0; index -= 1) {
    const colours = coloursOf(layers[index] as string, context);
    if (colours.length === 0) continue;
    const next: Rgb[] = [];
    for (const colour of colours) {
      for (const under of acc) next.push(composite(colour, under));
    }
    acc = next;
  }
  return acc;
}

/**
 * The pairs the stylesheet puts together.
 *
 * The foreground is the colour a rule paints; the background is the surface it
 * is painted on: the background of the rule itself, then the background of the
 * rules that enclose it, the innermost first, and the page at the bottom.
 */
function pairs(cascade: Cascade, selectors: readonly string[]): readonly Pair[] {
  const found: Pair[] = [];
  const seen = new Set<string>();

  for (const selector of selectors) {
    const declarations = cascade.declarations(selector);
    const foreground = declarations.get('color');
    if (foreground === undefined) continue;
    if (foreground === 'inherit' || foreground === 'currentColor' || foreground === 'transparent') continue;

    // The tokens the rule sees: the theme's own, the ones its scope sets, and
    // the ones the rule sets for itself.
    const overrides = new Map(cascade.tokens);
    for (const ancestor of ancestorsOf(selector)) {
      for (const [name, value] of cascade.declarations(ancestor)) {
        if (name.startsWith('--')) overrides.set(name, value);
      }
    }
    for (const [name, value] of declarations) {
      if (name.startsWith('--')) overrides.set(name, value);
    }

    // The surface: the rule's own layers, then the ones of the rules that
    // enclose it, the innermost first, and the page at the bottom.
    const enclosingLayers: string[][] = [];
    for (const ancestor of ancestorsOf(selector).reverse()) {
      const layers = layersOf(
        cascade.declarations(ancestor).get('background') ??
          cascade.declarations(ancestor).get('background-color'),
      );
      if (layers.length > 0) enclosingLayers.push(layers);
    }
    const own = layersOf(declarations.get('background') ?? declarations.get('background-color'));
    // A state paints over the resting background of the same element.
    const resting =
      restingOf(selector) === selector
        ? []
        : layersOf(
            cascade.declarations(restingOf(selector)).get('background') ??
              cascade.declarations(restingOf(selector)).get('background-color'),
          );
    const page = layersOf(cascade.declarations('body').get('background'));
    const surface = [...own, ...resting, ...enclosingLayers.flat(), ...page];
    if (surface.length === 0) continue;

    const key = `${foreground}|${surface.join('|')}|${[...overrides].join('|')}`;
    if (seen.has(key)) continue;
    seen.add(key);

    found.push({
      rule: selector,
      foreground,
      background: surface,
      overrides,
      theme: cascade.theme.name,
      minimum: isGraphic(selector) ? 3 : 4.5,
    });
  }

  return found;
}

/* ------------------------------------------------------------------ the check */

function main(): void {
  const source = readFileSync(CSS, 'utf8');
  const all = rules(source);

  const selectors = new Set<string>();
  for (const rule of all) {
    for (const part of rule.parts) selectors.add(part);
  }

  const problems: string[] = [];
  let checks = 0;

  for (const name of ['light', 'dark'] as const) {
    const cascade = new Cascade(all, { name, tokens: new Map() });
    const context: Context = { theme: { name, tokens: cascade.tokens }, overrides: new Map() };
    for (const pair of pairs(cascade, [...selectors])) {
      // A page carries one accent, and the stylesheet reads it in a few rules.
      const readsAccent =
        pair.foreground.includes('--pain') ||
        pair.foreground.includes('--page-accent') ||
        pair.background.some((layer) => layer.includes('--pain') || layer.includes('--page-accent'));
      const accents = readsAccent ? CAMPAIGNS.map((campaign) => campaign.accent) : [undefined];
      for (const accent of accents) {
        const scope: Context = { ...context, overrides: pair.overrides, accent };
        const foreground = resolve(pair.foreground, scope);
        for (const candidate of surfacesOf(pair.background, scope)) {
          checks += 1;
          const painted = composite(foreground, candidate);
          const ratio = contrast(painted, candidate);
          if (ratio < pair.minimum) {
            const accentName = accent === undefined ? '' : ` with the accent ${accent}`;
            problems.push(
              `${name}: ${pair.rule}${accentName} is ${ratio.toFixed(2)}:1, below ${pair.minimum}:1` +
                ` (${hexOf(painted)} on ${hexOf(candidate)})`,
            );
          }
        }
      }
    }
  }

  for (const problem of problems) process.stdout.write(`contrast: ${problem}\n`);
  process.stdout.write(
    `contrast: ${checks} pairs checked in 2 themes, ${problems.length} below the minimum\n`,
  );
  if (problems.length > 0) process.exitCode = 1;
}

main();
