import { defineConfig } from 'vite';
// One copy of three.js, bundled up front. If a helper is discovered late, Vite makes a second copy and shaders break.
import { writeFile } from 'node:fs/promises';
// The sound lab saves its faders straight into the game. Only on this computer, only while developing, only a list of numbers.
const lab = {
  name: 'sound-lab',
  configureServer(server) {
    server.middlewares.use('/lab/mix', (req, res) => {
      const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress),
        from = req.headers.origin;
      if (req.method !== 'POST' || !local || (from && new URL(from).host !== req.headers.host)) {
        res.statusCode = 403;
        return res.end();
      }
      let body = '';
      req.on('data', d => {
        body += d;
        if (body.length > 2e4) req.destroy();
      });
      req.on('end', async () => {
        try {
          const m = JSON.parse(body),
            n = o =>
              Object.fromEntries(
                Object.entries(o).map(([k, v]) => {
                  if (!/^[a-z_]+$/.test(k) || !Number.isFinite(v)) throw Error('bad');
                  return [k, v];
                }),
              );
          await writeFile(
            new URL('./src/sound/mix.json', import.meta.url),
            JSON.stringify({ master: +m.master, groups: n(m.groups), layers: n(m.layers) }, null, 2) + '\n',
          );
          res.end('ok');
        } catch {
          res.statusCode = 400;
          res.end();
        }
      });
    });
  },
};
export default defineConfig({
  plugins: [lab],
  resolve: { dedupe: ['three'] },
  optimizeDeps: {
    include: [
      'three',
      'three/webgpu',
      'three/tsl',
      'three/addons/tsl/display/BloomNode.js',
      'three/addons/tsl/utils/TAAUtils.js',
      'three/addons/math/Halton.js',
      'three/addons/utils/Reprojection.js',
    ],
  },
  build: { target: 'esnext', rolldownOptions: { input: ['index.html', 'lab.html'] } },
});
