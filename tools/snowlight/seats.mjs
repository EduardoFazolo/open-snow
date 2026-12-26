// The same seats in the old light and in the new one, taken in one page load each, and how bright the ground lies there.
//   bash tools/turn.sh node tools/snowlight/seats.mjs <port> <prefix> [seat,seat|all] ['&light=new'] ['js || js']     (several scripts: pictures get _1, _2 ...)
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
const [, , port, pre, list = 'all', query = '', js = ''] = process.argv;
mkdirSync('shots/light', { recursive: true });
// see: x, z, compass, pitch, eye height. ride: x, z, compass, speed, seconds
export const SEATS = {
  run9: { see: [-4231, 331, 330, -14, 1.7], hour: 9 }, run13: { see: [-4231, 331, 330, -14, 1.7], hour: 13 }, run16: { see: [-4231, 331, 330, -14, 1.7], hour: 16.5 },
  deep: { see: [2440, 40, 215, -14, 1.7], hour: 13.9 }, forest: { see: [-4830, 830, 240, -6, 1.7], hour: 13 },
  carve: { ride: [-4231, 331, 350, 14], s: 3, first: true, hour: 13 }, behind: { ride: [2440, 40, 200, 12], s: 3, hour: 12 },
  village: { see: [-5897, 74, 180, -3, 1.7], hour: 12.5 }, night: { see: [-5897, 74, 180, 4, 1.7], hour: 21 },
  misty: { see: [-4231, 331, 330, -14, 1.7], hour: 11, day: 'misty' }, low: { see: [-5360, 76, 235, -12, 1.7], hour: 15.6 }, peaks: { see: [2440, 40, 20, -3, 30], hour: 10.5 },
  close: { see: [-4234, 330, 285, -38, 1.2], hour: 13 }, snowing: { see: [-4231, 331, 350, -8, 1.7], hour: 13.4, day: 'snowing' }, start: { see: [-4231, 331, 350, -8, 1.7], hour: 13.4, day: 'misty' }, lumps: { see: [-4231, 331, 285, -30, 1.7], hour: 13 },
  stop: { ride: [-4231, 331, 350, 16], s: 3, stop: 0.55, hour: 13 }, shadestop: { ride: [-1806, 654, 120, 16], s: 2.2, stop: 0.55, hour: 8.8 }, shadecarve: { ride: [-1806, 654, 120, 16], s: 2.2, hour: 8.8 },
  shade: { run: [-1806, 654, 120, -6, 1.7], see: [-1806, 654, 120, -6, 1.7], hour: 9.5 },
};
const b = await puppeteer.launch({ headless: true, protocolTimeout: 200000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'], defaultViewport: { width: 1600, height: 900 } });
const stop = setTimeout(() => (b.process()?.kill(), process.exit(2)), 175000);
try {
  const p = await b.newPage();
  p.on('pageerror', e => { console.log('ERR', String(e.stack ?? e).slice(0, 600)); if (/SyntaxError|is not defined/.test(e)) (b.process().kill(), process.exit(1)); });
  p.on('console', m => { if (m.type() === 'error') { console.log(m.text().slice(0, 900)); if (/parsing WGSL|THREE.TSL: TypeError|line \d+:\d+/.test(m.text())) (b.process().kill(), process.exit(1)); } });
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=0.85&day=clear${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  await p.addStyleTag({ content: '#ui,#load{opacity:0!important;transition:none!important}' });
  const turns = js ? js.split('||') : [''];
  for (const n of list === 'all' ? Object.keys(SEATS) : list.split(',')) {
    const s = SEATS[n];
    for (const [t, script] of turns.entries()) {
      const said = await p.evaluate(async (s, script, again) => {
        const g = game, P = g.play, raf = () => new Promise(requestAnimationFrame), [x, z, a, v, up] = s.see ?? s.ride, h = (a * Math.PI) / 180, e = (v * Math.PI) / 180;
        if (script) (0, eval)(script);
        if (!again) {
          g.weather.choose(s.day ?? 'clear'); g.ui.show('ride'); P.manual = true; g.setHour(s.hour); g.terrain.light(g.sky, g.renderer, true);
          if (!!P.first !== !!s.first) P.toggleView();
          P.start(x, z, h, s.see ? 0 : v); P.figure.root.visible = g.spray.mesh.visible = !s.see; P.paused = !!s.see;
        }
        const y = g.ground.height(x, z) + up, N = s.see ? (again ? 6 : 30) : again ? 0 : s.s * 60;
        for (let i = 0; i < N; i++) {
          if (s.see) { P.at.set(x, y, z); g.cam.position.set(x, y, z); g.cam.fov = 71; g.cam.updateProjectionMatrix(); g.cam.lookAt(x + Math.sin(h) * Math.cos(e), y + Math.sin(e), z - Math.cos(h) * Math.cos(e)); g.cam.updateMatrixWorld(); g.resort.update(0, g.cam.position); if (!i || again) g.setHour(s.hour); }
          else { { const stop = s.stop && i > N - s.stop * 60; Object.assign(P.rider.input, { steer: stop ? 0 : Math.sin(i / 32), tuck: stop ? 0 : 1, brake: stop ? 1 : 0 }); } g.sim(1 / 60); }
          if (s.see || i > N - 50) { await raf(); g.frame(); }
        }
        if (s.ride && again) { g.setHour(s.hour); for (let i = 0; i < 6; i++) { await raf(); g.frame(); } }
        await g.renderer.backend.device.queue.onSubmittedWorkDone();
        const c = new OffscreenCanvas(400, 225), k = c.getContext('2d'); await raf(); g.frame(); k.drawImage(g.renderer.domElement, 0, 0, 400, 225);
        const d = k.getImageData(0, 112, 400, 113).data, q = []; let r = 0, b = 0; for (let i = 0; i < d.length; i += 4) { q.push(d[i] * 0.21 + d[i + 1] * 0.72 + d[i + 2] * 0.07); r += d[i]; b += d[i + 2]; } q.sort((a, b) => a - b);
        const f = u => q[(q.length * u) | 0] | 0;
        return `ground 5/25/50/75/95 %: ${[0.05, 0.25, 0.5, 0.75, 0.95].map(f).join(' ')}, over 250: ${((q.filter(v => v > 250).length / q.length) * 100).toFixed(2)} %, blue/red ${(b / r).toFixed(2)}, exposure ${g.renderer.toneMappingExposure.toFixed(2)} ${g.camera ? g.camera.exposure.value.toFixed(2) + ' on ' + g.camera.on.value.toFixed(2) : ''}, sun ${g.sky.elevation.toFixed(0)}, on him ${globalThis.newSnow?.lit?.().toFixed(2)}`;
      }, s, script, t > 0);
      const f = `shots/light/${pre}_${n}${turns.length > 1 ? '_' + (t + 1) : ''}.png`;
      await p.screenshot({ path: f });
      console.log(f, said);
    }
  }
} finally { clearTimeout(stop); await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]); }
process.exit(0);
