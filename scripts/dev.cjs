'use strict';
/** `npm run dev`: rebuild on change and reload open pages.   PORT=5173 NEXORA_OUT=dist-dev node scripts/dev.cjs */
const path = require('node:path');
const { build, root } = require('./build-lib.cjs');
const { createStaticServer, listen } = require('./static-server.cjs');

(async () => {
  const outDir = path.resolve(root, process.env.NEXORA_OUT || 'dist-dev');
  const server = createStaticServer({ dir: outDir, liveReload: true });
  await build({ mode: 'demo', outDir, watch: true, onEnd: () => server.reload() });
  const port = await listen(server, Number(process.env.PORT || 5173));
  console.log(`Nexora dev server: http://127.0.0.1:${port}  (watching src/ and public/)`);
})().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
