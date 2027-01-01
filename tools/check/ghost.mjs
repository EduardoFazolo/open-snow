// His old runs, with real keys: he rides, presses Tab, and the run rides along; pictures from behind, from the side, from above and of the list; then twenty times Tab in a row.
//   bash tools/turn.sh node tools/check/ghost.mjs <port> <prefix> [at=2440,40,200] [hour=13] [look|many]      pictures: shots/<prefix>_ghost_*.png
//   CRAFT=skis: on skis
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
const [, , port, pre, at = '2440,40,200', hour = '13', part = ''] = process.argv,
  wait = ms => new Promise(r => setTimeout(r, ms));
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1280,720', '--js-flags=--expose-gc'], defaultViewport: { width: 1280, height: 720 } });
let bad = 0;
const check = (n, ok, more = '') => {
  if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'BAD ', n, more, `(${(performance.now() / 1000).toFixed(0)} s)`);
};
try {
  const p = await b.newPage(),
    ask = (f, ...a) => p.evaluate(f, ...a),
    // Seconds of the ride, not of the clock: a slow computer rides slower.
    pass = async ms => { const to = (await ask(() => game.play.time)) + ms / 1000; await p.waitForFunction(t => game.play.time >= t, { polling: 'raf', timeout: 60000 }, to); };
  p.on('pageerror', e => check('no error', false, String(e).slice(0, 400)));
  p.on('console', m => m.type() === 'error' && !/favicon|404|CACHE_OPERATION/.test(m.text()) && check('no error', false, m.text().slice(0, 600)));
  await p.goto(`http://localhost:${port}/?at=${at}&hour=${hour}&scale=${part === 'many' ? 0.6 : 0.85}`);
  await p.waitForFunction('window.game?.ready', { timeout: 110000 });
  await p.click('#go');
  await p.waitForFunction('!game.ui.sight.on', { timeout: 20000 });
  if (process.env.CRAFT) await ask(c => game.play.wear(c), process.env.CRAFT);
  const ride = async (keys, ms) => {
      await p.keyboard.down('w');
      for (const [k, long] of keys) {
        if (k) await p.keyboard.down(k);
        await pass(long);
        if (k) await p.keyboard.up(k);
      }
      if (ms) await pass(ms);
      await p.keyboard.up('w');
    },
    state = () => ask(() => { const g = game.ghosts, a = game.play.at; return { state: g.state, runs: g.runs.length, long: g.writer.long, show: g.body?.mesh.visible, fade: g.body?.fade.value, time: g.time, line: g.line.points, x: a.x, z: a.z, v: game.play.rider.vel.length(), ready: game.play.ready, falling: game.play.falling, begun: game.play.begun, focus: document.activeElement?.tagName }; });
  // A picture from anywhere: the ride stands still, the camera is put by hand.
  const shot = async (name, place) => {
    if (place)
      await ask(async place => {
        game.renderer.setAnimationLoop(null);
        const { at, dir } = game.play, side = [-dir.z, dir.x], g = game.ghosts.body?.place.value, o = place.of === 'ghost' && g ? g : at;
        game.cam.position.set(o.x + dir.x * place.on + side[0] * place.side, 0, o.z + dir.z * place.on + side[1] * place.side);
        game.cam.position.y = Math.max(o.y, game.ground.height(game.cam.position.x, game.cam.position.z)) + place.up;
        game.cam.lookAt(o.x, o.y + (place.aim ?? 0.7), o.z);
        game.ghosts.body?.still();
        game.resort.update(0, game.cam.position);
        for (let i = 0; i < 14; i++) await new Promise(requestAnimationFrame), game.frame();
      }, place);
    await p.screenshot({ path: `shots/${pre}_ghost_${name}.png` });
    if (place) await ask(() => { let last = performance.now(); game.renderer.setAnimationLoop(t => { game.sim(Math.min(Math.max((t - last) / 1000, 0), 0.1)); last = t; game.frame(); }); });
  };
  const from = await ask(() => ({ ...game.play.begun }));
  const push = v => ask(v => { const r = game.play.rider; game.play.ready = false; r.forward(r.vel).multiplyScalar(v); }, v);
  await push(15); // the first metres here are nearly flat
  await ride([['a', 900], ['d', 1500], ['a', 1500], ['d', 1500], ['a', 1500], ['d', 1500], ['a', 1500], ['d', 1500]], 1500);
  const one = await state();
  console.log('     pictures a second', await ask(async () => { let n = 0; const t = performance.now(); while (performance.now() - t < 1000) await new Promise(requestAnimationFrame), n++; return n; }), 'speed', one.v.toFixed(1));
  await p.keyboard.press('Tab');
  await wait(300);
  let s = await state();
  check('Tab: at the beginning, standing, ready', s.ready && s.v < 0.1 && Math.hypot(s.x - from.x, s.z - from.z) < 0.5, JSON.stringify({ x: s.x, z: s.z, v: s.v }));
  check('the run is remembered', s.runs === 1 && one.long > 150, `${one.long.toFixed(0)} m, ${await ask(() => game.ghosts.runs[0]?.bytes.length)} bytes, ${await ask(() => game.ghosts.runs[0]?.name)}`);
  check('the page keeps its focus', s.focus === 'BODY' || s.focus === one.focus, s.focus);
  await push(15);
  await ride([['d', 700], ['a', 900], ['d', 900], ['a', 1200]], 0);
  s = await state();
  check('the ghost rides, the line lies there', s.show && s.line > 50, JSON.stringify({ fade: s.fade, time: s.time, points: s.line }));
  if (part !== 'many') {
  await shot('behind');
  await shot('side', { of: 'ghost', on: 0.5, side: 4.5, up: 1.1 });
  await shot('front', { of: 'ghost', on: 5, side: -2, up: 1.4 });
  await shot('feet', { of: 'ghost', on: 1.5, side: 1.7, up: 1.1, aim: 0.1 });
  await shot('above', { on: -25, side: 12, up: 38, aim: 0 });
  const show = v => ask(async v => (await import('/src/settings.js')).settings.set('ghost.show', v), v);
  await show('none');
  await wait(200);
  check('the setting hides both', await ask(() => !game.ghosts.body?.mesh.visible && !game.ghosts.line.mesh.visible));
  await show('both');
  await p.keyboard.press('m');
  await wait(3500);
  await shot('map');
  const list = () => ask(() => ({ on: game.ghosts.list.on, mode: game.ui.mode, rows: document.querySelectorAll('#runs li').length, acts: document.querySelectorAll('#runs p button').length, line: !!game.ui.marks.run, name: !!document.querySelector('#head strong').checkVisibility({ visibilityProperty: true }) }));
  await p.click('#myruns');
  await wait(900);
  s = await list();
  check('his runs open as a screen of their own', s.on && s.rows > 0 && !s.name, JSON.stringify(s));
  await p.click('#runs li button');
  await wait(2500);
  await shot('list');
  s = await list();
  check('a run shows its line and what can be done with it', s.acts === 3 && s.line, JSON.stringify(s));
  // it lies in the part of the picture that the list leaves free
  const seen = await ask(() => { const v = game.cam.position.clone(), r = document.querySelector('#runs').getBoundingClientRect().right - 60, P = game.ui.marks.run.filter(Boolean).map(q => (v.set(...q).project(game.cam), [(v.x / 2 + 0.5) * innerWidth, (0.5 - v.y / 2) * innerHeight])); return P.filter(([x, y]) => x > r && x < innerWidth && y > 0 && y < innerHeight).length / P.length; });
  check('all of it beside the list', seen > 0.97, seen.toFixed(2));
  await p.keyboard.press('Escape');
  await wait(300);
  s = await list();
  check('Escape closes the list, not the mountain', !s.on && s.mode === 'map' && !s.line, JSON.stringify(s));
  await p.click('#myruns');
  await wait(400);
  await p.mouse.click(1000, 400);
  await wait(300);
  s = await list();
  check('a click beside it closes it and sets nobody down', !s.on && s.mode === 'map', JSON.stringify(s));
  await p.click('#myruns');
  await wait(300);
  await p.keyboard.press('m');
  await p.waitForFunction('!game.ui.sight.on', { timeout: 20000 });
  }
  if (part !== 'look') {
    // Twenty in a row. The longest of the first eight pictures after each Tab (what comes later is riding), and what the page and the chip keep.
    const heap = async () => (await p.evaluate(() => { gc(); gc(); }), (await p.metrics()).JSHeapUsedSize / 1e6),
      chip = () => ask(() => { const m = game.renderer.info.memory; return { geometries: m.geometries, textures: m.textures }; });
    await ask(() => {
      window.T = { after: [], ride: [], now: 99 };
      const back = game.ghosts.restart.bind(game.ghosts);
      game.ghosts.restart = () => { const t = performance.now(), ok = back(); T.cost = Math.max(T.cost ?? 0, performance.now() - t); T.now = 0; T.after.push(0); return ok; };
      let was = 0;
      const look = t => { if (was && T.now++ < 8) T.after[T.after.length - 1] = Math.max(T.after.at(-1), t - was); else if (was) T.ride.push(t - was); was = t; requestAnimationFrame(look); };
      requestAnimationFrame(look);
    });
    let h0, c0;
    for (let i = 0; i < 20; i++) {
      await push(19);
      await ride([[i % 2 ? 'a' : 'd', 500], [i % 2 ? 'd' : 'a', 500]], i % 4 ? 200 : 6500);
      await p.keyboard.press('Tab');
      await wait(450);
      if (i === 3) (h0 = await heap()), (c0 = await chip());
    }
    const h1 = await heap(), c1 = await chip(), t = await ask(() => ({ after: T.after, cost: T.cost, ride: T.ride.sort((a, b) => a - b).at(Math.floor(T.ride.length * 0.99)), worst: T.ride.at(-1) }));
    s = await state();
    check('twenty restarts keep nothing', h1 - h0 < 3 && c1.textures <= c0.textures && c1.geometries <= c0.geometries, `page ${h0.toFixed(1)} -> ${h1.toFixed(1)} MB, chip ${JSON.stringify(c0)} -> ${JSON.stringify(c1)}, ${s.runs} runs`);
    const sorted = [...t.after].sort((a, b) => a - b);
    // On a busy computer single pictures hang while riding too: one of the twenty may, if riding had one as long.
    check('no restart takes longer than two pictures of 60', sorted.at(-2) <= 35 && sorted.at(-1) <= Math.max(35, t.worst), // 33.3, counted in the ticks of a screen with 144 (five of them are 34.7)
      `longest ${sorted.at(-1).toFixed(1)} ms, middle ${sorted[10].toFixed(1)}, the work itself at most ${t.cost.toFixed(1)}, while riding 99 % under ${t.ride.toFixed(1)}, all under ${t.worst.toFixed(1)}; one by one ${t.after.map(v => v.toFixed(0)).join(' ')}`);
    // Falling, and on foot
    await ask(() => { game.play.ready = false; game.play.rider.forward(game.play.rider.vel).multiplyScalar(12); game.play.rider.crash = 1; });
    await wait(700);
    await p.keyboard.press('Tab');
    await wait(300);
    s = await state();
    check('Tab gets him out of a fall', s.ready && !s.falling);
    const n = await ask(async () => (await new Promise((y, no) => { const q = indexedDB.open('open-snow-runs'); q.onsuccess = () => { const r = q.result.transaction('runs').objectStore('runs').getAll(); r.onsuccess = () => y(r.result.map(o => o.bytes.length)); }; q.onerror = no; })));
    check('they are in the browser\'s own store', n.length === s.runs, `${n.length}, ${n.reduce((a, c) => a + c, 0)} bytes`);
  }
} catch (e) {
  check('to the end', false, String(e.stack).slice(0, 500));
} finally {
  await b.close();
}
console.log(bad ? `${bad} BAD` : 'all well');
process.exit(bad ? 1 : 0);
