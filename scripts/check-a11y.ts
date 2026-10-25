/**
 * Sweeps the built site for accessibility violations with axe-core.
 *
 * The sweep runs in a real browser, so the rules that need layout — the contrast of
 * the text against its background, the size of a tap target — are checked as well as
 * the structural ones. Every page of the build is visited, and the playground's live
 * form is checked after the browser runtime has rendered it, because that form is
 * markup this project generates.
 *
 *   npm run a11y
 */

import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join, relative, resolve } from 'node:path';

import puppeteer, { type Browser, type Page } from 'puppeteer-core';

const require = createRequire(import.meta.url);

const ROOT = resolve(process.argv[2] ?? 'site/dist');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/** The browser to sweep with: the one the machine has, or the one the environment names. */
function chromePath(): string {
  const named = process.env.FORMSCRIPT_CHROME;
  if (named && existsSync(named)) return named;
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  for (const candidate of candidates) if (existsSync(candidate)) return candidate;
  throw new Error('no browser to sweep with: set FORMSCRIPT_CHROME to a Chrome binary');
}

/** Every page of the build, as a path from the root. */
function pages(root: string): string[] {
  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory)) {
      const full = join(directory, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (full.endsWith('.html')) found.push(full);
    }
  };
  walk(root);
  return found.sort();
}

/** Serves the build, so that the pages and their assets load as they do in production. */
function serve(root: string): Promise<{ server: Server; origin: string }> {
  return new Promise((resolveServer) => {
    const server = createServer((request, response) => {
      const path = (request.url ?? '/').split('?')[0] ?? '/';
      let file = join(root, path);
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
      if (!existsSync(file)) file = join(root, '404.html');
      if (!existsSync(file)) {
        response.writeHead(404).end('not found');
        return;
      }
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      response.end(readFileSync(file));
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      resolveServer({ server, origin: `http://127.0.0.1:${port}` });
    });
  });
}

/** A violation, in the shape the report prints. */
interface Violation {
  readonly id: string;
  readonly impact: string | null;
  readonly help: string;
  readonly nodes: readonly { readonly target: readonly string[]; readonly failureSummary: string }[];
}

/** Runs axe over a page and returns the violations it found. */
async function sweep(page: Page, axe: string, url: string, theme: string): Promise<Violation[]> {
  await page.goto(url, { waitUntil: 'networkidle0' });
  await page.addScriptTag({ content: axe });
  const results = await page.evaluate(async (themeName: string) => {
    // A transition in flight would be measured half-way, so the theme changes
    // with every transition and animation switched off, and the page settles
    // for a frame before the rules that read colours run.
    const still = document.createElement('style');
    still.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
    document.head.append(still);
    document.documentElement.dataset.theme = themeName;
    await new Promise<void>((resolveFrame) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolveFrame()));
    });
    const run = (globalThis as unknown as { axe: { run: (context: unknown, options: unknown) => Promise<{ violations: unknown[] }> } }).axe;
    const outcome = await run.run(document, { resultTypes: ['violations'] });
    return outcome.violations as Violation[];
  }, theme);
  return results;
}

async function main(): Promise<void> {
  if (!existsSync(ROOT)) throw new Error(`the site is not built: ${ROOT} does not exist`);
  const axe = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  const { server, origin } = await serve(ROOT);
  const browser: Browser = await puppeteer.launch({
    executablePath: chromePath(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });

  const found: { page: string; violations: Violation[] }[] = [];
  try {
    const page = await browser.newPage();
    for (const file of pages(ROOT)) {
      const path = `/${relative(ROOT, file).replace(/\\/g, '/')}`;
      const url = path === '/index.html' ? `${origin}/` : `${origin}${path}`;
      for (const theme of ['light', 'dark']) {
        const violations = await sweep(page, axe, url, theme);
        if (violations.length > 0) found.push({ page: `${path} (${theme})`, violations });
      }
    }
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }

  for (const entry of found) {
    console.log(`\n${entry.page}`);
    for (const violation of entry.violations) {
      console.log(`  ${violation.id} (${violation.impact ?? 'unknown'}): ${violation.help}`);
      for (const node of violation.nodes) {
        console.log(`    ${node.target.join(' ')}`);
        console.log(`      ${node.failureSummary.replace(/\n/g, ' ')}`);
      }
    }
  }

  const rules = new Map<string, { impact: string; pages: Set<string>; targets: Set<string> }>();
  for (const entry of found) {
    for (const violation of entry.violations) {
      const rule = rules.get(violation.id) ?? { impact: violation.impact ?? 'unknown', pages: new Set(), targets: new Set() };
      rule.pages.add(entry.page);
      for (const node of violation.nodes) rule.targets.add(node.target.join(' '));
      rules.set(violation.id, rule);
    }
  }

  const count = found.reduce((total, entry) => total + entry.violations.length, 0);
  const pagesWithViolations = found.length;
  const total = pages(ROOT).length;
  console.log(`axe: ${count} violations on ${pagesWithViolations} of ${total} pages`);
  for (const [id, rule] of [...rules].sort((left, right) => right[1].pages.size - left[1].pages.size)) {
    console.log(`  ${id} (${rule.impact}) on ${rule.pages.size} pages`);
    for (const target of [...rule.targets].slice(0, 6)) console.log(`    ${target}`);
    if (rule.targets.size > 6) console.log(`    … and ${rule.targets.size - 6} more`);
  }
  if (count === 0) {
    console.log('axe: no violations');
    return;
  }
  process.exitCode = 1;
}

await main();
