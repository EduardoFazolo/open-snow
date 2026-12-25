// He really rides past a snowy spruce, camera behind him: node past.mjs <prefix> [kmh] [port] [page] [first]
import puppeteer from 'puppeteer-core'; import { writeFileSync } from 'node:fs'; import { execFileSync } from 'node:child_process';

const [, , pre = 'rp', kmh = '35', port = '5199', page = 'index.html', first = '', hour='13'] = process.argv, D = 'shots/', files = [];
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1100,700'], defaultViewport: { width: 1100, height: 700, deviceScaleFactor: 2 } });
try { const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 600))); p.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && console.log(m.text().slice(0, 600)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/${page}?test&scale=1&hour=${hour}`); await p.waitForFunction('window.game?.ready', { timeout: 70000 });
  await p.exposeFunction('keep', (n, d) => { const f = `${D}${pre}_${n}.jpg`; files.push(f); writeFileSync(f, Buffer.from(d, 'base64')); });
  console.log(await p.evaluate(async (kmh, first) => { const g = game, P = g.play, r = P.rider, F = g.resort.forest, T = F.T, I = F.I, G = g.ground, lib = await import('/src/trees/library.js'); g.ui.show('ride'); P.manual = true; document.getElementById('tip').style.display = 'none';
    const raf = () => new Promise(requestAnimationFrame), shot = async name => { const c = new OffscreenCanvas(1100, 700), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(g.renderer.domElement, 0, 0, 1100, 700); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.93 })).arrayBuffer()); let s = ''; for (let j = 0; j < u.length; j += 32768) s += String.fromCharCode(...u.subarray(j, j + 32768)); await keep(name, btoa(s)); };
    const L = g.sky.key, H = Math.hypot(L.x, L.z), sun = (x, z) => { const y = G.height(x, z) + 1; for (let t = 4; t < 5000; t *= 1.15) if (G.height(x + L.x / H * t, z + L.z / H * t) > y + L.y / H * t) return false; return true; };
    let best, sc = -1e9;
    for (let i = 0; i < F.n; i++) { const o = i * 4, k = lib.kinds[I[o] | 0], h = T[o + 3]; if (!k.evergreen || k.name.startsWith('pine') || I[o + 3] < .45 || h < 7 || h > 16 || T[o + 1] < 1400 || Math.abs(T[o]) > 8000 || Math.abs(T[o + 2]) > 7000 || k.foot * h / k.H > .9) continue;
      const x = T[o], z = T[o + 2], gx = (G.height(x + 4, z) - G.height(x - 4, z)) / 8, gz = (G.height(x, z + 4) - G.height(x, z - 4)) / 8, sl = Math.hypot(gx, gz); if (sl < .15 || sl > .4) continue; let c = 0, up = 0; const wx = -gx / sl, wz = -gz / sl; F.around(x, z, 7, () => c++); F.around(x - wx * 11, z - wz * 11, 6, () => up++);
      const s = -Math.abs(c - 1) * 2 - up * 3 + I[o + 3] * 3; if (s > sc && sun(x, z)) { sc = s; best = { i, x, z, h, wx, wz, R: k.reach * h / k.H * I[o + 1], name: k.name, load: I[o + 3] }; } }
    const B = best, off = B.R + .3, side = -1, px = B.x + B.wz * off * side, pz = B.z - B.wx * off * side, v = kmh / 3.6, head = Math.atan2(B.wx, -B.wz);
    P.start(px - B.wx * (v * 1.2 + 2), pz - B.wz * (v * 1.2 + 2), head, v); if (!!P.first !== !!first) P.toggleView();
    for (let i = 0, n = 0; i < 150 && n < 9; i++) { Object.assign(r.input, { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '' });
      const s = (r.pos.x - px) * B.wx + (r.pos.z - pz) * B.wz, e = (r.pos.x - px) * B.wz - (r.pos.z - pz) * B.wx, y = r.vel.y; r.vel.x = B.wx * v - B.wz * e * 2; r.vel.z = B.wz * v + B.wx * e * 2; r.heading = head; if (P.falling) return 'fell';
      g.sim(1 / 60); await raf(); g.frame(); if (s > -1.8 && (B.q = (B.q ?? -1) + 1) % 6 === 0) { await shot(n++); } }
    return JSON.stringify({ ...B, entries: F.passed?.array.filter(q => q.x >= 0).length, drops: F.fall.last }); }, +kmh, first));
} finally { await b.close(); }
execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap(f => ['-i', f]), '-filter_complex', `xstack=inputs=${files.length}:layout=${files.map((_, i) => `${['0', 'w0', 'w0+w0'][i % 3]}_${i > 2 ? Array(i / 3 | 0).fill('h0').join('+') : 0}`).join('|')},scale=2100:-1`, '-q:v', '3', D + pre + '.jpg']);
process.exit(0);
