'use strict';
/**
 * `npm run test:db`: applies supabase/migrations/*.sql to a throwaway local
 * PostgreSQL 16 and runs supabase/tests/*.sql against it.
 *
 * Nothing here touches a real database. A private cluster is created in a
 * temp folder (unix socket only, no network), used, and deleted.
 *
 * Needs the PostgreSQL 16 server binaries (PG_BIN, default
 * /usr/lib/postgresql/16/bin). PostgreSQL refuses to run as root, so under
 * root the cluster is run as an unprivileged user (PG_RUN_AS, default
 * "claude", then "postgres", then "nobody").
 *
 * Tests are SQL files that record results with the tap.* helpers defined in
 * supabase/tests/000_supabase_stub.sql. The stub is test support only: it
 * stands in for the parts of Supabase (auth schema, roles, default
 * privileges) that a real project already has.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
const PG_BIN = process.env.PG_BIN || '/usr/lib/postgresql/16/bin';
const bin = (n) => path.join(PG_BIN, n);

function fail(msg) {
  console.error('test:db  ' + msg);
  process.exit(1);
}

if (!fs.existsSync(bin('initdb')) || !fs.existsSync(bin('postgres'))) {
  fail(`PostgreSQL server binaries not found in ${PG_BIN}. Install PostgreSQL 16 or set PG_BIN. The database tests did NOT run.`);
}

let runAs = null;
if (typeof process.getuid === 'function' && process.getuid() === 0) {
  const candidates = [process.env.PG_RUN_AS, 'claude', 'postgres', 'nobody'].filter(Boolean);
  runAs = candidates.find((u) => spawnSync('id', ['-u', u]).status === 0) || null;
  if (!runAs) fail('Running as root and no unprivileged user found to run PostgreSQL. Set PG_RUN_AS.');
}

function run(cmd, args, opts = {}) {
  const full = runAs ? ['runuser', ['-u', runAs, '--', cmd, ...args]] : [cmd, args];
  return spawnSync(full[0], full[1], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexora-pg-'));
fs.chmodSync(dir, 0o755);
if (runAs) spawnSync('chown', ['-R', runAs, dir]);
const data = path.join(dir, 'data');
const sock = path.join(dir, 'sock');
fs.mkdirSync(sock);
if (runAs) spawnSync('chown', ['-R', runAs, dir]);

let started = false;
function cleanup() {
  if (started) run(bin('pg_ctl'), ['-D', data, '-m', 'immediate', '-w', 'stop']);
  fs.rmSync(dir, { recursive: true, force: true });
}
process.on('exit', cleanup);

let r = run(bin('initdb'), ['-D', data, '-U', 'postgres', '--auth=trust', '-E', 'UTF8', '--no-sync']);
if (r.status !== 0) fail('initdb failed:\n' + r.stderr);

r = run(bin('pg_ctl'), ['-D', data, '-w', '-l', path.join(dir, 'server.log'), '-o', `-k ${sock} -c listen_addresses= -c fsync=off -c synchronous_commit=off -c full_page_writes=off`, 'start']);
if (r.status !== 0) fail('PostgreSQL did not start:\n' + r.stderr + '\n' + safeRead(path.join(dir, 'server.log')));
started = true;

function safeRead(p) {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return '';
  }
}

function psql(args, label) {
  const out = run(bin('psql'), ['-h', sock, '-U', 'postgres', '-X', '-q', '-v', 'ON_ERROR_STOP=1', ...args]);
  if (out.status !== 0) {
    console.error(`test:db  ${label} failed:\n${out.stderr || out.stdout}`);
    process.exit(1);
  }
  return out.stdout;
}

psql(['-d', 'postgres', '-c', 'create database nexora_test'], 'create database');
const apply = (file) => psql(['-d', 'nexora_test', '-f', file], path.relative(root, file));

// Make the files readable by the unprivileged server user.
const files = (d) => fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith('.sql')).sort().map((f) => path.join(root, d, f));
const tests = files('supabase/tests');
const stub = tests.filter((f) => path.basename(f).startsWith('000_'));
const rest = tests.filter((f) => !path.basename(f).startsWith('000_'));

for (const f of stub) apply(f);
for (const f of files('supabase/migrations')) apply(f);
for (const f of rest) apply(f);

const out = psql(['-d', 'nexora_test', '-At', '-F', '\t', '-c', 'select ok, replace(name, E\'\\n\', \' \'), replace(coalesce(detail, \'\'), E\'\\n\', \' / \') from tap.results order by n'], 'read results');
const rows = out.split('\n').filter(Boolean).map((l) => l.split('\t'));
let failed = 0;
for (const [ok, name, detail] of rows) {
  const pass = ok === 't';
  if (!pass) failed++;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${name}`);
  if (!pass && detail) console.log(`       ${detail}`);
}
console.log(`\n${rows.length - failed} of ${rows.length} database checks passed${failed ? `, ${failed} FAILED` : ''}.`);
if (!rows.length) fail('No database checks ran.');
process.exit(failed ? 1 : 0);
