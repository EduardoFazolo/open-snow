// How good is a picture in between (src/between.js)? He rides; at some moments the picture worked out from the last one is held against the true one of the same instant.
//   bash tools/turn.sh node tools/wobble/between.mjs <port> <prefix> name=x:z:heading:hour:km/h[:first],... [pictures a second, 100] ['&query']      KEEP=1 writes them: true, between, last
// Prints how far apart they are (of 255, and the share of points more than 16 off): the one in between, and the last real one, which would still be shown without it.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, seats, hz = '100', query = ''] = process.argv, W = 1512, H = 860;
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 170000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: W, height: H, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 900))); p.on('console', m => (m.type() === 'error' || /invalid|error/i.test(m.text())) && !/404/.test(m.text()) && console.log(m.text().slice(0, 1200)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=0.77&day=clear${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  if (process.env.JS) await p.evaluate(js => void new Function('g', js)(game), process.env.JS); // another way of doing it, to compare
  for (const s of seats.split(',')) {
    const [name, v] = s.split('='), first = /:first$/.test(v);
    const rows = await p.evaluate(async ([x, z, h, hour, kmh], hz, first, keep) => {
      const g = game, P = g.play, R = P.rider, B = g.between, Q = g.renderer.backend.device.queue, wait = () => new Promise(requestAnimationFrame), w = g.renderer.domElement.width, hh = g.renderer.domElement.height;
      g.ui.show('ride'); P.manual = true; P.first = first; const tip = document.getElementById('tip'); if (tip) tip.style.display = 'none';
      const c = new OffscreenCanvas(w, hh), k = c.getContext('2d', { willReadFrequently: true }), grab = () => { Q.submit([]); k.drawImage(g.renderer.domElement, 0, 0); return k.getImageData(0, 0, w, hh); };
      const url = async d => { k.putImageData(d, 0, 0); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); return btoa(t); };
      let seed = 7; const old = Math.random; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      g.setHour(hour); P.start(x, z, (h * Math.PI) / 180, kmh / 3.6); g.terrain.light(g.sky, g.renderer, true);
      const step = (i, n) => { R.input.tuck = 1; R.input.steer = Math.max(-1, Math.min(1, 1.5 * Math.sin((i * 2 * Math.PI) / hz / 3.4))); const l = R.vel.length(); if (l > 0.5) R.vel.multiplyScalar(kmh / 3.6 / l); g.sim(1 / hz); };
      const rows = []; let i = 0;
      for (let n = 0; n < hz * 1.5; n++) { // real pictures come after two steps each
        step(i++); step(i++); g.shutter.value *= 0.5; await wait(); g.frame(); B.took(g.cam, P.at, 2 / hz, g.shutter.value);
        if (n % 3 === 0 && !(n > hz * 0.4 && n % 24 === 0)) await Q.onSubmittedWorkDone();
        if (n < hz * 0.4 || n % 24) continue;
        const last = grab(); await Q.onSubmittedWorkDone();
        step(i++); await wait(); B.draw(g.cam, P.at, 1 / hz, g.shutter); const mid = grab(); await Q.onSubmittedWorkDone();
        await wait(); g.frame(); B.took(g.cam, P.at, 1 / hz, g.shutter.value); const real = grab(); await Q.onSubmittedWorkDone();
        const apart = a => { let sum = 0, off = 0, m = 0; for (let o = 0; o < real.data.length; o += 12) { const d = Math.max(Math.abs(a.data[o] - real.data[o]), Math.abs(a.data[o + 1] - real.data[o + 1]), Math.abs(a.data[o + 2] - real.data[o + 2])); sum += d; off += d > 16; m++; } return [sum / m, (off / m) * 100]; };
        rows.push({ said: [...apart(mid), ...apart(last)], pics: keep && [await url(real), await url(mid), await url(last)] });
        step(i++);
      }
      Math.random = old; P.first = false; return rows;
    }, v.split(':').slice(0, 5).map(Number), +hz, first, !!process.env.KEEP);
    console.log(name); rows.forEach((r, i) => { console.log(`   between ${r.said[0].toFixed(2)} apart, ${r.said[1].toFixed(1)} % off     the last one ${r.said[2].toFixed(2)} apart, ${r.said[3].toFixed(1)} % off`); if (r.pics) ['true', 'between', 'last'].forEach((t, j) => writeFileSync(`shots/${pre}_${name}_${i}_${t}.jpg`, Buffer.from(r.pics[j], 'base64'))); });
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(0);
