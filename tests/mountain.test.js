// One folder is one mountain (docs/MOUNTAINS.md): the core knows no place of its own, and on another mountain it asks for nothing of the first one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url)), all = JSON.parse(readFileSync(join(root, 'mountains/index.json'))),
  told = id => JSON.parse(readFileSync(join(root, 'mountains', id, 'mountain.json'))),
  code = readdirSync(join(root, 'src'), { recursive: true }).filter(f => /\.(js|css|html)$/.test(f)).map(f => join('src', f)).concat(readdirSync(root).filter(f => f.endsWith('.html'))),
  text = f => readFileSync(join(root, f), 'utf8'); // prettier-ignore

test('no name of a place, a lift or a run stands in the core', () => {
  for (const id of all) {
    const m = told(id), at = join(root, m.maps?.at ?? `mountains/${id}/maps`, 'resort.json'), data = existsSync(at) ? JSON.parse(readFileSync(at)) : { lifts: [], pistes: [], peaks: [] };
    const names = new Set([m.name, ...(m.places ?? []).map(p => p[0]), ...Object.keys(m.lifts ?? {}), ...(m.park ?? []).map(p => p.name), ...[...data.lifts, ...data.pistes, ...data.peaks].map(d => d.name)]
      .filter(n => n && n.length > 5 && /[A-ZÀ-Ý].*[^A-Za-z]|[À-ÿ]/.test(n))); // two words, or an accent: "Diable" alone could be anything
    assert.ok(names.size > (existsSync(at) ? 3 : 0), id); // without its maps only the places on the map are known
    for (const f of code) { const s = text(f); for (const n of names) assert.ok(!s.includes(n), `${f} names ${n}, a place of ${id}: that belongs in mountains/${id}/`); }
  }
}); // prettier-ignore

test('no fixed place of a mountain stands in the core', () => {
  for (const id of all) {
    const pairs = [], walk = v => {
      if (Array.isArray(v)) { const n = v.filter(x => typeof x === 'number'); for (let i = 1; i < n.length; i++) if (Math.abs(n[i - 1]) >= 300 && Math.abs(n[i]) >= 30) pairs.push([n[i - 1], n[i]]); } // prettier-ignore
      if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk({ ...told(id), maps: 0 });
    assert.ok(pairs.length > 5, id);
    const number = v => String(v).replace('.', '\\.');
    for (const f of code) for (const line of text(f).split('\n')) for (const [a, b] of pairs)
      if (line.includes(a) && new RegExp(`(?<![\\d.])${number(a)}\\s*,\\s*(-?[\\d.]+\\s*,\\s*)?${number(b)}(?![\\d.])`).test(line)) assert.fail(`${f} holds ${a}, ${b}, a place of ${id}: ${line.trim().slice(0, 120)}`); // prettier-ignore
  }
});

test('where the maps lie is known to mountain.json alone', () => {
  for (const f of code) for (const [, at] of text(f).matchAll(/^(?!\s*(?:\/\/|\*|\/\*)).*?['"`](\/?(?:data\/baked|mountains\/[\w-]+)\/[^'"`]*)['"`]/gm))
    assert.ok(f === join('src', 'packed', 'packed.js') || at.startsWith('/mountains/${'), `${f}: ${at}`); // packed.js only says which folder may also come packed
}); // prettier-ignore

test('no second core asks which mountain it is on: it does not know the address of the page', () => {
  const near = f => [...text(f).matchAll(/(?:from\s+|import\s*\(?\s*)['"](\.[^'"]+\.js)['"]/g)].map(m => normalize(join(dirname(f), m[1]))).filter(g => existsSync(join(root, g))), workers = new Set();
  for (const f of code) for (const [, w] of text(f).matchAll(/new Worker\(new URL\('([^']+)'/g)) workers.add(normalize(join(dirname(f), w)));
  assert.ok(workers.size > 3);
  for (const w of workers) { const seen = new Set([w]); for (const f of seen) for (const g of near(f)) seen.add(g); assert.ok(!seen.has(join('src', 'mountain.js')), w); }
}); // prettier-ignore

test('on the example mountain, made of plain sums, nothing of the first one is read, and every map it does not have is made', { timeout: 120000 }, () => {
  execFileSync(process.execPath, [join(root, 'tools/mountain/example.mjs')]);
  // A page without a browser: it writes down what is asked for and gives it from the disk.
  const page = `
    import { readFileSync } from 'node:fs';
    const asked = [];
    globalThis.location = new URL('http://localhost/?mountain=example');
    globalThis.fetch = async url => { const at = new URL(url, location).pathname; asked.push(at); return new Response(readFileSync('.' + at)); };
    const { mountain, belt } = await import('./src/mountain.js'), { mapFiles } = await import('./src/maps.js'), { Ground } = await import('./src/ground.js'), { FarTiles } = await import('./src/far-tiles.js'),
      { bringOwn } = await import('./src/bring.js'), { summit, title, overview } = await import('./src/lay.js'), { sunAt } = await import('./src/daytime.js'), own = await import('./src/resort/own.js');
    const [meta, h, c, far, peak, cover, tiles, rock, stone, crags, pages, bv, bi, bb, tr, tc, lanes, roads, st, ss, data, ways, things] = await mapFiles();
    const ground = new Ground(meta, new Float32Array(h), new Uint8Array(c)), at = summit(ground, data), y = ground.height(...at), run = data.pistes[1].pts[40], T = new Float32Array(tr), first = new Uint32Array(tc);
    ground.pack().around(new Uint16Array(peak), mountain.maps);
    const lane = new Float32Array(lanes), cell = (x, z) => Math.floor((z - meta.north) / 8) * (meta.width >> 2) + Math.floor((x - meta.west) / 8), f = new FarTiles(tiles), eye = [at[0], y + 2, at[1]];
    let astray = 0; // trees that stand in another square than their list says
    const across = Math.ceil(meta.width / 100);
    for (let k = 0; k + 1 < first.length; k++) for (let i = first[k]; i < first[k + 1]; i++) astray += Math.floor((T[i * 4 + 2] - meta.north) / 200) * across + Math.floor((T[i * 4] - meta.west) / 200) !== k;
    const P = new Uint16Array(peak), wide = (x, z) => P[Math.floor((z + 20000) / 10) * 4000 + Math.floor((x + 20000) / 10)] * mountain.maps.wide[1] + mountain.maps.wide[0];
    let off = 0, jump = 0;
    for (let x = meta.west + 700; x < meta.west + 2 * meta.width - 700; x += 61) for (let z = meta.north + 700; z < meta.north + 2 * meta.height - 700; z += 67) off = Math.max(off, Math.abs(wide(x, z) - ground.height(x, z)));
    for (let x = -9000; x < 9000; x += 10) jump = Math.max(jump, Math.abs(wide(x, 40) - wide(x + 10, 40)));
    console.log(JSON.stringify({ asked, name: mountain.name, belt: belt(2000), at, y, sizes: [c, far, peak, cover, rock, stone, lanes, roads].map(a => a.byteLength), pages: pages.byteLength, tiles: tiles.byteLength,
      groomed: ground.surface(...run, 0), beside: lane[cell(...run) * 2], astray, trees: T.length / 4, off, jump, drawn: f.choose(...eye, new Float64Array(20).fill(0).map((_, i) => (i % 4 === 3 ? 1 : 0)), at[0], at[1], 488, 0.001),
      species: await bringOwn('species.png'), built: Object.keys(own.built), title: title(ground, data).from, d: overview(ground, data).d, noon: sunAt(12).elevation }));`,
    { status, stdout, stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', page], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }); // prettier-ignore
  assert.equal(status, 0, stderr.slice(-3000));
  const got = JSON.parse(stdout.trim().split('\n').at(-1)), W = 1300, H = 1552;
  assert.ok(got.asked.length >= 5 && got.asked.every(a => a.startsWith('/mountains/example/')), got.asked.join(' '));
  assert.equal(got.name, 'Example Mountain'), assert.equal(got.belt, 725), assert.equal(got.species, null), assert.deepEqual(got.built, []);
  assert.deepEqual(got.sizes, [W * H, 32e6, 32e6, 16e6, 16e6, 16e6, (W * H) / 2, (W * H) / 2]);
  assert.equal(got.pages, Math.ceil(W / 32) * Math.ceil(H / 32) * 2), assert.equal(got.tiles, 4718520);
  assert.ok(got.y > 950, 'he begins at the top'), assert.ok(got.groomed > 0.9 && Math.abs(got.beside) < 8, 'a run is groomed and has its middle');
  assert.equal(got.astray, 0), assert.ok(got.trees > 20000);
  assert.ok(got.off < 12, `the wide map lies ${got.off} m off the near one`), assert.ok(got.jump < 25, `a step of ${got.jump} m in the land beyond`);
  assert.ok(got.drawn > 100 && got.drawn < 4096, `${got.drawn} tiles`), assert.ok(got.noon > 2 && got.noon < 7, `the sun of the far north stands low: ${got.noon}`);
});

test('the largest resorts there are fit: 400 000 points of runs, and the same middle as the few at its corners', async () => {
  const { middle, title, overview } = await import('../src/lay.js'),
    ground = { height: () => 2000 },
    corners = [[-7000, -3000], [5000, 9000]], // prettier-ignore
    many = Array.from({ length: 400000 }, (_, i) => corners[i % 2]);
  assert.deepEqual(middle(ground, { pistes: [{ pts: many }] }), middle(ground, { pistes: [{ pts: corners }] }));
  assert.deepEqual(middle(ground, { pistes: [{ pts: corners }] }), { x: -1000, z: 3000, half: 6000 });
  title(ground, { pistes: [{ pts: many }] }), overview(ground, { pistes: [{ pts: many }] });
});

test('he begins on a marked run; on a line through open country only where nothing else goes down', async () => {
  const { start } = await import('../src/lay.js'),
    ground = { height: (x, z) => 3000 - 0.3 * z },
    line = (x, z, level) => ({ kind: 'downhill', level, pts: [[x, z], [x, z + 1000]] }), // prettier-ignore
    open = line(0, 0, 'freeride'),
    run = line(500, 600, 'advanced');
  assert.equal(start(ground, { pistes: [open, run] }).x, 500);
  assert.equal(start(ground, { pistes: [open] }).x, 0);
});
