'use strict';
/**
 * Design workbench: renders the Flow Mark designs side by side on the Nexora
 * background so they can be compared by eye. Not part of the build.
 *
 *   node scripts/brand/sheet.cjs out.png [design[:yaw:pitch:roll] ...]
 */
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..', '..');

async function main() {
  const out = path.resolve(process.argv[2] || path.join(root, 'test-results', 'sheet.png'));
  const specs = process.argv.slice(3);
  const jobs = (specs.length ? specs : ['braid', 'nested', 'threaded']).map((s) => {
    const [name, yaw, pitch, roll, size] = s.split(':');
    return { name, yaw: yaw === undefined ? null : +yaw, pitch: pitch === undefined ? null : +pitch, roll: roll === undefined ? null : +roll, size: +(size || 520) };
  });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const bundle = await esbuild.build({
    stdin: {
      contents: `import { createSculpture, buildScene } from './src/brand/sculpture.ts'; import { DESIGNS } from './src/brand/flow-design.ts'; window.Brand = { createSculpture, buildScene, DESIGNS };`,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
  });
  const html = `<!doctype html><meta charset=utf-8><body style="margin:0;background:#121212;color:#8a8a8a;font:12px Inter,sans-serif;display:flex;flex-wrap:wrap;gap:0">
  ${jobs.map((j, i) => `<div style="position:relative"><canvas id="c${i}" style="width:${j.size}px;height:${j.size}px;display:block"></canvas><span style="position:absolute;left:8px;top:6px">${j.name}</span></div>`).join('')}
  <script>${bundle.outputFiles[0].text}</script>`;
  const file = path.join(path.dirname(out), 'sheet.html');
  fs.writeFileSync(file, html);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1560, height: 1100 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('file://' + file);
  const timing = await page.evaluate((jobs) => {
    const t0 = performance.now();
    const res = [];
    jobs.forEach((j, i) => {
      const design = window.Brand.DESIGNS[j.name]();
      const c = document.getElementById('c' + i);
      const t1 = performance.now();
      const sc = window.Brand.createSculpture(c, design, {});
      const t2 = performance.now();
      if (!sc) { res.push(j.name + ': no webgl'); return; }
      sc.resize(1);
      const pose = { ...design.pose };
      if (j.yaw !== null) pose.yaw = j.yaw;
      if (j.pitch !== null) pose.pitch = j.pitch;
      if (j.roll !== null) pose.roll = j.roll;
      sc.render(pose);
      res.push(j.name + ' build+ao ' + Math.round(t2 - t1) + 'ms');
    });
    return res;
  }, jobs);
  console.log(timing.join('\n'));
  if (errors.length) console.log('console:', errors.slice(0, 5));
  await page.screenshot({ path: out, fullPage: true });
  await browser.close();
  console.log('wrote', out);
}
main().catch((e) => { console.error(e); process.exit(1); });
