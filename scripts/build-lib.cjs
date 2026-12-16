'use strict';
/**
 * The Nexora build: esbuild bundles src/main.tsx (JS + the CSS it imports),
 * public/ is copied as is, and public/index.html is completed with the hashed
 * asset names. Output uses RELATIVE urls only, so the site works from any
 * folder or path prefix on a static host (and as a hosted preview).
 *
 * Rules for asset urls (so they keep working after bundling):
 *  - In TSX and index.html refer to public files without a leading slash:
 *    `brand/nexora-flow-hero.webp`.
 *  - In CSS, public files are one folder up from the bundle: `url(../brand/x.webp)`.
 */
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');

/**
 * The real backend is chosen at build time. NEXORA_SUPABASE_URL and
 * NEXORA_SUPABASE_PUBLISHABLE_KEY are PUBLIC values (the project address and the
 * publishable key); both are baked into the browser bundle. Anything else, in
 * particular a secret or service-role key, fails the build. The demo backend is
 * built only when mode is 'demo' (local use and the test suite): a production
 * build with missing values fails instead of falling back.
 * Same rules as src/lib/supabase/config.ts.
 */
function supabaseDefines(env, mode) {
  if (mode === 'demo') return { url: '', key: '', enabled: false };
  if (mode !== 'production') throw new Error('build() needs an explicit mode: "production" or "demo". There is no default, so a build cannot become a demo by accident.');
  const url = (env.NEXORA_SUPABASE_URL || '').trim();
  const key = (env.NEXORA_SUPABASE_PUBLISHABLE_KEY || '').trim();
  if (!url || !key) {
    throw new Error(
      'A production build needs NEXORA_SUPABASE_URL and NEXORA_SUPABASE_PUBLISHABLE_KEY (the project address and the publishable key; both are public values). ' +
        'Set them, or build the browser-only demo on purpose with: node scripts/build.cjs --demo',
    );
  }
  let u;
  try {
    u = new URL(url);
  } catch {
    throw new Error('NEXORA_SUPABASE_URL is not a valid URL.');
  }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) throw new Error('NEXORA_SUPABASE_URL must use https.');
  if (u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '')) {
    throw new Error('NEXORA_SUPABASE_URL must be just the project address, like https://xxxx.supabase.co.');
  }
  if (!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(key)) {
    throw new Error('NEXORA_SUPABASE_PUBLISHABLE_KEY must be a publishable key (sb_publishable_...). Never put a secret or service-role key in the browser build.');
  }
  return { url: u.origin, key, enabled: true };
}

const PUBLIC = path.join(root, 'public');

function copyPublic(outDir) {
  if (!fs.existsSync(PUBLIC)) return;
  const walk = (dir, rel) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      const r = path.join(rel, entry.name);
      if (entry.isDirectory()) {
        fs.mkdirSync(path.join(outDir, r), { recursive: true });
        walk(abs, r);
      } else if (r !== 'index.html') {
        fs.mkdirSync(path.dirname(path.join(outDir, r)), { recursive: true });
        fs.copyFileSync(abs, path.join(outDir, r));
      }
    }
  };
  walk(PUBLIC, '');
}

function writeIndex(outDir, metafile) {
  const outputs = Object.keys(metafile.outputs).map((f) =>
    path.relative(outDir, path.resolve(root, f)).split(path.sep).join('/'),
  );
  const js = outputs.find((f) => /^assets\/app-[^/]+\.js$/.test(f));
  const css = outputs.find((f) => /^assets\/app-[^/]+\.css$/.test(f));
  if (!js) throw new Error('The build produced no app bundle.');
  let html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  if (!html.includes('<!--nexora:js-->')) throw new Error('public/index.html is missing the <!--nexora:js--> marker.');
  html = html
    .replace('<!--nexora:css-->', css ? `<link rel="stylesheet" href="${css}">` : '')
    .replace('<!--nexora:js-->', `<script type="module" src="${js}"></script>`);
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  return { js, css };
}

/**
 * @param {{ mode: 'production' | 'demo', outDir?: string, env?: Record<string,string|undefined>, watch?: boolean, minify?: boolean, onEnd?: (r: {js: string, css?: string}) => void }} opts
 * @returns {Promise<{ js: string, css?: string, dispose: () => Promise<void> }>}
 */
async function build(opts = {}) {
  const outDir = path.resolve(opts.outDir || path.join(root, 'dist'));
  const watch = !!opts.watch;
  const minify = opts.minify ?? !watch;
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  copyPublic(outDir);

  let last = { js: '', css: undefined };
  const htmlPlugin = {
    name: 'nexora-html',
    setup(b) {
      b.onEnd((result) => {
        if (result.errors.length || !result.metafile) return;
        copyPublic(outDir);
        last = writeIndex(outDir, result.metafile);
        if (opts.onEnd) opts.onEnd(last);
      });
    },
  };

  const mode = opts.mode;
  const sb = supabaseDefines(opts.env || process.env, mode);
  const options = {
    absWorkingDir: root,
    entryPoints: { app: 'src/main.tsx' },
    outdir: path.join(outDir, 'assets'),
    entryNames: '[name]-[hash]',
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['es2022'],
    jsx: 'automatic',
    minify,
    sourcemap: watch ? 'inline' : 'linked',
    metafile: true,
    legalComments: 'none',
    // Public files referenced from CSS stay as written (they are copied, not bundled).
    // Image/font extensions only: src/brand/*.ts is real source and must be bundled.
    external: ['../brand/*.webp', '../brand/*.png', '../brand/*.jpg', '../brand/*.svg', '../img/*', '../fonts/*'],
    define: {
      'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production'),
      __NEXORA_DEMO__: mode === 'demo' ? 'true' : 'false',
      'process.env.NEXORA_SUPABASE_URL': JSON.stringify(sb.url),
      'process.env.NEXORA_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(sb.key),
    },
    logLevel: 'warning',
    plugins: [htmlPlugin],
  };

  if (watch) {
    const ctx = await esbuild.context(options);
    await ctx.rebuild();
    await ctx.watch();
    if (fs.existsSync(PUBLIC)) {
      let timer;
      fs.watch(PUBLIC, { recursive: true }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          copyPublic(outDir);
          if (opts.onEnd) opts.onEnd(last);
        }, 60);
      });
    }
    return { ...last, dispose: () => ctx.dispose() };
  }

  await esbuild.build(options);
  return { ...last, backend: mode === 'production' ? 'supabase' : 'demo', dispose: async () => {} };
}

module.exports = { build, root };
