'use strict';
/**
 * `npm run build` -> dist/
 *   node scripts/build.cjs [--out <dir>]      (or NEXORA_OUT=<dir>, so parallel work does not collide)
 *   node scripts/build.cjs --demo             the browser-only demo, on purpose (tests, local exploration)
 *
 * The default is the PRODUCTION build: the real Supabase backend. It needs
 * NEXORA_SUPABASE_URL and NEXORA_SUPABASE_PUBLISHABLE_KEY and FAILS without them;
 * it never turns into a demo by itself. After bundling, a production build is
 * also checked to contain no demo backend and no demo notices.
 *
 * After bundling it scans the output for anything that looks like a secret
 * (provider keys, JWTs). Credentials must never reach the browser bundle; if
 * one does, the build fails.
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { build } = require('./build-lib.cjs');

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  if (i >= 0) return args[i + 1];
  const eq = args.find((a) => a.startsWith(name + '='));
  return eq ? eq.slice(name.length + 1) : undefined;
};
const demo = args.includes('--demo');
const mode = demo ? 'demo' : 'production';
const outDir = path.resolve(process.cwd(), flag('--out') || process.env.NEXORA_OUT || 'dist');

const SECRET_PATTERNS = [
  [/sk-[A-Za-z0-9_-]{20,}/, 'an API key (sk-...)'],
  [/eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}/, 'a JWT'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
];

function scanForSecrets(dir) {
  const hits = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const abs = path.join(d, e.name);
      if (e.isDirectory()) walk(abs);
      else if (/\.(js|css|html|json|map|svg|txt|webmanifest)$/.test(e.name)) {
        const text = fs.readFileSync(abs, 'utf8');
        for (const [re, what] of SECRET_PATTERNS) if (re.test(text)) hits.push(`${path.relative(dir, abs)} contains ${what}`);
      }
    }
  };
  walk(dir);
  return hits;
}

/** Things that must not be in a production bundle: the demo backend and anything that says "demo" to a person. */
const DEMO_LEFTOVERS = [
  [/nexora\.demo\./, 'the demo storage keys'],
  [/Demo mode/i, 'a "Demo mode" notice'],
  [/Demo reply|demo replies/i, 'a "demo reply" label'],
  [/This is a demo/i, 'a "This is a demo" notice'],
  [/running in demo mode/i, 'demo-mode copy'],
];

function scanForDemo(dir) {
  const hits = [];
  for (const f of fs.readdirSync(path.join(dir, 'assets'))) {
    if (!/\.(js|css)$/.test(f)) continue;
    const text = fs.readFileSync(path.join(dir, 'assets', f), 'utf8');
    for (const [re, what] of DEMO_LEFTOVERS) if (re.test(text)) hits.push(`assets/${f} contains ${what}`);
  }
  return hits;
}

(async () => {
  const t0 = Date.now();
  const result = await build({ outDir, mode });
  const sizes = [];
  for (const f of [result.js, result.css].filter(Boolean)) {
    const buf = fs.readFileSync(path.join(outDir, f));
    sizes.push(`${f}  ${(buf.length / 1024).toFixed(1)} kB (gzip ${(zlib.gzipSync(buf).length / 1024).toFixed(1)} kB)`);
  }
  const hits = scanForSecrets(outDir);
  if (hits.length) {
    console.error('Build failed: secrets in the browser bundle:\n  ' + hits.join('\n  '));
    process.exit(1);
  }
  if (mode === 'production') {
    const left = scanForDemo(outDir);
    if (left.length) {
      console.error('Build failed: a production build must not contain demo code or notices:\n  ' + left.join('\n  '));
      process.exit(1);
    }
  }
  console.log(`Built ${mode} ${path.relative(process.cwd(), outDir) || '.'} in ${Date.now() - t0} ms\n  ${sizes.join('\n  ')}\nNo secrets found in the output.`);
})().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
