// Flies among the real clouds of sky.html.
//   node tools/check/fly.mjs <port> film through|bank|skim|look <out.mp4>    films it, 60 pictures a second, as sharp as on a real screen
//     through: across a small cloud at the speed of a wingsuit, bank: across a middling one, skim: low over the sea of clouds where it lies widest, all found by rule on every mountain. QUERY='&mountain=zermatt', HOUR=16
//   ALONE=1 bash tools/turn.sh node tools/check/fly.mjs <port> cost    what the clouds cost the whole picture: with and without in turns of a few pictures
import puppeteer from '../chrome.mjs';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [, , port = 5216, what = 'cost', name = 'through', out = `shots/fly_${name}.mp4`] = process.argv;
// from, heading, tilt, metres a second, turn and tilt a second, seconds, how many points share a look. cross: the size of the cloud he flies across, and how far from its middle he begins (its own kilometres).
// over: metres over the foot of the sea where it has risen highest (far from the runs), along the straight way with the most air under it
const F = {
  through: { sky: 'heaps', hour: 14, cross: [0.17, 0.24, 3.3], v: 70, turn: 0, tilt: 0, s: 12, many: 2 },
  bank: { sky: 'heaps', hour: 14, cross: [0.4, 0.64, 3.4], v: 220, turn: 0, tilt: 0, s: 12, many: 2 },
  skim: { sky: 'deck', hour: 15.5, over: 330, v: 110, turn: 0, tilt: 0, s: 8, many: 2 },
  look: { sky: 'heaps', hour: 13.5, at: [-3300, 2560, 700, 0.35, 0.1], v: 14, turn: 1.4, tilt: 0, s: 4, many: 3 }, // turning as fast as a rider does
};
const cost = what === 'cost', b = await puppeteer.launch({ headless: true, protocolTimeout: 600000, args: ['--enable-unsafe-webgpu', '--enable-dawn-features=allow_unsafe_apis', '--use-angle=metal', '--mute-audio', '--window-size=1512,900'], defaultViewport: cost ? { width: 1512, height: 982, deviceScaleFactor: 2 } : { width: 1280, height: 720, deviceScaleFactor: 2 } }),
  dir = mkdtempSync(join(tmpdir(), 'open-snow-fly-'));
try {
  const p = await b.newPage(); let n = 0;
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
  await p.exposeFunction('keep', d => writeFileSync(join(dir, `${String(n++).padStart(5, '0')}.jpg`), Buffer.from(d, 'base64')));
  await p.evaluateOnNewDocument(() => (window.WebSocket = class { addEventListener() {} close() {} send() {} })); // somebody saves a file: the page stays
  await p.goto(`http://localhost:${port}/sky.html?test&scale=${cost ? 0.77 : 0.85}&hour=11${process.env.QUERY ?? ''}`);
  await p.waitForFunction('window.game?.ready && window.game.fly', { timeout: 60000 });
  await p.evaluate(() => {
    document.getElementById('fly').style.display = 'none';
    window.go = async (f, frames, each) => {
      const g = game, a = g.fly, c = g.clouds;
      if (c.wanted?.sky !== f.sky) a.choose(f.sky);
      c.many = f.many;
      if (Math.abs(g.day.hour - f.hour) > 0.02) g.setHour(f.hour);
      for (let i = 0; i < 400 && (c.now !== c.wanted || c.todo.length || c.seen < 1); i++) { await new Promise(requestAnimationFrame); g.sim(1 / 60); g.frame(); } // the sky is made
      if (f.cross) { // the next cloud of that size, across its short side, a little over its foot
        const [least, most, from] = f.cross, [x, z] = c.over.here, all = c.heaps.all.filter(o => o.k > least && o.k < most).sort((a, b) => Math.hypot(a.at[0] - x, a.at[1] - z) - Math.hypot(b.at[0] - x, b.at[1] - z)), o = all[0], [dx, dz] = [-Math.sin(o.turn), Math.cos(o.turn)], far = from * o.k * c.now.scale;
        f.at = [o.at[0] + c.drift[0] - dx * far, o.foot + 0.3 * o.k * c.now.scale, o.at[1] + c.drift[1] - dz * far, Math.atan2(dx, -dz), 0];
      }
      if (f.over) { // the way over the sea that keeps farthest from every slope
        const y = c.now.foot + (c.now.swell ?? 0) * c.now.scale + f.over, [x0, z0] = c.over.here, long = f.v * f.s; let best = -1;
        for (let x = -9000; x <= 9000; x += 600) for (let z = -9000; z <= 9000; z += 600) for (let h = 0; h < 16; h++) {
          const a = (h / 8) * Math.PI; let room = 1e9; // metres of air under him, the least on his way and beside it
          for (let l = -400; l <= long + 1500 && room > best; l += 150) for (const w of [-250, 0, 250]) room = Math.min(room, y - g.ground.height(x0 + x + Math.sin(a) * l + Math.cos(a) * w, z0 + z - Math.cos(a) * l + Math.sin(a) * w));
          if (room > best) { best = room; f.at = [x0 + x, y, z0 + z, a, -0.05]; }
        }
        f.room = best;
      }
      if (f.on) { const y = g.ground.height(f.on[0], f.on[1]) + 2.5; f.at = [f.on[0], y, f.on[1], (f.on[2] * Math.PI) / 180, -0.05]; }
      a.place(...f.at);
      a.steady = () => { a.yaw += f.turn / 60; a.pitch += f.tilt / 60; const q = Math.cos(a.pitch); a.v = [Math.sin(a.yaw) * q * f.v, Math.sin(a.pitch) * f.v, -Math.cos(a.yaw) * q * f.v]; };
      for (let i = -130; i < frames; i++) { await new Promise(requestAnimationFrame); if (i < 0) { const s = a.steady; a.steady = () => (a.v = [0, 0, 0]); g.sim(1 / 60); a.steady = s; } else g.sim(1 / 60); g.frame(); if (i >= 0) await each?.(i); }
    };
  });
  if (!cost) {
    await p.evaluate(async f => {
      const c = new OffscreenCanvas(1920, 1080), k = c.getContext('2d'); k.imageSmoothingQuality = 'high';
      await go(f, f.s * 60, async () => { k.drawImage(game.renderer.domElement, 0, 0, 1920, 1080); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); await keep(btoa(s)); });
    }, { ...F[name], ...(process.env.HOUR && { hour: +process.env.HOUR }) });
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '60', '-i', join(dir, '%05d.jpg'), '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', out]);
    console.log(out);
  } else for (const [k, f, many] of [['ride bright', { ...F.look, on: [2440, 40, 308] }, 3], ['ride sea', { ...F.look, sky: 'deck', on: [-4231, 331, 350] }, 3], ['ride mid', { ...F.look, on: [-3300, 700, 40] }, 3], ['fly heaps', F.bank, 2], ['fly sea', F.skim, 2]]) {
    const r = await p.evaluate(async (f, many) => {
      await go({ ...f, many, v: 0, turn: 0 }, 30);
      const g = game, Q = g.renderer.backend.device.queue, on = [], off = [], own = []; g.clouds.clocked = true;
      for (let r = 0; r < 24; r++) for (const v of r % 2 ? [1, 0] : [0, 1]) {
        g.clouds.none = !v; const D = [];
        for (let i = 0; i < 9; i++) { await new Promise(requestAnimationFrame); g.sim(1 / 60); const t = performance.now(); g.frame(); await Q.onSubmittedWorkDone(); if (i > 2) D.push(performance.now() - t); if (v && i > 4 && g.clouds.ms) own.push(g.clouds.ms); }
        (v ? on : off).push(D.sort((a, b) => a - b)[2]);
      }
      const mid = a => [...a].sort((x, y) => x - y)[a.length >> 1];
      return { on: mid(on), off: mid(off), more: mid(on.map((v, i) => v - off[i])), own: mid(own), low: Math.min(...own) };
    }, f, many);
    console.log(`${k.padEnd(11)} 1 of ${many * many} looks anew: whole picture ${r.off.toFixed(1)} ms without, ${r.on.toFixed(1)} with, difference ${r.more.toFixed(2)} ms; clouds' own work ${r.own.toFixed(2)} (least ${r.low.toFixed(2)})`);
  }
} finally { await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); rmSync(dir, { recursive: true, force: true }); process.exit(process.exitCode); }
