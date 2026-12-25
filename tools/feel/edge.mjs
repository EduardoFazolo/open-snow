// How the snow stands round the board: node edge.mjs <prefix> [kmh,kmh] [port] ["js to run first"]
import puppeteer from 'puppeteer-core'; 
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const [, , pre = 'edge', list = '2,6,15,40', port = '5199', js = ''] = process.argv, D = 'shots/', speeds = list.split(',').map(Number);
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 180000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1000,640'], defaultViewport: { width: 1000, height: 640, deviceScaleFactor: 2 } });
const files = [];
try {
  const p = await b.newPage(); let errs = 0; p.on('pageerror', e => errs++ < 5 && console.log('ERR', String(e.stack ?? e).slice(0, 600))); p.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && errs++ < 5 && console.log(m.text().slice(0, 900)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/newsnow.html?test&scale=1&hour=14`); await p.waitForFunction('window.game?.ready', { timeout: 70000 });
  await p.exposeFunction('keep', (n, d) => { const f = `${D}${pre}_${n}.jpg`; files.push(f); writeFileSync(f, Buffer.from(d, 'base64')); });
  if (js) await p.evaluate(js);
  const out = await p.evaluate(async speeds => {
    const g = game, P = g.play, r = P.rider, d = g.renderer.backend.device, W = newSnow, NU = 121, NV = 41, n = NU * NV, res = {}; g.ui.show('ride'); P.manual = true; document.getElementById('tip').style.display = 'none';
    const list = d.createBuffer({ size: n * 8, usage: 0x88 }), got = d.createBuffer({ size: n * 8, usage: 0x84 }), pipe = d.createComputePipeline({ layout: 'auto', compute: { module: d.createShaderModule({ code: `@group(0) @binding(0) var<storage, read> L: array<vec2<f32>>; @group(0) @binding(1) var<storage, read_write> O: array<vec2<f32>>; @group(0) @binding(2) var A: texture_2d<f32>; @group(0) @binding(3) var B: texture_2d<f32>;
      @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) { if (id.x >= ${n}u) { return; } let i = u32(L[id.x].x); let c = vec2<i32>(i32(i % 2048u), i32(i / 2048u)); let D = textureLoad(B, c, 0); O[id.x] = vec2<f32>(textureLoad(A, c, 0).x, D.y) - L[id.x].y; }` }) } }), grp = d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: list } }, { binding: 1, resource: { buffer: got } }, { binding: 2, resource: W.snow.Soft.createView() }, { binding: 3, resource: W.snow.D.createView() }] });
    const tip = u => Math.max(Math.abs(u) - 0.78 * 0.72, 0) ** 2 / (0.78 * 0.28) ** 2 * 0.07;
    const half = u => { const L = 0.78, e = Math.max(0, Math.abs(u) - (L - 0.15)) / 0.15; return Math.abs(u) > L ? 0 : (0.124 + 0.024 * (u / L) ** 2) * Math.sqrt(Math.max(0, 1 - e ** 2.4)); };
    const probe = async () => { const B = W.board, a = new Float32Array(n * 2); for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const u = -1.5 + i * 0.025, v = -0.5 + j * 0.025, k = tip(Math.max(-0.78, Math.min(0.78, u))), q = [0, 1, 2].map(c => B.at[c] + B.T[c] * u + B.S[c] * v + B.N[c] * k), t = c => ((Math.floor(c / 0.025) % 2048) + 2048) % 2048; a.set([t(q[0]) + 2048 * t(q[2]), q[1] - 2400], (i + NU * j) * 2); } d.queue.writeBuffer(list, 0, a);
      const R = d.createBuffer({ size: n * 8, usage: 9 }), e = d.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(pipe); c.setBindGroup(0, grp); c.dispatchWorkgroups(Math.ceil(n / 64)); c.end(); e.copyBufferToBuffer(got, 0, R, 0, n * 8); d.queue.submit([e.finish()]); await R.mapAsync(1); const o = new Float32Array(R.getMappedRange()).slice(); R.destroy(); return o; };
    const raf = () => new Promise(requestAnimationFrame), shot = async name => { const c = new OffscreenCanvas(1000, 640), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(g.renderer.domElement, 0, 0, 1000, 640); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.93 })).arrayBuffer()); let s = ''; for (let j = 0; j < u.length; j += 32768) s += String.fromCharCode(...u.subarray(j, j + 32768)); await keep(name, btoa(s)); };
    for (const v of speeds) { P.start(-4231, 331, 6.1, v / 3.6); if (P.first) P.toggleView(); const N = 150, sum = new Float32Array(n * 2); let took = 0, worst = 0;
      for (let i = 0; i < N; i++) { Object.assign(r.input, { steer: Math.sin(i / 25) * 0.8, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '' }); if (r.vel.length() > 0.05) r.vel.setLength(v / 3.6); g.sim(1 / 60);
        const a = P.figure.world, B = W.board, at = P.at; g.cam.position.set(at.x + 0.9 * Math.cos(r.heading) + 0.9 * Math.sin(r.heading), at.y + 1.25, at.z + 0.9 * Math.sin(r.heading) - 0.9 * Math.cos(r.heading)); g.cam.up.set(0, 1, 0); g.cam.lookAt(at.x + 0.2 * Math.sin(r.heading), at.y, at.z - 0.2 * Math.cos(r.heading)); g.cam.updateMatrixWorld();
        await raf(); g.frame(); if (i >= 60 && i % 6 === 0) { const o = await probe(); for (let k = 0; k < o.length; k++) sum[k] += o[k]; took++; } if (i === 110 || i === 149) await shot(`${v}_${i}`); }
      const at = (i, j, c) => sum[(i + NU * j) * 2 + c] / took * 100, over = [0, 0], deep = [0, 0]; let all = 0; for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) if (Math.abs(-0.5 + j * 0.025) < half(-1.5 + i * 0.025)) { all++; for (const c of [0, 1]) { over[c] += at(i, j, c) > 1; deep[c] = Math.max(deep[c], at(i, j, c)); } }
      const row = (c, j) => Array.from({ length: 21 }, (_, k) => at(k * 6, j, c).toFixed(1)).join(' '), col = (c, u) => Array.from({ length: 21 }, (_, k) => at(Math.round((u + 1.5) / 0.025), k * 2, c).toFixed(1)).join(' ');
      res[v] = { cell: W.snow.cell, soft: W.snow.soft, deep: W.snow.deep, sink: r.sink,  'covered % (seen, untouched)': over.map(x => (x / all * 100).toFixed(0)).join(' '), 'highest cm': deep.map(x => x.toFixed(1)).join(' '), 'along, tail to nose, seen': row(0, 20), 'along, untouched': row(1, 20), 'across middle, seen': col(0, 0), 'across middle, untouched': col(1, 0), 'across nose, seen': col(0, 0.6) }; }
    return res; }, speeds);
  for (const [v, o] of Object.entries(out)) { console.log('---', v, 'km/h'); for (const [k, x] of Object.entries(o)) console.log(k.padEnd(28), x); }
} finally { await b.close(); }
execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap(f => ['-i', f]), '-filter_complex', `${files.map((_, i) => `[${i}]scale=900:-1[s${i}]`).join(';')};${files.map((_, i) => `[s${i}]`).join('')}xstack=inputs=${files.length}:layout=${files.map((_, i) => `${i % 2 ? 'w0' : 0}_${i > 1 ? Array(i >> 1).fill('h0').join('+') : 0}`).join('|')}`, '-q:v', '3', D + pre + '.jpg']);
process.exit(0);
