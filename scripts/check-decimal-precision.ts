/**
 * Checks the data plane's arithmetic against the decimal128 profile of §5.6.
 *
 * Run with: npx tsx scripts/check-decimal-precision.ts
 */
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { Evaluator, toDisplayString } from '@formscript/evaluator';
import type { Block, Expression } from '@formscript/ast';

const DOCUMENT = `
form check version = "1" {
  field sum { type = number value = 0.1 + 0.2 }
  field exact { type = number value = 0.1 + 0.2 == 0.3 }
  field product { type = number value = 1.005 * 100 }
  field wide { type = number value = 123456789012345678901234567890.1234 }
}
`;

function findValue(block: Block, name: string): Expression | undefined {
  for (const statement of block.statements) {
    if (statement.kind === 'block' && statement.name === name) {
      for (const inner of statement.body.statements) {
        if (inner.kind === 'attribute' && inner.name === 'value') return inner.value;
      }
    }
  }
  return undefined;
}

const expectations: readonly { field: string; want: string }[] = [
  { field: 'sum', want: '0.3' },
  { field: 'exact', want: 'true' },
  { field: 'product', want: '100.5' },
  { field: 'wide', want: '1.234567890123456789012345678901234E+29' },
];

const { tokens, diagnostics: lexDiagnostics } = tokenize(DOCUMENT);
if (lexDiagnostics.length > 0) {
  console.error('lex diagnostics:', lexDiagnostics);
  process.exit(1);
}

const { document, diagnostics } = parse(tokens);
if (diagnostics.length > 0) {
  console.error('parse diagnostics:', diagnostics);
  process.exit(1);
}
if (document === null) {
  console.error('the document did not parse');
  process.exit(1);
}

const evaluator = new Evaluator({
  resolve: () => null,
  resolveNamespace: () => null,
  now: () => new Date(0),
  subject: () => null,
  locale: () => 'en',
});

let failures = 0;

for (const { field, want } of expectations) {
  const expression = findValue(document.form.body, field);
  if (!expression) {
    console.error(`missing field ${field}`);
    failures += 1;
    continue;
  }
  const got = toDisplayString(evaluator.evaluate(expression));
  const ok = got === want;
  if (!ok) failures += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${field}: got ${got}, want ${want}`);
}

// A literal the profile's number domain cannot represent is a lexical error
// (Spec-5.30), not a silently rounded number.
const overPrecise = 'form x version = "1" { field a { type = number value = 123456789012345678901234567890.123456789 } }';
const overPreciseLex = tokenize(overPrecise);
const overPreciseCodes = overPreciseLex.diagnostics.map((entry) => entry.code);
const overPreciseOk = overPreciseCodes.includes('E-LEX-06');
if (!overPreciseOk) failures += 1;
console.log(
  `${overPreciseOk ? 'ok  ' : 'FAIL'} over-precise literal: got ${overPreciseCodes.join(', ') || '(no diagnostics)'}, want E-LEX-06`,
);

console.log(failures === 0 ? 'decimal precision: all checks passed' : `decimal precision: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
