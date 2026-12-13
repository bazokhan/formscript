import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { Engine } from '@formscript/engine';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { renderFormHtml } from '@formscript/render-html';

import { printLines, renderPrintPdf, writePdf } from '../src/index.js';

/**
 * The print path: a PDF from the render intents, with the values the engine holds.
 *
 * The tests ask three things of it, and each is a way a print renderer goes wrong:
 * that the same document and the same values produce the same bytes, so a change
 * in a printed form is a change in the document; that the values and the validity
 * it prints are the ones the HTML binding shows, so the two cannot disagree; and
 * that it never evaluates anything, because a second evaluation is a second answer.
 */

const FORM = `
form household version = "1.0", title = "Household" {
  field name: string "Your name" required
  field age: integer "Your age"
  field nickname: string "Nickname", when = age >= 18
  repeat members {
    max = 3
    field member: string "Member name"
  }
  output { name: string, age: integer, nickname: string, members: array }
}
`;

function engineOf(source: string): Engine {
  const tokens = tokenize(source, { file: 'print.forms' });
  const parsed = parse(tokens.tokens, { file: 'print.forms' });
  if (!parsed.document) throw new Error('the fixture document did not parse');
  return new Engine(parsed.document, { now: () => new Date('2026-03-04T05:06:07.890Z') });
}

function filled(): Engine {
  const engine = engineOf(FORM);
  engine.applyInput([{ path: ['name'], value: 'Ada' }]);
  engine.applyInput([{ path: ['age'], value: '42' }]);
  engine.mutateRepeat(['members'], { op: 'add' });
  engine.applyInput([{ path: ['members', '0', 'member'], value: 'Bob' }]);
  return engine;
}

function textOf(pdf: Uint8Array): string {
  return Buffer.from(pdf).toString('latin1');
}

describe('the print renderer', () => {
  it('produces the same bytes for the same document and the same values', () => {
    const document = (() => {
      const tokens = tokenize(FORM, { file: 'print.forms' });
      const parsed = parse(tokens.tokens, { file: 'print.forms' });
      return parsed.document!;
    })();
    const first = renderPrintPdf({ document, engine: filled() });
    const second = renderPrintPdf({ document, engine: filled() });
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(true);
    expect(textOf(first).startsWith('%PDF-1.4')).toBe(true);
    expect(textOf(first).endsWith('%%EOF\n')).toBe(true);
  });

  it('prints the values the HTML binding shows', () => {
    const engine = filled();
    const tokens = tokenize(FORM, { file: 'print.forms' });
    const document = parse(tokens.tokens, { file: 'print.forms' }).document!;
    const lines = printLines({ document, engine });
    const printed = lines.map((line) => line.text).join('\n');
    const html = renderFormHtml({ document, engine });

    for (const expected of ['Your name: Ada', 'Your age: 42', 'Element 1', 'Member name: Bob']) {
      expect(printed).toContain(expected);
    }
    // The same values appear in the HTML binding: it is the same text function.
    expect(html).toContain('Ada');
    expect(html).toContain('Bob');
  });

  it('says whether the form may be submitted, in the same words the validity uses', () => {
    const engine = filled();
    const tokens = tokenize(FORM, { file: 'print.forms' });
    const document = parse(tokens.tokens, { file: 'print.forms' }).document!;
    const printed = printLines({ document, engine }).map((line) => line.text).join('\n');
    expect(printed).toContain(
      engine.validity.submittable
        ? 'The form is complete and may be submitted.'
        : 'The form is not submittable',
    );
  });

  it('never evaluates anything: it reads the engine and writes it down', () => {
    const engine = filled();
    const tokens = tokenize(FORM, { file: 'print.forms' });
    const document = parse(tokens.tokens, { file: 'print.forms' }).document!;
    let evaluations = 0;
    const guarded = new Proxy(engine, {
      get(target, property, receiver) {
        const value = Reflect.get(target, property, receiver);
        if (property === 'applyInput' || property === 'mutateRepeat' || property === 'submit') {
          return (...args: unknown[]) => {
            evaluations += 1;
            return (value as (...rest: unknown[]) => unknown).apply(target, args);
          };
        }
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    renderPrintPdf({ document, engine: guarded });
    expect(evaluations).toBe(0);
  });

  it('paginates: a long form runs to more than one page, and nothing is dropped', () => {
    const lines = Array.from({ length: 120 }, (_, index) => ({ text: `line ${index}`, size: 10 }));
    const pdf = textOf(writePdf(lines));
    const pages = pdf.match(/\/Type \/Page[^s]/g) ?? [];
    expect(pages.length).toBeGreaterThan(1);
    for (const index of [0, 60, 119]) expect(pdf).toContain(`line ${index}`);
  });

  it('writes a text outside ASCII as a question mark rather than as a broken glyph', () => {
    const pdf = textOf(writePdf([{ text: 'café — ok', size: 10 }]));
    expect(pdf).toContain('(caf? ? ok)');
  });

  it('has a stable digest, so a change in a printed form is a change in the document', () => {
    const tokens = tokenize(FORM, { file: 'print.forms' });
    const document = parse(tokens.tokens, { file: 'print.forms' }).document!;
    const pdf = renderPrintPdf({ document, engine: filled() });
    const digest = createHash('sha256').update(pdf).digest('hex');
    expect(digest).toBe('5d6bc7a7908644258132e9086c3b336479bd51d69c7ad8b30978403f3cb24a79');
  });
});
