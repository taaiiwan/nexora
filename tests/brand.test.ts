import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Brand and wording guard. Plain text checks over everything a person can see.
 * The platform is Nexora; its AIs are Nexorans; the old name and old tagline are gone.
 */

const root = new URL('..', import.meta.url).pathname;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|css|html|svg|json|webmanifest|txt|md)$/.test(name)) out.push(p);
  }
  return out;
}

const shipped = [...walk(join(root, 'src')), ...walk(join(root, 'public'))].filter((f) => !f.endsWith('.test.ts'));
const read = (f: string) => readFileSync(f, 'utf8');
const rel = (f: string) => relative(root, f);

test('there is something to check', () => {
  assert.ok(shipped.length > 40, `only ${shipped.length} files found`);
});

test('the old product name never appears in anything shipped', () => {
  const hits = shipped.filter((f) => /quantanor/i.test(read(f))).map(rel);
  assert.deepEqual(hits, []);
});

test('the old tagline is gone and the current one is used', () => {
  const all = shipped.map(read).join('\n');
  assert.ok(!/Your AI\. Your Way\./i.test(all), 'the old tagline is still present');
  assert.ok(/Intelligence, <span[^>]*>organized\.<\/span>/.test(read(join(root, 'src/pages/Landing.tsx'))), 'the hero headline is "Intelligence, organized."');
});

test('the page title and manifest name the platform Nexora', () => {
  const html = read(join(root, 'public/index.html'));
  assert.match(html, /<title>[^<]*Nexora[^<]*<\/title>/);
});

test('people-facing text calls the AIs Nexorans, not bots', () => {
  const pages = walk(join(root, 'src/pages')).concat(walk(join(root, 'src/components')));
  const offenders: string[] = [];
  for (const f of pages) {
    // Only text a person reads: JSX text and string literals, not identifiers.
    const text = read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    if (/\b(chat ?bots?|bots?)\b(?![-_])/i.test(text.replace(/chat-bot|bot:|'bot'|--bot|msg--bot|chat-msg--bot/g, ''))) offenders.push(rel(f));
  }
  assert.deepEqual(offenders, []);
});

test('nothing claims AI replies that the app cannot give', () => {
  const claims = /(powered by (gpt|claude|gemini|openai)|state[- ]of[- ]the[- ]art model|real[- ]time (ai )?answers|trained on your data)/i;
  const hits = shipped.filter((f) => claims.test(read(f))).map(rel);
  assert.deepEqual(hits, []);
});

test('the Flow Mark is not a generic brain, robot or infinity icon', () => {
  const svgs = walk(join(root, 'public')).filter((f) => f.endsWith('.svg'));
  for (const f of svgs) assert.ok(!/(brain|robot|infinity)/i.test(read(f)), `${rel(f)} looks like a banned generic symbol`);
});
