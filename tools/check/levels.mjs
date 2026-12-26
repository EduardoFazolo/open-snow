// The levels of the page Graphics (src/graphics.js), at three places: a fast ride over a run and through the forest, a slow one along a street of the village.
//   node levels.mjs <port> <prefix> [low,medium,high,ultra] [piste,forest,village]     time of a picture, memory on the graphics chip, and a picture of each
//   node levels.mjs <port> change      twelve levels to and fro in one game: nothing may stay behind on the chip
// Times are for this computer only. Through tools/turn.sh, alone. About half a minute a level.
import puppeteer from '../chrome.mjs';
import { count } from './chip.mjs';
const [, , port = 5173, prefix = 'levels', which = 'low,medium,high,ultra', where = 'piste,forest,village'] = process.argv;
const PLACES = { piste: [-4231, 331, 350, 13.9], forest: [-5045, -1709, 300, 13], village: [-5901, 78, 180, 12.5, 7] }; // x, z, compass, hour, metres a second
const b = await puppeteer.launch({
  headless: true,
  protocolTimeout: 200000,
  args: ['--enable-unsafe-webgpu', '--enable-webgpu-developer-features', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--window-size=1920,1080'],
  defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: +(process.env.DOTS ?? 1) },
});
let bad = 0;
/** Runs in the page before anything else: how long the chip really works on a picture, pass by pass. From the first pass to the last would also count the waiting for the page. */
const passes = () => {
  const E = GPUCommandEncoder.prototype,
    Q = 512;
  const sizes = new WeakMap(),
    see = GPUTexture.prototype.createView;
  GPUTexture.prototype.createView = function (o) {
    const v = see.call(this, o);
    sizes.set(v, `${this.width}x${this.height} ${this.format}`);
    return v;
  };
  const about = o => {
    const a = o.colorAttachments?.[0] ?? o.depthStencilAttachment;
    return a ? (sizes.get(a.view) ?? 'screen') : '';
  };
  let set = null,
    n = 0,
    names = [];
  for (const k of ['beginRenderPass', 'beginComputePass']) {
    const was = E[k];
    E[k] = function (o = {}) {
      if (!set || n + 2 > Q || o.timestampWrites) return was.call(this, o);
      names.push((k === 'beginRenderPass' ? 'draw ' : 'work ') + (o.label || '') + ' ' + about(o));
      const timestampWrites = { querySet: set, beginningOfPassWriteIndex: n, endOfPassWriteIndex: n + 1 };
      n += 2;
      return was.call(this, { ...o, timestampWrites });
    };
  }
  window.chip = async (device, draw) => {
    set = device.createQuerySet({ type: 'timestamp', count: Q });
    n = 0;
    names = [];
    draw();
    const used = set,
      many = n;
    set = null;
    const a = device.createBuffer({ size: Q * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }),
      b = device.createBuffer({ size: Q * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
      e = device.createCommandEncoder();
    e.resolveQuerySet(used, 0, many, a, 0);
    e.copyBufferToBuffer(a, 0, b, 0, Q * 8);
    device.queue.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const t = new BigUint64Array(b.getMappedRange().slice(0)),
      all = names.map((name, i) => [name, Math.max(Number(t[2 * i + 1] - t[2 * i]) / 1e6, 0)]);
    for (const x of [a, b, used]) x.destroy();
    return { ms: all.reduce((s, x) => s + x[1], 0), all };
  };
};
const open = async level => {
  const p = await b.newPage();
  p.on('pageerror', e => (bad++, console.log('ERROR', String(e).slice(0, 300))));
  p.on('console', m => m.type() === 'error' && (bad++, console.log('ERROR', m.text().slice(0, 400))));
  await p.evaluateOnNewDocument(`(${count})();(${passes})()`);
  await p.goto(`http://localhost:${port}/?test&level=${level}`);
  await p.waitForFunction('window.game?.ready', { timeout: 110000 });
  return p;
};
/** Rides from one place for a second and a half and measures the second half. */
const ride = ([x, z, h, hour, speed = 20], times) =>
  (async () => {
    const g = game, P = g.play, { queue } = g.renderer.backend.device, raf = () => new Promise(requestAnimationFrame), mid = a => a.sort((p, q) => p - q)[a.length >> 1];
    g.ui.show('ride');
    P.manual = true;
    g.setHour(hour);
    g.terrain.light(g.sky, g.renderer, true);
    const whole = [], work = [], page = [], parts = {};
    for (let t = 0; t < times; t++) {
      P.start(x, z, (h * Math.PI) / 180, speed);
      let from = 0;
      for (let i = 0; i < 110; i++) {
        await raf();
        if (i === 50) await queue.onSubmittedWorkDone(), (from = performance.now());
        const at = performance.now();
        g.sim(1 / 60);
        g.frame();
        if (i > 50) page.push(performance.now() - at);
      }
      await queue.onSubmittedWorkDone();
      whole.push((performance.now() - from) / 60);
      for (let i = 0; i < 6; i++) {
        await raf();
        g.sim(1 / 60);
        const r = await chip(g.renderer.backend.device, g.frame);
        work.push(r.ms);
        for (const [n, ms] of r.all) parts[n] = (parts[n] ?? 0) + ms / 6 / times;
      }
    }
    await raf();
    g.frame();
    return { whole: Math.min(...whole), chip: mid(work), parts, page: mid(page), mb: [...budget.held.values()].reduce((n, h) => n + h.bytes, 0) / 1e6 };
  })();
if (prefix === 'change') {
  const p = await open('ultra'),
    seen = [];
  for (let i = 0; i <= 12; i++) {
    const level = i % 2 ? ['low', 'medium', 'high'][(i >> 1) % 3] : 'ultra';
    await p.evaluate(l => game.graphics.try(l), level);
    const r = await p.evaluate(`(${ride})(${JSON.stringify(PLACES.piste)}, 1)`);
    seen.push([level, r.mb]);
  }
  const full = seen.filter(s => s[0] === 'ultra').map(s => s[1]),
    more = full.at(-1) - full[1];
  console.log(seen.map(([l, mb]) => `${l} ${mb.toFixed(0)}`).join('  '));
  if (more > 2) bad++;
  console.log(`after twelve changes ${more.toFixed(1)} MB more than after the second: ${more > 2 ? 'SOMETHING STAYS BEHIND' : 'ok'}`);
} else
  for (const level of which.split(',')) {
    const p = await open(level);
    for (const place of where.split(',')) {
      const r = await p.evaluate(`(${ride})(${JSON.stringify(PLACES[place])}, 2)`);
      if (process.env.PARTS) console.log(Object.entries(r.parts).sort((a, b) => b[1] - a[1]).slice(0, 16).map(([n, ms]) => `   ${ms.toFixed(2)} ${n}`).join('\n'));
      const shot = `shots/${prefix}_${level}_${place}.png`;
      await p.screenshot({ path: shot });
      console.log(`${level.padEnd(6)} ${place.padEnd(7)} ${r.whole.toFixed(1).padStart(5)} ms a picture (${(1000 / r.whole).toFixed(0)} fps)   chip ${r.chip.toFixed(1)}   page ${r.page.toFixed(1)}   ${r.mb.toFixed(0)} MB`);
    }
    await p.close();
  }
await b.close();
process.exit(bad ? 1 : 0);
