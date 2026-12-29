// True still pictures of the snow, without the loss of the smoothing over time:
//   bash tools/turn.sh node tools/wobble/still.mjs <port> <prefix> name=x:z:up:heading:pitch:hour[:fov],... ['now=;;flat=js'] ['&query']      W=1920 H=1080 FRAMES=30
// AHEAD=forward:right: he, and with him the fine maps, stands that many metres away from the camera. FIX='{"exposure":0.2}' holds numbers of the snow still, to compare dot for dot (a run prints what they were as keep).
// The page is told not to load again when a file changes. up: metres over the drawn snow. PNG, in shots/.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, list, ways = 'now=', query = '&day=clear'] = process.argv, { W = 1920, H = 1080, FRAMES = 30, HOUR } = process.env;
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: +W, height: +H, deviceScaleFactor: 1 } });
let bad = 0;
try {
  const p = await b.newPage(), seen = new Set(), say = t => { t = t.slice(0, 1500); if (!seen.has(t) && seen.size < 12) { seen.add(t); console.log(t); bad = 1; } };
  p.on('pageerror', e => say('ERR ' + (e.stack ?? e))); p.on('console', m => (/error|invalid|fail/i.test(m.text()) || m.type() === 'error') && say(m.text()));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=1${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  for (const one of list.split(',')) for (const way of ways.split(';;')) {
    const [name, v] = one.split('='), at = way.indexOf('='), n = v.split(':').map(Number); if (HOUR) n[5] = +HOUR;
    const [data, told] = await p.evaluate(async ([x, z, up, head, pitch, hour, fov = 71], js, frames, ahead) => {
      const g = game, cam = g.cam, a = head * Math.PI / 180, e = pitch * Math.PI / 180, P = g.play, wait = () => new Promise(requestAnimationFrame), N = globalThis.newSnow;
      g.setHour(hour); g.ui.show('ride'); P.start(x + Math.sin(a) * ahead[0] + Math.cos(a) * ahead[1], z - Math.cos(a) * ahead[0] + Math.sin(a) * ahead[1], a, 0); if (ahead[2]) for (const [k, v] of Object.entries(ahead[2])) { const u = k.split('.').reduce((o, n) => o[n], N); if (typeof v === 'number') Object.defineProperty(u, 'value', { get: () => v, set() {}, configurable: true }); } g.setHour(hour); document.getElementById('tip').style.display = 'none'; P.figure.root.visible = false; P.manual = true;
      g.size.smooth = 1; g.size.scene = 1; g.aa.mayRest = false; g.resize(); g.sharp(1); if (js) new Function('g', 'N', js)(g, N);
      const y = N.play ? g.ground.height(x, z) + up : 0;
      for (let i = 0; i < frames; i++) {
        await wait(); g.sim(0); cam.position.set(x, y, z); cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)); cam.updateMatrixWorld();
        if (i < 2) g.setHour(hour); if (N) N.fast = true; g.terrain.light(g.sky, g.renderer, i < 2); g.frame();
      }
      const el = g.renderer.domElement, c = new OffscreenCanvas(el.width, el.height); c.getContext('2d').drawImage(el, 0, 0);
      const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768));
      await g.renderer.backend.device.queue.onSubmittedWorkDone(); const k = g.sky.key;
      return [btoa(t), `${el.width}x${el.height} high ${g.ground.height(x, z).toFixed(0)} groomed ${g.ground.surface(x, z, 0).toFixed(2)} sun ${g.sky.elevation.toFixed(1)} from ${((Math.atan2(k.x, -k.z) * 180) / Math.PI).toFixed(0)} exposure ${N?.exposure.value.toFixed(3)} filled ${(N?.look.filled.value / N?.look.scale.value).toFixed(2)} faced ${N?.faced.toFixed(2)} there ${N?.there.toFixed(2)} keep ${JSON.stringify(Object.fromEntries(['exposure','look.scale','look.filled'].map(k => [k, k.split('.').reduce((o, n) => o?.[n], N)?.value])))} red ${N?.red?.toFixed(3)}`];
    }, n, way.slice(at + 1), +FRAMES, [...(process.env.AHEAD ?? '0:0').split(':').map(Number), process.env.FIX && JSON.parse(process.env.FIX)]);
    const file = `shots/${pre}_${name}${ways === 'now=' ? '' : '_' + way.slice(0, at)}.png`; writeFileSync(file, Buffer.from(data, 'base64')); console.log(file, told);
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(bad);
