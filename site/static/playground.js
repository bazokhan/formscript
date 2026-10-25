import { tokenize } from '@formscript/lexer';
import { parse } from '@formscript/parser';
import { analyze } from '@formscript/analyzer';
import { Engine } from '@formscript/engine';
import { renderForm } from '@formscript/render-dom';

const DEFAULT_SOURCE = `form loan_application version = "1.0" {
  text {
    "applicant.first": "First name"
    "applicant.income": "Annual income"
    "applicant.amount": "Loan amount"
    "applicant.term": "Term in months"
    "applicant.monthly": "Monthly payment"
    "applicant.guarantor": "Guarantor name"
  }

  group applicant {
    field first_name {
      type = string
      label = t("applicant.first")
      required = true
    }
    field annual_income {
      type = number
      label = t("applicant.income")
      validate { min = 0 }
    }
    field loan_amount {
      type = number
      label = t("applicant.amount")
      validate { min = 0 }
    }
    field term {
      type = integer
      label = t("applicant.term")
      default = 60
    }
    field monthly {
      type = number
      label = t("applicant.monthly")
      value = pmt(0.05 / 12, term, loan_amount)
    }
  }

  group guarantor {
    field guarantor_name {
      type = string
      label = t("applicant.guarantor")
      when = applicant.annual_income > 10000
    }
  }

  output {
    applicant.first_name: string
    applicant.annual_income: number
    applicant.loan_amount: number
    applicant.term: integer
    applicant.monthly: number
    guarantor.guarantor_name: string
  }
}
`;

let live = null;
let reported = [];
let formSubmitted = false;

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

/**
 * Validation the person is allowed to see (Spec-10.4).
 * Until submit: only displayable violations. After submit: every violation.
 */
function validationRows(result, submitted) {
  const source = submitted ? result.violations : result.displayable;
  return source.map((entry) => ({
    code: entry.code ?? 'E-VAL-01',
    severity: 'error',
    message: entry.message,
    location: null,
    path: entry.path.join('.'),
    context: null,
  }));
}

/** Shows document diagnostics, visible validation, and the output document. */
function report(result, submitted = false) {
  renderDiagnostics('diagnostics', reported);
  const validation = element('validation');
  if (validation) {
    const rows = [
      ...result.diagnostics.map((entry) => ({ ...entry, severity: entry.severity ?? 'error' })),
      ...validationRows(result, submitted),
    ];
    if (rows.length === 0) {
      validation.innerHTML = '<p class="muted">No validation messages yet.</p>';
    } else {
      renderDiagnostics('validation', rows);
    }
  }

  if (result.output === null) {
    show('output', 'No output document — the transaction did not commit.');
    return;
  }
  const node = element('output');
  if (node) node.innerHTML = `<pre class="output-json" tabindex="0">${highlightJson(result.output)}</pre>`;
}

/** Puts the parsed document into the live form pane. */
function mountLive(form, engine) {
  const container = element('live-form');
  if (!container) return;
  if (live) live.destroy();
  formSubmitted = false;
  live = renderForm({
    container,
    document: form,
    engine,
    submitLabel: 'Submit',
    onTransaction: (result) => report(result, formSubmitted),
    onSubmit: (result) => {
      formSubmitted = true;
      report(result, true);
    },
  });
}

function clearLive() {
  if (live) live.destroy();
  live = null;
  formSubmitted = false;
  const container = element('live-form');
  if (container) container.replaceChildren();
}

function run(source, assignments) {
  const lexed = tokenize(source, { file: 'playground' });
  if (lexed.diagnostics.length > 0) {
    reported = lexed.diagnostics;
    renderDiagnostics('diagnostics', reported);
    show('output', '—');
    clearLive();
    return;
  }

  const parsed = parse(lexed.tokens, { file: 'playground' });
  if (parsed.diagnostics.length > 0) {
    reported = parsed.diagnostics;
    renderDiagnostics('diagnostics', reported);
    show('output', '—');
    clearLive();
    return;
  }
  if (parsed.document === null) {
    reported = [
      { code: 'E-SYN-01', severity: 'error', message: 'the document did not parse', location: null, path: null, context: null },
    ];
    renderDiagnostics('diagnostics', reported);
    show('output', '—');
    clearLive();
    return;
  }

  const analysis = analyze(parsed.document, { file: 'playground' });
  reported = analysis.reported;
  if (!analysis.ok) {
    renderDiagnostics('diagnostics', reported);
    show('output', '—');
    clearLive();
    return;
  }

  const engine = new Engine(parsed.document, { now: () => new Date(0) });
  const result = engine.applyInput(assignments);
  mountLive(parsed.document, engine);
  report(result);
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
        editor.dispatchEvent(new Event('change'));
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

  editor.dispatchEvent(new Event('change'));

  element('run')?.addEventListener('click', execute);
  element('reset')?.addEventListener('click', () => {
    editor.value = DEFAULT_SOURCE;
    editor.dispatchEvent(new Event('change'));
    execute();
  });

  const debounce = element('live-toggle');
  let timer = 0;
  const schedule = () => {
    if (!debounce?.checked) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(execute, 350);
  };
  editor.addEventListener('input', schedule);
  element('assignments')?.addEventListener('input', schedule);

  execute();
}

function execute() {
  const editor = element('source');
  const assignmentsField = element('assignments');
  if (!editor) return;
  run(editor.value, parseAssignments(assignmentsField?.value ?? ''));
}

boot();
