'use strict';
/**
 * Packages a finished production build (dist/) for Vercel using the Build Output API,
 * so nothing generated has to be committed:
 *
 *   .vercel/output/config.json                 version 3, security headers
 *   .vercel/output/static/                      the site (a copy of dist/)
 *   .vercel/output/functions/api/<route>.func/  the chat server, one self-contained file per route
 *
 * Run by Vercel as:  node scripts/build.cjs && node scripts/build-vercel.cjs
 *
 * The server (server/vercel.ts) reads its settings from Vercel environment variables at run time:
 * SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, and the model provider's AI_* settings.
 * None of them is written into any file here; a bundle that looks like it contains a key fails the build.
 *
 *   node scripts/build-vercel.cjs [--dist <dir>] [--out <dir>]
 */
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const flag = (n, d) => {
  const i = args.indexOf(n);
  return i >= 0 ? path.resolve(process.cwd(), args[i + 1]) : d;
};
const dist = flag('--dist', path.join(root, 'dist'));
const out = flag('--out', path.join(root, '.vercel', 'output'));

const ROUTES = ['health', 'chat/send', 'chat/retry', 'account/delete'];

/**
 * The platform's time limit for one API call, in seconds. It must be LONGER than the longest the app
 * itself can wait, so the app's own timeouts (clear messages, nothing half-stored) always fire first:
 * sign-in check + three database calls (4 x 15 s) + the longest allowed model wait (AI_TIMEOUT_MS
 * maximum, 120 s) = 180 s, plus a margin. tests/vercel-config.test.ts checks this sum against the code.
 */
const MAX_DURATION_SECONDS = 200;

const HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

async function main() {
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error(`${path.relative(process.cwd(), dist)} has no index.html. Run "node scripts/build.cjs" first.`);
  const result = await esbuild.build({
    absWorkingDir: root,
    entryPoints: ['server/vercel.ts'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: ['node20'],
    minify: true,
    legalComments: 'none',
    logLevel: 'warning',
  });
  const code = result.outputFiles[0].text;
  if (/sk-[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{15,}\.eyJ/.test(code)) throw new Error('The server bundle contains something that looks like a key.');

  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'static'), { recursive: true });
  fs.cpSync(dist, path.join(out, 'static'), { recursive: true });
  fs.writeFileSync(
    path.join(out, 'config.json'),
    JSON.stringify({ version: 3, routes: [{ src: '/(.*)', headers: HEADERS, continue: true }, { handle: 'filesystem' }] }, null, 2),
  );
  for (const r of ROUTES) {
    const dir = path.join(out, 'functions', 'api', `${r}.func`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.mjs'), code);
    fs.writeFileSync(
      path.join(dir, '.vc-config.json'),
      JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: MAX_DURATION_SECONDS }, null, 2),
    );
  }
  console.log(`Packaged ${path.relative(process.cwd(), dist)} and ${ROUTES.length} API routes (${(code.length / 1024).toFixed(1)} kB each) into ${path.relative(process.cwd(), out)}`);
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  });
}

module.exports = { MAX_DURATION_SECONDS };
