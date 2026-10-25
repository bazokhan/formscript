/**
 * A server that renders a FormScript document to HTML, with no browser in the loop.
 *
 * The page is written by the server: the form is the markup the server-side
 * renderer produces, the browser posts it back, the server evaluates it and
 * writes the answer. Nothing here needs JavaScript to work.
 *
 *   npm run demo:server
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Document as FormDocument } from '@formscript/ast';
import { Engine } from '@formscript/engine';
import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { readPostedForm, renderFormHtml } from '@formscript/render-html';

const ROOT = join(process.cwd());
const SOURCE = join(ROOT, 'site', 'examples', 'loan-application.forms');
const PORT = Number(process.env['FORMSCRIPT_DEMO_PORT'] ?? 4310);

const STYLE = `
  :root { color-scheme: light dark; }
  body { font: 16px/1.55 system-ui, sans-serif; margin: 0; padding: 2rem 1rem; background: #f4f6fa; color: #101828; }
  main { max-width: 44rem; margin: 0 auto; background: #fff; padding: 1.6rem; border-radius: 12px; border: 1px solid #dde3ec; }
  h1 { font-size: 1.4rem; margin: 0 0 0.4rem; }
  p.lede { color: #475467; margin: 0 0 1.4rem; }
  fieldset { border: 1px solid #dde3ec; border-radius: 10px; margin: 0 0 1rem; padding: 0.9rem 1rem; }
  legend { font-weight: 650; padding: 0 0.3rem; }
  .fs-field { margin: 0 0 0.9rem; }
  .fs-label { font-weight: 600; display: block; margin: 0 0 0.25rem; }
  .fs-required { color: #c02626; margin-left: 0.15rem; }
  .fs-input, .fs-select { font: inherit; padding: 0.45rem 0.6rem; border: 1px solid #c3ccd9; border-radius: 7px; width: 100%; box-sizing: border-box; }
  .fs-hint, .fs-help { color: #626f80; font-size: 0.88rem; margin: 0.25rem 0 0; }
  .fs-error { color: #c02626; font-weight: 600; margin: 0.25rem 0 0; }
  .fs-summary { border: 2px solid #c02626; border-radius: 10px; padding: 0.8rem 1rem; margin: 0 0 1.2rem; }
  .fs-summary-title { margin: 0 0 0.4rem; font-size: 1.05rem; }
  .fs-submit { font: inherit; font-weight: 650; padding: 0.55rem 1.1rem; border-radius: 7px; border: 0; background: #4338ca; color: #fff; cursor: pointer; }
  pre { background: #111827; color: #d7e0ec; padding: 0.9rem; border-radius: 10px; overflow: auto; }
  @media (prefers-color-scheme: dark) {
    body { background: #0a0e18; color: #e9eef7; }
    main { background: #131a29; border-color: #253147; }
    p.lede, .fs-hint, .fs-help { color: #a9b6c9; }
    fieldset { border-color: #253147; }
    .fs-input, .fs-select { background: #0c111c; color: #e9eef7; border-color: #35435c; }
  }
`;

/** Reads the body of a post as a plain object of names and values. */
function readBody(body: string): Record<string, string | string[]> {
  const fields: Record<string, string | string[]> = {};
  for (const [name, value] of new URLSearchParams(body)) {
    const existing = fields[name];
    if (existing === undefined) fields[name] = value;
    else if (Array.isArray(existing)) existing.push(value);
    else fields[name] = [existing, value];
  }
  return fields;
}

/** The document, parsed once; the server keeps it for every request. */
function loadDocument(): FormDocument {
  const source = readFileSync(SOURCE, 'utf8');
  const lexed = tokenize(source, { file: 'loan-application.forms' });
  const parsed = parse(lexed.tokens, { file: 'loan-application.forms' });
  if (parsed.diagnostics.length > 0) {
    throw new Error(parsed.diagnostics.map((entry) => entry.message).join('; '));
  }
  if (parsed.document === null) throw new Error('the document did not parse');
  return parsed.document;
}

const document = loadDocument();

const server = createServer((request, response) => {
  const engine = new Engine(document);

  if (request.method === 'POST') {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const body = readBody(Buffer.concat(chunks).toString('utf8'));
      const posted = readPostedForm(body, engine);
      engine.applyInput(posted.assignments);
      if (posted.repeat !== null) {
        engine.mutateRepeat(
          posted.repeat.path,
          posted.repeat.op === 'add'
            ? { op: 'add' }
            : { op: 'remove', index: posted.repeat.index ?? 0 },
        );
      }
      const result = engine.submit();
      const form = renderFormHtml({
        document,
        engine,
        result,
        submitted: true,
        action: '/',
        submitLabel: 'Submit again',
        summaryTitle: result.validity.valid
          ? 'The form is complete'
          : `${result.validity.invalidFields.length} fields need attention`,
      });
      const output = result.output === null ? '' : `<pre>${JSON.stringify(result.output, null, 2)}</pre>`;
      const html = page(
        'The server answered',
        `${form}<h2>The output document</h2>${output}<p><a href="/">Start again</a></p>`,
      );
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
    });
    return;
  }

  const form = renderFormHtml({
    document,
    engine,
    action: '/',
    submitLabel: 'Submit',
  });
  response
    .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    .end(
      page(
        'A FormScript form, written by the server',
        `<p class="lede">This page was written by the server. The form is the markup the server-side renderer produced; posting it back runs the engine again and writes the answer.</p>${form}`,
      ),
    );
});

/** The whole page, around the form. */
function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>${title}</h1>
${body}
</main>
</body>
</html>`;
}

server.listen(PORT, '127.0.0.1', () => {
  console.log(`the server-rendered form is at http://127.0.0.1:${PORT}/`);
});
