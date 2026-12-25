// How well trees hold together in motion: ride and turn, then compare each moving picture with the same view standing still.
// node moving.mjs <port> <prefix> [x z heading hour]   Writes shots/<prefix>_move.png (moving) and _still.png, prints the difference in fine detail.
import puppeteer from 'puppeteer-core';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [, , port, pre, x = '-4700', z = '900', h = '270', hour = '13'] = process.argv;
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'], defaultViewport: { width: 1600, height: 900 } });
const p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 600)));
await p.goto(`http://localhost:${port}/?test&scale=0.85`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
const r = await p.evaluate(async ([x, z, h, hour]) => {
  const g = game, P = g.play, cam = g.cam, W = 800, H = 450, c = new OffscreenCanvas(W, H), k = c.getContext('2d', { willReadFrequently: true }), Q = g.renderer.backend.device.queue;
  g.ui.show('ride'); P.manual = P.paused = true; P.figure.root.visible = false; g.spray.mesh.visible = false; g.setHour(hour); g.terrain.light(g.sky, g.renderer, true);
  cam.fov = 71; cam.updateProjectionMatrix();
  // 9 m/s forward while the view swings 50 degrees a second, as in a real turn
  const put = i => { const t = i / 60, a = (h * Math.PI) / 180 + 0.9 * (t - 0.75), X = x + Math.sin((h * Math.PI) / 180) * 9 * t, Z = z - Math.cos((h * Math.PI) / 180) * 9 * t, y = g.ground.height(X, Z) + 2.4; cam.position.set(X, y, Z); cam.lookAt(X + Math.sin(a) * 9, y - 0.7, Z - Math.cos(a) * 9); cam.updateMatrixWorld(); P.at.copy(cam.position); g.resort.update(0, cam.position); };
  const draw = async () => { await new Promise(requestAnimationFrame); g.frame(); };
  const grab = async () => { k.drawImage(g.renderer.domElement, 0, 0, W, H); const d = k.getImageData(0, 0, W, H).data, o = new Float32Array(W * H); for (let j = 0; j < o.length; j++) o[j] = d[j * 4] * 0.3 + d[j * 4 + 1] * 0.6 + d[j * 4 + 2] * 0.1; return o; };
  const fine = o => { const q = new Float32Array(o.length); for (let y = 1; y < H - 1; y++) for (let i = 1; i < W - 1; i++) { const j = y * W + i; q[j] = Math.abs(o[j] * 4 - o[j - 1] - o[j + 1] - o[j - W] - o[j + W]); } return q; };
  const out = [];
  for (const stop of [40, 52, 64]) {
    for (let i = 0; i <= stop; i++) { put(i); P.time += 1 / 60; await draw(); }
    const A = await grab(); if (stop === 40) window.shotA = await c.convertToBlob();
    for (let i = 0; i < 40; i++) await draw();
    const B = await grab(), fa = fine(A), fb = fine(B); let e = 0, n = 0, sa = 0, sb = 0;
    for (let j = 0; j < A.length; j++) { e += Math.abs(A[j] - B[j]); sa += fa[j]; sb += fb[j]; n++; }
    out.push([e / n, sa / n, sb / n]);
  }
  return out;
}, [+x, +z, +h, +hour]);
console.log(r.map(v => `off by ${v[0].toFixed(2)}, fine detail moving ${v[1].toFixed(1)} still ${v[2].toFixed(1)}`).join(' | '));
for (const [n, still] of [['move', 0], ['still', 1]]) {
  await p.evaluate(async ([x, z, h, still]) => {
    const g = game, cam = g.cam, P = g.play, put = i => { const t = i / 60, a = (h * Math.PI) / 180 + 0.9 * (t - 0.75), X = x + Math.sin((h * Math.PI) / 180) * 9 * t, Z = z - Math.cos((h * Math.PI) / 180) * 9 * t, y = g.ground.height(X, Z) + 2.4; cam.position.set(X, y, Z); cam.lookAt(X + Math.sin(a) * 9, y - 0.7, Z - Math.cos(a) * 9); cam.updateMatrixWorld(); P.at.copy(cam.position); g.resort.update(0, cam.position); };
    for (let i = 0; i <= 40; i++) { put(i); P.time += 1 / 60; await new Promise(requestAnimationFrame); g.frame(); }
    if (still) for (let i = 0; i < 40; i++) { await new Promise(requestAnimationFrame); g.frame(); }
    await g.renderer.backend.device.queue.onSubmittedWorkDone();
  }, [+x, +z, +h, still]);
  await p.screenshot({ path: `shots/${pre}_${n}.png` });
}
await b.close();
process.exit(0);
