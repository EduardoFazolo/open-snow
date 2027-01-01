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
// The picture and the words a link carries with it. They need the address the pages will have, so only tools/publish.mjs gives them.
const card = (site = process.env.VITE_SITE) => {
  if (!site) return '';
  const tags = { 'og:type': 'website', 'og:site_name': 'Snow Trip Simulator', 'og:title': 'Snow Trip Simulator', 'og:description': 'An Open Source snow resort experience', 'og:image': `${site}/site/share.jpg`, 'og:image:width': 1200, 'og:image:height': 630 };
  return Object.entries(tags).map(([k, v]) => `<meta property="${k}" content="${v}">`).join('') + '<meta name="twitter:card" content="summary_large_image">';
};
// The front page is written by site/page.js out of its words and lists, so that all of it, and its first picture, is there before any program.
const front = {
  name: 'front',
  async transformIndexHtml(html, { server }) {
    html = html.replace(/<title>.*?<\/title>/, t => t + card()); // how a link to it looks where somebody posts it
    if (!html.includes('<!--first picture-->')) return html;
    const read = async f => JSON.parse(await readFile(new URL(f, import.meta.url), 'utf8')),
      { head, page } = server ? await server.ssrLoadModule('/site/page.js') : await import(new URL('./site/page.js', import.meta.url).href),
      [ready, first] = await Promise.all([read('./site/ready.json'), read('./site/front.json')]),
      from = (await Promise.all(ready.map(m => read(`./mountains/${m.id}/mountain.json`)))).flatMap(m => m.survey?.from ?? []);
    return html.replace('<!--first picture-->', () => head(first)).replace(/<!--page:.*?-->/, () => page({ ready, front: first, from }));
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
  server: { watch: { ignored: ['**/shots/**', '**/online/**'] } }, // what the tools write: thousands of files no page needs to hear of
  build: {
    target: 'esnext',
    rolldownOptions: {
      input: ['index.html', 'lab.html', 'home.html', 'map.html'],
      // The lazy headset also imports these parts of the ordinary game. Letting the
      // bundler split them again made four more requests even without a headset.
      output: { codeSplitting: { groups: [
        { name: 'three', test: /\/(?:three\/build\/three\.webgpu|src\/shared)\.js$/ },
        // Follow no imports here. The run colours read the mountain, shared with
        // the other pages, which must never pull in the game or three.js.
        { name: 'ride', test: /\/src\/(?:moved|settings|graphics|pace|motion\/(?:carrier|skeleton)|crafts\/sums|ui\/(?:pages|level)|pads|signs)\.js$/, includeDependenciesRecursively: false },
      ] } },
    },
  },
});
