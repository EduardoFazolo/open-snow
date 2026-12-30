import { defineConfig } from 'vite';
// One copy of three.js, bundled up front. If a helper is discovered late, Vite makes a second copy and shaders break.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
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
// The maps of a mountain nobody has been to yet on this computer are fetched when its first map is asked for; the page waits, and every map goes to it as soon as it is here.
const maps = {
  name: 'maps',
  configureServer(server) {
    const here = fileURLToPath(new URL('.', import.meta.url)), going = new Map(); // prettier-ignore
    server.middlewares.use(async (req, res, next) => {
      const [, id, name] = /^\/mountains\/([\w-]+)\/maps\/([\w.]+)/.exec(req.url) ?? [],
        file = `${here}mountains/${id}/maps/${name}`,
        list = `${here}mountains/${id}/maps.json`;
      if (!id || existsSync(file) || !existsSync(list)) return next();
      if (!going.has(id)) {
        // Maps of another size than the list says were baked here: they are nobody's to replace.
        const own = Object.entries(JSON.parse(readFileSync(list)).files).some(([n, f]) => existsSync(`${here}mountains/${id}/maps/${n}`) && statSync(`${here}mountains/${id}/maps/${n}`).size !== f.bytes);
        if (own) return next();
        const get = spawn(process.execPath, ['tools/data.mjs', 'need', id], { cwd: here, stdio: 'inherit' });
        going.set(id, true);
        get.on('close', () => going.delete(id));
      }
      while (going.has(id) && !existsSync(file) && !res.destroyed) await new Promise(r => setTimeout(r, 200));
      if (!res.destroyed) next();
    });
  },
};
export default defineConfig({
  plugins: [lab, front, maps],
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
