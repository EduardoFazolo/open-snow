// Does shaped snow stay (src/handsnow/keep.js)?   bash tools/turn.sh node tools/check/keep.mjs <port> look|past|many|carry      each about a minute
//   look  he kneels down and builds a small snowman with the game's own hand input; the page is opened again; pictures before and after must match (shots/keep_*.png),
//         and no frame may take longer while it is saved or comes back
//   past  he rides past it at 120 km/h, with it and without, in turns: the same frame times (ALONE=1)
//   many  memory with 1 and with 200 shaped places on the mountain
//   carry a snowman with a carrot, made in the snow of before (?wobble=0), stands on the drifts of today's: shots/keep_5old_*, keep_6new_*
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port = 5311, what = 'look'] = process.argv;
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=960,540'], defaultViewport: { width: 960, height: 540 } }), bad = [];
const p = await b.newPage();
p.on('pageerror', e => bad.push(String(e).slice(0, 400)));
p.on('console', m => m.type() === 'error' && bad.push(m.text().slice(0, 400)));
const open = async (query = '') => {
  const t = Date.now();
  await p.goto(`http://localhost:${port}/?test&scale=0.7&hour=13&day=clear${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  await p.evaluate(async () => {
    const g = game, P = g.play, K = (window.K = { S: P.hands.snow });
    // even open ground, and he looks across the sun
    let X = 2440, Z = 40, most = 0;
    for (let i = -30; i <= 30; i++) for (let k = -30; k <= 30; k++) {
      const x = 2440 + i * 8, z = 40 + k * 8, n = Math.min(...[[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6], [3, 3], [-3, -3]].map(([a, b]) => g.ground.normal(x + a, z + b, P.at.clone()).y));
      if (n > most + 1e-6) (most = n), (X = x), (Z = z);
    }
    const sun = g.sky.key ?? g.terrain.sunDir.value, face = Math.atan2(sun.x, -sun.z) + Math.PI / 2;
    Object.assign(K, { X, Z });
    g.ui.show('ride');
    P.manual = true;
    /** n frames; how(i) before each. Returns what each took the processor, ms. */
    K.run = async (n, how, hidden) => {
      const took = [];
      for (let i = 0; i < n; i++) {
        await new Promise(requestAnimationFrame);
        const t = performance.now();
        how?.(i);
        g.sim(1 / 60);
        if (hidden) P.figure.root.visible = false; // his shadow moves as he breathes
        g.frame();
        took.push(performance.now() - t);
      }
      return took;
    };
    K.numbers = a => { const s = [...a].sort((x, y) => x - y); return { middle: +s[s.length >> 1].toFixed(1), '95 of 100': +s[(s.length * 0.95) | 0].toFixed(1), longest: +s.at(-1).toFixed(1), 'which was number': a.indexOf(s.at(-1)) }; };
    K.saved = () => { const t = [...K.S.keep.tiles.values()]; return t.length > 0 && t.every(t => !t.dirty && !t.saving); };
    K.kb = () => +([...K.S.keep.tiles.values()].reduce((s, t) => s + t.bytes, 0) / 1e3).toFixed(1);
    /** Megabytes of cells, measured ground and surfaces in main memory. */
    K.own = () => {
      const S = K.S, size = a => a?.byteLength ?? 0;
      let n = S.cols.size * 256;
      for (const b of S.clay.blocks.values()) n += size(b.f) + size(b.lab);
      for (const q of S.floor.squares.values()) n += size(q.data);
      for (const q of S.sheets) for (const a of [...Object.values(q.geo.attributes), q.geo.index]) n += size(a.array);
      return +(n / 1e6).toFixed(1);
    };
    /** Round the mountain and back. */
    K.tour = async () => {
      let most = 0;
      for (const [x, z] of K.spots.filter((_, n) => n % 25 === 3)) { P.walker.place(X + x, Z + z, 0); await K.run(40, () => (most = Math.max(most, K.S.clay.blocks.size))); }
      await K.away(3);
      await K.run(120);
      return most;
    };
    K.spots = [];
    for (let i = -7; i <= 7; i++) for (let k = -7; k <= 7; k++) if ((i || k) && K.spots.length < 199) K.spots.push([i * 204.8, k * 204.8]);
    /** He stands at a place, d metres from the middle, and looks at it. */
    K.stand = async (d, down, n = 40, hidden) => {
      const x = X - Math.sin(face) * d, z = Z + Math.cos(face) * d;
      if (P.walking) P.toggleWalk();
      P.start(x, z, face, 0);
      P.rider.vel.set(0, 0, 0);
      if (!P.walking) P.toggleWalk();
      P.walker.place(x, z, face);
      P.walker.pitch = -down;
      P.hands.input.walk = P.hands.input.side = 0;
      return K.run(n, () => { P.walker.pitch = -down; P.walker.yaw = face; }, hidden);
    };
    K.away = async (d = 90) => { P.walker.place(X + d, Z, face); await K.run(20); };
    /** A snowman of 1.2 m without his hands, at once. */
    K.man = async () => {
      await K.stand(1, 0.6, 30);
      const S = K.S, G = g.ground.height(X, Z);
      let s = 7;
      const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
      while (!S.ready(X, Z, 0.6)) S.know(X, Z), await K.run(2);
      for (const [r, low] of [[0.32, 0], [0.22, 0.55], [0.15, 0.95]]) for (let k = 0; k < r ** 3 * 9000; k++) {
        const a = R() * 6.28, q = r * Math.sqrt(R()), x = X + Math.cos(a) * q, z = Z + Math.sin(a) * q, y = S.top(x, z);
        if (y - G < low + 2 * r * Math.sqrt(1 - (q / r) ** 2)) S.do('add', x, y + 0.01, z, 0.09, { seed: k });
        if (k % 8 === 7) await K.run(1);
      }
      S.do('loose');
      while (!K.saved()) await K.run(5);
    };
    /** The same snowman again and again: [[metres east, metres south], ...] from the first, as if made there long ago. */
    K.plant = async spots => {
      const { openStore, marksOf } = await import('/src/handsnow/keep.js'), { pack, unpack, all } = await import('/src/handsnow/pack.js'), { tileOf } = await import('/src/handsnow/clay.js'), S = K.S, store = openStore('open-snow-shaped' + S.store); // where this page keeps it
      K.model ??= await Promise.all([...S.keep.tiles.keys()].map(async n => all(unpack(await store.get(n), S.clay))));
      let many = 0;
      for (const [x, z] of spots) for (const m of K.model) {
        const di = Math.round(x / 20.48) * 160, dk = Math.round(z / 20.48) * 160, move = s => ({ ...s, i: s.i + di / 5, k: s.k + dk / 5 }), blocks = m.blocks.map(b => ({ ...b, i: b.i + di, k: b.k + dk })), n = tileOf(blocks[0].i, blocks[0].k);
        if (S.keep.tiles.has(n)) continue;
        await store.put(n, all(pack({ blocks, fine: m.fine.map(move), rough: m.rough.map(move), marks: marksOf(n, (x, z) => g.ground.height(x, z)) }, S.clay)));
        S.keep.hear({ places: [n] });
        many++;
      }
      return many;
    };
    /** He kneels before the place and heaps snow up on it, each touch where he looks. */
    K.build = async frames => {
      await K.stand(0.95, 0.75, 20);
      const H = P.hands, i = H.input;
      i.kneelHit = true;
      H.size = 1.7;
      const took = await K.run(frames, n => {
        const e = H.eye(P.walker.pos.clone()), f = n / frames, a = n * 0.21, r = 0.16 * (1 - 0.8 * f), y = K.S.top(X, Z) ?? g.ground.height(X, Z), x = X + r * Math.cos(a) - e.x, z = Z + r * Math.sin(a) - e.z;
        if (H.mode === 'kneel') (H.look.yaw = Math.atan2(x, -z)), (H.look.pitch = Math.atan2(y - e.y, Math.hypot(x, z)));
        i.main = n > 40 && f < 0.86;
        i.pack = f > 0.88 && f < 0.98;
      });
      i.main = i.pack = false;
      i.kneelHit = true;
      await K.run(30);
      return took;
    };
  });
  return Date.now() - t;
};
const shot = async name => { const s = await p.evaluate(async () => { await new Promise(requestAnimationFrame); game.frame(); return game.renderer.domElement.toDataURL('image/png'); }); writeFileSync(`shots/keep_${name}.png`, Buffer.from(s.split(',')[1], 'base64')); return s; };
/** How far two pictures are apart: mean and the worst spot of 8 x 8, of 255. */
const apart = (a, c) => p.evaluate(async (a, c) => {
  const get = async s => { const i = await createImageBitmap(await (await fetch(s)).blob()), o = new OffscreenCanvas(i.width, i.height).getContext('2d'); o.drawImage(i, 0, 0); return o.getImageData(0, 0, i.width, i.height); };
  const A = await get(a), C = await get(c), w = A.width, h = A.height, spot = new Float64Array((w >> 3) * (h >> 3));
  let all = 0;
  for (let y = 0; y < h - 7; y++) for (let x = 0; x < w - 7; x++) { const o = 4 * (x + w * y), d = Math.abs(A.data[o + 1] - C.data[o + 1]); all += d; spot[(x >> 3) + (w >> 3) * (y >> 3)] += d / 64; }
  return { mean: +(all / w / h).toFixed(2), worst: +spot.reduce((m, v) => Math.max(m, v), 0).toFixed(1) };
}, a, c);
const settled = () => p.waitForFunction('K.run(1) && K.saved()', { timeout: 20000, polling: 100 });
const memory = async () => {
  const all = {}, mb = v => +(v / 1e6).toFixed(1);
  for (const [n, c] of [['game', await p.createCDPSession()], ...p.workers().filter(w => w.url().includes('clay-work')).map(w => ['second core', w.client])]) {
    for (let i = 0; i < 3; i++) await c.send('HeapProfiler.collectGarbage');
    const u = await c.send('Runtime.getHeapUsage');
    all[n] = { objects: mb(u.usedSize), maps: mb(u.backingStorageSize) };
  }
  return { ...all, ...(await p.evaluate(() => ({ 'shaped snow itself': K.own(), blocks: K.S.clay.blocks.size, chip: +((game.renderer.info.memory.total ?? 0) / 1e6).toFixed(1) }))) };
};
try {
  await open();
  await p.evaluate(() => K.S.forget());
  if (what === 'look') {
    const views = [['near', 1.3, 0.75], ['round', 2.6, 0.45]];
    const work = await p.evaluate(async () => { const t = await K.build(900); return { ...K.numbers(t), blocks: K.S.clay.blocks.size, high: +(K.S.top(K.X, K.Z) - game.ground.height(K.X, K.Z)).toFixed(2) }; });
    console.log('building:', JSON.stringify(work));
    // the frames while it is saved, against as many right after
    const save = await p.evaluate(async () => { K.S.do('pat', K.X, K.S.top(K.X, K.Z), K.Z, 0.1, 0.1); const a = await K.run(150), kb = K.kb(), s = K.saved(), c = await K.run(150); return { saving: K.numbers(a), 'at rest': K.numbers(c), kb, saved: s }; });
    await settled();
    console.log('saving:', JSON.stringify(save), 'KB:', await p.evaluate(() => K.kb()));
    // far away and back: his knee prints are gone then, as they always were. That is the picture to compare with
    const look = async (n, many = 2) => { const out = []; await p.evaluate(() => K.away()); for (const [v, d, down] of views.slice(0, many)) { await p.evaluate((d, down) => K.stand(d, down, 60, true), d, down); out.push(await shot(`${n}_${v}`)); } return out; };
    const first = await look('1before');
    const cells = () => p.evaluate(() => { let h = 0, n = 0; const at = [...K.S.clay.blocks.values()].sort((a, b) => a.i - b.i || a.k - b.k || a.j - b.j); for (const b of at) for (const v of b.f) (h = (Math.imul(h, 31) + Math.round(v * 1e7)) | 0), n++; return `${h} ${n}`; });
    const was = await cells();
    const start = await open();
    const wait = await p.evaluate(async () => { const t = performance.now(); let n = -1, still = 0; await K.stand(20, 0.3, 1); while (still < 40 && performance.now() - t < 15000) { await K.run(1); const m = K.S.parts.size + K.S.cols.size / 1e4; still = m === n && m > 0 && !K.S.wait.size ? still + 1 : 0; n = m; } return Math.round(performance.now() - t); });
    console.log('all of it is there again after', wait, 'ms, the last 40 pictures of it only to be sure (at 120 km/h he needs 4500 ms from where it starts to come)');
    const back = await p.evaluate(async () => { const a = await K.stand(3.2, 0.3, 150), n = K.S.clay.blocks.size; return { 'coming back': K.numbers(a), 'at rest': K.numbers(await K.run(150)), blocks: n }; });
    console.log('opened again in', start, 'ms:', JSON.stringify(back));
    const now = await cells(), then = await look('2after');
    console.log('cells', was === now ? 'exactly the same' : `DIFFER ${was} | ${now}`);
    if (was !== now) bad.push('the cells differ');
    const again = [(await look('3again', 1))[0]];
    for (const [i, [v]] of views.entries()) { const d = await apart(first[i], then[i]), noise = again[i] ? await apart(then[i], again[i]) : 'not taken'; console.log(v, 'before and after:', JSON.stringify(d), ' the same place twice:', JSON.stringify(noise)); }
    const none = await p.evaluate(async () => { K.S.forget(); await K.run(60); return K.S.clay.blocks.size; });
    await shot('4forgotten');
    if (none) bad.push('not forgotten');
  }
  if (what === 'past') {
    console.log(JSON.stringify(await p.evaluate(async () => {
      const g = game, P = g.play, S = K.S, sun = [];
      await K.man();
      const kb = K.kb(), blocks = S.clay.blocks.size, n = g.ground.normal(K.X, K.Z, P.at.clone()), way = Math.atan2(n.x, -n.z), path = [];
      const ride = async keep => {
        if (P.walking) P.toggleWalk();
        const took = await K.run(210, i => {
          if (!i) P.start(K.X, K.Z, way, 34);
          P.rider.input.tuck = 1;
          const v = P.rider.vel, l = Math.hypot(v.x, v.z) || 1; // held at 120 km/h
          (v.x *= 33.4 / l), (v.z *= 33.4 / l);
          if (keep) path.push([P.rider.pos.x - K.X, P.rider.pos.z - K.Z]);
        });
        return took.slice(5);
      };
      await ride(true);
      const spots = [60, 110, 160, 200].map(i => path[i]).map(([x, z]) => [x, z]), withIt = [], without = [], own = [], did = [], terrainHoles = () => g.terrain.dug;
      let mine = 0, seen = 0;
      const pass = S.pass, hear = S.worker.onmessage;
      S.pass = function (...a) { const t = performance.now(); pass.apply(this, a); mine += performance.now() - t; own.push(mine); did.push(`${this.sheets.length} sheets, ${this.parts.size} surfaces, ${this.laid.size} squares of ground${terrainHoles() ? ', open ground' : ''}`); mine = 0; seen = Math.max(seen, this.parts.size); };
      S.worker.onmessage = e => { const t = performance.now(); hear(e); mine += performance.now() - t; };
      await K.plant([[0, 5000]]); // reads the model
      for (let r = 0; r < 5; r++) {
        S.forget();
        await K.run(40);
        without.push(await ride());
        await K.plant(spots);
        own.length = did.length = 0;
        withIt.push(await ride());
        sun.push(Math.max(...own.slice(5)));
      }
      const best = (l, i) => Math.min(...l.map(a => a[i])), more = withIt[0].map((_, i) => best(withIt, i) - best(without, i)); // the best of five: other programs only ever make a picture slower
      return { kb, blocks, speed: Math.round(P.rider.vel.length() * 3.6), 'surfaces drawn': seen, with: K.numbers(withIt.flat()), without: K.numbers(without.flat()), 'same moment, with less without': K.numbers(more), 'the worst moments': more.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 5).map(([v, i]) => `picture ${i}: ${v.toFixed(1)} ms (with ${withIt.map(a => a[i].toFixed(0))}, without ${without.map(a => a[i].toFixed(0))}) ${did[i + 4]} -> ${did[i + 5]}`), 'its own work in a frame, middle': +own.sort((a, b) => a - b)[own.length >> 1].toFixed(2), 'longest of its own work in a frame': sun.map(v => +v.toFixed(2)) };
    }), null, 1));
  }
  if (what === 'carry') {
    const views = [['near', 1.3, 0.75], ['round', 2.6, 0.45], ['low', 3.4, 0.16]], look = async n => { for (const [v, d, down] of views) { await p.evaluate((d, down) => K.stand(d, down, 60, true), d, down); await shot(`${n}_${v}`); } };
    const state = () => p.evaluate(() => { const S = K.S, G = game.play.afoot.height(K.X, K.Z), t = game.play.hands.trim.list; return { blocks: S.clay.blocks.size, high: +(S.top(K.X, K.Z) - G).toFixed(3), 'ground over the survey': +(G - game.ground.height(K.X, K.Z)).toFixed(3), carrots: t.length, 'the carrot over the ground': t[0] && +(t[0].y - game.play.afoot.height(t[0].x, t[0].z)).toFixed(3), 'and in the snow': t[0] && S.clay.at(t[0].x, t[0].y, t[0].z).toFixed(3) }; });
    await open('&wobble=0');
    await p.evaluate(async () => {
      game.play.hands.trim.forget(); K.S.forget(); await K.man();
      const c = K.S.clay, G = game.ground.height(K.X, K.Z), a = Math.PI * 0.25, d = [Math.cos(a), 0, Math.sin(a)], x = K.X + d[0], z = K.Z + d[2], far = c.ray(x, G + 1.05, z, -d[0], 0, -d[2], 2);
      game.play.hands.trim.put('carrot', { x: x - d[0] * far, y: G + 1.05, z: z - d[2] * far }, d);
      await K.run(120);
    });
    console.log('made in the snow of before:', JSON.stringify(await state()));
    await look('5old');
    await open();
    await p.evaluate(async () => { await K.stand(20, 0.3, 1); for (let n = 0; n < 900 && !(K.S.clay.blocks.size && !K.S.wait.size && K.saved()); n++) await K.run(1); });
    const now = await state();
    console.log('the same in the snow of now:', JSON.stringify(now));
    await look('6new');
    if (!(now.blocks > 100 && now.high > 0.9 && now.carrots === 1)) bad.push('it did not come along');
  }
  if (what === 'many') {
    await p.evaluate(async () => { await K.man(); await K.tour(); });
    console.log('  1 snowman :', JSON.stringify(await memory()));
    console.log(JSON.stringify(await p.evaluate(async () => { const n = await K.plant(K.spots); return { 'more places of 4 m written': n, 'most blocks on the way': await K.tour() }; })));
    console.log('200 snowmen :', JSON.stringify(await memory()));
  }
} catch (e) { bad.push(String(e.stack ?? e).slice(0, 600)); } finally { await b.close(); }
console.log(bad.length ? 'KEEP FAILED\n' + bad.slice(0, 5).join('\n') : 'keep ok');
process.exit(bad.length ? 1 : 0);
