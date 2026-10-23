import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { analyze } from '@formscript/analyzer';
import { Engine } from '@formscript/engine';

const DEFAULT_SOURCE = `form demo version = "2.0" {
  text {
    "f.name": "Full name"
    "f.age": "Age"
  }

  field name {
    type = string
    label = t("f.name")
    required = true
  }

  field age {
    type = integer
    label = t("f.age")
    validate { min = 0; max = 130 }
  }

  field greeting {
    type = string
    value = "Hello, " + name
  }

  output {
    name: string
    age: integer
    greeting: string
  }
}
`;

function element(id) {
  return document.getElementById(id);
}

function show(id, text) {
  const node = element(id);
  if (node) node.textContent = text;
}

function renderDiagnostics(target, diagnostics) {
  const node = element(target);
  if (!node) return;
  if (diagnostics.length === 0) {
    node.innerHTML = '<p class="muted">No diagnostics. The document is clean.</p>';
    return;
  }
  node.innerHTML = '';
  for (const diagnostic of diagnostics) {
    const row = document.createElement('div');
    row.className = `diagnostic ${diagnostic.severity}`;
    const code = document.createElement('span');
    code.className = 'code';
    code.textContent = diagnostic.code;
    const message = document.createElement('span');
    message.textContent = diagnostic.message;
    row.append(code, message);
    node.append(row);
  }
}

function highlightJson(value) {
  const text = JSON.stringify(value, null, 2);
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"([^"]+)":/g, '<span class="output-key">"$1"</span>:')
    .replace(/: "([^"]*)"/g, ': <span class="output-string">"$1"</span>')
    .replace(/: (-?\d+\.?\d*(?:E[+-]?\d+)?)/g, ': <span class="output-number">$1</span>')
    .replace(/: null/g, ': <span class="output-null">null</span>');
}

function run(source, assignments) {
  const lexed = tokenize(source, { file: 'playground' });
  if (lexed.diagnostics.length > 0) {
    renderDiagnostics('diagnostics', lexed.diagnostics);
    show('output', '—');
    return;
  }

  const parsed = parse(lexed.tokens, { file: 'playground' });
  if (parsed.diagnostics.length > 0) {
    renderDiagnostics('diagnostics', parsed.diagnostics);
    show('output', '—');
    return;
  }
  if (parsed.document === null) {
    renderDiagnostics('diagnostics', [
      { code: 'E-SYN-01', severity: 'error', message: 'the document did not parse', location: null, path: null, context: null },
    ]);
    show('output', '—');
    return;
  }

  const analysis = analyze(parsed.document, { file: 'playground' });
  renderDiagnostics('diagnostics', analysis.reported);
  if (!analysis.ok) {
    show('output', '—');
    return;
  }

  const engine = new Engine(parsed.document, { now: () => new Date(0) });
  const result = engine.applyInput(assignments);

  const all = [
    ...result.diagnostics.map((entry) => ({ ...entry, severity: entry.severity ?? 'error' })),
    ...result.violations.map((entry) => ({
      code: entry.code ?? 'E-VAL-01',
      severity: 'error',
      message: entry.message,
      location: null,
      path: entry.path.join('.'),
      context: null,
    })),
  ];
  if (result.diagnostics.length > 0 || result.violations.length > 0) {
    renderDiagnostics('diagnostics', all);
  }

  if (result.output === null) {
    show('output', 'No output document — the transaction did not commit.');
    return;
  }
  const node = element('output');
  if (node) node.innerHTML = `<pre class="output-json">${highlightJson(result.output)}</pre>`;
}

function parseAssignments(text) {
  const assignments = [];
  for (const entry of text.split(/[\n,]+/)) {
    const trimmed = entry.trim();
    if (trimmed.length === 0) continue;
    const index = trimmed.indexOf('=');
    if (index < 0) continue;
    const path = trimmed
      .slice(0, index)
      .split('.')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    const value = trimmed.slice(index + 1).trim();
    assignments.push({ path, value, raw: value });
  }
  return assignments;
}

async function boot() {
  const editor = element('source');
  if (!editor) return;

  const examples = await import('/assets/js/examples.js');
  const picker = element('example');
  if (picker) {
    const blank = document.createElement('option');
    blank.value = '';
    blank.textContent = '— the demo form —';
    picker.append(blank);
    for (const example of examples.EXAMPLES) {
      const option = document.createElement('option');
      option.value = example.id;
      option.textContent = example.title;
      picker.append(option);
    }
    picker.addEventListener('change', () => {
      const chosen = examples.EXAMPLES.find((entry) => entry.id === picker.value);
      if (chosen) {
        editor.value = chosen.source;
        execute();
      }
    });
  }

  const hash = window.location.hash.replace('#', '');
  const initial =
    hash.length > 0 ? examples.EXAMPLES.find((entry) => entry.id === hash) : undefined;
  if (initial) {
    editor.value = initial.source;
    if (picker) picker.value = initial.id;
  } else {
    editor.value = DEFAULT_SOURCE;
    if (picker) picker.value = '';
  }

  element('run')?.addEventListener('click', execute);
  element('reset')?.addEventListener('click', () => {
    editor.value = DEFAULT_SOURCE;
    execute();
  });

  const debounce = element('live');
  let timer = 0;
  editor.addEventListener('input', () => {
    if (!debounce?.checked) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(execute, 350);
  });

  execute();
}

function execute() {
  const editor = element('source');
  const assignmentsField = element('assignments');
  if (!editor) return;
  run(editor.value, parseAssignments(assignmentsField?.value ?? ''));
}

boot();
