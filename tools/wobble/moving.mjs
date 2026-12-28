// What is lost while he rides? The same ride drawn several ways in one page; at five moments the moving picture is held against the same view standing still, fully painted.
//   bash tools/turn.sh node tools/wobble/moving.mjs <port> <prefix> name=x:z:heading:hour:km/h,... 'now=;;old=g.aa.mayRest=false' ['&query']      TURN=1.5 how hard he turns, KEEP=1 writes the pictures
// For the far half and the near half of the picture: how far apart (of 255), and how much of the fine detail is left (100 % = as sharp as standing still).
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, seats, ways, query = ''] = process.argv, W = 1512, H = 860;
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 170000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: W, height: H, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 600))); p.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && console.log(m.text().slice(0, 900)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=${process.env.SCALE ?? 0.77}&day=clear&people=0${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  for (const s of seats.split(',')) {
    const [name, v] = s.split('=');
    const r = await p.evaluate(async ([x, z, h, hour, kmh], ways, turn, keep) => {
      const g = game, P = g.play, R = P.rider, Q = g.renderer.backend.device.queue, wait = () => new Promise(requestAnimationFrame), w = g.renderer.domElement.width, hh = g.renderer.domElement.height;
      g.ui.show('ride'); P.manual = true; P.figure.root.visible = false;
      const c = new OffscreenCanvas(w, hh), k = c.getContext('2d', { willReadFrequently: true }), grab = () => { k.drawImage(g.renderer.domElement, 0, 0); return k.getImageData(0, 0, w, hh); };
      const url = async () => { const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); return btoa(t); };
      const out = [];
      for (const way of ways.split(';;')) {
        const cut = way.indexOf('='), js = new Function('g', 'T', 'S', way.slice(cut + 1)), rows = [], pics = []; let seed = 7; const old = Math.random; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        g.aa.mayRest = true; js(g, g.terrain, globalThis.newSnow); const rest = g.aa.mayRest;
        g.setHour(hour); P.start(x, z, (h * Math.PI) / 180, kmh / 3.6); g.terrain.light(g.sky, g.renderer, true);
        for (let i = 0; i < 150; i++) {
          R.input.tuck = 1; R.input.steer = Math.max(-1, Math.min(1, turn * Math.sin(((i / 60) * 2 * Math.PI) / 3.4)));
          const l = R.vel.length(); if (l > 0.5) R.vel.multiplyScalar(kmh / 3.6 / l); await wait(); g.sim(1 / 60); g.frame(); if (i % 3 === 0) await Q.onSubmittedWorkDone();
          if (i < 60 || i % 22 !== 21) continue;
          const M = grab().data, move = keep && (await url()); g.aa.mayRest = false;
          for (let q = 0; q < 40; q++) { await wait(); g.frame(); if (q % 4 === 3) await Q.onSubmittedWorkDone(); if (q === 39) break; }
          await wait(); g.frame(); const S = grab().data, still = keep && (await url()); g.aa.mayRest = rest; await Q.onSubmittedWorkDone();
          const Y = (d, o) => d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11, part = (y0, y1) => { let bad = 0, a = 0, e = 0, n = 0; for (let y = y0; y < y1; y += 2) for (let x = 40; x < w - 40; x += 2) { const o = (y * w + x) * 4, l = d => Y(d, o) * 4 - Y(d, o - 4) - Y(d, o + 4) - Y(d, o - w * 4) - Y(d, o + w * 4), A = l(S), B = l(M); e += A * A; a += B * B; bad += Math.abs(Y(M, o) - Y(S, o)); n++; } return [bad / n, Math.sqrt(a / e)]; };
          rows.push([...part((hh * 0.15) | 0, (hh * 0.47) | 0), ...part((hh * 0.5) | 0, (hh * 0.97) | 0)]); if (keep) pics.push([move, still]);
        }
        Math.random = old; out.push({ name: way.slice(0, cut), rows, pics });
      }
      P.figure.root.visible = true; return out;
    }, v.split(':').map(Number), ways, +(process.env.TURN ?? 1.5), !!process.env.KEEP);
    console.log(name);
    for (const o of r) { const m = i => o.rows.reduce((a, q) => a + q[i], 0) / o.rows.length; console.log(`   ${o.name.padEnd(8)} far: ${m(0).toFixed(2)} apart, detail ${(m(1) * 100).toFixed(0)} %   near: ${m(2).toFixed(2)} apart, detail ${(m(3) * 100).toFixed(0)} %   | ${o.rows.map(q => q.map((t, i) => (i & 1 ? (t * 100).toFixed(0) : t.toFixed(1))).join('/')).join('  ')}`);
      o.pics.forEach((q, i) => ['move', 'still'].forEach((t, j) => writeFileSync(`shots/${pre}_${name}_${o.name}_${i}_${t}.jpg`, Buffer.from(q[j], 'base64')))); }
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(0);
