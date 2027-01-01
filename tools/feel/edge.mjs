// Does snow stand on the board? The map of the snow close by is read back while he rides, and every point inside the outline of the board compared with its base there (the deck lies 1.2 cm over it).
// node tools/feel/edge.mjs <prefix> [kmh,kmh] [port] [page]   Turns at these speeds and a hard stop, on a run and in deep snow. WEAR=skis: the same for his two skis. Prints the share of the board under more than 2 cm of snow (must be 0) and fails otherwise; pictures: shots/<prefix>.jpg
import puppeteer from '../chrome.mjs';
import { writeFileSync } from 'node:fs';
import { ROWS } from '../../src/wobble/shapes.js';
import { execFileSync } from 'node:child_process';
const [, , pre = 'edge', list = '2,15,40', port = '5199', page = 'index.html'] = process.argv, D = 'shots/', files = []; let bad = 0;
const b = await puppeteer.launch({ headless: true, protocolTimeout: 180000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1000,640'], defaultViewport: { width: 1000, height: 640, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 600)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/${page}?test&scale=1&hour=14`); await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  await p.exposeFunction('keep', (n, d) => { const f = `${D}${pre}_${n}.jpg`; files.push(f); writeFileSync(f, Buffer.from(d, 'base64')); });
  for (const [where, x, z, h] of [['run', -4132, 232, 335], ['deep', 2440, 40, 200]]) for (const v of [...list.split(',').map(Number), 'stop']) {
    const o = await p.evaluate(async (name, x, z, h, v, rows, wear) => {
      const g = game, P = g.play, r = P.rider, N = newSnow, f = N.near, device = g.renderer.backend.device, stop = v === 'stop', raf = () => new Promise(requestAnimationFrame), W = 256; g.ui.show('ride'); P.manual = true; document.getElementById('tip').style.display = 'none';
      const wide = (m, u) => { const e = Math.min(Math.abs(u) / m.half, 1); return (m.waist + m.flare * e * e) * Math.sqrt(Math.max(0, 1 - e ** 7)); }, tip = (m, u) => m.rise * (Math.max(0, Math.abs(u) / m.half - m.from) / (1 - m.from)) ** 2;
      if (wear !== r.craft?.name) P.wear?.(wear); P.start(x, z, (h * Math.PI) / 180, (stop ? 45 : v) / 3.6); if (P.first) P.toggleView(); let all = 0, over = 0, most = -9, falls = 0;
      for (let i = 0; i < 130; i++) {
        Object.assign(r.input, { steer: stop ? 0 : Math.sin(i / 25) * 0.8, tuck: 0, brake: stop && i > 40 ? 1 : 0, jump: false, pitch: 0, grab: '' }); if (!stop && r.vel.length() > 0.05) r.vel.setLength(v / 3.6); if (P.falling) { falls++; break; } g.sim(1 / 60);
        const at = P.at, c = Math.cos(r.heading), s = Math.sin(r.heading); g.cam.position.set(at.x + 0.9 * c + 0.9 * s, at.y + 1.25, at.z + 0.9 * s - 0.9 * c); g.cam.up.set(0, 1, 0); g.cam.lookAt(at.x + 0.2 * s, at.y, at.z - 0.2 * c); g.cam.updateMatrixWorld(); await raf(); g.frame();
        if (i < 50 || i % 8 || !N.last || !r.grounded) continue;
        const B = N.last, { n, cell } = f, X0 = Math.floor(B.a[0] / cell) - W / 2, Z0 = Math.floor(B.a[2] / cell) - W / 2, read = device.createBuffer({ size: W * W * 4 * 4, usage: 9 }), e = device.createCommandEncoder(), wrap = k => ((k % n) + n) % n;
        const cuts = (k0) => { const a = wrap(k0), first = Math.min(W, n - a); return first < W ? [[0, a, first], [first, 0, W - first]] : [[0, a, W]]; }; for (const [ox, tx, w] of cuts(X0)) for (const [oz, tz, l] of cuts(Z0)) e.copyTextureToBuffer({ texture: f.height, origin: [tx, tz] }, { buffer: read, bytesPerRow: W * 4, offset: (oz * W + ox) * 4 }, [w, l]);
        device.queue.submit([e.finish()]); await read.mapAsync(1); const H = new Float32Array(read.getMappedRange());
        for (const F of B.feet ?? [B]) { if (!F.down) continue; const m = rows[F.row], HALF = m.half, det = F.T[0] * F.S[2] - F.T[2] * F.S[0]; for (let j = 0; j < W; j++) for (let k = 0; k < W; k++) { const dx = (X0 + k + 0.5) * cell - F.a[0], dz = (Z0 + j + 0.5) * cell - F.a[2], u = (dx * F.S[2] - dz * F.S[0]) / det, q = (F.T[0] * dz - F.T[2] * dx) / det - 0.5 * (F.bend ?? 0) * u * u /* a ski in a turn lies bent, as the stamp cuts it */; if (Math.abs(u) > HALF || Math.abs(q) > wide(m, u) - 0.012) continue; const d = H[j * W + k] + 2400 - (F.a[1] + u * F.T[1] + q * F.S[1] + tip(m, u)); all++; over += d > 0.02; most = Math.max(most, d); } }
        read.unmap(); read.destroy();
      }
      device.queue.submit([]); const c = new OffscreenCanvas(1000, 640), k = c.getContext('2d'); k.imageSmoothingQuality = 'high'; k.drawImage(g.renderer.domElement, 0, 0, 1000, 640); const a = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.93 })).arrayBuffer()); let t = ''; for (let j = 0; j < a.length; j += 32768) t += String.fromCharCode(...a.subarray(j, j + 32768)); await keep(name, btoa(t));
      return { points: all, covered: all ? +((over / all) * 100).toFixed(2) : NaN, highest: +(most * 100).toFixed(1), falls };
    }, `${where}_${v}`, x, z, h, v, ROWS, process.env.WEAR ?? 'board');
    const ok = o.covered < 0.5; bad += !ok; console.log(ok ? 'ok ' : 'BAD', where, v, v === 'stop' ? '' : 'km/h', `${o.covered} % of the board under more than 2 cm of snow, highest ${o.highest} cm over its base (${o.points} points${o.falls ? ', he fell' : ''})`);
  }
} finally { await b.close(); }
execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap(f => ['-i', f]), '-filter_complex', `${files.map((_, i) => `[${i}]scale=700:-1[s${i}]`).join(';')};${files.map((_, i) => `[s${i}]`).join('')}xstack=inputs=${files.length}:layout=${files.map((_, i) => `${i % 2 ? 'w0' : 0}_${i > 1 ? Array(i >> 1).fill('h0').join('+') : 0}`).join('|')}`, '-q:v', '3', D + pre + '.jpg']);
process.exit(bad ? 1 : 0);
