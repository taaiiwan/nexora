'use strict';
/**
 * A small static file server used by `npm run preview`, `npm run dev` and the
 * browser tests. Serves a directory, falls back to index.html for extension-less
 * paths (so any route loads), and can push a live-reload event to open pages.
 * Nothing here is used in production: deploy `dist/` on any static host.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const RELOAD_SNIPPET =
  '<script>new EventSource("/__reload").onmessage=function(){location.reload()}</script>';

/**
 * @param {{ dir: string, spa?: boolean, liveReload?: boolean }} opts
 * @returns {import('node:http').Server & { reload: () => void }}
 */
function createStaticServer(opts) {
  const dir = path.resolve(opts.dir);
  const spa = opts.spa !== false;
  const clients = new Set();

  const server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (opts.liveReload && url.pathname === '/__reload') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        res.write('retry: 500\n\n');
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { allow: 'GET, HEAD' });
        return res.end();
      }
      const pathname = decodeURIComponent(url.pathname);
      let file = path.resolve(dir, '.' + path.posix.normalize('/' + pathname));
      if (file !== dir && !file.startsWith(dir + path.sep)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      let stat = fs.existsSync(file) ? fs.statSync(file) : null;
      if (stat && stat.isDirectory()) {
        file = path.join(file, 'index.html');
        stat = fs.existsSync(file) ? fs.statSync(file) : null;
      }
      if (!stat) {
        if (spa && !path.extname(pathname)) {
          file = path.join(dir, 'index.html');
          stat = fs.existsSync(file) ? fs.statSync(file) : null;
        }
        if (!stat) {
          res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
          return res.end('Not found');
        }
      }
      const ext = path.extname(file).toLowerCase();
      const type = MIME[ext] || 'application/octet-stream';
      const isHtml = ext === '.html';
      const hashed = /assets\/[^/]+-[A-Za-z0-9]{8}\.[a-z0-9]+$/.test(file.split(path.sep).join('/'));
      const headers = {
        'content-type': type,
        'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
        'x-content-type-options': 'nosniff',
      };
      if (isHtml && opts.liveReload) {
        const html = fs.readFileSync(file, 'utf8').replace('</body>', RELOAD_SNIPPET + '</body>');
        res.writeHead(200, { ...headers, 'content-length': Buffer.byteLength(html) });
        return res.end(req.method === 'HEAD' ? undefined : html);
      }
      res.writeHead(200, { ...headers, 'content-length': stat.size });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    } catch (err) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Server error');
      console.error(err);
    }
  });

  server.reload = () => {
    for (const c of clients) c.write('data: reload\n\n');
  };
  return server;
}

/** Resolves with the port actually bound (pass 0 for any free port). */
function listen(server, port = 0, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve(server.address().port));
  });
}

/**
 * The private (home or office network) IPv4 addresses of this computer, from `os.networkInterfaces()`.
 * Only RFC 1918 ranges are returned: 10/8, 172.16/12 and 192.168/16. Loopback, link-local (169.254) and
 * public addresses are left out, so a printed address is one a phone on the same Wi-Fi could use.
 */
function privateIPv4(interfaces) {
  const out = [];
  for (const [name, list] of Object.entries(interfaces || {})) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal) continue;
      const [x, y] = a.address.split('.').map(Number);
      const isPrivate = x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168);
      if (isPrivate) out.push({ name, address: a.address });
    }
  }
  return out;
}

module.exports = { createStaticServer, listen, privateIPv4, MIME };
