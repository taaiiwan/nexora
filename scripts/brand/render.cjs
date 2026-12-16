#!/usr/bin/env node
/**
 * npm run brand:render
 *
 * Renders the brand images from code, so they always match the sculpture and
 * the symbol in src/brand:
 *   public/brand/hero-poster.webp, hero-poster-sm.webp   the sculpture, transparent background
 *   public/brand/og-image.png                            social share image (1200x630)
 *   public/favicon.svg, favicon-32.png, apple-touch-icon.png, icon-192.png, icon-512.png, site.webmanifest
 * Needs Chromium with WebGL (Playwright's, via SwiftShader if there is no GPU).
 */
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..', '..');
const pub = path.join(root, 'public');
const esbuild = require('esbuild');
const { chromium } = require('playwright');

const css = fs.readFileSync(path.join(root, 'src/styles/tokens.css'), 'utf8');
const tok = (name) => {
  const m = new RegExp('--nx-' + name + ':\\s*(#[0-9a-fA-F]{6})').exec(css);
  if (!m) throw new Error('Token --nx-' + name + ' not found in tokens.css');
  return m[1];
};
const C = { bg: tok('bg'), deep: tok('bg-deep'), champ: tok('champagne'), bright: tok('champagne-bright'), text: tok('text'), text2: tok('text-2') };

async function main() {
  const bundle = await esbuild.build({
    stdin: {
      contents: `
        import { flowDesign } from './src/brand/flow-design.ts';
        import { createSculpture, buildScene } from './src/brand/sculpture.ts';
        import { buildGlyph, glyphSvg } from './src/brand/flow-glyph.ts';
        import { HERO_POSE, POSTER } from './src/brand/hero.ts';
        window.Brand = { flowDesign, createSculpture, buildScene, buildGlyph, glyphSvg, HERO_POSE, POSTER };`,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true, write: false, format: 'iife', platform: 'browser', absWorkingDir: root,
  });
  const js = bundle.outputFiles[0].text;
  fs.mkdirSync(path.join(pub, 'brand'), { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1100 }, deviceScaleFactor: 1 });
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  await page.setContent('<!doctype html><body style="margin:0;background:transparent"></body>');
  await page.addScriptTag({ content: js });

  const poster = (w, h) => page.evaluate(({ w, h }) => {
    const B = window.Brand;
    const design = B.flowDesign();
    const scene = B.buildScene(design);
    const c = document.createElement('canvas');
    c.style.cssText = 'width:' + w + 'px;height:' + h + 'px';
    document.body.appendChild(c);
    const s = B.createSculpture(c, design, { preserveDrawingBuffer: true }, scene);
    if (!s) throw new Error('This browser has no WebGL, so the sculpture cannot be rendered.');
    s.resize(1);
    s.render(B.HERO_POSE);
    const url = c.toDataURL('image/webp', 0.92);
    s.dispose();
    c.remove();
    return url;
  }, { w, h });
  const save = (file, dataUrl) => fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));

  const P = { w: 1600, h: 1100, sw: 800, sh: 550 };
  const big = await poster(P.w, P.h);
  save(path.join(pub, 'brand/hero-poster.webp'), big);
  save(path.join(pub, 'brand/hero-poster-sm.webp'), await poster(P.sw, P.sh));

  // Symbol as SVG strings.
  const glyph = await page.evaluate(({ a, b }) => {
    const g = window.Brand.buildGlyph();
    return { svg: window.Brand.glyphSvg(g, { a, b }), w: g.width, h: g.height, caps: g.stats.crossings };
  }, { a: C.bright, b: C.champ });
  const inner = glyph.svg.replace(/^<svg[^>]*>/, '').replace('</svg>', '');
  const tile = (size, { rounded = true, scale = 0.62 } = {}) => {
    const gw = size * scale;
    const k = gw / glyph.w;
    const gh = glyph.h * k;
    const rx = rounded ? Math.round(size * 0.22) : 0;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '">' +
      '<rect width="' + size + '" height="' + size + '" rx="' + rx + '" fill="' + C.bg + '"/>' +
      '<g transform="translate(' + ((size - gw) / 2).toFixed(2) + ' ' + ((size - gh) / 2).toFixed(2) + ') scale(' + k.toFixed(4) + ')">' + inner + '</g></svg>';
  };
  fs.writeFileSync(path.join(pub, 'favicon.svg'), tile(64, { scale: 0.7 }));

  const shotSvg = async (svg, size, file, omitBackground) => {
    const p = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await p.setContent('<!doctype html><body style="margin:0;background:transparent">' + svg + '</body>');
    await p.screenshot({ path: file, omitBackground: !!omitBackground, clip: { x: 0, y: 0, width: size, height: size } });
    await p.close();
  };
  await shotSvg(tile(32, { scale: 0.74 }), 32, path.join(pub, 'favicon-32.png'), true);
  await shotSvg(tile(180, { rounded: false, scale: 0.6 }), 180, path.join(pub, 'apple-touch-icon.png'));
  await shotSvg(tile(192, { rounded: false, scale: 0.56 }), 192, path.join(pub, 'icon-192.png'));
  await shotSvg(tile(512, { rounded: false, scale: 0.56 }), 512, path.join(pub, 'icon-512.png'));
  fs.writeFileSync(path.join(pub, 'site.webmanifest'), JSON.stringify({
    name: 'Nexora', short_name: 'Nexora', description: 'Intelligence, organized.',
    start_url: './', display: 'standalone', background_color: C.bg, theme_color: C.bg,
    icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
  }, null, 2) + '\n');

  // Social share image: text on the left, the sculpture on the right.
  const font = fs.readFileSync(path.join(pub, 'fonts/DMSans-Variable.ttf')).toString('base64');
  const og = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await og.setContent(`<!doctype html><meta charset="utf-8"><style>
    @font-face{font-family:'DM Sans';src:url(data:font/ttf;base64,${font}) format('truetype');font-weight:100 1000}
    html,body{margin:0;width:1200px;height:630px;background:${C.bg};font-family:'DM Sans',sans-serif;color:${C.text};overflow:hidden}
    .wrap{position:relative;width:1200px;height:630px;background:radial-gradient(60% 90% at 78% 50%,${C.deep} 0%,${C.bg} 70%)}
    .sc{position:absolute;right:-60px;top:50px;width:820px}
    .t{position:absolute;left:72px;top:150px;width:520px}
    .lock{display:flex;align-items:center;gap:16px;letter-spacing:.2em;font-size:30px;font-weight:500;margin-bottom:46px}
    .lock svg{height:44px;width:auto}
    h1{margin:0;font-weight:400;font-size:64px;line-height:1.05;letter-spacing:-.01em;color:${C.bright}}
    p{margin:24px 0 0;font-size:26px;line-height:1.4;color:${C.text2}}
  </style><div class="wrap"><img class="sc" src="${big}"><div class="t">
    <div class="lock">${glyph.svg.replace('<svg ', '<svg style="height:44px" ')}<span>NEXORA</span></div>
    <h1>Intelligence, organized.</h1><p>All your intelligence. One place.</p></div></div>`);
  await og.evaluate(() => document.fonts.ready);
  await og.screenshot({ path: path.join(pub, 'brand/og-image.png') });

  await browser.close();
  if (problems.length) console.warn('Page problems:', problems.slice(0, 3));
  console.log('Brand images written to public/ (hero posters, og-image, favicons, manifest). Symbol crossings:', glyph.caps);
}
main().catch((e) => { console.error(e); process.exit(1); });
