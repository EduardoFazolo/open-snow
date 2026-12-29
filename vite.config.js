import { defineConfig } from 'vite';
// One copy of three.js, bundled up front. If a helper is discovered late, Vite makes a second copy and shaders break.
import { readFile, writeFile } from 'node:fs/promises';
// The sound lab saves its faders straight into the game.
const lab = {
  name: 'sound-lab',
  configureServer(server) {
    server.middlewares.use('/lab/mix', (req, res) => {
      if (req.method !== 'POST') {
        res.statusCode = 405;
        return res.end();
      }
      let body = '';
      req.on('data', d => {
        body += d;
      });
      req.on('end', async () => {
        try {
          const m = JSON.parse(body),
            n = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +v]));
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
// The front page has its first picture in the page itself, so that it comes before any program: that of the first mountain in site/ready.json.
const front = {
  name: 'front',
  async transformIndexHtml(html) {
    if (!html.includes('<!--first picture-->')) return html;
    const [m] = JSON.parse(await readFile(new URL('./site/ready.json', import.meta.url), 'utf8')), at = m && `/maps/${m.id}/`, tall = '(max-aspect-ratio:1/1)'; // prettier-ignore
    if (!m) return html;
    return html
      .replace('<!--first picture-->', `<link rel="preload" as="image" fetchpriority="high" href="${at}tall.webp" media="${tall}"><link rel="preload" as="image" fetchpriority="high" href="${at}wide.webp" media="not all and ${tall}">`)
      .replace('<!--first view-->', `<picture data-id="${m.id}"><source srcset="${at}tall.webp" media="${tall}"><img class="on" src="${at}wide.webp" alt="" fetchpriority="high" decoding="async"></picture>`);
  },
};
export default defineConfig({
  plugins: [lab, front],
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
  build: { target: 'esnext', rolldownOptions: { input: ['index.html', 'lab.html', 'home.html', 'map.html'] } },
});
