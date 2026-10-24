/**
 * FHIR Questionnaire → FormScript converter.
 *
 * The converter is deliberately loud: every place where FormScript cannot say
 * what the source questionnaire says is recorded as a gap, with the FHIR path
 * that caused it. A gap is not a failure — it is the measurement. The whole
 * point of the corpus is to find out where the language stops.
 *
 *   npm run corpus:convert
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isRe2Compatible, toIdentifier } from './rules.js';

export { isRe2Compatible, toIdentifier };

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const CACHE_DIR = join(ROOT, 'corpus', 'cache');
const FORMS_DIR = join(ROOT, 'corpus', 'forms', 'fhir');
const REPORT = join(ROOT, 'corpus', 'reports', 'fhir-conversion.json');

/* ------------------------------------------------------------------ *
 * Source shapes (only the parts the converter reads)
 * ------------------------------------------------------------------ */

interface FhirCoding {
  readonly system?: string;
  readonly code?: string;
  readonly display?: string;
}

interface FhirExtension {
  readonly url?: string;
  readonly valueCode?: string;
  readonly valueString?: string;
  readonly valueInteger?: number;
  readonly valueCodeableConcept?: { readonly coding?: readonly FhirCoding[] };
  readonly valueExpression?: {
    readonly language?: string;
    readonly expression?: string;
  };
  readonly extension?: readonly FhirExtension[];
}

interface FhirAnswer {
  readonly valueCoding?: FhirCoding;
  readonly valueString?: string;
  readonly valueInteger?: number;
  readonly valueDecimal?: number;
  readonly valueDate?: string;
  readonly valueDateTime?: string;
  readonly valueBoolean?: boolean;
  readonly valueUri?: string;
}

interface FhirEnableWhen {
  readonly question?: string;
  readonly operator?: string;
  readonly answerBoolean?: boolean;
  readonly answerDecimal?: number;
  readonly answerInteger?: number;
  readonly answerDate?: string;
  readonly answerDateTime?: string;
  readonly answerString?: string;
  readonly answerCoding?: FhirCoding;
  readonly answerQuantity?: { readonly value?: number };
  readonly answerUri?: string;
}

interface FhirItem {
  readonly linkId?: string;
  readonly type?: string;
  readonly code?: readonly FhirCoding[];
  readonly text?: string | { readonly div?: string };
  readonly prefix?: string;
  readonly required?: boolean;
  readonly readOnly?: boolean;
  readonly repeats?: boolean;
  readonly maxLength?: number;
  readonly answerValueSet?: string;
  readonly answerOption?: readonly FhirAnswer[];
  readonly initial?: readonly FhirAnswer[];
  readonly enableWhen?: readonly FhirEnableWhen[];
  readonly enableBehavior?: string;
  readonly extension?: readonly FhirExtension[];
  readonly item?: readonly FhirItem[];
}

interface FhirQuestionnaire {
  readonly resourceType?: string;
  readonly id?: string;
  readonly title?: string;
  readonly status?: string;
  readonly url?: string;
  readonly item?: readonly FhirItem[];
  readonly contained?: readonly { readonly resourceType?: string; readonly id?: string }[];
}

/** A FHIR artefact may arrive as a Bundle that carries the Questionnaire. */
function unwrapQuestionnaire(raw: unknown): FhirQuestionnaire | null {
  const document = raw as {
    resourceType?: string;
    entry?: readonly { resource?: { resourceType?: string } }[];
  };
  if (document.resourceType === 'Questionnaire') return document as unknown as FhirQuestionnaire;
  if (document.resourceType === 'Bundle') {
    for (const entry of document.entry ?? []) {
      if (entry.resource?.resourceType === 'Questionnaire') {
        return entry.resource as unknown as FhirQuestionnaire;
      }
    }
  }
  return null;
}

/* ------------------------------------------------------------------ *
 * Gaps
 * ------------------------------------------------------------------ */

type GapSeverity = 'lossy' | 'informational';

interface Gap {
  readonly code: string;
  readonly severity: GapSeverity;
  /** The FHIR path that produced the gap, e.g. `item[2].item[0]`. */
  readonly where: string;
  readonly detail: string;
}

/* ------------------------------------------------------------------ *
 * Identifier hygiene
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

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|tr)>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * RE2 has no lookaround and no backreferences, and spells hex escapes
 * `\x{...}`. FHIR's regular expressions are ECMA-flavoured, so a source
 * constraint can be unrepresentable in FormScript.
 */

/* ------------------------------------------------------------------ *
 * The converter
 * ------------------------------------------------------------------ */

interface Planned {
  readonly item: FhirItem;
  readonly name: string;
  readonly linkId: string;
  /** The data path of the item, including its own name. */
  readonly path: readonly string[];
  readonly fhirPath: string;
  /** True when the item sits inside a repeating group. */
  readonly insideRepeat: boolean;
  /** True when the item became a group rather than an answerable field. */
  readonly container: boolean;
}

/** A planned item together with its planned children. */
interface Node {
  readonly planned: Planned;
  readonly children: readonly Node[];
}

interface MappedType {
  readonly declaredType: string;
  readonly outputType: string;
  readonly scalar: string;
  readonly isEnum: boolean;
  readonly textarea?: boolean;
  readonly isUrl?: boolean;
}

interface EnumMember {
  readonly key: string;
  readonly label: string;
}

/** FormScript requires a finite bound on a repeat; FHIR does not. */
const REPEAT_MAX = 100;

/** FormScript's cost model needs a bound on any iterated collection. */
const ANSWER_MAX = 100;

class Converter {
  private readonly gaps: Gap[] = [];
  private readonly used = new Set<string>();
  private readonly byLinkId = new Map<string, Planned>();
  private readonly outputEntries: string[] = [];
  private readonly textEntries = new Map<string, string>();
  private readonly types = new Map<string, string>();
  private fieldCount = 0;

  constructor(private readonly questionnaire: FhirQuestionnaire) {}

  private gap(code: string, severity: GapSeverity, where: string, detail: string): void {
    this.gaps.push({ code, severity, where, detail });
  }

  private unique(raw: string): string {
    const base = toIdentifier(raw);
    let name = base;
    let counter = 2;
    while (this.used.has(name)) {
      name = `${base}_${counter}`;
      counter += 1;
    }
    this.used.add(name);
    return name;
  }

  /** The data path each source question ended up at, keyed by its linkId. */
  pathMap(): Record<string, string> {
    const paths: Record<string, string> = {};
    for (const [linkId, planned] of this.byLinkId) {
      paths[linkId] = planned.path.join('.');
    }
    return paths;
  }

  /** The declared FormScript type of each source question, keyed by its linkId. */
  typeMap(): Record<string, string> {
    return Object.fromEntries(this.types);
  }

  /* ---------------------------------------------------------------- *
   * The document
   * ---------------------------------------------------------------- */

  convert(): { output: string; gaps: readonly Gap[]; itemCount: number; fieldCount: number; outputCount: number } {
    const questionnaire = this.questionnaire;
    const tree = this.plan(questionnaire.item ?? [], [], 'item', false);
    const body = this.renderNodes(tree);

    const title = questionnaire.title ?? 'Untitled questionnaire';
    const name = toIdentifier(questionnaire.id ?? 'questionnaire');
    const source = questionnaire.url ?? 'https://hl7.org/fhir/R4/questionnaire-examples.html';

    const lines: string[] = [];
    lines.push(`// title: ${title}`);
    lines.push(`// source: ${source}`);
    lines.push(`// converted-from: FHIR Questionnaire (${questionnaire.status ?? 'unknown status'})`);
    lines.push('');
    lines.push(`form ${name} version = "1.0", title = ${quote(title)} {`);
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
      itemCount: this.byLinkId.size,
      fieldCount: this.fieldCount,
      outputCount: this.outputEntries.length,
    };
  }

  /* ---------------------------------------------------------------- *
   * Pass 1 — plan every item, so that a condition may refer forward
   * ---------------------------------------------------------------- */

  private plan(
    items: readonly FhirItem[],
    parentPath: readonly string[],
    fhirPath: string,
    insideRepeat: boolean,
  ): Node[] {
    return items.map((item, index) => {
      const linkId = item.linkId ?? `item_${index}`;
      const name = this.unique(linkId);
      const path = [...parentPath, name];
      const here = `${fhirPath}[${index}]`;
      const container = item.type === 'group' || (item.item?.length ?? 0) > 0;
      const planned: Planned = { item, name, linkId, path, fhirPath: here, insideRepeat, container };
      this.byLinkId.set(linkId, planned);
      const children = item.item?.length
        ? this.plan(item.item, container ? path : parentPath, `${here}.item`, insideRepeat || (item.type === 'group' && item.repeats === true))
        : [];
      return { planned, children };
    });
  }

  /* ---------------------------------------------------------------- *
   * Pass 2 — render
   * ---------------------------------------------------------------- */

  private renderNodes(nodes: readonly Node[]): string[] {
    const lines: string[] = [];
    for (const node of nodes) lines.push(...this.renderItem(node));
    return lines;
  }

  private renderItem(node: Node): string[] {
    const { planned, children } = node;
    const { item } = planned;
    const type = item.type ?? 'string';

    // A display item is presentation-only. FormScript's `section` is the
    // entity that stays out of the output document (Spec-7.14).
    if (type === 'display') {
      const lines: string[] = [`section ${planned.name} {`];
      const label = this.labelAttribute(planned);
      if (label !== null) lines.push(label);
      for (const child of this.renderNodes(children)) {
        lines.push(child.length > 0 ? `  ${child}` : child);
      }
      lines.push('}');
      return lines;
    }

    // A push-button is a control, not a question — but only when it carries
    // nothing to answer. Some forms use a non-standard item-control code on
    // ordinary questions, and a question that carries options is a question.
    if (this.itemControl(item) === 'push-button' && !this.carriesAnswers(item)) {
      this.gap(
        'GAP-ITEM-SKIPPED',
        'informational',
        planned.fhirPath,
        `item '${planned.linkId}' is a push-button, not a question; it was not converted`,
      );
      return [];
    }
    if (this.itemControl(item) === 'push-button') {
      this.gap(
        'GAP-ITEMCONTROL-UNKNOWN',
        'informational',
        planned.fhirPath,
        `item '${planned.linkId}' is marked as a 'push-button' but carries answers, so it was converted as an ordinary question`,
      );
    }

    if (children.length > 0 && type !== 'group') {
      this.gap(
        'GAP-NESTED-LEAF',
        'lossy',
        planned.fhirPath,
        `item '${planned.linkId}' declares type '${type}' and has ${children.length} child item(s); ` +
          "the children were converted and the item's own answer was dropped",
      );
    }

    if (children.length > 0) return this.renderContainer(node);
    return this.renderLeaf(planned);
  }

  private renderContainer(node: Node): string[] {
    const { planned, children } = node;
    const { item } = planned;
    const repeats = item.repeats === true;
    const lines: string[] = [];

    lines.push(`${repeats ? 'repeat' : 'group'} ${planned.name} {`);
    const label = this.labelAttribute(planned);
    if (label !== null) lines.push(label);

    if (repeats) {
      lines.push(`  max = ${REPEAT_MAX}`);
      this.gap(
        'GAP-REPEAT-MAX',
        'lossy',
        planned.fhirPath,
        `group '${planned.linkId}' repeats without an upper bound in FHIR; FormScript requires one, so max = ${REPEAT_MAX} was chosen`,
      );
    }

    const when = this.whenOf(planned);
    if (when !== null) lines.push(`  when = ${when}`);

    for (const child of this.renderNodes(children)) {
      lines.push(child.length > 0 ? `  ${child}` : child);
    }
    lines.push('}');

    if (repeats) {
      this.outputEntries.push(`${planned.path.join('.')}: array`);
    }
    return lines;
  }

  private renderLeaf(planned: Planned): string[] {
    const { item } = planned;
    const type = item.type ?? 'string';
    const repeats = item.repeats === true;

    const mapped = this.mapType(planned, type, repeats);
    const constraints = this.constraintsOf(planned, mapped);
    const lines: string[] = [];
    this.types.set(planned.linkId, mapped.declaredType);

    // A single-answer choice with a written-down option set is a `choice`
    // entity: it is the one field whose rendering is negotiated (Spec-7.13).
    const asChoice = mapped.isEnum && !repeats && type === 'choice';
    lines.push(`${asChoice ? 'choice' : 'field'} ${planned.name} {`);
    lines.push(`  type = ${mapped.declaredType}`);

    const label = this.labelAttribute(planned);
    if (label !== null) lines.push(label);
    if (item.readOnly === true) {
      if (asChoice) {
        // `readonly` is a field property; a choice entity has none.
        this.gap(
          'GAP-READONLY-CHOICE',
          'lossy',
          planned.fhirPath,
          `the choice '${planned.linkId}' is marked read-only; FormScript's choice entity has no 'readonly' property`,
        );
      } else {
        lines.push('  readonly = true');
      }
    }

    const when = this.whenOf(planned);
    if (when !== null) lines.push(`  when = ${when}`);

    const initial = this.defaultOf(planned);
    if (initial !== null) lines.push(`  default = ${initial}`);

    const render = this.renderHint(planned, mapped);
    if (render !== null) lines.push(`  render = ${quote(render)}`);

    if (constraints.length > 0) {
      lines.push('  validate {');
      for (const constraint of constraints) lines.push(`    ${constraint}`);
      lines.push('  }');
    } else if (item.required === true) {
      lines.push('  required = true');
    }

    lines.push('}');

    this.fieldCount += 1;
    if (!planned.insideRepeat) {
      this.outputEntries.push(`${planned.path.join('.')}: ${mapped.outputType}`);
    }
    return lines;
  }

  /* ---------------------------------------------------------------- *
   * Types
   * ---------------------------------------------------------------- */

  private mapType(planned: Planned, type: string, repeats: boolean): MappedType {
    const base = this.baseType(planned, type);
    if (!repeats) return base;
    this.gap(
      'GAP-REPEATS-LEAF',
      'lossy',
      planned.fhirPath,
      `item '${planned.linkId}' accepts several answers; it became a field of type 'array of ${base.scalar}'`,
    );
    this.gap(
      'GAP-ARRAY-BOUND',
      'informational',
      planned.fhirPath,
      `FHIR does not bound how many answers '${planned.linkId}' may take; FormScript's cost model needs a bound on any ` +
        `iterated collection, so the array was declared as array(0..${ANSWER_MAX})`,
    );
    const declaredType = `array(0..${ANSWER_MAX}) of ${base.declaredType}`;
    return {
      declaredType,
      outputType: declaredType,
      scalar: base.scalar,
      isEnum: false,
    };
  }

  private baseType(planned: Planned, type: string): MappedType {
    switch (type) {
      case 'boolean':
        return { declaredType: 'boolean', outputType: 'boolean', scalar: 'boolean', isEnum: false };
      case 'decimal':
        return { declaredType: 'number', outputType: 'number', scalar: 'number', isEnum: false };
      case 'integer':
        return { declaredType: 'integer', outputType: 'integer', scalar: 'integer', isEnum: false };
      case 'date':
        return { declaredType: 'date', outputType: 'date', scalar: 'date', isEnum: false };
      case 'dateTime':
        return { declaredType: 'datetime', outputType: 'datetime', scalar: 'datetime', isEnum: false };
      case 'string':
        return { declaredType: 'string', outputType: 'string', scalar: 'string', isEnum: false };
      case 'text':
        return { declaredType: 'string', outputType: 'string', scalar: 'string', isEnum: false, textarea: true };
      case 'url':
        return { declaredType: 'string', outputType: 'string', scalar: 'string', isEnum: false, isUrl: true };
      case 'time':
        this.gap(
          'GAP-TYPE-TIME',
          'lossy',
          planned.fhirPath,
          `item '${planned.linkId}' has type 'time'; FormScript has no time type, so it became a string`,
        );
        return { declaredType: 'string', outputType: 'string', scalar: 'string', isEnum: false };
      case 'reference':
        this.gap(
          'GAP-TYPE-REFERENCE',
          'lossy',
          planned.fhirPath,
          `item '${planned.linkId}' has type 'reference'; FormScript has no reference type`,
        );
        return { declaredType: 'string', outputType: 'string', scalar: 'string', isEnum: false };
      case 'quantity':
        this.gap(
          'GAP-TYPE-QUANTITY',
          'lossy',
          planned.fhirPath,
          `item '${planned.linkId}' has type 'quantity'; only the magnitude survived, the unit did not`,
        );
        return { declaredType: 'number', outputType: 'number', scalar: 'number', isEnum: false };
      case 'attachment':
        this.gap(
          'GAP-TYPE-ATTACHMENT',
          'lossy',
          planned.fhirPath,
          `item '${planned.linkId}' has type 'attachment'; FormScript's 'file' carries a mime type and a size, not a title or a creation date`,
        );
        return {
          declaredType: 'file("application/octet-stream")',
          outputType: 'file("application/octet-stream")',
          scalar: 'file',
          isEnum: false,
        };
      case 'coding':
        this.gap(
          'GAP-TYPE-CODING',
          'lossy',
          planned.fhirPath,
          `item '${planned.linkId}' has type 'coding', which is not a FHIR Questionnaire item type; it became a string`,
        );
        return { declaredType: 'string', outputType: 'string', scalar: 'string', isEnum: false };
      case 'choice':
      case 'open-choice':
        return this.choiceType(planned, type);
      default:
        this.gap(
          'GAP-TYPE-UNKNOWN',
          'lossy',
          planned.fhirPath,
          `item '${planned.linkId}' has unhandled type '${type}'; it became a string`,
        );
        return { declaredType: 'string', outputType: 'string', scalar: 'string', isEnum: false };
    }
  }

  private choiceType(planned: Planned, type: string): MappedType {
    const { item } = planned;
    if (type === 'open-choice') {
      this.gap(
        'GAP-TYPE-OPEN-CHOICE',
        'lossy',
        planned.fhirPath,
        `item '${planned.linkId}' is an open choice; FormScript's choice set is closed, so free-text answers are not accepted`,
      );
    }

    if (item.answerValueSet) {
      const contained = this.questionnaire.contained?.find((c) => c.id === item.answerValueSet?.replace(/^#/, ''));
      this.gap(
        'GAP-VALUESET',
        'lossy',
        planned.fhirPath,
        `item '${planned.linkId}' draws its options from the value set '${item.answerValueSet}'` +
          (contained
            ? ", which the questionnaire contains but does not expand; expanding it needs a terminology server, so the field was left open"
            : '; resolving it needs a terminology server, so the field was left open'),
      );
      return { declaredType: 'string', outputType: 'string', scalar: 'string', isEnum: false };
    }

    const options = item.answerOption ?? [];
    if (options.length === 0) {
      this.gap(
        'GAP-CHOICE-EMPTY',
        'lossy',
        planned.fhirPath,
        `item '${planned.linkId}' is a choice with no options; it became an open string field`,
      );
      return { declaredType: 'string', outputType: 'string', scalar: 'string', isEnum: false };
    }

    const members = this.enumMembers(planned, options);
    if (members.length === 0) {
      this.gap(
        'GAP-CHOICE-EMPTY',
        'lossy',
        planned.fhirPath,
        `item '${planned.linkId}' is a choice whose options carry no usable value; it became an open string field`,
      );
      return { declaredType: 'string', outputType: 'string', scalar: 'string', isEnum: false };
    }

    const enumType = `enum(${members.map((m) => `${quote(m.key)} = ${quote(m.label)}`).join(', ')})`;
    return { declaredType: enumType, outputType: enumType, scalar: 'enum', isEnum: true };
  }

  private enumMembers(planned: Planned, options: readonly FhirAnswer[]): EnumMember[] {
    const members: EnumMember[] = [];
    const seen = new Map<string, number>();
    for (const option of options) {
      const coding = option.valueCoding;
      let key: string | undefined;
      let label: string | undefined;
      if (coding) {
        key = coding.code ?? coding.display;
        label = coding.display ?? coding.code;
        if (coding.system) {
          this.gap(
            'GAP-CHOICE-SYSTEM',
            'informational',
            planned.fhirPath,
            `option '${key}' is qualified by the system '${coding.system}'; FormScript's option keys are bare strings`,
          );
        }
      } else if (option.valueString !== undefined) {
        key = option.valueString;
        label = option.valueString;
      } else if (option.valueInteger !== undefined) {
        key = String(option.valueInteger);
        label = key;
      } else if (option.valueDecimal !== undefined) {
        key = String(option.valueDecimal);
        label = key;
      } else if (option.valueDate !== undefined) {
        key = option.valueDate;
        label = key;
      }
      if (key === undefined || key === '') continue;

      const count = seen.get(key) ?? 0;
      seen.set(key, count + 1);
      if (count > 0) {
        this.gap(
          'GAP-CHOICE-DUPLICATE',
          'lossy',
          planned.fhirPath,
          `option key '${key}' appears more than once; the later one was renamed`,
        );
        key = `${key}_${count + 1}`;
      }
      members.push({ key, label: label ?? key });
    }
    return members;
  }

  /* ---------------------------------------------------------------- *
   * Labels and rendering
   * ---------------------------------------------------------------- */

  private labelOf(planned: Planned): string | null {
    const text = planned.item.text;
    let label: string | null = null;
    if (typeof text === 'string') {
      label = text;
    } else if (text && typeof text.div === 'string') {
      label = stripHtml(text.div);
      if (/<[a-z]/i.test(text.div)) {
        this.gap(
          'GAP-TEXT-FORMAT',
          'lossy',
          planned.fhirPath,
          "the item's text carried markup; the markup was stripped",
        );
      }
    } else {
      // Some questionnaires label their questions with the code's display
      // instead of the question text.
      const display = planned.item.code?.find((c) => c.display)?.display;
      if (display) label = display;
    }
    const prefix = planned.item.prefix;
    if (prefix) {
      this.gap(
        'GAP-PREFIX',
        'informational',
        planned.fhirPath,
        `the item carried the prefix '${prefix}'; it was folded into the label`,
      );
      label = label === null ? prefix : `${prefix} ${label}`;
    }
    if (label === null || label.trim().length === 0) return null;
    return label.trim();
  }

  /**
   * The `label` attribute for an entity, or `null` when it has no text.
   *
   * The text goes into the form's text block and the label reads it back with
   * `t(...)`, which is how §12 expects user-facing text to travel: one
   * catalogue, one place to translate.
   */
  private labelAttribute(planned: Planned): string | null {
    const label = this.labelOf(planned);
    if (label === null) return null;
    const key = planned.path.join('.');
    this.textEntries.set(key, label);
    return `  label = t(${quote(key)})`;
  }

  private itemControl(item: FhirItem): string | undefined {
    for (const extension of item.extension ?? []) {
      if (!(extension.url ?? '').endsWith('questionnaire-itemControl')) continue;
      return extension.valueCodeableConcept?.coding?.[0]?.code;
    }
    return undefined;
  }

  /** Whether an item has anything a person could answer. */
  private carriesAnswers(item: FhirItem): boolean {
    return (
      (item.answerOption?.length ?? 0) > 0 ||
      Boolean(item.answerValueSet) ||
      (item.initial?.length ?? 0) > 0 ||
      (item.item?.length ?? 0) > 0
    );
  }

  private renderHint(planned: Planned, mapped: MappedType): string | null {
    const control = this.itemControl(planned.item);
    if (mapped.textarea) return 'textarea';
    const hints = new Map<string, string>([
      ['radio-button', 'radio'],
      ['drop-down', 'select'],
      ['check-box', 'checkbox'],
      ['inline', 'inline'],
      ['slider', 'slider'],
      ['autocomplete', 'combobox'],
      ['list', 'listbox'],
    ]);
    if (control && hints.has(control)) return hints.get(control) as string;
    if (control === 'gtable' || control === 'table') {
      this.gap(
        'GAP-RENDERING',
        'informational',
        planned.fhirPath,
        `the item is rendered as a '${control}'; FormScript has no such renderer hint`,
      );
    }
    return null;
  }

  /* ---------------------------------------------------------------- *
   * Conditions
   * ---------------------------------------------------------------- */

  private whenOf(planned: Planned): string | null {
    const conditions = planned.item.enableWhen ?? [];
    if (conditions.length === 0) return null;

    const behaviour = planned.item.enableBehavior ?? 'all';
    const parts: string[] = [];
    for (const condition of conditions) {
      const expression = this.condition(planned, condition);
      if (expression !== null) parts.push(expression);
    }
    if (parts.length === 0) return null;
    const joiner = behaviour === 'any' ? ' or ' : ' and ';
    const single = parts[0];
    if (single === undefined) return null;
    return parts.length === 1 ? single : parts.map((p) => `(${p})`).join(joiner);
  }

  private condition(planned: Planned, condition: FhirEnableWhen): string | null {
    const linkId = condition.question;
    if (!linkId) return null;
    const target = this.byLinkId.get(linkId);
    if (!target) {
      this.gap(
        'GAP-ENABLEWHEN-UNKNOWN',
        'lossy',
        planned.fhirPath,
        `the condition refers to the unknown question '${linkId}'; it was dropped`,
      );
      return null;
    }
    if (target.insideRepeat) {
      this.gap(
        'GAP-ENABLEWHEN-IN-REPEAT',
        'lossy',
        planned.fhirPath,
        `the condition refers to '${linkId}', which lives inside a repeating group; FormScript has no way to name it, so the condition was dropped`,
      );
      return null;
    }
    if (target.container) {
      this.gap(
        'GAP-ENABLEWHEN-ON-CONTAINER',
        'lossy',
        planned.fhirPath,
        `the condition asks whether '${linkId}' has an answer, but that question was converted to a group because it had child questions; ` +
          'the condition could not be carried over, so the item is always applicable',
      );
      return null;
    }

    const path = target.path.join('.');
    const operator = condition.operator ?? '=';

    if (operator === 'exists') {
      const expected = condition.answerBoolean === true;
      return expected ? `!isEmpty(${path})` : `isEmpty(${path})`;
    }

    const literal = this.answerLiteral(planned, condition);
    if (literal === null) return null;

    // A question that takes several answers holds a set, and FHIR's `=` means
    // "at least one answer equals the value" (the R4 value set
    // `questionnaire-enable-operator`). FormScript's `==` on an array is
    // structural, so the comparison has to be written as a membership test.
    if (target.item.repeats === true && operator === '=') {
      this.gap(
        'GAP-ENABLEWHEN-ARRAY',
        'informational',
        planned.fhirPath,
        `the condition asks whether any of the answers of '${linkId}' equals the value; it was written as a membership test ` +
          "because FHIR's '=' means 'at least one answer equals'",
      );
      return `any(answer in ${path}, answer == ${literal})`;
    }

    switch (operator) {
      case '=':
        return `${path} == ${literal}`;
      case '!=':
        return `${path} != ${literal}`;
      case '>':
        return `${path} > ${literal}`;
      case '<':
        return `${path} < ${literal}`;
      case '>=':
        return `${path} >= ${literal}`;
      case '<=':
        return `${path} <= ${literal}`;
      default:
        this.gap(
          'GAP-ENABLEWHEN-OPERATOR',
          'lossy',
          planned.fhirPath,
          `the operator '${operator}' has no FormScript equivalent; the condition was dropped`,
        );
        return null;
    }
  }

  private answerLiteral(planned: Planned, condition: FhirEnableWhen): string | null {
    if (condition.answerBoolean !== undefined) {
      return condition.answerBoolean ? 'true' : 'false';
    }
    if (condition.answerInteger !== undefined) return String(condition.answerInteger);
    if (condition.answerDecimal !== undefined) return String(condition.answerDecimal);
    if (condition.answerString !== undefined) return quote(condition.answerString);
    if (condition.answerDate !== undefined) return condition.answerDate;
    if (condition.answerDateTime !== undefined) {
      return this.normaliseDateTime(condition.answerDateTime, planned);
    }
    if (condition.answerCoding !== undefined) {
      const code = condition.answerCoding.code ?? condition.answerCoding.display;
      if (code === undefined) {
        this.gap(
          'GAP-ENABLEWHEN-CODING',
          'lossy',
          planned.fhirPath,
          'the condition compares against a coding with no code; the condition was dropped',
        );
        return null;
      }
      if (condition.answerCoding.system) {
        this.gap(
          'GAP-ENABLEWHEN-CODING',
          'informational',
          planned.fhirPath,
          `the condition compares against the coding '${code}' from the system '${condition.answerCoding.system}'; the system was dropped`,
        );
      }
      return quote(code);
    }
    if (condition.answerQuantity !== undefined) {
      this.gap(
        'GAP-ENABLEWHEN-QUANTITY',
        'lossy',
        planned.fhirPath,
        'the condition compares against a quantity; FormScript has no quantity type, so the condition was dropped',
      );
      return null;
    }
    if (condition.answerUri !== undefined) {
      this.gap(
        'GAP-ENABLEWHEN-URI',
        'lossy',
        planned.fhirPath,
        'the condition compares against a URI; the condition was dropped',
      );
      return null;
    }
    return null;
  }

  private normaliseDateTime(value: string, planned: Planned): string | null {
    const withoutFraction = value.replace(/\.\d+/, '');
    if (withoutFraction !== value) {
      this.gap(
        'GAP-DATETIME-PRECISION',
        'lossy',
        planned.fhirPath,
        `the date and time '${value}' carried sub-second precision; it was truncated to whole seconds`,
      );
    }
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:\d{2})?$/.test(withoutFraction)) {
      this.gap(
        'GAP-DATETIME-FORMAT',
        'lossy',
        planned.fhirPath,
        `the date and time '${value}' is not a literal FormScript can hold; the condition was dropped`,
      );
      return null;
    }
    return withoutFraction;
  }

  /* ---------------------------------------------------------------- *
   * Defaults and constraints
   * ---------------------------------------------------------------- */

  private defaultOf(planned: Planned): string | null {
    const initial = planned.item.initial?.[0];
    if (!initial) return null;
    if (initial.valueBoolean !== undefined) return initial.valueBoolean ? 'true' : 'false';
    if (initial.valueInteger !== undefined) return String(initial.valueInteger);
    if (initial.valueDecimal !== undefined) return String(initial.valueDecimal);
    if (initial.valueDate !== undefined) return initial.valueDate;
    if (initial.valueDateTime !== undefined) return this.normaliseDateTime(initial.valueDateTime, planned);
    if (initial.valueString !== undefined) return quote(initial.valueString);
    if (initial.valueCoding?.code !== undefined) return quote(initial.valueCoding.code);
    this.gap(
      'GAP-INITIAL',
      'lossy',
      planned.fhirPath,
      "the item's initial answer has no FormScript equivalent; it was dropped",
    );
    return null;
  }

  private constraintsOf(planned: Planned, mapped: MappedType): string[] {
    const { item } = planned;
    const constraints: string[] = [];

    if (item.required === true) constraints.push('required');
    if (item.maxLength !== undefined) constraints.push(`maxLength = ${item.maxLength}`);

    for (const extension of item.extension ?? []) {
      const url = extension.url ?? '';
      if (url.endsWith('minLength') && extension.valueInteger !== undefined) {
        constraints.push(`minLength = ${extension.valueInteger}`);
      }
      if (url.endsWith('maxSize')) {
        this.gap(
          'GAP-MAXSIZE',
          'informational',
          planned.fhirPath,
          'the item declares a maximum size; FormScript carries that on the file type, which this item does not use',
        );
      }
      if (url.endsWith('mimeType') && extension.valueCode !== undefined) {
        this.gap(
          'GAP-MIMETYPE',
          'informational',
          planned.fhirPath,
          `the item declares the mime type '${extension.valueCode}'`,
        );
      }
      if (url.endsWith('entryFormat') && extension.valueString !== undefined) {
        this.gap(
          'GAP-ENTRYFORMAT',
          'informational',
          planned.fhirPath,
          `the item declares the entry format '${extension.valueString}'`,
        );
      }
      if (url.endsWith('targetConstraint')) {
        const expression = extension.extension?.find((e) => e.url === 'expression');
        const human = extension.extension?.find((e) => e.url === 'human')?.valueString;
        const regex = this.regexOf(expression?.valueExpression?.expression);
        if (regex === null) {
          this.gap(
            'GAP-CONSTRAINT-REGEX',
            'lossy',
            planned.fhirPath,
            `the constraint${human ? ` '${human}'` : ''} is a FHIRPath expression that FormScript cannot express; it was dropped`,
          );
        } else if (!isRe2Compatible(regex)) {
          this.gap(
            'GAP-CONSTRAINT-REGEX',
            'lossy',
            planned.fhirPath,
            `the constraint${human ? ` '${human}'` : ''} uses a regular expression that RE2 — the dialect FormScript's 'pattern' constraint uses — cannot express; it was dropped`,
          );
        } else {
          constraints.push(`pattern = ${quote(regex)}`);
          this.gap(
            'GAP-CONSTRAINT-REGEX-DIALECT',
            'informational',
            planned.fhirPath,
            `the constraint${human ? ` '${human}'` : ''} became a 'pattern' constraint; the source expression is ECMA-flavoured and the pattern is interpreted as RE2`,
          );
        }
      }
      if (url.endsWith('sdc-questionnaire-calculatedExpression') || url.endsWith('cqf-expression')) {
        this.gap(
          'GAP-CALCULATED',
          'lossy',
          planned.fhirPath,
          "the item carries a calculated expression in FHIRPath; FormScript's expression language is not FHIRPath, so the computed value was dropped",
        );
      }
      if (url.endsWith('sdc-questionnaire-answerExpression')) {
        this.gap(
          'GAP-ANSWER-EXPRESSION',
          'lossy',
          planned.fhirPath,
          'the item carries an answer expression in FHIRPath; it was dropped',
        );
      }
      if (url.endsWith('questionnaire-hidden')) {
        this.gap(
          'GAP-HIDDEN',
          'lossy',
          planned.fhirPath,
          'the item is marked hidden; FormScript has no hidden state, so it was converted as an ordinary question',
        );
      }
      const known =
        url.endsWith('questionnaire-itemControl') ||
        url.endsWith('questionnaire-choiceOrientation') ||
        url.endsWith('rendering-style') ||
        url.endsWith('variable') ||
        url.endsWith('preferredTerminologyServer') ||
        url.endsWith('minLength') ||
        url.endsWith('maxSize') ||
        url.endsWith('mimeType') ||
        url.endsWith('entryFormat') ||
        url.endsWith('targetConstraint') ||
        url.endsWith('questionnaire-hidden') ||
        url.endsWith('sdc-questionnaire-calculatedExpression') ||
        url.endsWith('sdc-questionnaire-answerExpression') ||
        url.endsWith('cqf-expression');
      if (!known) {
        this.gap(
          'GAP-EXTENSION',
          'informational',
          planned.fhirPath,
          `the item carries the extension '${url}', which has no FormScript equivalent`,
        );
      }
    }

    if (mapped.isUrl) constraints.push('url');
    return constraints;
  }

  /** Pull the regular expression out of a FHIRPath `matches('…')` expression. */
  private regexOf(expression: string | undefined): string | null {
    if (!expression) return null;
    const match = expression.match(/matches\(\s*'((?:[^'\\]|\\.)*)'\s*\)/);
    const captured = match?.[1];
    if (captured === undefined) return null;
    return captured.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
  }
}

/** A slug for a document name. */
function slug(raw: string): string {
  return toIdentifier(raw).toLowerCase();
}

/* ------------------------------------------------------------------ *
 * Driver
 * ------------------------------------------------------------------ */

interface ConvertedDocument {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly status: string;
  readonly itemCount: number;
  readonly fieldCount: number;
  readonly outputCount: number;
  /** The data path each source question ended up at, keyed by its linkId. */
  readonly paths: Readonly<Record<string, string>>;
  /** The declared FormScript type of each source question, keyed by its linkId. */
  readonly types: Readonly<Record<string, string>>;
  readonly gaps: readonly Gap[];
}

interface Report {
  readonly description: string;
  readonly documents: readonly ConvertedDocument[];
  /** The sources that could not be turned into a form, and why. */
  readonly rejected: readonly RejectedSource[];
}

interface RejectedSource {
  readonly id: string;
  readonly code: string;
  readonly detail: string;
}

/** The questionnaires a source file holds: one, a bundle's one, or a list. */
function questionnairesIn(raw: unknown): FhirQuestionnaire[] {
  if (Array.isArray(raw)) {
    return raw.filter((entry): entry is FhirQuestionnaire => {
      const resource = entry as { resourceType?: string };
      return resource.resourceType === 'Questionnaire';
    });
  }
  const questionnaire = unwrapQuestionnaire(raw);
  return questionnaire ? [questionnaire] : [];
}

function main(): void {
  const manifestPath = join(ROOT, 'corpus', 'manifest', 'fhir-sources.json');
  if (!existsSync(manifestPath)) {
    throw new Error('the corpus manifest is missing; run `npm run corpus:fetch` first');
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    sources: readonly { id: string; kind: string }[];
  };

  mkdirSync(FORMS_DIR, { recursive: true });
  mkdirSync(dirname(REPORT), { recursive: true });

  const documents: ConvertedDocument[] = [];
  const rejected: RejectedSource[] = [];

  for (const source of manifest.sources) {
    if (source.kind !== 'questionnaire') continue;
    const cachePath = join(CACHE_DIR, `${source.id}.json`);
    if (!existsSync(cachePath)) {
      throw new Error(`the cache file for '${source.id}' is missing; run \`npm run corpus:fetch\``);
    }
    const raw = JSON.parse(readFileSync(cachePath, 'utf8')) as unknown;
    const questionnaires = questionnairesIn(raw);

    if (questionnaires.length === 0) {
      const detail = Array.isArray(raw)
        ? `the file holds a list of ${raw.length} entries` +
          (raw.length > 0
            ? ` with the keys '${Object.keys((raw[0] ?? {}) as object).slice(0, 6).join(', ')}'; it is not a FHIR Questionnaire`
            : '; it is not a FHIR Questionnaire')
        : `the file holds a '${(raw as { resourceType?: string }).resourceType ?? 'document'}', not a Questionnaire`;
      rejected.push({ id: source.id, code: 'REJECT-NOT-A-QUESTIONNAIRE', detail });
      process.stdout.write(`rejected ${source.id}: ${detail}\n`);
      continue;
    }

    questionnaires.forEach((questionnaire, index) => {
      const converter = new Converter(questionnaire);
      const converted = converter.convert();
      const id = questionnaires.length === 1 ? source.id : `${source.id}--${slug(questionnaire.id ?? String(index))}`;

      writeFileSync(join(FORMS_DIR, `${id}.forms`), converted.output, 'utf8');

      documents.push({
        id,
        name: toIdentifier(questionnaire.id ?? 'questionnaire'),
        title: questionnaire.title ?? '',
        status: questionnaire.status ?? 'unknown',
        itemCount: converted.itemCount,
        fieldCount: converted.fieldCount,
        outputCount: converted.outputCount,
        paths: converter.pathMap(),
        types: converter.typeMap(),
        gaps: converted.gaps,
      });

      const lossy = converted.gaps.filter((g) => g.severity === 'lossy').length;
      process.stdout.write(
        `converted ${id}: ${converted.itemCount} items, ${converted.outputCount} outputs, ` +
          `${converted.gaps.length} gaps (${lossy} lossy)\n`,
      );
    });
  }

  const report: Report = {
    description:
      'What the FHIR Questionnaire to FormScript converter could and could not carry over. ' +
      'Every gap names the FHIR path that produced it.',
    documents,
    rejected,
  };
  writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  process.stdout.write(
    `report: ${REPORT} (${documents.length} documents, ${rejected.length} rejected)\n`,
  );
}

main();
