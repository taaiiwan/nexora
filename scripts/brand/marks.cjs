'use strict';
/**
 * Design workbench: draws the simplified Flow Mark at several sizes and
 * colourways so a variant can be judged by eye. Not part of the build.
 *
 *   node scripts/brand/marks.cjs out.png '{"turns":0.55}' '{"turns":0.8,"stroke":10}' ...
 *
 * Each argument is JSON: any of the FlowSpec numbers (turns, radius, phase, u0, u1, width),
 * a partial `shape`, and the mark options (stroke, gap, tip, mirror, samples).
 */
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..', '..');

(async () => {
  const out = path.resolve(process.argv[2] || path.join(root, 'test-results', 'marks.png'));
  const variants = process.argv.slice(3).map((s) => JSON.parse(s));
  if (!variants.length) variants.push({});
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const bundle = await esbuild.build({
    stdin: {
      contents: `import { FLOW, flowDesign } from './src/brand/flow-design.ts'; import { buildMark, markSvg } from './src/brand/flow-mark.ts'; window.B = { FLOW, flowDesign, buildMark, markSvg };`,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'iife',
  });
  const html = `<!doctype html><meta charset=utf-8><body style="margin:0;background:#121212;color:#8a8a8a;font:12px Inter,sans-serif;padding:12px"><script>${bundle.outputFiles[0].text}</script><div id=r></div>`;
  const file = path.join(path.dirname(out), 'marks.html');
  fs.writeFileSync(file, html);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 600 }, deviceScaleFactor: 2 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text());
  });
  await page.goto('file://' + file);
  const info = await page.evaluate((variants) => {
    const r = document.getElementById('r');
    const log = [];
    const colours = [
      { a: '#B09A78', b: '#7F90C8' },
      { a: '#E0C39A', b: '#8A8A8A' },
    ];
    let n = 0;
    for (const v of variants) {
      const spec = { ...window.B.FLOW, shape: { ...window.B.FLOW.shape, ...(v.shape || {}) } };
      for (const k of ['turns', 'radius', 'width', 'phase', 'u0', 'u1']) if (k in v) spec[k] = v[k];
      const design = window.B.flowDesign(spec);
      const opts = {};
      if ('yaw' in v || 'pitch' in v || 'roll' in v) opts.pose = { yaw: v.yaw || 0, pitch: v.pitch || 0, roll: v.roll || 0 };
      for (const k of ['gap', 'mirror', 'samples', 'pad', 'minWidth', 'weight']) if (k in v) opts[k] = v[k];
      const m = window.B.buildMark(design, opts);
      const svg = (px, c) => window.B.markSvg(m, c, { id: 'v' + (n++), extra: 'height="' + px + '" style="width:auto"' });
      const row = colours.map((c) => `<div style="display:flex;align-items:flex-end;gap:22px">${[16, 22, 28, 40, 64, 120, 200].map((px) => svg(px, c)).join('')}</div>`).join('<div style="height:10px"></div>');
      r.insertAdjacentHTML('beforeend', `<div style="display:flex;align-items:flex-end;gap:28px;margin-bottom:22px"><span style="width:210px">${JSON.stringify(v)}<br>crossings ${m.crossings}, ${m.width}x${m.height}</span>${row}</div>`);
      log.push(JSON.stringify(v) + ' crossings ' + m.crossings + ' size ' + m.width + 'x' + m.height + ' pathlen ' + m.paths.map((p) => p.d.length).join('/'));
    }
    return log;
  }, variants);
  console.log(info.join('\n'));
  if (errs.length) console.log('errors', errs);
  await page.screenshot({ path: out, fullPage: true });
  await browser.close();
  console.log('wrote', out);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
