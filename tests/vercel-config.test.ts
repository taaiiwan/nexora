import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config.ts';
import { DB_CALL_TIMEOUT_MS } from '../server/database.ts';

const require = createRequire(import.meta.url);
const { MAX_DURATION_SECONDS } = require('../scripts/build-vercel.cjs') as { MAX_DURATION_SECONDS: number };

const env = { SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's', AI_PROVIDER: 'openai-compatible', AI_API_KEY: 'k', AI_MODEL: 'm' };

test('the platform time limit is longer than the longest the app itself can wait', () => {
  // The longest model wait the configuration allows.
  const longestModelWait = loadConfig({ ...env, AI_TIMEOUT_MS: '120000' }).provider!.timeoutMs;
  assert.equal(longestModelWait, 120_000);
  // One more millisecond is refused, so 120 s really is the ceiling.
  const over = loadConfig({ ...env, AI_TIMEOUT_MS: '120001' });
  assert.equal(over.provider!.timeoutMs, 60_000, 'out-of-range falls back to the default');
  assert.ok(over.problems.some((p) => p.includes('AI_TIMEOUT_MS')));
  // A chat call is: verify the person + store the message + read the context + record the reply (4 database-side calls) + the model.
  const worstCaseMs = 4 * DB_CALL_TIMEOUT_MS + longestModelWait;
  assert.ok(MAX_DURATION_SECONDS * 1000 > worstCaseMs, `limit ${MAX_DURATION_SECONDS}s must exceed the worst case ${worstCaseMs / 1000}s`);
  assert.ok(MAX_DURATION_SECONDS * 1000 >= worstCaseMs + 10_000, 'with at least a 10 s margin');
  assert.ok(MAX_DURATION_SECONDS <= 300, 'and within what a Hobby project may use');
});

test('the default model wait (60 s) also leaves room before the platform limit', () => {
  const dflt = loadConfig(env).provider!.timeoutMs;
  assert.equal(dflt, 60_000);
  assert.ok(MAX_DURATION_SECONDS * 1000 > 4 * DB_CALL_TIMEOUT_MS + dflt);
});

test('the packaged functions are written with that limit, and packaging still works as a script', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nx-vercel-'));
  try {
    const dist = join(dir, 'dist');
    mkdirSync(dist);
    writeFileSync(join(dist, 'index.html'), '<!doctype html><title>t</title>');
    const out = join(dir, 'out');
    execFileSync(process.execPath, [join(import.meta.dirname, '..', 'scripts', 'build-vercel.cjs'), '--dist', dist, '--out', out], { stdio: 'pipe' });
    const funcs = ['health', 'chat/send', 'chat/retry', 'account/delete'];
    for (const f of funcs) {
      const cfg = JSON.parse(readFileSync(join(out, 'functions', 'api', `${f}.func`, '.vc-config.json'), 'utf8'));
      assert.equal(cfg.maxDuration, MAX_DURATION_SECONDS, f);
      assert.equal(cfg.runtime, 'nodejs22.x');
    }
    assert.ok(readdirSync(join(out, 'static')).includes('index.html'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
