'use strict';
/**
 * `npm run preview`: serve a built folder.
 *
 *   node scripts/serve.cjs [--dir dist] [--port 4173]
 *   node scripts/serve.cjs --lan --port 3000
 *
 * By default it listens on this computer only (127.0.0.1), so nothing else on the network can reach it.
 * `--lan` makes it listen on every network interface so a phone or laptop on the same Wi-Fi can open it
 * at http://<this computer's address>:<port>. Use it only on a network you trust. It is not an internet
 * setup: do not forward a router port to it.
 *
 * Safety rules in LAN mode:
 *  - read-only (GET and HEAD) and limited to the one folder you serve;
 *  - it refuses to serve a folder that holds package.json or a .env file (the project root), because
 *    that would publish source code and settings. Serve `dist`.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStaticServer, listen, privateIPv4 } = require('./static-server.cjs');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const lan = args.includes('--lan');
const dir = path.resolve(process.cwd(), flag('--dir', process.env.NEXORA_OUT || 'dist'));
const port = Number(flag('--port', process.env.PORT || 4173));
const host = lan ? '0.0.0.0' : '127.0.0.1';

if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`"${flag('--port', '')}" is not a valid port number.`);
  process.exit(1);
}
if (!fs.existsSync(path.join(dir, 'index.html'))) {
  console.error(`${path.relative(process.cwd(), dir) || dir} has no index.html. Run "node scripts/build.cjs" first.`);
  process.exit(1);
}
if (lan) {
  const risky = ['package.json', '.env', '.env.local', '.git'].filter((f) => fs.existsSync(path.join(dir, f)));
  if (risky.length) {
    console.error(`Refusing to share ${dir} on the network: it contains ${risky.join(', ')}. Share the built "dist" folder instead.`);
    process.exit(1);
  }
}

listen(createStaticServer({ dir }), port, host).then((p) => {
  const shown = path.relative(process.cwd(), dir) || '.';
  if (!lan) {
    console.log(`Serving ${shown} at http://127.0.0.1:${p}  (this computer only)`);
    return;
  }
  const addrs = privateIPv4(os.networkInterfaces());
  console.log(`Serving ${shown} on your local network, port ${p}.`);
  if (addrs.length) {
    console.log('Open one of these on a phone or laptop on the same Wi-Fi:');
    for (const a of addrs) console.log(`  http://${a.address}:${p}   (${a.name})`);
  } else {
    console.log('No private network address was found. Check that this computer is connected to Wi-Fi or Ethernet.');
  }
  console.log(`Also on this computer: http://127.0.0.1:${p}`);
  console.log('Anyone on the same network can open it while this runs. Press Ctrl+C to stop. Do not forward a router port to it.');
});
