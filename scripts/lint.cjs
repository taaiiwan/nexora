'use strict';
/**
 * `npm run lint`: project rules that a type checker cannot see.
 *
 *  colour-literal  Colours live in src/styles/tokens.css (and src/brand/ for
 *                  lighting and drawing code). Elsewhere use var(--token).
 *                  A line may opt out with `lint-allow-colour` (use rarely).
 *  old-brand       The former working name must not appear in anything customer-facing.
 *  secret          Nothing that looks like a key or token may sit in src/ or public/.
 *  unsafe          innerHTML-style sinks, eval and new Function need an explicit
 *                  `lint-allow-unsafe` comment and a reason.
 *  console         No console.log / console.debug in shipped code.
 *  placeholder     No lorem ipsum.
 *  img-alt         Every <img> declares alt (empty alt for decoration).
 *  html            index.html has the Nexora title and the theme colour.
 *  raw-fetch       In server/, only database.ts, providers.ts and bounded-body.ts may call
 *                  fetch (they bound their waits and bodies). Anything else needs `lint-allow-fetch`.
 *
 * Exit code 1 on any finding.
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const problems = [];
const add = (file, line, rule, msg) => problems.push({ file: path.relative(root, file), line, rule, msg });

function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, exts, out);
    else if (exts.includes(path.extname(e.name))) out.push(abs);
  }
  return out;
}

const HEX = /(?<![\w&/#-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![\w-])/;
const COLOUR_FN = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/;
const OLD_BRAND = new RegExp(['quan', 'tanor'].join(''), 'i');
const SECRETS = [
  [/sk-[A-Za-z0-9_-]{20,}/, 'an API key'],
  [/eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}/, 'a JWT'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
];
const UNSAFE = /dangerouslySetInnerHTML|\.innerHTML\s*=|insertAdjacentHTML|document\.write\(|\beval\(|new Function\(/;
const isCommentLine = (t) => t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || t.startsWith('<!--');

const srcFiles = walk(path.join(root, 'src'), ['.ts', '.tsx', '.css']);
const publicFiles = walk(path.join(root, 'public'), ['.html', '.svg', '.json', '.webmanifest', '.txt', '.css', '.js']);

for (const file of [...srcFiles, ...publicFiles]) {
  const rel = path.relative(root, file).split(path.sep).join('/');
  const inSrc = rel.startsWith('src/');
  const colourOk = rel === 'src/styles/tokens.css' || rel.startsWith('src/brand/') || !inSrc;
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');
  lines.forEach((raw, i) => {
    const line = raw.trim();
    const n = i + 1;
    if (OLD_BRAND.test(raw)) add(file, n, 'old-brand', 'the former working name must not appear here');
    for (const [re, what] of SECRETS) if (re.test(raw)) add(file, n, 'secret', `looks like ${what}`);
    if (!inSrc) return;
    if (!colourOk && !isCommentLine(line) && !raw.includes('lint-allow-colour') && (HEX.test(raw) || COLOUR_FN.test(raw))) {
      add(file, n, 'colour-literal', 'use a token (var(--...)) instead of a colour value');
    }
    if (UNSAFE.test(raw) && !raw.includes('lint-allow-unsafe') && !(lines[i - 1] || '').includes('lint-allow-unsafe')) {
      add(file, n, 'unsafe', 'unsafe sink: remove it or justify with a lint-allow-unsafe comment');
    }
    if (/\bconsole\.(log|debug)\(/.test(raw) && !isCommentLine(line)) add(file, n, 'console', 'no console.log in shipped code');
    if (/lorem ipsum/i.test(raw)) add(file, n, 'placeholder', 'no placeholder text');
  });
  if (rel.endsWith('.tsx')) {
    for (const m of text.matchAll(/<img\b[^>]*?>/gs)) {
      if (!/\balt=/.test(m[0])) {
        const line = text.slice(0, m.index).split('\n').length;
        add(file, line, 'img-alt', '<img> needs an alt attribute (alt="" for decoration)');
      }
    }
  }
}

const FETCH_ALLOWED = new Set(['database.ts', 'providers.ts', 'bounded-body.ts']);
const serverFiles = walk(path.join(root, 'server'), ['.ts']);
for (const file of serverFiles) {
  if (FETCH_ALLOWED.has(path.basename(file))) continue;
  fs.readFileSync(file, 'utf8').split('\n').forEach((text, i) => {
    if (/\b(?:fetch|fetchImpl)\s*\(/.test(text) && !text.includes('lint-allow-fetch')) add(file, i + 1, 'raw-fetch', 'Calls to fetch in server/ belong in database.ts or providers.ts, where the wait and the body are bounded.');
  });
}

const indexHtml = path.join(root, 'public', 'index.html');
if (fs.existsSync(indexHtml)) {
  const html = fs.readFileSync(indexHtml, 'utf8');
  if (!/<title>[^<]*Nexora[^<]*<\/title>/.test(html)) add(indexHtml, 1, 'html', '<title> must mention Nexora');
  if (!/name="theme-color"/.test(html)) add(indexHtml, 1, 'html', 'missing theme-color meta');
} else {
  add(indexHtml, 1, 'html', 'public/index.html is missing');
}

if (problems.length) {
  const byFile = new Map();
  for (const p of problems) (byFile.get(p.file) || byFile.set(p.file, []).get(p.file)).push(p);
  for (const [file, list] of byFile) {
    console.error(file);
    for (const p of list) console.error(`  ${p.line}  ${p.rule.padEnd(14)} ${p.msg}`);
  }
  console.error(`\n${problems.length} problem${problems.length === 1 ? '' : 's'} found.`);
  process.exit(1);
}
console.log(`Lint passed (${srcFiles.length + serverFiles.length} source files, ${publicFiles.length} public files).`);
