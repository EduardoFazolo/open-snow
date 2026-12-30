// paint.mjs <port> <mountain> <folder> [names]: the game paints its own mountain from straight above, in light that comes evenly from everywhere, without sun, air or clouds.
// The fast map (site/map/) takes its colours from these pictures, so rock, woods and roads look as they do in the game. Every square is painted twice: once as it is (_a) and once
// with the snow made black (_b): the difference is the snow alone, and bake.py knows exactly how much of every point is snow. What is there already is not painted again.
import puppeteer from '../chrome.mjs';
import { existsSync, readFileSync } from 'node:fs';
// The finest squares (n, j) are painted without woods and without houses: so near, real ones stand there (near.js).
const [port, id, dir, only] = process.argv.slice(2), PX = 2048, WIDER = 1.5; // the picture shows more than the square: the ground is drawn in blocks, and those at the rim may be missing
const plan = JSON.parse(readFileSync(`${dir}/plan.json`)).filter(s => (!only || only.split(',').some(n => s.name.startsWith(n))) && !existsSync(`${dir}/${s.name}_b.png`));
const work = [plan.filter(s => !'nj'.includes(s.name[0])), plan.filter(s => 'nj'.includes(s.name[0]))];
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: PX, height: PX, deviceScaleFactor: 1 } });
try {
  for (const [bare, plan] of work.entries()) if (plan.length) await paint(!!bare, plan);
} finally {
  await b.close();
}
process.exit(0);
async function paint(bare, plan) {
  const p = await b.newPage();
  let bad = 0;
  p.on('pageerror', x => (bad++, console.log('ERR', String(x).slice(0, 300))));
  await p.evaluateOnNewDocument(bare => {
    window.WebSocket = class { addEventListener() {} close() {} send() {} };
    const get = window.fetch.bind(window);
    if (bare) window.fetch = async (url, ...a) => {
      const r = await get(url, ...a);
      if (!String(url.url ?? url).includes('control_4m.rgba')) return r;
      const b = new Uint8Array(await r.arrayBuffer());
      for (let i = 2; i < b.length; i += 4) b[i] = 0;
      return new Response(b, { headers: { 'content-length': b.length } });
    };
  }, bare);
  await p.goto(`http://localhost:${port}/?test&level=ultra&day=bright&hour=12.5&walls=0&mountain=${id}`);
  await p.waitForFunction('window.game?.ready', { timeout: 100000 });
  await p.addStyleTag({ content: 'body>*:not(canvas){visibility:hidden!important} canvas{visibility:visible!important}' });
  await p.evaluate(bare => {
    const g = game, t = g.terrain, W = g.play.tracks.wobble, L = W.look;
    const even = () => {
      t.sunColor.value.setRGB(0, 0, 0);
      t.ambient.value.setRGB(1, 1, 1);
      L.sunHere.value.set(0, 0, 0);
      for (const k of ['air', 'mist', 'sea', 'back', 'glowBack', 'skyLean', 'dawn', 'dusk', 'lamps', 'cloudToday']) if (t[k]?.value !== undefined) t[k].value = 0;
      t.passing.value = t.rockShade.value = 1;
      t.rockTint.value.set(1, 1, 1);
      t.beyond.value.set(1, 1, 1);
      L.filled.value = L.scale.value;
      L.tinted.value.setScalar(window.noSnow ? 0 : 1);
    };
    const own = W.relight.bind(W), light = t.light.bind(t);
    W.relight = () => (own(), even());
    t.light = (...a) => (light(...a), even());
    g.clouds.group.visible = false;
    for (const o of g.resort.group.children) if (bare || !o.geometry?.attributes.wall) o.visible = false; // only the houses stay: no ropes, no people
    g.pipeline.outputNode = g.aa.mul(0.5).pow(1 / 2.2);
    g.pipeline.needsUpdate = true;
    window.draw = async (n, noSnow) => {
      window.noSnow = noSnow;
      for (let i = 0; i < n; i++) {
        await new Promise(r => requestAnimationFrame(r));
        g.frame();
        if (i % 4 === 3) await g.renderer.backend.device.queue.onSubmittedWorkDone();
      }
    };
  }, bare);
  const t0 = Date.now();
  let n = 0;
  for (const s of plan) {
    await p.evaluate((s, wider) => {
      const c = game.cam;
      c.position.set(s.x, s.y + s.up, s.z);
      c.up.set(0, 0, -1);
      c.lookAt(s.x, s.y, s.z);
      c.up.set(0, 1, 0);
      c.fov = (2 * Math.atan((s.size * wider) / 2 / s.up) * 180) / Math.PI;
      c.near = 100;
      c.far = 300000;
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
    }, s, WIDER);
    await p.evaluate(() => draw(22, false));
    await p.screenshot({ path: `${dir}/${s.name}_a.png`, optimizeForSpeed: true });
    await p.evaluate(() => draw(14, true));
    await p.screenshot({ path: `${dir}/${s.name}_b.png`, optimizeForSpeed: true });
    if (++n % 20 === 0) console.log(n, 'of', plan.length, Math.round((Date.now() - t0) / 1000), 's');
  }
  console.log('painted', n, 'squares in', Math.round((Date.now() - t0) / 1000), 's', bad ? `${bad} errors` : '');
  await p.close();
}
