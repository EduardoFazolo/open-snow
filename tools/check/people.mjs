// People in the village as somebody sees them who stands before them: bash tools/turn.sh node tools/check/people.mjs <port> <prefix> [hours 11,17.6] [who 0,1,2,3,4] ['&day=clear'] [views front,side,behind] [metres 1.5,4]
// The same people each time (?test): the first five near the avenue and the north street whose three sides are free. One sheet a person and hour: a row for each distance, a column for each side. shots/<prefix>_<who>_<hour>.jpg
// LOAD=1: only those with skis or board. ROAD=x:z:yaw puts whoever is looked at there (a bare road, to judge the shadow).
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, hours = '11,17.6', who = '0,1,2,3,4', query = '&day=clear', views = 'front,side,behind', metres = '1.5,4'] = process.argv;
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 200000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 900, height: 900 } });
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 500)));
  p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 600)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=1${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 45000 });
  const n = await p.evaluate(async load => {
    // Everybody is chosen at 17 h and stands still from then on; the hours only change the light.
    const g = game, P = g.play, S = g.resort.people.street;
    g.ui.show('ride'); P.manual = true; g.setHour(11); P.figure.root.visible = false;
    const found = (window.found = []);
    for (const [x, z] of [[-5921, -1100], [-6041, -305], [-5903, -729], [-6005, -173]]) {
      P.start(x, z, 0, 0); P.paused = true; S.at = null;
      const eye = { x, y: g.ground.height(x, z) + 1.7, z };
      for (let i = 0; i < 300; i++) S.update(1 / 60, eye, null, 11, () => true);
      let k = 0;
      for (const q of S.close.filter(q => q.alive && q.far < 90 && !!q.load === load).sort((a, b) => a.far - b.far)) {
        if (k > 1 || found.some(f => f.q.look === q.look)) continue;
        const c = Math.cos(q.yaw), s = Math.sin(q.yaw), free = [[s, -c], [c, s], [-s, c]].every(([u, v]) => [1.5, 4].every(d => S.free(q.x + u * d, q.z + v * d)));
        if (free) found.push({ q: { ...q, g: { state: "stand", members: [] }, aim: null }, at: [x, z] }), k++;
      }
    }
    return found.length;
  }, !!process.env.LOAD);
  console.log('people found', n, await p.evaluate(async () => { const { wear } = await import('/src/people/wear.js').catch(() => ({})); return wear ? found.map(({ q }) => wear(q.look, q.size < 0.9)).map(w => w.hat + ':' + w.code.toString(2)).join(' ') : ''; }));
  for (const hour of hours.split(',').map(Number)) for (const i of who.split(',').map(Number)) {
    const jpg = await p.evaluate(async (hour, i, views, metres, road) => {
      const g = game, P = g.play, R = g.resort, S = R.people.street, E = g.cam, raf = () => new Promise(requestAnimationFrame), { q } = window.found[i % window.found.length];
      if (road) { // the nearest bare road there, three metres clear all round
        let best = 99;
        for (let dx = -30; dx <= 30; dx++) for (let dz = -30; dz <= 30; dz++) { const x = road[0] + dx, z = road[1] + dz, d = Math.hypot(dx, dz); if (d < best && [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].every(([u, v]) => g.ground.ways(x + u, z + v) === 2)) (best = d), (q.x = x), (q.z = z); }
        (q.y = g.ground.height(q.x, q.z)), (q.yaw = road[2]);
      }
      g.setHour(hour); P.start(q.x + 3, q.z, 0, 0); P.paused = true; P.figure.root.visible = false;
      q.vx = q.vy = q.vz = q.spin = 0;
      S.update = () => ((S.close = [q]), S.close); // he alone, held still
      const T = 760, c = new OffscreenCanvas(views.length * T, metres.length * T), k = c.getContext('2d');
      let first = true;
      for (const [row, m] of metres.entries()) for (const [col, view] of views.entries()) {
        const a = q.yaw + ({ front: 0.12, side: Math.PI / 2, behind: Math.PI, half: 0.75 }[view] ?? Number(view)), x = q.x + Math.sin(a) * m, z = q.z - Math.cos(a) * m, y = q.y;
        q.far = m;
        P.at.set(x, y, z);
        E.position.set(x, g.ground.height(x, z) + 1.7, z); E.fov = m < 1.2 ? 40 : m < 3 ? 60 : m < 5 ? 38 : 60; E.updateProjectionMatrix(); E.lookAt(q.x, y + (m < 1.2 ? 1.58 : m < 3 ? 1.28 : 0.9) * q.size, q.z); E.updateMatrixWorld();
        if (first) g.terrain.light(g.sky, g.renderer, true), R.castShadows(g.renderer, g.terrain.sunDir.value, E.position, true);
        for (let n = 0; n < (first ? 40 : 14); n++) { P.at.set(x, y, z); R.update(0, E.position); await raf(); g.frame(); }
        first = false;
        k.drawImage(g.renderer.domElement, col * T, row * T, T, T);
        await g.renderer.backend.device.queue.onSubmittedWorkDone();
      }
      const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.94 })).arrayBuffer()); let t = '';
      for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768));
      return btoa(t);
    }, hour, i, views.split(','), metres.split(',').map(Number), process.env.ROAD?.split(':').map(Number));
    const file = `shots/${pre}_${i}_${String(hour).replace('.', '')}.jpg`;
    writeFileSync(file, Buffer.from(jpg, 'base64')); console.log(file);
  }
} finally { await b.close(); }
