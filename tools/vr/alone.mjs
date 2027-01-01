// The game as the browser INSIDE a headset sees it (a Quest 2): its name, its weaker chip, its own clock. Presses "Enter VR" like he does and says when the first picture stands there.
//   AHEAD=86400 bash tools/turn.sh node tools/vr/alone.mjs <port> [gpu|gl] [prefix] ['&query']      half a minute
// SLOW=<seconds>: every program he needs after the press takes that much longer, as on a small chip (so the waiting picture is seen). LOST=<seconds>: the chip is taken away that long after the press. GONE=1: the headset never gives a surface.
import { mkdirSync } from 'node:fs';
import puppeteer from '../chrome.mjs';
import { count } from '../check/chip.mjs';
const [, , port, way = 'gpu', prefix = 'alone', query = ''] = process.argv,
  { LOST, GONE, SLOW = 0 } = process.env,
  wait = s => new Promise(r => setTimeout(r, s * 1000)),
  bad = [];
setTimeout(() => (console.log('too slow'), process.exit(2)), 115000).unref();
mkdirSync('shots/vr', { recursive: true });
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: null }),
  p = await b.newPage(),
  cdp = await p.createCDPSession();
// The Quest's browser asks for the pages of a computer, and says it is none.
await cdp.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64; Quest 2) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/156.0.0.0.0 Chrome/148.0.0.0 VR Safari/537.36', platform: 'Linux x86_64',
  userAgentMetadata: { platform: 'Linux', platformVersion: '', architecture: '', model: 'Quest 2', mobile: false, brands: [] } });
await p.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
const since = () => (pressed ? ((Date.now() - pressed) / 1000).toFixed(1) + ' s after the press: ' : 'before the press: ');
let pressed = 0;
p.on('pageerror', e => bad.push(since() + String(e.stack ?? e).slice(0, 400)));
p.on('console', m => { if (m.type() === 'error' || /INVALID_|validation error|Could not enter|failed/i.test(m.text())) bad.push(since() + m.text().slice(0, 400)); });
await p.evaluateOnNewDocument(count);
await p.evaluateOnNewDocument(() => {
  const has = Object.getOwnPropertyDescriptor(GPUAdapter.prototype, 'features').get;
  Object.defineProperty(GPUAdapter.prototype, 'features', { get() { return new Set([...has.call(this)].filter(x => !['float32-filterable', 'bgra8unorm-storage', 'atomic-vec2u-min-max', 'subgroup-size-control', 'texture-compression-unaligned'].includes(x))); } });
  let lose;
  const lost = new Promise(r => (lose = r));
  Object.defineProperty(GPUDevice.prototype, 'lost', { get: () => lost });
  window.lose = device => { device.destroy(); lose({ reason: 'unknown', message: 'taken away by the check' }); };
  Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 });
  // every sending and its largest number of pieces
  const send = GPUQueue.prototype.submit;
  window.sent = { most: 0, n: 0 };
  GPUQueue.prototype.submit = function (work) { sent.n++; sent.most = Math.max(sent.most, work.length); return send.call(this, work); };
  window.made = [];
  for (const k of ['createRenderPipeline', 'createComputePipeline', 'createRenderPipelineAsync', 'createComputePipelineAsync']) {
    const f = GPUDevice.prototype[k];
    GPUDevice.prototype[k] = function (d) { made.push([performance.now(), k.slice(6), d.label]); const o = f.call(this, d); return window.slow && k.endsWith('Async') ? o.then(o => new Promise(r => setTimeout(r, slow * 1000, o))) : o; };
  }
});
const t0 = Date.now();
await p.goto(`http://localhost:${port}/?vr=pretend&wait${way === 'gl' ? '&gl' : ''}${query}`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction('window.game?.ready', { timeout: 90000, polling: 100 });
console.log('ready', ((Date.now() - t0) / 1000).toFixed(1), 's;', await p.evaluate(() => {
  const g = game;
  return JSON.stringify({ level: g.graphics.level, found: g.graphics.own.get('graphics.found'), maps: g.graphics.maps, plain: !g.aa._squares || !!g.aa.plain, sent, chip: Math.round([...budget.held.values()].reduce((a, o) => a + o.bytes, 0) / 1048576) });
}));
await wait(4);
const before = await p.evaluate(() => { made.length = 0; sent.most = 0; return { chip: Math.round([...budget.held.values()].reduce((a, o) => a + o.bytes, 0) / 1048576), level: game.graphics.level }; });
console.log('title after 4 s', JSON.stringify(before));
await p.evaluate(({ LOST, GONE, SLOW }) => {
  window.slow = +SLOW;
  window.seen = { press: performance.now(), frames: [], light: [] };
  if (GONE) XRGPUBinding.prototype.getViewSubImage = () => { throw new DOMException('Unable to acquire the WebGPU projection layer texture', 'InvalidStateError'); };
  if (LOST) setTimeout(() => { seen.lost = performance.now(); lose(game.renderer.backend.device); }, LOST * 1000);
  const tiny = document.createElement('canvas'), k = tiny.getContext('2d', { willReadFrequently: true });
  tiny.width = 2; tiny.height = 1;
  const ask = navigator.xr.requestSession;
  navigator.xr.requestSession = async function (...a) {
    const s = (window.session = await ask.apply(this, a)), draw = s.draw;
    s.draw = function (t) {
      draw.call(this, t);
      if (!s.canvas?.isConnected) return;
      k.drawImage(s.canvas, 0, 0, 2, 1); // in the same step: later the browser has taken it away
      const d = k.getImageData(0, 0, 2, 1).data, now = performance.now();
      if (game.vr?.ready) seen.ready ??= now;
      seen.frames.push(now);
      seen.light.push([d[1], d[5]]);
    };
    return s;
  };
}, { LOST, GONE, SLOW });
pressed = Date.now();
await p.click('#vr');
for (const s of [0.5, 1, 4, 8]) {
  await wait(s - (wait.last ?? 0)); wait.last = s;
  await p.screenshot({ path: `shots/vr/${prefix}_${s}.jpg`, quality: 90 });
}
if (await p.evaluate(() => !!game.vr?.on)) { // the board of choices
  await p.evaluate(() => void (session.inputSources[1].gamepad.buttons[5].value = 1));
  await wait(0.6);
  await p.screenshot({ path: `shots/vr/${prefix}_menu.jpg`, quality: 90 });
}
console.log(JSON.stringify(await p.evaluate(() => {
  const { press, frames, light } = seen, first = light.findIndex(l => l[0] > 12 && l[1] > 12), gaps = frames.slice(1).map((t, i) => t - frames[i]);
  return { on: !!game.vr?.on, mode: game.ui.mode, says: document.querySelector('#vr')?.textContent, frames: frames.length, 'first light after ms': first < 0 ? null : Math.round(frames[first] - press), 'black pictures': light.filter(l => l[0] <= 12 || l[1] <= 12).length,
    'mountain after ms': seen.ready && Math.round(seen.ready - press), said: document.querySelector('#vrsays')?.textContent, stands: document.querySelector('#stop')?.innerText, 'longest stop ms': Math.round(Math.max(0, ...gaps)), 'made after the press': made.length, names: [...new Set(made.map(m => m[2] || m[1]))].slice(0, 30), sent, eye: [game.renderer.domElement.width, game.renderer.domElement.height], share: game.size.share, scene: game.size.scene,
    chip: Math.round([...budget.held.values()].reduce((a, o) => a + o.bytes, 0) / 1048576), last: light.at(-1) };
}), null, 1));
console.log(bad.length ? 'ERRORS ' + bad.length + '\n' + [...new Set(bad)].slice(0, 8).join('\n') : 'no error');
await Promise.race([b.close(), wait(4)]);
process.exit(bad.length ? 1 : 0);
