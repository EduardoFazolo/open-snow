// light.mjs <port>: the game's own light, written down for the fast map: site/map/light.bin.
// For some two dozen heights of the sun, from deep night to high noon: the colour of the sun on snow and on everything else, the air, the camera, how bright the sky is in every direction and
// how much light it throws on snow that faces any direction. The page only mixes two neighbours, so turning the hour costs nothing. Run it again after a change of the light in the game.
import puppeteer from '../chrome.mjs';
import { writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
const [port] = process.argv.slice(2), SKY = 32, FALL = 16;
const HEIGHTS = [-18, -13, -10, -8, -6.5, -5.2, -4.2, -3.55, -3.45, -2.6, -1.7, -0.9, -0.3, 0.3, 1, 1.8, 2.8, 4, 5.5, 7.5, 10, 13, 17, 21, 27, 35, 46, 60]; // between -3.55 and -3.45 the moon takes over: nothing is mixed there
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 640, height: 400, deviceScaleFactor: 1 } });
try {
  const p = await b.newPage();
  p.on('pageerror', x => console.log('ERR', String(x).slice(0, 300)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&level=ultra&day=bright&hour=12.5`);
  await p.waitForFunction('window.game?.ready', { timeout: 100000 });
  const all = await p.evaluate(async (HEIGHTS, SKY, FALL) => {
    const { sunAt } = await import('/src/daytime.js');
    const g = game, t = g.terrain, W = g.play.tracks.wobble, L = W.look, dev = g.renderer.backend.device, half = g.THREE.DataUtils.fromHalfFloat, sky = g.sky;
    const hourOf = el => { let a = 12.6, b = 24; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (sunAt(m).elevation > el) a = m; else b = m; } return a; };
    let el = 0;
    sky.at = () => { if (el > 20) return sky.set(el, 200, 20, 20); const h = hourOf(el), m = sunAt((h + 11.2) % 24); return sky.set(el, sunAt(h).azimuth, Math.max(m.elevation + 42, 14), m.azimuth); };
    W.falls = () => 0.8 * Math.max(sky.key.y, 0); // the camera is set for a view that holds sun and shade, wherever one looks
    const read = async (tex, n, to) => {
      const buf = dev.createBuffer({ size: n * n * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), e = dev.createCommandEncoder();
      e.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: n * 8 }, [n, n]);
      dev.queue.submit([e.finish()]);
      await buf.mapAsync(GPUMapMode.READ);
      const u = new Uint16Array(buf.getMappedRange().slice(0)), out = [], k = n / to;
      buf.destroy();
      for (let y = 0; y < to; y++) for (let x = 0; x < to; x++) { const s = [0, 0, 0, 0]; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) for (let c = 0; c < 4; c++) s[c] += half(u[((y * k + j) * n + x * k + i) * 4 + c]) / (k * k); out.push(s); }
      return out;
    };
    const smooth = (a, b, x) => { const v = Math.min(1, Math.max(0, (x - a) / (b - a))); return v * v * (3 - 2 * v); }, mix = (a, b, k) => a + (b - a) * k;
    const out = [];
    let turn = 0;
    for (el of HEIGHTS) {
      g.setHour(12 + ++turn / 100); // the game asks for another light only when the clock has moved
      for (let i = 0; i < 16; i++) { await new Promise(r => requestAnimationFrame(r)); W.fast = true; W.leap = i < 3; g.frame(); await dev.queue.onSubmittedWorkDone(); }
      const v = u => { const x = u.value; return typeof x === 'number' ? x : x.isColor ? [x.r, x.g, x.b] : x.isVector4 ? [x.x, x.y, x.z, x.w] : [x.x, x.y, x.z]; }, level = v(L.tinted).map(k => k * L.filled.value), s = L.scale.value;
      const dome = (await read(W.air1.map, 256, SKY)).map(([r, g, b, a]) => { // as skyColor does it (src/wobble/look.js)
        const grey = 0.2126 * r + 0.7152 * g + 0.0722 * b, blue = smooth(0.02, 0.5, 1 - r / Math.max(b, 1e-9)), rich = mix(1, mix(0.35, 1.55, blue), a), white = [mix(0.9, 1.05, blue), mix(1, 1.16, blue), mix(1.1, 0.98, blue)];
        return [r, g, b].map((c, i) => Math.max(c * 0.2, mix(grey, c, rich)) * mix(1, white[i], a) * s);
      });
      const fall = (await read(W.air1.light, 64, FALL)).map(c => level.map((k, i) => c[i] * k));
      const sh = v(L.sunHere);
      out.push({ el, moon: sky.key === sky.moon || Math.abs(sky.key.y - sky.sun.y) > 1e-4 ? 1 : 0, night: sky.night, sun: sh.map((c, i) => c * level[i]), shines: smooth(0, 0.12, 0.3 * sh[0] + 0.6 * sh[1] + 0.1 * sh[2]), pale: L.velvet.value.w, wet: L.wet.value, grain: L.grain.value,
        light: v(t.sunColor), ambient: v(t.ambient), rockShade: v(t.rockShade), rockTint: v(t.rockTint), gold: v(t.gold), mist: v(t.mist), air: v(t.air), dims: v(t.dims), back: v(t.back), beyond: v(t.beyond), glowBack: v(t.glowBack), dawn: v(t.dawn), dusk: v(t.dusk), skyLean: v(t.skyLean), life: v(t.snowDay.life), sea: v(t.sea), lamps: v(t.lamps),
        around: v(W.around), sunk: v(W.sunk), camera: v(W.balance).map((c, i) => c * W.exposure.value * [0.926, 0.869, 0.907][i]), curve: v(W.curve), corner: v(W.corner), dome, fall });
    }
    return out;
  }, HEIGHTS, SKY, FALL);
  // The pictures: as the square root of the square root, 11 bits, each number told by what its neighbours do not say.
  const maps = [], numbers = [];
  for (const o of all) {
    o.most = [o.dome, o.fall].map(m => [0, 1, 2].map(c => Math.max(...m.map(v => v[c]), 1e-9)));
    [[o.dome, SKY], [o.fall, FALL]].forEach(([m, n], k) => {
      for (let c = 0; c < 3; c++) {
        const q = m.map(v => Math.round((Math.max(v[c], 0) / o.most[k][c]) ** 0.25 * 2047)), at = (x, y) => (x < 0 || y < 0 ? 0 : q[y * n + x]);
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) maps.push(at(x, y) - (x && y ? at(x - 1, y) + at(x, y - 1) - at(x - 1, y - 1) : x ? at(x - 1, y) : at(x, y - 1)));
      }
    });
    delete o.dome; delete o.fall;
    numbers.push(JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' ? +v.toPrecision(5) : v))));
  }
  const z = Int16Array.from(maps, v => (v << 1) ^ (v >> 31)), bytes = new Uint8Array(z.length * 2); // low bytes first, then the high ones, nearly all of them 0
  z.forEach((v, i) => { bytes[i] = v & 255; bytes[i + z.length] = v >> 8; });
  const head = Buffer.from(JSON.stringify({ SKY, FALL, at: numbers })), size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  const file = deflateRawSync(Buffer.concat([size, head, bytes]), { level: 9 });
  writeFileSync(new URL('../../site/map/light.bin', import.meta.url), file);
  for (const o of numbers) console.log(o.el, o.moon, 'sun', o.sun.map(v => v.toFixed(3)).join(' '), 'camera', o.camera.map(v => v.toFixed(2)).join(' '), 'ambient', o.ambient.map(v => v.toFixed(3)).join(' '), 'most', o.most[0].map(v => v.toFixed(2)).join(' '), o.most[1].map(v => v.toFixed(3)).join(' '));
  const o = numbers.at(-6); delete o.most; console.log(JSON.stringify(o));
  console.log('light.bin', file.length, 'bytes');
} finally {
  await b.close();
}
process.exit(0);
