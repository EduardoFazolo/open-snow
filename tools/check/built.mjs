// Everything people built, from close by: walls, a street, a lift station, a pylon, a cabin, a car. bash tools/turn.sh node tools/check/built.mjs <port> <prefix> [seats] [port of the version before, or - ] ['&query']
// seats: names from below, a name with another hour (wood@16), or name=x:z:heading:hour[:up[:pitch]]. Lift things are looked for by rule near the place named, so they are the same ones in both versions.
// With the port of the version before every picture is a tall one: before above, after below, 1600 wide each. OLDPAGE=shots/old/index.html: the version before lies in a folder of the same server.
// Without it each seat is one picture, <prefix>_<seat>.png. BIG=2: twice as sharp.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('shots', { recursive: true });
const [, , port = 5199, pre = 'built', list = 'street,lowsun,dusk,wood,plaster,station,pylon,cabin,car', old = '-', query = ''] = process.argv, { env } = process;
// x, z, heading, hour, height of the eye, pitch; or how to find the thing near x, z
const SEATS = {
  street: [-6041, -305, 199, 11], lowsun: [-5903, -729, 180, 15.6], dusk: [-6041, -305, 199, 17.6],
  wood: [-6080.5, -222, 130, 12.5, 1.7, 6], plaster: [-5900.5, -684.5, 90, 14.5, 1.7, 6], stone: [-5853.6, -928.2, 130, 11, 1.7, 5],
  station: ['station', -4231, 331, 12], pylon: ['pylon', -4231, 331, 11], cabin: ['cabin', -5800, -400, 12], big: ['big', -5800, -400, 12], chair: ['chair', -4231, 331, 11], car: ['car', -5903, -729, 11], hall: [-5760, -400, 75, 12.5, 1.8, 4],
};
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'], defaultViewport: { width: 1600, height: 900, deviceScaleFactor: +(env.BIG ?? 1) } });
const shoot = async address => {
  const p = await b.newPage(), out = {};
  p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 700)));
  p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 420)));
  await p.goto(address);
  await p.waitForFunction('window.game?.ready', { timeout: 90000, polling: 100 });
  await p.addStyleTag({ content: '#ui{opacity:0!important}' });
  await p.evaluate(() => (game.ui.show('ride'), (game.play.manual = true), (game.play.paused = true)));
  for (const word of list.split(',')) {
    const [name, own] = word.split('='), [base, hour] = name.split('@'), at = own ? own.split(':').map(Number) : [...SEATS[base]];
    if (hour) at[3] = +hour;
    const png = await p.evaluate(async at => {
      const g = game, P = g.play, r = g.resort, raf = () => new Promise(requestAnimationFrame), near = (l, x, z) => l.reduce((a, c) => (Math.hypot(c.x - x, c.z - z) < Math.hypot(a.x - x, a.z - z) ? c : a));
      P.time = r.time = 100;
      const hour = at[3];
      g.setHour(hour);
      let eye, aim;
      const set = (x, z) => { P.start(x, z, 0, 0); P.figure.root.visible = false; P.paused = true; };
      if (typeof at[0] === 'string') {
        const [what, X, Z] = at;
        set(X, Z);
        r.update(0, { x: X, y: g.ground.height(X, Z) + 2, z: Z });
        const masts = r.masts.filter(m => m.heavy && !m.saddles).map(m => ({ x: m.p[0], y: m.p[1], z: m.p[2], c: m.center }));
        if (what === 'pylon') { const m = near(masts, X, Z); eye = [m.x - 5.5, m.y + 2.2, m.z - 6]; aim = [m.c.x, m.y + (m.c.y - m.y) * 0.62, m.c.z]; }
        else if (what === 'station') { const l = r.lines.find(l => l.list === 'chair8') ?? r.lines[0], q = [l.paths[0].p[0], l.paths[0].p.at(-1)].sort((a, c) => Math.hypot(a.x - X, a.z - Z) - Math.hypot(c.x - X, c.z - Z))[0], on = l.paths[0].p[Math.min(20, l.paths[0].p.length - 1)], d = Math.hypot(on.x - q.x, on.z - q.z) || 1, u = (on.x - q.x) / d, v = (on.z - q.z) / d; eye = [q.x + u * 15 + v * 13, g.ground.height(q.x + u * 15 + v * 13, q.z + v * 15 - u * 13) + 2, q.z + v * 15 - u * 13]; aim = [q.x, q.y - 1.5, q.z]; }
        else if (what === 'car') { const c = near(r.people.cars.parked, X, Z); set(c.x, c.z); const s = Math.sin(c.yaw), k = Math.cos(c.yaw); eye = [c.x + s * 3.6 + k * 2.6, c.y + 1.5, c.z - k * 3.6 + s * 2.6]; aim = [c.x, c.y + 0.6, c.z]; }
        else {
          const kind = what === 'chair' ? 'chair8' : what, line = r.lines.find(l => l.list === kind && l.paths[0].len > 300), q = near(line.paths[0].p.slice(4, -4).filter(q => q.y - g.ground.height(q.x, q.z) > 8), X, Z);
          for (let i = 0; i < 2; i++) r.update(1 / 60, { x: q.x, y: q.y, z: q.z });
          const { a } = r.cars[kind + 'Near'], all = []; // how the carriers stand: x y z yaw
          for (let i = 0; i + 3 < a.array.length; i += a.itemSize ?? 4) if (a.array[i + 1] > 100) all.push({ x: a.array[i], y: a.array[i + 1], z: a.array[i + 2] });
          const c = all.length ? near(all, q.x, q.z) : q, far = what === 'big' ? 7.5 : 4.6, low = what === 'big' ? 4.6 : 2.6;
          eye = [c.x + far * 0.75, c.y - low + 0.5, c.z - far * 0.66]; aim = [c.x, c.y - low + 0.2, c.z];
        }
      } else {
        const [x, z, heading, , up = 1.7, pitch = 2] = at, a = (heading * Math.PI) / 180, e = (pitch * Math.PI) / 180;
        set(x, z);
        eye = [x, Math.max(g.ground.height(x, z), 0) + up, z]; aim = [x + Math.sin(a) * Math.cos(e), eye[1] + Math.sin(e), z - Math.cos(a) * Math.cos(e)];
      }
      const look = () => { P.at.set(...eye); g.cam.position.set(...eye); g.cam.fov = 71; g.cam.updateProjectionMatrix(); g.cam.lookAt(...aim); g.cam.updateMatrixWorld(); };
      look();
      r.castShadows?.(g.renderer, g.sky.key, g.cam.position, true);
      g.terrain.light(g.sky, g.renderer, true);
      for (let i = 0; i < 26; i++) { look(); r.update(0, g.cam.position); await raf(); g.frame(); }
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
      look(); await raf(); g.frame();
      const c = g.renderer.domElement, full = new OffscreenCanvas(c.width, c.height); full.getContext('2d').drawImage(c, 0, 0);
      const u = new Uint8Array(await (await full.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let k = 0; k < u.length; k += 8192) t += String.fromCharCode(...u.subarray(k, k + 8192));
      return [btoa(t), eye.map(v => +v.toFixed(1))];
    }, at).catch(e => (console.log(name, String(e).slice(0, 300)), null));
    if (png) out[name] = png[0], env.SAY && console.log(name, png[1].join(' '));
  }
  await p.close();
  return out;
};
const page = (port, path = '') => `http://localhost:${port}/${path}?test&scale=1${query}`;
const now = await shoot(page(port)), was = old !== '-' ? await shoot(page(old, env.OLDPAGE)) : null;
const p = was && (await b.newPage());
for (const k in now) {
  const file = `shots/${pre}_${k.replace(/[^a-z0-9]/gi, '')}`;
  if (!was) { writeFileSync(file + '.png', Buffer.from(now[k], 'base64')); console.log(file + '.png'); continue; }
  const tall = await p.evaluate(async (a, c) => { const [x, y] = await Promise.all([a, c].map(async f => createImageBitmap(await (await fetch('data:image/png;base64,' + f)).blob()))), q = new OffscreenCanvas(x.width, x.height * 2), k = q.getContext('2d'); k.drawImage(x, 0, 0); k.drawImage(y, 0, x.height); const d = document.createElement('canvas'); d.width = q.width; d.height = q.height; d.getContext('2d').drawImage(q, 0, 0); return d.toDataURL('image/jpeg', 0.92); }, was[k], now[k]);
  writeFileSync(file + '.jpg', Buffer.from(tall.split(',')[1], 'base64')); console.log(file + '.jpg');
}
await b.close();
process.exit(0);
