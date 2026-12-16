'use strict';
/**
 * `npm run test:e2e`: real-browser tests.
 *
 *   node scripts/e2e.cjs [filter]      e.g.  node scripts/e2e.cjs landing
 *   E2E_SHOTS=1 node scripts/e2e.cjs   also saves screenshots to test-results/
 *
 * Builds the site once, serves it on a free port, and runs every
 * scripts/e2e/*.e2e.cjs file. A spec exports `async run(env)` where env is
 * { site, browser, lib, check } (see scripts/e2e-lib.cjs).
 */
const fs = require('node:fs');
const path = require('node:path');
const lib = require('./e2e-lib.cjs');

(async () => {
  const filter = process.argv[2] || '';
  const dir = path.join(__dirname, 'e2e');
  const files = (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter((f) => f.endsWith('.e2e.cjs') && f.includes(filter)).sort();
  if (!files.length) {
    console.error('No e2e specs found' + (filter ? ` matching "${filter}"` : '') + '.');
    process.exit(1);
  }
  const results = [];
  const site = await lib.startSite();
  const browser = await lib.launchBrowser();
  try {
    for (const file of files) {
      const spec = file.replace(/\.e2e\.cjs$/, '');
      const check = lib.createChecker(spec, results);
      try {
        await require(path.join(dir, file)).run({ site, browser, lib, check });
      } catch (err) {
        results.push({ spec, title: '(spec crashed)', ok: false, ms: 0, error: String((err && err.stack) || err) });
      }
    }
  } finally {
    await browser.close();
    await site.close();
  }
  let failed = 0;
  let current = '';
  for (const r of results) {
    if (r.spec !== current) {
      current = r.spec;
      console.log(`\n${current}`);
    }
    console.log(`  ${r.ok ? 'ok  ' : 'FAIL'} ${r.title}${r.ok ? `  (${r.ms} ms)` : ''}`);
    if (!r.ok) {
      failed++;
      console.log('       ' + r.error.split('\n').join('\n       '));
      if (r.shot) console.log('       screenshot: ' + path.relative(process.cwd(), r.shot));
    }
  }
  console.log(`\n${results.length - failed} of ${results.length} browser checks passed${failed ? `, ${failed} FAILED` : ''}.`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
