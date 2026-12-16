'use strict';
/**
 * Shared helpers for the real-browser tests (scripts/e2e/*.e2e.cjs).
 *
 * A check passes only if the browser shows the behaviour. Every page opened
 * through `open()` records console errors, uncaught exceptions, failed requests
 * and HTTP errors (requests to the Google Fonts hosts are ignored: the sandbox
 * has no network and the page falls back to system fonts).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { build, root } = require('./build-lib.cjs');
const { createStaticServer, listen } = require('./static-server.cjs');

const RESULTS = path.join(root, 'test-results');
const IGNORED_URL = /fonts\.(googleapis|gstatic)\.com/;

/** Builds the site into a temp folder and serves it on a free port. */
async function startSite() {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexora-e2e-'));
  await build({ mode: 'demo', outDir });
  const server = createStaticServer({ dir: outDir });
  const port = await listen(server, 0);
  return {
    url: `http://127.0.0.1:${port}/`,
    outDir,
    close: async () => {
      server.close();
      fs.rmSync(outDir, { recursive: true, force: true });
    },
  };
}

const launchBrowser = () => chromium.launch();

/**
 * Opens a fresh browser context and page.
 * @param {import('playwright').Browser} browser
 * @param {{url: string}} site
 * @param {{ viewport?: {width:number,height:number}, query?: string, hash?: string, reducedMotion?: 'reduce'|'no-preference', isMobile?: boolean, hasTouch?: boolean, storageState?: any }} [opts]
 *   `query` goes before the hash, e.g. '?provider=none&delay=0'.
 */
async function open(browser, site, opts = {}) {
  const context = await browser.newContext({
    viewport: opts.viewport || { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    reducedMotion: opts.reducedMotion || 'no-preference',
    colorScheme: 'dark',
    isMobile: opts.isMobile,
    hasTouch: opts.hasTouch,
    storageState: opts.storageState,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const url = (m.location() && m.location().url) || '';
    if (IGNORED_URL.test(url) || IGNORED_URL.test(m.text())) return;
    problems.push('console.error: ' + m.text());
  });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => {
    if (!IGNORED_URL.test(r.url())) problems.push('request failed: ' + r.url());
  });
  page.on('response', (r) => {
    if (r.status() >= 400 && !IGNORED_URL.test(r.url())) problems.push(`HTTP ${r.status()}: ${r.url()}`);
  });
  await page.goto(site.url + (opts.query || '') + (opts.hash || ''));
  return { page, context, problems, close: () => context.close() };
}

/** Throws if the page recorded any console error, exception or failed request. */
function expectClean(session) {
  if (session.problems.length) throw new Error('Browser problems:\n  ' + session.problems.join('\n  '));
}

/** Throws if the page can be scrolled sideways (content wider than the window). */
async function expectNoHorizontalScroll(page, label = 'page') {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  if (r.sw > r.cw + 1) throw new Error(`${label} scrolls sideways: content ${r.sw}px wide in a ${r.cw}px window`);
}

/** Saves a screenshot to test-results/<name>.png when E2E_SHOTS is set (or force is true). */
async function shot(page, name, { force = false, fullPage = false } = {}) {
  if (!force && !process.env.E2E_SHOTS) return;
  fs.mkdirSync(RESULTS, { recursive: true });
  await page.screenshot({ path: path.join(RESULTS, `${name}.png`), fullPage });
}

/**
 * Creates an account through the real sign-up screen and waits for the app.
 * Relies on the sign-up form labels "Your name", "Email" and "Password" and the
 * submit button "Create account".
 */
async function signUp(page, site, { name = 'Test Person', email, password = 'correct horse battery', query = '' }) {
  await page.goto(site.url + query + '#/signup');
  await page.getByLabel('Your name', { exact: true }).fill(name);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/#\/app/);
}

let counter = 0;
/** A unique, valid email address for one test run. */
const uniqueEmail = (prefix = 'tester') => `${prefix}.${Date.now().toString(36)}${(counter++).toString(36)}@example.com`;

/**
 * Collects pass/fail for one spec file. Usage inside a spec:
 *   await check('landing shows the headline', async () => { ... }, session);
 * A failing check records the error and, when a session is given, saves a
 * screenshot to test-results/FAIL-<name>.png.
 */
function createChecker(specName, results) {
  return async function check(title, fn, session) {
    const t0 = Date.now();
    try {
      await fn();
      results.push({ spec: specName, title, ok: true, ms: Date.now() - t0 });
    } catch (err) {
      let shotPath;
      if (session && session.page) {
        try {
          fs.mkdirSync(RESULTS, { recursive: true });
          shotPath = path.join(RESULTS, `FAIL-${specName}-${title.replace(/[^a-z0-9]+/gi, '-').slice(0, 60)}.png`);
          await session.page.screenshot({ path: shotPath });
        } catch {
          shotPath = undefined;
        }
      }
      results.push({ spec: specName, title, ok: false, ms: Date.now() - t0, error: String((err && err.message) || err), shot: shotPath });
    }
  };
}

module.exports = { startSite, launchBrowser, open, expectClean, expectNoHorizontalScroll, shot, signUp, uniqueEmail, createChecker, RESULTS, root };
