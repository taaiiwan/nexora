/**
 * A production build must never turn into the demo by accident, and must not contain
 * the demo backend or any demo notice. These tests run the real build.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const ROOT = join(import.meta.dirname, '..');
const URL_ = 'https://proj.supabase.co';
const KEY = 'sb_publishable_TESTKEYTESTKEY123456';

function run(args: string[], env: Record<string, string | undefined>) {
  const clean: Record<string, string | undefined> = { ...process.env, NEXORA_SUPABASE_URL: undefined, NEXORA_SUPABASE_PUBLISHABLE_KEY: undefined, ...env };
  for (const k of Object.keys(clean)) if (clean[k] === undefined) delete clean[k];
  const out = mkdtempSync(join(tmpdir(), 'nexora-build-'));
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/build.cjs'), '--out', out, ...args], { env: clean as NodeJS.ProcessEnv, encoding: 'utf8' });
  const js = (): string => {
    const dir = join(out, 'assets');
    return readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
  };
  return { r, js, cleanup: () => rmSync(out, { recursive: true, force: true }) };
}

test('a production build without Supabase settings fails instead of becoming a demo', () => {
  const { r, cleanup } = run([], {});
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /needs NEXORA_SUPABASE_URL and NEXORA_SUPABASE_PUBLISHABLE_KEY/);
  assert.match(r.stderr, /--demo/);
  cleanup();
  const half = run([], { NEXORA_SUPABASE_URL: URL_ });
  assert.notEqual(half.r.status, 0, 'only one of the two values is still a failure');
  half.cleanup();
});

test('a production build refuses a secret key, a JWT key and an insecure address', () => {
  for (const [url, key] of [
    [URL_, 'sb_secret_abcdefghijklmnopqrstuv'],
    [URL_, 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.abcdefghijklmnop'],
    ['http://proj.supabase.co', KEY],
    ['https://proj.supabase.co/rest/v1', KEY],
  ]) {
    const { r, cleanup } = run([], { NEXORA_SUPABASE_URL: url, NEXORA_SUPABASE_PUBLISHABLE_KEY: key });
    assert.notEqual(r.status, 0, `${url} ${key.slice(0, 12)}`);
    assert.doesNotMatch(r.stderr + r.stdout, /abcdefghijklmnop/, 'a rejected key is never echoed');
    cleanup();
  }
});

test('the production bundle uses Supabase only: no demo backend, no demo notices', () => {
  const { r, js, cleanup } = run([], { NEXORA_SUPABASE_URL: URL_, NEXORA_SUPABASE_PUBLISHABLE_KEY: KEY });
  assert.equal(r.status, 0, r.stderr);
  const code = js();
  assert.ok(code.includes(URL_), 'the project address is baked in');
  assert.ok(code.includes(KEY), 'the publishable key is baked in');
  for (const bad of ['nexora.demo.', 'Demo mode', 'Demo reply', 'demo replies', 'This is a demo', 'running in demo mode']) {
    assert.ok(!code.includes(bad), `production bundle must not contain "${bad}"`);
  }
  assert.ok(code.includes('nexora.auth.v1'), 'the real session key is present');
  cleanup();
});

test('the demo build exists only when asked for, ignores Supabase settings and says it is a demo', () => {
  const { r, js, cleanup } = run(['--demo'], { NEXORA_SUPABASE_URL: URL_, NEXORA_SUPABASE_PUBLISHABLE_KEY: KEY });
  assert.equal(r.status, 0, r.stderr);
  const code = js();
  assert.ok(code.includes('nexora.demo.db.v1'));
  assert.ok(!code.includes(KEY), 'a demo build never carries Supabase settings');
  cleanup();
});
