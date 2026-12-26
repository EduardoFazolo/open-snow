// Does anything flash up for a single picture while he rides fast? The same ride as clip.mjs, every picture compared with the one before and after it.
// FPS=30: as on a slow computer, where he comes twice as far from picture to picture.
//   bash tools/turn.sh node tools/check/flash.mjs <port> <prefix> [ride] [from] [to] ['&query']
// Prints the worst pictures (how far large areas of the ground leave the middle of their neighbours, of 255), what was drawn anew in them, and writes shots/<prefix>_flash.jpg: before, the picture, after.
import puppeteer from '../chrome.mjs';
import { writeFileSync } from 'node:fs';
import { RIDES } from '../feel/rides.mjs';
const [, , port, prefix, name = 'air', from = '2.6', to = '6', query = ''] = process.argv, ride = RIDES[name];
const keys = (ride.keys ?? []).map(([a, b, k]) => [a, b, { ...k, steer: undefined }, typeof k.steer === 'function' ? Array.from({ length: Math.ceil(ride.s * 60) + 1 }, (_, i) => k.steer(i / 60 - a)) : k.steer]);
const b = await puppeteer.launch({ headless: true, protocolTimeout: 300000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 540, height: 720, deviceScaleFactor: 1 } });
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
  await p.goto(`http://localhost:${port}/?test&scale=1&hour=${ride.hour}&day=clear${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  const out = await p.evaluate(async (R, from, to, each, code) => {
    const g = game, P = g.play, r = P.rider, W = 540, H = 720, c = new OffscreenCanvas(W, H), k = c.getContext('2d', { willReadFrequently: true }), small = new OffscreenCanvas(68, 90), s = small.getContext('2d', { willReadFrequently: true });
    g.ui.show('ride'); document.getElementById('tip').style.display = 'none'; P.manual = true;
    const [x, z, a, v] = R.at, n = g.ground.normal(x, z, r.vel.clone());
    P.start(x, z, a === null ? Math.atan2(n.x, -n.z) : (a * Math.PI) / 180, v); g.setHour(R.hour);
    if (code) (0, eval)(code);
    const pics = [], says = [];
    let sat = {};
    for (let i = 0; i < to * 60; i++) {
      const T = i / 60;
      Object.assign(r.input, { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '' });
      for (const [f, t, inp, st] of R.keys) if (T >= f && T < t) { for (const q in inp) if (inp[q] !== undefined) r.input[q] = q === 'jump' ? !!inp[q] : inp[q]; if (st !== undefined && st !== null) r.input.steer = Array.isArray(st) ? st[i] : st; }
      g.sim(1 / 60);
      if (i % each) continue;
      await new Promise(requestAnimationFrame);
      const w0 = performance.now(); g.frame();
      const L = g.terrain.snowDay.history?.levels ?? [], tr = g.tracks;
      const now = { near: g.resort.sat0, middle: g.resort.sat, wide: g.resort.sat2, snow0: L[0]?.x + '/' + L[0]?.z, snow1: L[1]?.x + '/' + L[1]?.z, snow2: L[2]?.x + '/' + L[2]?.z, tracks: tr?.ox + '/' + tr?.oz, far: tr?.farOx + '/' + tr?.farOz },
        drew = Object.keys(now).filter(o => now[o] !== sat[o]).join('+'); sat = now;
      if (T < from) continue;
      k.drawImage(g.renderer.domElement, 0, 0, W, H); s.drawImage(c, 0, 0, 68, 90);
      pics.push({ T, drew, v: r.vel.length() * 3.6, d: s.getImageData(0, 0, 68, 90).data, url: await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 }) });
    }
    for (let i = 1; i < pics.length - 1; i++) {
      const A = pics[i - 1].d, B = pics[i].d, C = pics[i + 1].d; let sum = 0, cells = 0;
      // Only what leaves both neighbours in the same direction, further than they are apart: moving things lie between theirs.
      for (let e = 45 * 68 * 4; e < B.length; e += 4) { const lo = Math.min(A[e + 1], C[e + 1]), hi = Math.max(A[e + 1], C[e + 1]), o = Math.max(lo - B[e + 1], B[e + 1] - hi, 0); if (o > 3) (sum += o, cells++); }
      says.push([pics[i].T, +(sum / (45 * 68)).toFixed(2), cells, pics[i].drew, i]);
    }
    const worst = [...says].sort((a, b) => b[1] - a[1]).slice(0, 4), sheet = new OffscreenCanvas(W * 3, 360 * worst.length), q = sheet.getContext('2d');
    for (let j = 0; j < worst.length; j++) for (let e = -1; e < 2; e++) q.drawImage(await createImageBitmap(pics[worst[j][4] + e].url), 0, 360, W, 360, (e + 1) * W, j * 360, W, 360);
    const u = new Uint8Array(await (await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768));
    return { says: says.map(e => e.slice(0, 4)), sheet: btoa(t) };
  }, { ...ride, keys }, +from, +to, Math.round(60 / (process.env.FPS ?? 60)), process.env.CODE ?? '');
  writeFileSync(`shots/${prefix}_flash.jpg`, Buffer.from(out.sheet, 'base64'));
  const by = {}; for (const [, m, , d] of out.says) (by[d || 'nothing'] ??= []).push(m);
  for (const d in by) console.log(`${d.padEnd(18)} ${by[d].length} pictures, mean ${(by[d].reduce((a, e) => a + e, 0) / by[d].length).toFixed(2)}, worst ${Math.max(...by[d]).toFixed(2)}`);
  for (const e of process.env.ALL ? out.says : out.says.sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`${e[0].toFixed(2)} s  ${e[1]}  cells ${e[2]}  ${e[3]}`);
} finally { await b.close(); }
