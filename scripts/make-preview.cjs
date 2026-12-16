'use strict';
/**
 * `node scripts/make-preview.cjs` -> preview/index.html + preview/manifest.json
 *
 * Turns the built site (dist/) into what the hosted-preview publisher needs:
 * a page FRAGMENT (the host wraps it in its own document skeleton, so no
 * <html>/<head>/<body> here) and the list of files that sit next to it.
 * Run `npm run build` first. Output is relative URLs only, so the same build
 * works from any folder.
 *
 * The hosted preview is a convenience for looking at the site. Nothing in it
 * is production: the demo backend keeps everything in the viewer's browser.
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const out = path.join(root, 'preview');

const indexPath = path.join(dist, 'index.html');
if (!fs.existsSync(indexPath)) {
  console.error('dist/index.html not found. Run `npm run build` first.');
  process.exit(1);
}
const html = fs.readFileSync(indexPath, 'utf8');

const pick = (re, what) => {
  const m = html.match(re);
  if (!m) throw new Error(`dist/index.html has no ${what}; the preview script needs updating.`);
  return m[1];
};

const firstPaintStyle = pick(/<style>([\s\S]*?)<\/style>/, 'first-paint <style>');
const cssHref = pick(/<link rel="stylesheet" href="([^"]+)">/, 'stylesheet link');
const jsSrc = pick(/<script type="module" src="([^"]+)"><\/script>/, 'module script');
const root_ = pick(/(<div id="root">[\s\S]*?<\/div>)/, '#root element');

const fragment = `<title>Nexora</title>
<style>${firstPaintStyle}</style>
<link rel="stylesheet" href="${cssHref}">
${root_}
<script type="module" src="${jsSrc}"></script>
`;

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), fragment);

// Everything in dist/ except the page itself and source maps, keyed by its published path.
const files = {};
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs);
    else {
      const rel = path.relative(dist, abs).split(path.sep).join('/');
      if (rel !== 'index.html' && !rel.endsWith('.map')) files[rel] = rel;
    }
  }
};
walk(dist);
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ root: dist, files }, null, 2));
console.log(`preview/index.html written. ${Object.keys(files).length} supporting files listed in preview/manifest.json (root: dist).`);
