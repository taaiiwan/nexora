import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config.ts';
import { DB_CALL_TIMEOUT_MS, PLATFORM_SLACK_MS, POST_MODEL_DB_CALLS, REQUEST_BUDGET_MS } from '../server/budget.ts';
import { DB_CALL_TIMEOUT_MS as FROM_DATABASE } from '../server/database.ts';

const require = createRequire(import.meta.url);
const { MAX_DURATION_SECONDS } = require('../scripts/build-vercel.cjs') as { MAX_DURATION_SECONDS: number };

const env = { SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's', AI_PROVIDER: 'openai-compatible', AI_API_KEY: 'k', AI_MODEL: 'm' };

test('database.ts still exports the same call limit (compatibility)', () => {
  assert.equal(FROM_DATABASE, DB_CALL_TIMEOUT_MS);
});

test('the model wait the configuration allows always fits inside the request budget, with the reply-recording reserve', () => {
  const longestModelWait = loadConfig({ ...env, AI_TIMEOUT_MS: '120000' }).provider!.timeoutMs;
  assert.equal(longestModelWait, 120_000);
  // One more millisecond is refused, so 120 s really is the ceiling.
  const over = loadConfig({ ...env, AI_TIMEOUT_MS: '120001' });
  assert.equal(over.provider!.timeoutMs, 60_000, 'out-of-range falls back to the default');
  assert.ok(over.problems.some((p) => p.includes('AI_TIMEOUT_MS')));
  // The longest chat request: send makes 3 database calls before the model and POST_MODEL_DB_CALLS after it.
  const worstCaseMs = 3 * DB_CALL_TIMEOUT_MS + longestModelWait + POST_MODEL_DB_CALLS * DB_CALL_TIMEOUT_MS;
  assert.ok(worstCaseMs <= REQUEST_BUDGET_MS, `worst case ${worstCaseMs / 1000}s must fit the ${REQUEST_BUDGET_MS / 1000}s budget`);
});

test('the platform limit is the request budget plus the stated slack, and within what a Hobby project may use', () => {
  assert.equal(MAX_DURATION_SECONDS * 1000, REQUEST_BUDGET_MS + PLATFORM_SLACK_MS);
  assert.ok(MAX_DURATION_SECONDS <= 300);
});

test('the default model wait (60 s) also leaves room before the platform limit', () => {
  const dflt = loadConfig(env).provider!.timeoutMs;
  assert.equal(dflt, 60_000);
  assert.ok(3 * DB_CALL_TIMEOUT_MS + dflt + POST_MODEL_DB_CALLS * DB_CALL_TIMEOUT_MS < REQUEST_BUDGET_MS);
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
