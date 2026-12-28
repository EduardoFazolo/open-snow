// Is any point of the picture not a number, endless, or pitch black where snow lies? He rides turns at places in shade and sun; the light is read before the smoothing and before the camera,
// where such a value is made.   bash tools/turn.sh node tools/check/nan.mjs <port> ['&light=new&day=clear'] [place,place]
import puppeteer from '../chrome.mjs';
const [, , port, query = '&light=new&day=clear', only = ''] = process.argv;
// x, z, compass, metres a second, hour
const PLACES = { patch: [760, -60, 339, 11, 11.5, true], shade: [760, -60, 339, 11, 13.6], early: [-1806, 654, 120, 12, 8.8], edge: [-4231, 331, 350, 12, 11], late: [-4231, 331, 330, 12, 16.5], sun: [-4231, 331, 285, 12, 13], powder: [2440, 40, 200, 12, 12.2], dusk: [-5560, -560, 262, 9, 17.6], night: [-5560, -560, 262, 9, 21], dark: [-3600, -900, 270, 9, 21] };
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=960,540'], defaultViewport: { width: 960, height: 540 } });
const stop = setTimeout(() => (b.process()?.kill(), process.exit(2)), 170000);
let bad = 0;
try {
  const p = await b.newPage();
  p.on('pageerror', e => { console.log('ERR', String(e).slice(0, 400)); bad++; });
  p.on('console', m => { if (m.type() === 'error') { console.log(m.text().slice(0, 600)); bad++; } });
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=0.85${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  for (const [n, at] of Object.entries(PLACES)) {
    if (only && !only.split(',').includes(n)) continue;
    const r = await p.evaluate(async ([x, z, a, v, hour, close]) => {
      const g = game, P = g.play, raf = () => new Promise(requestAnimationFrame), T = g.view.renderTarget, out = { pictures: 0, wrong: 0, black: 0, least: 1e9, first: '', shot: '' }, N = 192;
      g.ui.show('ride'); P.manual = true; g.setHour(hour); g.terrain.light(g.sky, g.renderer, true); if (P.first) P.toggleView(); P.start(x, z, (a * Math.PI) / 180, v);
      const half = h => { const e = (h >> 10) & 31, m = h & 1023; return (h & 32768 ? -1 : 1) * (e === 31 ? (m ? NaN : Infinity) : e ? 2 ** (e - 25) * (1024 + m) : m * 2 ** -24); };
      let dir = null, seen = null;
      for (let i = 0; i < N; i++) {
        const t = i / 60; // close: turns40 of tools/rider/close.mjs, seen from 1.9 m behind him, from second 1.1 to 2.7, every third picture
        Object.assign(P.rider.input, close ? { steer: t % 1.7 < 0.12 ? 0 : (t / 1.7) % 2 < 1 ? 1 : -1, tuck: 1, brake: 0 } : { steer: Math.sin(i / 25), tuck: 0, brake: 0 }); g.sim(1 / 60);
        if (close) {
          if (P.rider.grounded) P.rider.vel.multiplyScalar(1 + (v / Math.max(P.rider.vel.length(), 1) - 1) * 0.05);
          const c = g.cam, d = (dir ??= P.rider.vel.clone()).lerp(P.rider.vel.clone().setY(0), 0.04), f = d.clone().setY(0).normalize(), m = (seen ??= P.at.clone()).lerp(P.at, 0.6);
          c.position.set(m.x - f.x * 1.63 - f.z * 0.95, 0, m.z - f.z * 1.63 + f.x * 0.95); c.position.y = Math.max(m.y + 1, g.ground.height(c.position.x, c.position.z) + 0.6); c.fov = 46; c.updateProjectionMatrix(); c.lookAt(m.x, m.y + 0.75, m.z);
          if (i < 66 || i > 162) continue;
          await raf(); g.frame(); if (i % 3) continue;
        } else {
          if (i % 12 > 1) continue; // two pictures, one looked at
          await raf(); g.frame(); if (i % 12 === 0) continue;
        }
        const w = T.width, h = T.height, d = await g.renderer.readRenderTargetPixelsAsync(T, 0, 0, w, h), row = d.length / h; let wrong = 0, black = 0;
        for (let k = 0; k < h; k += 2) for (let j = 0; j < w; j += 2) {
          const [r1, g1, b1, c4] = [0, 1, 2, 3].map(q => (d instanceof Uint16Array ? half(d[k * row + j * 4 + q]) : d[k * row + j * 4 + q])), c = [r1, g1, b1], l = r1 + g1 + b1;
          if (!Number.isFinite(l) || Math.min(...c) < 0) wrong++; else if (!(c4 < -0.5) && l < (hour > 17 ? 0.00001 : 0.0005)) black++; // a point that rests in this picture (src/taau.js) is empty on purpose; by night everything is a hundredth as bright
        }
        out.pictures++; if (wrong && !out.first) out.first = `${(i / 60).toFixed(1)} s`; out.wrong += wrong; out.black = Math.max(out.black, black);
      }
      out.points = (T.width * T.height) / 4; out.on = globalThis.newSnow?.lit?.(); return out;
    }, at);
    if (r.wrong || r.black > r.points * 0.0005) bad++;
    console.log(`${n.padEnd(7)} ${r.pictures} pictures, not a number or below nothing: ${r.wrong} points${r.first ? ' from ' + r.first : ''}, black: ${r.black} of ${r.points} at most, sun on him ${(r.on ?? 0).toFixed(2)}`);
  }
} finally { clearTimeout(stop); await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]); }
console.log(bad ? 'NOT GOOD' : 'good'); process.exit(bad ? 1 : 0);
