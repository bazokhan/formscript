/**
 * XForms → FormScript converter.
 *
 * The converter is deliberately loud. Every place where FormScript cannot say
 * what the source XForm says is recorded as a gap, with the XForms location
 * that caused it. A gap is not a failure — it is the measurement. The point of
 * the second corpus is to find out where the language stops when the source
 * language is not FHIR.
 *
 *   npm run corpus:xconvert
 */

import { BUILTIN_NAMES } from '@formscript/evaluator';

import { toIdentifier } from './rules.js';
import { textOf, type XmlElement } from './xml.js';
import {
  textFor,
  type InstanceNode,
  type XBind,
  type XControl,
  type XForms,
  type XItem,
} from './xforms.js';
import { callsUuid, renderXPath, xpathTypeOf, type PathResolver, type XPathType } from './xpath.js';

/* ------------------------------------------------------------------ *
 * Types
 * ------------------------------------------------------------------ */

export type GapSeverity = 'lossy' | 'informational';

export interface Gap {
  readonly code: string;
  readonly severity: GapSeverity;
  /** The XForms location that produced the gap. */
  readonly where: string;
  readonly detail: string;
}

export interface Planned {
  readonly kind: 'field' | 'choice' | 'group' | 'repeat' | 'section';
  readonly name: string;
  /** The path of the entity in the converted form. */
  readonly formPath: readonly string[];
  /** The instance path the entity stands for, when it stands for one. */
  readonly instancePath: readonly string[] | null;
  readonly control: XControl | null;
  readonly bind: XBind | null;
  readonly children: readonly Planned[];
  readonly insideRepeat: boolean;
  readonly typeName: string;
}

export interface ConvertedDocument {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly itemCount: number;
  readonly fieldCount: number;
  readonly outputCount: number;
  readonly gaps: readonly Gap[];
}

export interface RejectedSource {
  readonly id: string;
  readonly code: string;
  readonly detail: string;
}

export interface Report {
  readonly description: string;
  readonly documents: readonly ConvertedDocument[];
  readonly rejected: readonly RejectedSource[];
}

/* ------------------------------------------------------------------ *
 * Constants
 * ------------------------------------------------------------------ */

/** FormScript's cost model needs a bound on any iterated collection. */
const ANSWER_MAX = 100;

/**
 * The XForms types that name a FormScript type directly.
 *
 * The XML Schema names are the standard; the bare names are the shorthand
 * ODK and the other generators write, and they mean the same types.
 */
const TYPE_NAMES: Readonly<Record<string, string>> = {
  'xsd:string': 'string',
  'xsd:normalizedString': 'string',
  'xsd:token': 'string',
  'xsd:anyURI': 'string',
  'xsd:base64Binary': 'string',
  'xsd:hexBinary': 'string',
  'xsd:language': 'string',
  'xsd:Name': 'string',
  'xsd:NMTOKEN': 'string',
  'xsd:int': 'integer',
  'xsd:integer': 'integer',
  'xsd:long': 'integer',
  'xsd:short': 'integer',
  'xsd:byte': 'integer',
  'xsd:nonNegativeInteger': 'integer',
  'xsd:positiveInteger': 'integer',
  'xsd:negativeInteger': 'integer',
  'xsd:nonPositiveInteger': 'integer',
  'xsd:unsignedInt': 'integer',
  'xsd:unsignedLong': 'integer',
  'xsd:unsignedShort': 'integer',
  'xsd:unsignedByte': 'integer',
  'xsd:decimal': 'number',
  'xsd:double': 'number',
  'xsd:float': 'number',
  'xsd:boolean': 'boolean',
  'xsd:date': 'date',
  'xsd:dateTime': 'datetime',
  'xsd:dateTimeStamp': 'datetime',
  'xsd:duration': 'duration',
  string: 'string',
  int: 'integer',
  integer: 'integer',
  decimal: 'number',
  double: 'number',
  date: 'date',
  dateTime: 'datetime',
  datetime: 'datetime',
  geopoint: 'geo',
  select: 'string',
  select1: 'string',
};

/** The XForms types FormScript has no name for. */
const TYPE_GAPS: Readonly<Record<string, { readonly code: string; readonly detail: string }>> = {
  'xsd:time': {
    code: 'XFORM-TYPE-TIME',
    detail: 'the node held a time of day; FormScript has no time type, so the field became a string',
  },
  time: {
    code: 'XFORM-TYPE-TIME',
    detail: 'the node held a time of day; FormScript has no time type, so the field became a string',
  },
  'xsd:dayTimeDuration': {
    code: 'XFORM-TYPE-DURATION',
    detail: 'the node held a duration; FormScript has a duration type, but not this one',
  },
  'xsd:yearMonthDuration': {
    code: 'XFORM-TYPE-DURATION',
    detail: 'the node held a duration; FormScript has a duration type, but not this one',
  },
  geoshape: {
    code: 'XFORM-TYPE-GEO',
    detail: 'the node held a shape; FormScript has a geo type, but only for a point',
  },
  geotrace: {
    code: 'XFORM-TYPE-GEO',
    detail: 'the node held a trace; FormScript has a geo type, but only for a point',
  },
  barcode: {
    code: 'XFORM-TYPE-BARCODE',
    detail: 'the node held a barcode; FormScript has no barcode type, so the field became a string',
  },
  'xsd:anyType': {
    code: 'XFORM-TYPE-UNKNOWN',
    detail: 'the node held an arbitrary type; FormScript has no name for it, so the field became a string',
  },
};

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

/** A FormScript string literal, escaped per Spec-4.18. */
function quote(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

/** The instance path of a node, as it is written in a location. */
function where(path: readonly string[] | null): string {
  return path === null ? 'the form' : `/${path.join('/')}`;
}

/* ------------------------------------------------------------------ *
 * The converter
 * ------------------------------------------------------------------ */

export class Converter {
  private readonly gaps: Gap[] = [];
  private readonly textEntries = new Map<string, string>();
  private readonly outputEntries: string[] = [];
  /** Instance path → the path of the entity that stands for it. */
  private readonly instanceToForm = new Map<string, readonly string[]>();
  /** Instance path → the FormScript type of the entity that stands for it. */
  private readonly instanceTypes = new Map<string, string>();
  private readonly planned: Planned[] = [];
  private readonly usedNames = new Set<string>();
  private fieldCount = 0;
  private itemCount = 0;

  constructor(private readonly form: XForms) {}

  convert(): { output: string; gaps: readonly Gap[]; fieldCount: number; outputCount: number; itemCount: number } {
    this.planned.push(...this.plan(this.form.controls, [], [], false));

    // A node the body never shows can still hold a calculation or a default.
    // Those are data, so they become fields of their own.
    this.planUncontrolled();

    const body = this.renderNodes(this.planned);
    const lines: string[] = [];

    lines.push(`// title: ${this.form.title || 'Untitled form'}`);
    lines.push(`// source: ${this.sourceLine}`);
    lines.push('// converted-from: XForms');
    lines.push('');
    lines.push(`form ${this.formName} version = "1.0", title = ${quote(this.form.title || 'Untitled form')} {`);
    if (this.textEntries.size > 0) {
      lines.push('  text {');
      for (const [key, value] of this.textEntries) lines.push(`    ${quote(key)}: ${quote(value)}`);
      lines.push('  }');
    }
    for (const line of body) lines.push(line.length > 0 ? `  ${line}` : line);
    lines.push('  output {');
    for (const entry of this.outputEntries) lines.push(`    ${entry}`);
    lines.push('  }');
    lines.push('}');

    return {
      output: `${lines.join('\n')}\n`,
      gaps: this.gaps,
      fieldCount: this.fieldCount,
      outputCount: this.outputEntries.length,
      itemCount: this.itemCount,
    };
  }

  private sourceLine = '';

  private formName = 'form';

  setNames(name: string, source: string): void {
    this.formName = name;
    this.sourceLine = source;
  }

  /* ---------------------------------------------------------------- *
   * Planning
   * ---------------------------------------------------------------- */

  private bindFor(path: readonly string[] | null): XBind | null {
    if (path === null) return null;
    for (const bind of this.form.binds) {
      if (bind.path !== null && bind.path.join('.') === path.join('.')) return bind;
    }
    return null;
  }

  private bindAt(path: readonly string[]): XBind | null {
    for (const bind of this.form.binds) {
      if (bind.path !== null && bind.path.join('.') === path.join('.')) return bind;
    }
    return null;
  }

  private uniqueName(base: string): string {
    if (!this.usedNames.has(base)) {
      this.usedNames.add(base);
      return base;
    }
    for (let index = 2; ; index += 1) {
      const candidate = `${base}_${index}`;
      if (!this.usedNames.has(candidate)) {
        this.usedNames.add(candidate);
        return candidate;
      }
    }
  }

  private plan(
    controls: readonly XControl[],
    parentFormPath: readonly string[],
    parentInstancePath: readonly string[],
    insideRepeat: boolean,
  ): Planned[] {
    const planned: Planned[] = [];

    for (const control of controls) {
      const instancePath = control.path;
      const baseName = this.baseName(control, instancePath);
      const name = this.uniqueName(baseName);
      const formPath = [...parentFormPath, name];

      this.itemCount += 1;

      if (control.kind === 'trigger') {
        this.gap(
          'XFORM-TRIGGER',
          'informational',
          `control ${where(instancePath)}`,
          `the control at '${control.ref}' is a trigger — a button that runs an action — not a question, so it was not converted`,
        );
        continue;
      }

      if (control.kind === 'output') {
        planned.push({
          kind: 'section',
          name,
          formPath,
          instancePath,
          control,
          bind: null,
          children: [],
          insideRepeat,
          typeName: '',
        });
        if (instancePath !== null) this.instanceToForm.set(instancePath.join('.'), formPath);
        continue;
      }

      if (control.kind === 'group' || control.kind === 'repeat') {
        const children = this.plan(
          control.children,
          formPath,
          instancePath ?? parentInstancePath,
          insideRepeat || control.kind === 'repeat',
        );
        if (instancePath !== null) this.instanceToForm.set(instancePath.join('.'), formPath);
        planned.push({
          kind: control.kind === 'repeat' ? 'repeat' : 'group',
          name,
          formPath,
          instancePath,
          control,
          bind: this.bindFor(instancePath),
          children,
          insideRepeat,
          typeName: '',
        });
        continue;
      }

      const bind = this.bindFor(instancePath);
      const typeName = this.typeOf(control, bind, instancePath);

      // A `choice` is a constrained selection and carries less than a field
      // does: it cannot be required, computed, or constrained. A select that
      // needs any of those is a field whose type happens to be a choice set.
      const fieldOnly =
        bind !== null &&
        ((bind.required !== undefined && bind.required !== 'false()') ||
          bind.calculate !== undefined ||
          bind.constraint !== undefined);
      const isChoice =
        control.kind === 'select1' && typeName.startsWith('enum(') && !fieldOnly;

      if (instancePath !== null) {
        this.instanceToForm.set(instancePath.join('.'), formPath);
        this.instanceTypes.set(instancePath.join('.'), typeName);
      }

      planned.push({
        kind: isChoice ? 'choice' : 'field',
        name,
        formPath,
        instancePath,
        control,
        bind,
        children: [],
        insideRepeat,
        typeName,
      });
    }

    return planned;
  }

  private baseName(control: XControl, instancePath: readonly string[] | null): string {
    const raw = this.rawName(control, instancePath);
    // A declaration that shares a name with a builtin shadows it, and a
    // shadowed builtin cannot be called. A node called `now` is common.
    if (BUILTIN_NAMES.includes(raw)) return `${raw}_`;
    return toIdentifier(raw);
  }

  private rawName(control: XControl, instancePath: readonly string[] | null): string {
    if (instancePath !== null && instancePath.length > 0) {
      return instancePath[instancePath.length - 1] as string;
    }
    if (control.ref.length > 0) {
      const last = control.ref.split('/').filter((s) => s.length > 0).pop();
      if (last !== undefined) return last;
    }
    return control.kind;
  }

  /** The instance nodes the body never shows. */
  private planUncontrolled(): void {
    const walk = (node: InstanceNode): void => {
      const key = node.path.join('.');
      if (!this.instanceToForm.has(key)) {
        const bind = this.bindAt(node.path);
        const holdsData =
          bind !== null && (bind.calculate !== undefined || bind.default !== undefined);
        const mintsIdentity = holdsData && bind.calculate !== undefined && callsUuid(bind.calculate);
        if (mintsIdentity) {
          // The identity of a submission belongs to the runtime that sends
          // it (Spec-11.12). The form has no field for it, and no field
          // that computes one.
          this.gap(
            'XFORM-IDENTITY',
            'informational',
            `instance ${where(node.path)}`,
            `the source computed the identity of the submission with 'uuid()'; FormScript assigns that identity to ` +
              'the runtime that sends the submission (Spec-11.12), so the form has no field for it',
          );
        } else if (holdsData) {
          const name = this.uniqueName(toIdentifier(node.name));
          const formPath = [name];
          this.instanceToForm.set(key, formPath);
          const typeName = this.typeOf(null, bind, node.path);
          this.instanceTypes.set(key, typeName);
          this.itemCount += 1;
          this.planned.push({
            kind: 'field',
            name,
            formPath,
            instancePath: node.path,
            control: null,
            bind,
            children: [],
            insideRepeat: false,
            typeName,
          });
        } else if (bind === null) {
          // An empty node is a placeholder and costs nothing. A node that
          // holds something is data the converted form cannot carry.
          if (this.holdsData(node)) {
            this.gap(
              'XFORM-UNCONTROLLED-VALUE',
              'lossy',
              `instance ${where(node.path)}`,
              `the instance holds a node at '${node.path.join('/')}' that the body never shows and that carries no calculation; ` +
                'FormScript has fields, and a field is something the form shows or computes, so the value had nowhere to go',
            );
          }
        }
      }
      for (const child of node.children) walk(child);
    };

    for (const child of this.form.instance.children) walk(child);
  }

  /** Whether an instance node holds a value, or holds one below it. */
  private holdsData(node: InstanceNode): boolean {
    const own = this.instanceTexts.get(node.path.join('.'));
    if (own !== undefined && own.length > 0) return true;
    for (const child of node.children) {
      if (this.holdsData(child)) return true;
    }
    return false;
  }

  /* ---------------------------------------------------------------- *
   * Types
   * ---------------------------------------------------------------- */

  private typeOf(
    control: XControl | null,
    bind: XBind | null,
    instancePath: readonly string[] | null,
  ): string {
    if (control !== null) {
      if (control.kind === 'select1') {
        const options = this.optionsOf(control);
        if (options.items.length === 0) {
          this.gap(
            'XFORM-ITEMSET',
            'lossy',
            `control ${where(instancePath)}`,
            `the select at '${control.ref}' has no options of its own; ${this.itemsetReason(control)}, so the field stayed a string`,
          );
          return 'string';
        }
        if (options.fromItemset) {
          // A list that comes from an itemset is a list of options, and the
          // options carry the choice set; the field's type stays a string.
          return 'string';
        }
        return this.enumType(options.items);
      }
      if (control.kind === 'select') {
        const options = this.optionsOf(control);
        if (options.items.length === 0) {
          this.gap(
            'XFORM-ITEMSET',
            'lossy',
            `control ${where(instancePath)}`,
            `the select at '${control.ref}' has no options of its own; ${this.itemsetReason(control)}, so the field became an array of strings`,
          );
          return `array(0..${ANSWER_MAX}) of string`;
        }
        // `options` may not be declared on an array type (Spec-4.24), so a
        // multi-valued select carries its list in the type of its elements.
        return `array(0..${ANSWER_MAX}) of ${this.enumType(options.items)}`;
      }
      if (control.kind === 'upload') {
        return 'file("application/octet-stream")';
      }
    }

    const declared = bind?.type;
    if (declared === undefined || declared === null || declared.length === 0) return 'string';

    if (declared === 'binary') return 'file("application/octet-stream")';

    const named = TYPE_NAMES[declared];
    if (named !== undefined) return named;

    const gap = TYPE_GAPS[declared];
    if (gap !== undefined) {
      this.gap(
        gap.code,
        'lossy',
        `bind ${where(instancePath)}`,
        `the node at '${instancePath?.join('/') ?? 'the form'}' was declared '${declared}'. ${gap.detail}`,
      );
      return declared === 'xsd:duration' ? 'duration' : 'string';
    }

    this.gap(
      'XFORM-TYPE-UNKNOWN',
      'lossy',
      `bind ${where(instancePath)}`,
      `the node at '${instancePath?.join('/') ?? 'the form'}' was declared '${declared}', which FormScript has no name for, so the field became a string`,
    );
    return 'string';
  }

  private enumType(items: readonly XItem[]): string {
    return `enum(${this.optionEntries(items).join(', ')})`;
  }

  /** The option entries of a list of choices, with duplicate keys renamed. */
  private optionEntries(items: readonly XItem[]): readonly string[] {
    const seen = new Set<string>();
    const parts: string[] = [];

    for (const item of items) {
      let key = item.value.length > 0 ? item.value : item.label;
      if (key.length === 0) key = 'option';
      if (seen.has(key)) {
        this.gap(
          'XFORM-CHOICE-DUPLICATE',
          'lossy',
          `control options`,
          `two options shared the key '${key}'; the later one was renamed so the choice set stays a set`,
        );
        let index = 2;
        while (seen.has(`${key}_${index}`)) index += 1;
        key = `${key}_${index}`;
      }
      seen.add(key);
      parts.push(`${quote(key)} = ${quote(item.label.length > 0 ? item.label : key)}`);
    }

    return parts;
  }

  /** The options of a select: its own items, or the items its itemset names. */
  private optionsOf(control: XControl): { readonly items: readonly XItem[]; readonly fromItemset: boolean } {
    if (control.items.length > 0) return { items: control.items, fromItemset: false };
    const itemset = control.itemset;
    if (itemset !== null && itemset.items.length > 0) return { items: itemset.items, fromItemset: true };
    return { items: [], fromItemset: false };
  }

  /** Why a select has no options, for the gap that says so. */
  private itemsetReason(control: XControl): string {
    const itemset = control.itemset;
    if (itemset === null) return 'the form names none either';
    return `its options come from '${itemset.nodeset}', and ${itemset.unresolved ?? 'the itemset names no items'}`;
  }

  /* ---------------------------------------------------------------- *
   * Rendering
   * ---------------------------------------------------------------- */

  private renderNodes(nodes: readonly Planned[]): string[] {
    const lines: string[] = [];
    for (const node of nodes) lines.push(...this.renderNode(node));
    return lines;
  }

  private renderNode(node: Planned): string[] {
    if (node.kind === 'section') return this.renderSection(node);
    if (node.kind === 'group' || node.kind === 'repeat') return this.renderContainer(node);
    return this.renderLeaf(node);
  }

  private renderSection(node: Planned): string[] {
    const lines: string[] = [`section ${node.name} {`];
    const label = this.labelOf(node);
    if (label !== null) lines.push(label);
    lines.push('}');
    return lines;
  }

  private renderContainer(node: Planned): string[] {
    const lines: string[] = [`${node.kind} ${node.name} {`];

    const label = this.labelOf(node);
    if (label !== null) lines.push(label);

    const relevant = this.relevantOf(node);
    if (relevant !== null) lines.push(`  when = ${relevant}`);

    for (const child of this.renderNodes(node.children)) {
      lines.push(child.length > 0 ? `  ${child}` : child);
    }
    lines.push('}');

    if (node.kind === 'repeat') {
      this.outputEntries.push(`${node.formPath.join('.')}: array`);
    }
    return lines;
  }

  private renderLeaf(node: Planned): string[] {
    const raw = this.calculatedOf(node);
    const calculated = raw === null ? null : this.castToDeclaredType(node, raw);
    const typeName = calculated === null ? node.typeName : this.typeFor(node, calculated);
    const lines: string[] = [`${node.kind} ${node.name} {`];
    lines.push(`  type = ${typeName}`);

    const options = this.optionsProperty(node);
    if (options !== null) lines.push(options);

    const label = this.labelOf(node);
    if (label !== null) lines.push(label);

    const readonly = this.readonlyOf(node);
    if (readonly !== null) lines.push(`  readonly = ${readonly}`);

    const relevant = this.relevantOf(node);
    if (relevant !== null) lines.push(`  when = ${relevant}`);

    if (calculated !== null) {
      lines.push(`  value = ${calculated.text}`);
    } else {
      const initial = this.defaultOf(node, typeName);
      if (initial !== null) lines.push(`  default = ${initial}`);
    }

    const render = this.renderHint(node);
    if (render !== null) lines.push(`  render = ${quote(render)}`);

    const constraints = this.constraintsOf(node);
    if (constraints.length > 0) {
      lines.push('  validate {');
      for (const constraint of constraints) lines.push(`    ${constraint}`);
      lines.push('  }');
    } else {
      const required = this.requiredOf(node);
      if (required !== null) lines.push(`  required = ${required}`);
    }

    lines.push('}');

    this.fieldCount += 1;
    if (!node.insideRepeat) {
      this.outputEntries.push(`${node.formPath.join('.')}: ${typeName}`);
    }
    return lines;
  }

  /**
   * The `options` property of a field whose choices come from an itemset.
   *
   * A list written down in the body is a choice set, and it is written in the
   * type. A list that comes from an itemset is a list of options, and it is
   * written as the options of a field.
   */
  private optionsProperty(node: Planned): string | null {
    const control = node.control;
    if (control === null || control.kind !== 'select1') return null;
    const options = this.optionsOf(control);
    if (!options.fromItemset) return null;
    const parts = this.optionEntries(options.items);
    if (parts.length === 0) return null;
    return `  options = [${parts.join(', ')}]`;
  }

  /**
   * The calculation, cast to the type the source declared.
   *
   * XForms casts a calculated value to the type its bind declares: a node
   * declared `xsd:string` holds the string form of whatever the calculation
   * produced, and every other expression sees a string. FormScript's types
   * are static, so the cast is written out — and the field keeps the type the
   * source declared, which is what the output document has to say.
   */
  private castToDeclaredType(
    node: Planned,
    calculated: { text: string; type: XPathType },
  ): { text: string; type: XPathType } {
    if (node.typeName !== 'string') return calculated;
    if (calculated.type === 'string' || calculated.type === 'unknown') return calculated;
    return { text: `toString(${calculated.text})`, type: 'string' };
  }

  /**
   * The type of a calculated field.
   *
   * An XForms bind's type is a hint for the user interface; the value a
   * calculation produces is what the node actually holds. FormScript's types
   * are static, so when the two disagree the calculation wins and the
   * disagreement is recorded.
   */
  private typeFor(node: Planned, calculated: { text: string; type: XPathType }): string {
    const declared = xpathTypeOf(node.typeName);
    if (calculated.type === 'unknown' || declared === calculated.type) return node.typeName;
    if (declared === 'unknown') return node.typeName;

    this.gap(
      'XFORM-TYPE-MISMATCH',
      'lossy',
      `bind ${where(node.instancePath)} (calculate)`,
      `the source declared the node '${node.typeName}' but calculated a ${calculated.type} into it; ` +
        'FormScript types are static, so the field took the type of the calculation',
    );
    return calculated.type;
  }

  /* ---------------------------------------------------------------- *
   * Labels
   * ---------------------------------------------------------------- */

  private labelOf(node: Planned): string | null {
    const control = node.control;
    const bind = node.bind;

    let text: string | null = null;

    if (control !== null && control.label !== null && control.label.length > 0) {
      text = control.label;
    } else if (bind !== null && bind.label !== undefined && bind.label.length > 0) {
      const fromItext = textFor(this.form.texts, bind.label, this.form.languages);
      text = fromItext ?? bind.label;
    }

    if (text === null || text.length === 0) return null;

    const key = node.formPath.join('.');
    this.textEntries.set(key, text);
    return `  label = t(${quote(key)})`;
  }

  private renderHint(node: Planned): string | null {
    const control = node.control;
    if (control === null) return null;

    if (control.kind === 'textarea') return 'textarea';

    const appearance = control.element.attributes.get('appearance');
    if (appearance !== undefined && appearance !== 'minimal' && appearance !== 'default') {
      this.gap(
        'XFORM-RENDER',
        'informational',
        `control ${where(node.instancePath)}`,
        `the control at '${control.ref}' asks to be rendered as '${appearance}'; FormScript has no renderer hint for it`,
      );
    }

    return null;
  }

  /* ---------------------------------------------------------------- *
   * Expressions
   * ---------------------------------------------------------------- */

  /**
   * The reference the expression writes for the node it is written against.
   *
   * XForms' `.` is the node itself. FormScript's `self` means that inside a
   * `validate` block and inside a field's `value` expression, but the
   * specification does not define it for a `when` expression, so a `when`
   * that reads its own node is not carried over.
   */
  private selfReference(
    context: 'constraint' | 'value' | 'when',
    node: Planned,
  ): string | null {
    if (context === 'constraint') {
      // `self` is the field's own value, but the language cannot tell what
      // kind of collection it is, so an expression that iterates it has no
      // bound. Naming the field gives the expression its type.
      if (node.typeName.startsWith('array(')) return node.name;
      return 'self';
    }
    if (context === 'value') {
      if (!node.insideRepeat) return 'self';
      return `self.${node.name}`;
    }
    if (node.insideRepeat) return null;
    return node.formPath.join('.');
  }

  private resolverFor(node: Planned, context: 'constraint' | 'value' | 'when'): PathResolver {
    const self = this.selfReference(context, node);
    const baseInstance = node.instancePath ?? [];
    const baseForm = node.formPath;

    return {
      referenceFor: (path) => {
        if (path.join('.') === baseInstance.join('.') && baseInstance.length > 0) {
          return self;
        }
        const formPath = this.instanceToForm.get(path.join('.'));
        if (formPath === undefined) return null;
        return this.shorten(formPath, baseForm);
      },
      multiValuedAt: (path) => {
        const typeName = this.instanceTypes.get(path.join('.'));
        return typeName !== undefined && typeName.startsWith('array(');
      },
      typeAt: (path) => xpathTypeOf(this.instanceTypes.get(path.join('.'))),
      parentOf: (path) => (path.length === 0 ? null : path.slice(0, -1)),
      rootName: this.form.instance.rootName,
    };
  }

  /** The shortest reference to a path that resolves from where it is written. */
  private shorten(target: readonly string[], from: readonly string[]): string {
    let common = 0;
    while (common < target.length && common < from.length && target[common] === from[common]) {
      common += 1;
    }
    if (common === target.length) return target.join('.');
    return target.slice(common).join('.');
  }

  /**
   * Translate an XForms expression.
   *
   * When it cannot be carried over the reason is recorded and the expression
   * is dropped: a form that keeps half of a rule is worse than a form that
   * says it could not keep it.
   */
  private expression(
    source: string,
    node: Planned,
    context: 'constraint' | 'value' | 'when',
    kind: string,
  ): { text: string; type: XPathType } | null {
    const base = node.instancePath ?? [];
    const rendered = renderXPath(source, base, this.resolverFor(node, context));

    if (rendered.expression === null) {
      const where_ = `bind ${where(node.instancePath)} (${kind})`;
      if (rendered.unsupportedFunction === 'uuid') {
        // The identity of a submission belongs to the runtime that sends it
        // (Spec-11.12), so the calculation is not carried over and the form
        // does not mint one.
        this.gap(
          'XFORM-IDENTITY',
          'informational',
          where_,
          `the ${kind} expression '${source}' minted an identity with 'uuid()'; FormScript assigns the identity of a ` +
            'submission to the runtime that sends it (Spec-11.12), so the calculation was dropped',
        );
        return null;
      }
      this.gap(
        rendered.unresolved.length > 0 ? 'XFORM-XPATH-UNRESOLVED' : 'XFORM-XPATH-UNSUPPORTED',
        'lossy',
        where_,
        `the ${kind} expression '${source}' could not be carried over: ${rendered.reason ?? 'unknown reason'}`,
      );
      return null;
    }

    for (const note of rendered.notes) {
      this.gap(note.code, 'informational', `bind ${where(node.instancePath)} (${kind})`, note.detail);
    }

    if (rendered.unresolved.length > 0) {
      this.gap(
        'XFORM-XPATH-UNRESOLVED',
        'lossy',
        `bind ${where(node.instancePath)} (${kind})`,
        `the ${kind} expression '${source}' names a node the converted form does not have, so part of it was not carried over`,
      );
    }

    return { text: rendered.expression, type: rendered.type };
  }

  private relevantOf(node: Planned): string | null {
    const bind = node.bind;
    if (bind === null || bind.relevant === undefined) return null;
    if (!isTruthyFunction(bind.relevant)) {
      if (bind.relevant === 'false()') return 'false';
      return this.expression(bind.relevant, node, 'when', 'relevant')?.text ?? null;
    }
    return null;
  }

  private readonlyOf(node: Planned): string | null {
    const bind = node.bind;
    if (bind === null || bind.readonly === undefined) return null;
    if (isTruthyFunction(bind.readonly)) return 'true';
    if (bind.readonly === 'false()') return null;
    return this.expression(bind.readonly, node, 'when', 'readonly')?.text ?? null;
  }

  private requiredOf(node: Planned): string | null {
    const bind = node.bind;
    if (bind === null || bind.required === undefined) return null;
    if (isTruthyFunction(bind.required)) return 'true';
    if (bind.required === 'false()') return null;
    return this.expression(bind.required, node, 'when', 'required')?.text ?? null;
  }

  private calculatedOf(node: Planned): { text: string; type: XPathType } | null {
    const bind = node.bind;
    if (bind === null || bind.calculate === undefined) return null;
    return this.expression(bind.calculate, node, 'value', 'calculate');
  }

  private defaultOf(node: Planned, typeName: string): string | null {
    const bind = node.bind;
    if (bind !== null && bind.default !== undefined) {
      const expression = this.expression(bind.default, node, 'value', 'default');
      if (expression !== null) return expression.text;
    }
    const instance = this.instanceValue(node.instancePath);
    if (instance === null || instance.length === 0) return null;
    return this.literalFor(instance, typeName, node);
  }

  /**
   * A literal of the field's own type.
   *
   * The instance carries the value a node starts with, and that value is
   * text. FormScript's types are not text, so the value is converted to the
   * kind the field holds, or dropped when it does not fit.
   */
  private literalFor(value: string, typeName: string, node: Planned): string | null {
    if (typeName.startsWith('array(')) {
      this.gap(
        'XFORM-DEFAULT-TYPE',
        'lossy',
        `instance ${where(node.instancePath)}`,
        `the instance held '${value}' for a node the form holds as a list; FormScript has no literal for a list, so the initial value was dropped`,
      );
      return null;
    }

    if (typeName.startsWith('enum(')) {
      if (!enumKeys(typeName).includes(value)) {
        this.gap(
          'XFORM-DEFAULT-TYPE',
          'lossy',
          `instance ${where(node.instancePath)}`,
          `the instance held '${value}' for a node the form holds as a choice, and '${value}' is not one of the choices, so the initial value was dropped`,
        );
        return null;
      }
      return quote(value);
    }

    const kind = xpathTypeOf(typeName);
    if (kind === 'integer' || kind === 'number') {
      const asNumber = Number(value);
      if (!Number.isFinite(asNumber)) {
        this.gap(
          'XFORM-DEFAULT-TYPE',
          'lossy',
          `instance ${where(node.instancePath)}`,
          `the instance held '${value}' for a node the form holds as a ${kind}, so the initial value was dropped`,
        );
        return null;
      }
      return String(asNumber);
    }
    if (kind === 'boolean') {
      if (value === 'true' || value === '1') return 'true';
      if (value === 'false' || value === '0') return 'false';
      this.gap(
        'XFORM-DEFAULT-TYPE',
        'lossy',
        `instance ${where(node.instancePath)}`,
        `the instance held '${value}' for a node the form holds as a boolean, so the initial value was dropped`,
      );
      return null;
    }
    return quote(value);
  }

  /** The text an instance node holds, when it holds any. */
  private instanceValue(path: readonly string[] | null): string | null {
    if (path === null) return null;
    const node = this.form.instance.byPath.get(path.join('.'));
    if (node === undefined) return null;
    const values = this.instanceTexts.get(path.join('.'));
    return values ?? null;
  }

  private readonly instanceTexts = new Map<string, string>();

  loadInstanceTexts(root: XmlElement): void {
    const walk = (element: XmlElement, path: readonly string[]): void => {
      const children = elementsOf(element);
      for (const child of children) {
        const childPath = [...path, child.local];
        const text = textOf(child);
        if (text.length > 0) this.instanceTexts.set(childPath.join('.'), text);
        walk(child, childPath);
      }
    };
    const instance = findInstance(root);
    if (instance !== undefined) walk(instance, []);
  }

  private constraintsOf(node: Planned): string[] {
    const bind = node.bind;
    if (bind === null || bind.constraint === undefined) return [];

    const expression = this.expression(bind.constraint, node, 'constraint', 'constraint');
    if (expression === null) return [];

    const message = this.constraintMessage(node);
    if (message === null) return [`custom = ${expression.text}`];

    const key = `${node.formPath.join('.')}.constraint`;
    this.textEntries.set(key, message);
    return [`custom = ${expression.text} ? true : t(${quote(key)})`];
  }

  /** The message the source gives when a constraint fails. */
  private constraintMessage(node: Planned): string | null {
    const control = node.control;
    if (control === null) return null;
    for (const [name, value] of control.element.attributes) {
      if (!name.endsWith(':constraintMsg')) continue;
      if (value.trim().length === 0) continue;
      return value.trim();
    }
    return null;
  }

  private gap(code: string, severity: GapSeverity, where_: string, detail: string): void {
    this.gaps.push({ code, severity, where: where_, detail });
  }
}

/** Whether an XForms attribute is the literal `true()`. */
function isTruthyFunction(value: string): boolean {
  return value.trim() === 'true()';
}

/** The keys of an enum type name, which are the values it holds. */
function enumKeys(typeName: string): string[] {
  const inner = typeName.slice('enum('.length, -1);
  const quoted = [...inner.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((match) => match[1] as string);
  return quoted.filter((_, index) => index % 2 === 0);
}

function elementsOf(element: XmlElement): readonly XmlElement[] {
  return element.children.filter(
    (child): child is XmlElement => typeof child === 'object' && child !== null && 'local' in child,
  );
}

function findInstance(root: XmlElement): XmlElement | undefined {
  for (const child of elementsOf(root)) {
    if (child.local === 'instance') {
      const first = elementsOf(child)[0];
      if (first !== undefined) return first;
    }
    const found = findInstance(child);
    if (found !== undefined) return found;
  }
  return undefined;
}
