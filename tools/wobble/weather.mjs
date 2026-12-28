// The moving weather of the trial (src/wobble/wind.js, flakes.js, veils.js, bury in field.js):  bash tools/turn.sh node tools/wobble/weather.mjs <port> <prefix> [snow,wind,row,bury,ride,cost] ['&query'] [x:z:up:heading:pitch:hour]
// snow: the day `snowing`; wind: a clear day with 7 m/s, as the demo's step "stream"; row: four moments of it, 0.15 s apart; bury: boots and how they fill at 190 times the speed; ride, rideclear: at 60 km/h; cost: time of a picture with and without each layer.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, list = 'snow,wind,bury', query = '', seat = '-4231:331:1.3:300:-14:15.8'] = process.argv, W = +(process.env.W ?? 1200), H = +(process.env.H ?? 750);
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: W, height: H, deviceScaleFactor: +(process.env.SHARP ?? 1) } });
try {
  const p = await b.newPage(), seen = new Set(), say = t => { t = t.slice(0, 1800); if (!seen.has(t) && seen.size < 10) { seen.add(t); console.log(t); } };
  p.on('pageerror', e => say('ERR ' + (e.stack ?? e))); p.on('console', m => (/error|invalid|fail/i.test(m.text()) || m.type() === 'error') && say(m.text()));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.exposeFunction('tell', t => console.log(t));
  await p.exposeFunction('keep', (n, d) => { writeFileSync(`shots/${pre}_${n}.jpg`, Buffer.from(d, 'base64')); console.log(n); });
  await p.goto(`http://localhost:${port}/?test&scale=1${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  await p.evaluate(async (list, [x, z, up, head, pitch, hour]) => {
    const g = game, cam = g.cam, P = g.play, n = globalThis.newSnow, a = head * Math.PI / 180, e = pitch * Math.PI / 180, wait = () => new Promise(requestAnimationFrame), q = g.renderer.backend.device.queue, can = g.renderer.domElement, c = new OffscreenCanvas(can.width, can.height), k = c.getContext('2d');
    const shot = async name => { k.drawImage(can, 0, 0); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.94 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); await keep(name, btoa(t)); };
    const look = () => { const y = g.ground.height(x, z) + up; cam.position.set(x, y, z); cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)); };
    const go = async (N, wind) => { for (let i = 0; i < N; i++) { await wait(); g.sim(1 / 60); if (wind) n.wind.gust = wind; look(); g.frame(); if (i % 8 === 7) await q.onSubmittedWorkDone(); } };
    const set = async day => { g.weather.choose(day); g.ui.show('ride'); P.start(x, z, a, 0); g.setHour(hour); document.getElementById('tip').style.display = 'none'; P.figure.root.visible = false; look(); g.terrain.light(g.sky, g.renderer, true); await go(24); g.terrain.light(g.sky, g.renderer, true); };
    const walk = () => { for (let i = 0; i < 7; i++) { const t = 1.6 + i * 0.5, s = i % 2 ? 0.09 : -0.09, b = a + 0.5, X = x + Math.sin(a) * 2.6 + Math.sin(b) * (t - 3) + Math.cos(b) * s, Z = z - Math.cos(a) * 2.6 - Math.cos(b) * (t - 3) + Math.sin(b) * s; n.boot(X, g.ground.height(X, Z) - 0.125, Z, Math.PI - b, !!(i % 2)); } };
    for (const what of list) {
      if (what === 'snow') { await set('snowing'); walk(); await go(50); await shot('snow'); }
      if (what === 'wind') { await set('clear'); walk(); await go(36, 7); await shot('wind'); }
      if (what === 'row') { await set('clear'); await go(40, 7); for (let i = 0; i < 4; i++) { await go(9, 7); await shot('row' + i); } }
      if (what === 'calm') { await set('clear'); await go(43); await shot('calm'); }
      if (what === 'bury') { await set('clear'); walk(); await go(20); await shot('bury0'); for (let i = 1; i < 4; i++) { n.wind.hurry = 190; await go(36, 3); await shot('bury' + i); } n.wind.hurry = 1; }
      if (what === 'ride' || what === 'rideclear') for (const day of [what === 'ride' ? 'snowing' : 'clear']) { await set(day); P.figure.root.visible = true; P.manual = true; P.start(x, z, a, 17); for (let i = 0; i < 64; i++) { await wait(); g.sim(1 / 60); if (day === 'clear') n.wind.gust = 7; g.frame(); if (i % 8 === 7) await q.onSubmittedWorkDone(); if (i === 59 || i === 63) await shot(`ride_${day}${i}`); } }
      if (what === 'cost') {
        await set('snowing'); n.wind.gust = 7; const all = n.layers, v = n.veils, f = n.flakes, was = [v.blown, v.veils, v.further, f.count], t = {}, rest = all.filter(l => l !== v && l !== f),
          ways = { none: [], flakes9k: [f, 0, 0, 0, 9000], flakesAll: [f, 0, 0, 0, was[3]], small: [v, 22000, 260, 160], grains: [v, was[0], 0, 0], veils: [v, 0, was[1], was[2]], all: [null, ...was] };
        for (let r = 0; r < 7; r++) for (const w in ways) { const [l, a1, b1, c1, d1] = ways[w]; n.layers = w === 'none' ? [] : l ? [l] : [v, f]; v.blown = a1 ?? was[0]; v.veils = b1 ?? was[1]; v.further = c1 ?? was[2]; f.count = d1 ?? was[3]; await wait(); await q.onSubmittedWorkDone(); const s = performance.now(); for (let i = 0; i < 20; i++) n.air(); await q.onSubmittedWorkDone(); (t[w] ??= []).push((performance.now() - s) / 20); }
        n.layers = all; await tell('ms a picture on this chip, only what flies: ' + Object.entries(t).map(([w, v]) => w + ' ' + v.sort((a, b) => a - b)[3].toFixed(2)).join(', '));
      }
    }
  }, list.split(','), seat.split(':').map(Number));
} finally { await b.close(); }
