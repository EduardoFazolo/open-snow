// His boot prints, sharp, as he sees them: he walks some steps, turns round, looks down at them; then kneels over one.
// bash tools/turn.sh node tools/check/prints.mjs <port> <prefix> name=x:z:heading:hour,... ['&query'] [stand,near,low]
// a name that begins with deep: he looks for the nearest place where a boot goes in more than 13 cm
// stand: from standing height, near: straight down at two of them, low: from 45 cm. Pictures: shots/<prefix>_<name>_<view>.jpg
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('shots', { recursive: true });
const [, , port = 5199, pre = 'prints', places = 'run=-4231:331:350:14.5', query = '&day=clear', views = 'stand,near,low'] = process.argv;
const b = await puppeteer.launch({ headless: true, protocolTimeout: 90000, args: ['--enable-unsafe-webgpu', '--mute-audio', '--window-size=1280,800', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])], defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 2 } }),
  late = setTimeout(() => { console.log('time is up'); b.close().finally(() => process.exit(1)); }, 110000);
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 900)));
  p.on('console', m => m.type() === 'error' && !m.text().includes('404') && console.log(m.text().slice(0, 1500)));
  await p.goto(`http://localhost:${port}/?test&scale=1${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  await p.addStyleTag({ content: '#ui{opacity:0!important}' });
  for (const one of places.split(',')) {
    const [name, rest] = one.split('='), [x, z, a, hour = 14.5] = rest.split(':').map(Number);
    const found = await p.evaluate(async (x, z, a, hour, deep) => {
      const g = game, P = g.play, D = Math.PI / 180;
      g.ui.show('ride'); P.manual = true; P.paused = false;
      if (P.ride) P.leaveLift(true);
      if (P.walking) P.toggleWalk();
      g.setHour(hour);
      P.start(x, z, a * D, 0); P.toggleWalk();
      const w = P.walker;
      if (deep) { // the nearest place where a boot goes in deep, and not steep
        const G = P.ground, n = { x: 0, y: 1, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; }, normalize() { const l = Math.hypot(this.x, this.y, this.z); this.x /= l; this.y /= l; this.z /= l; return this; } };
        out: for (let r = 6; r < 220; r += 4) for (let i = 0; i < 24; i++) { const X = x + Math.cos(i * 0.2618) * r, Z = z + Math.sin(i * 0.2618) * r; let ok = true; for (let k = -1; k < 8 && ok; k++) { const u = X + Math.sin(a * D) * k, v = Z - Math.cos(a * D) * k, t = Math.hypot(G.height(u + 1, v) - G.height(u - 1, v), G.height(u, v + 1) - G.height(u, v - 1)) / 2; ok = w.depthAt(u, v) > 0.13 && t < 0.3; } if (ok) { x = X; z = Z; break out; } }
      }
      w.place(x, z, a * D); if (P.behind) P.toggleView();
      window.quiet = async n => { for (let i = 0; i < n; i++) { g.sim(1 / 60); await new Promise(requestAnimationFrame); g.frame(); } await g.renderer.backend.device.queue.onSubmittedWorkDone(); };
      for (let i = 0; i < 210; i++) { Object.assign(w.input, { x: 0, y: 1, run: false }); g.sim(1 / 60); if (i % 6 === 0) { await new Promise(requestAnimationFrame); g.frame(); } }
      Object.assign(w.input, { x: 0, y: 0, run: false }); await quiet(20);
      w.yaw += Math.PI; await quiet(50);
      g.terrain.light(g.sky, g.renderer, true);
      return [x.toFixed(0), z.toFixed(0), 'a boot goes in', (w.depthAt(x, z) * 100).toFixed(1), 'cm'].join(' ');
    }, x, z, a, hour, name.startsWith('deep'));
    console.log(name, found);
    for (const view of views.split(',')) {
      const url = await p.evaluate(async view => {
        const g = game, P = g.play, w = P.walker; w.pitch = view === 'stand' ? -0.62 : -1.0; await quiet(30);
        if (view === 'low') { // the lens goes down over the nearest print behind him, whatever his body does
          const cam = P.cam, s = g.tracks?.close?.last ?? null, H = P.ground, hd = w.yaw, X = w.pos.x + Math.sin(hd) * 1.25, Z = w.pos.z - Math.cos(hd) * 1.25;
          for (let i = 0; i < 26; i++) { g.sim(1 / 60); cam.position.set(X - Math.sin(hd) * 0.42, H.height(X, Z) + 0.45, Z + Math.cos(hd) * 0.42); cam.lookAt(X, H.height(X, Z) - 0.05, Z); await new Promise(requestAnimationFrame); g.frame(); }
        }
        await new Promise(requestAnimationFrame); g.frame(); const e = g.renderer.domElement, k = Object.assign(document.createElement('canvas'), { width: e.width, height: e.height }); k.getContext('2d').drawImage(e, 0, 0); await g.renderer.backend.device.queue.onSubmittedWorkDone(); return k.toDataURL('image/jpeg', 0.92);
      }, view);
      writeFileSync(`shots/${pre}_${name}_${view}.jpg`, Buffer.from(url.split(',')[1], 'base64')); console.log(`shots/${pre}_${name}_${view}.jpg`);
    }
  }
} finally { clearTimeout(late); await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]); process.exit(0); }
