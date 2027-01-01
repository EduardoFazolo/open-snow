// Does anything pop, twitch or switch its look while he rides? Every picture at full size is compared on the chip with the one before it, moved along with the world; a place that differs for one picture far more than
// in the pictures round it has jumped. bash tools/turn.sh node tools/check/pops.mjs <port> <prefix> [forest|slope|village] [km/h] [seconds] ['&query']
// Instead of a stretch 'x:z:heading': he flies there in the suit, and the number after it is not km/h but metres over the snow.
// FIRST=1 through his eyes. STEP='16.7,33,50' ms a picture, again and again (a busy computer; default 1000/60). FROM=2 seconds. CODE='...' JS of g before the ride. AT='30:g.sharp(0.56);60:g.sharp(0.5)' JS before the 30th picture.
// Prints the worst places and writes shots/<prefix>_pops.png: a row each, two pictures before, the picture, one after (at the size of the screen's own dots), and how much jumps in every picture.
import puppeteer from '../chrome.mjs'; import { riding } from './way.mjs'; import { writeFileSync } from 'node:fs';
const [, , port, prefix, way = 'forest', kmh = 60, seconds = 3, query = ''] = process.argv, E = process.env;
const b = await puppeteer.launch({ headless: true, protocolTimeout: 300000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: +(E.W ?? 1512), height: +(E.H ?? 860), deviceScaleFactor: +(E.DPR ?? 2) } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('PAGE', String(e).slice(0, 300))); p.on('console', m => /error/i.test(m.type()) && console.log('CON', m.text().slice(0, 300)));
  await p.goto(`http://localhost:${port}/?test&level=ultra&scale=${E.SCALE ?? 0.5}&hour=${E.HOUR ?? 11}&day=${E.DAY ?? 'bright'}${query}`); await p.waitForFunction('window.game?.ready', { timeout: 100000 });
  await p.evaluate(riding); await p.evaluate(() => WAYS(1000));
  const out = await p.evaluate(async (way, kmh, seconds, first, steps, from, code, at, most) => {
    const g = game, d = g.renderer.backend.device, own = t => g.renderer.backend.get(t).texture, wait = () => new Promise(r => requestAnimationFrame(r));
    g.ui.show('ride'); g.play.manual = true; if (g.play.first !== first) g.play.toggleView(); g.resize(); if (code) new Function('g', code)(g);
    if (way.includes(':')) await new Promise(r => FLY(way, seconds + 1, +kmh, r)); else { const q = WAY(way); RIDE(way, kmh); g.play.start(q[0][0], q[0][1], Math.atan2(q[2][0] - q[0][0], q[0][1] - q[2][1]), kmh / 3.6); }
    const canvas = g.renderer.domElement, W = canvas.width, H = canvas.height, KEEP = 8, U = GPUTextureUsage, cw = Math.ceil(W / 4), ch = Math.ceil(H / 4), format = navigator.gpu.getPreferredCanvasFormat();
    const pics = Array.from({ length: KEEP }, () => d.createTexture({ size: [W, H], format, usage: U.COPY_DST | U.COPY_SRC | U.TEXTURE_BINDING })), sampler = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const sums = d.createBuffer({ size: cw * ch * 4, usage: 128 | 4 }), read = d.createBuffer({ size: cw * ch * 4, usage: 1 | 8 });
    const pipe = d.createComputePipeline({ layout: 'auto', compute: { entryPoint: 'main', module: d.createShaderModule({ code: `
@group(0) @binding(0) var now: texture_2d<f32>; @group(0) @binding(1) var was: texture_2d<f32>; @group(0) @binding(2) var moved: texture_2d<f32>; @group(0) @binding(3) var smp: sampler; @group(0) @binding(4) var<storage, read_write> o: array<f32>;
fn mean(t: texture_2d<f32>, c: vec2<f32>, e: vec2<f32>) -> vec3<f32> { return (textureSampleLevel(t, smp, c + e * vec2<f32>(-1.0, -1.0), 0.0).rgb + textureSampleLevel(t, smp, c + e * vec2<f32>(1.0, -1.0), 0.0).rgb + textureSampleLevel(t, smp, c + e * vec2<f32>(-1.0, 1.0), 0.0).rgb + textureSampleLevel(t, smp, c + e, 0.0).rgb) * 0.25; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= ${cw}u || id.y >= ${ch}u) { return; } let e = 1.0 / vec2<f32>(textureDimensions(now)); let uv = (vec2<f32>(id.xy) * 4.0 + 2.0) * e; let m = vec2<f32>(textureDimensions(moved)); let go = textureLoad(moved, vec2<i32>(uv * m), 0).xy * vec2<f32>(0.5, -0.5);
  let a = mean(now, uv, e); let old = uv - go; var best = 9.0; // the motion is known only to a part of a dot: the best of nine places
  if (any(old < vec2<f32>(0.004)) || any(old > vec2<f32>(0.996))) { o[id.y * ${cw}u + id.x] = 0.0; return; }
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let v = abs(a - mean(was, old + e * 1.5 * vec2<f32>(f32(x), f32(y)), e)); best = min(best, max(max(v.x, v.y), v.z)); } } o[id.y * ${cw}u + id.x] = best * 255.0; }` }) } });
    const BW = Math.ceil(cw / 8), BH = Math.ceil(ch / 8), maps = [], found = [], each = [], CUT = 220, rides = Math.round(seconds * 60); let t = 0;
    for (let i = 0; i < rides; i++) {
      const dt = steps[i % steps.length] / 1000; for (let left = dt; left > 1e-6; left -= 1 / 60) g.sim(Math.min(left, 1 / 60)); t += dt; if (at[i]) new Function('g', at[i])(g); await wait(); g.frame(); d.queue.submit([]);
      const e = d.createCommandEncoder(), here = pics[i % KEEP], last = pics[(i + KEEP - 1) % KEEP]; e.copyTextureToTexture({ texture: g.renderer.backend.context.getCurrentTexture() }, { texture: here }, [W, H]);
      const c = e.beginComputePass(); c.setPipeline(pipe); c.setBindGroup(0, d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [here, last, own(g.aa.velocityNode.value)].map((x, binding) => ({ binding, resource: x.createView() })).concat([{ binding: 3, resource: sampler }, { binding: 4, resource: { buffer: sums } }]) })); c.dispatchWorkgroups(Math.ceil(cw / 8), Math.ceil(ch / 8)); c.end(); e.copyBufferToBuffer(sums, 0, read, 0, cw * ch * 4); d.queue.submit([e.finish()]);
      await read.mapAsync(1); const R = new Float32Array(read.getMappedRange()), M = new Float32Array(BW * BH); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) M[(y >> 3) * BW + (x >> 3)] += R[y * cw + x] / 64; read.unmap(); maps.push(M); if (maps.length > 7) maps[maps.length - 8] = null;
      // Three pictures later one knows whether the picture i - 3 stood alone.
      const j = i - 3; if (j < 4 || t < from) continue;
      const J = maps[j], near = [-3, -2, -1, 1, 2, 3].map(k => maps[j + k]), hot = new Uint8Array(BW * BH), by = new Float32Array(BW * BH); let sum = 0;
      for (let k = 0; k < BW * BH; k++) { const x = k % BW, y = (k / BW) | 0; let high = []; for (const m of near) { let h = 0; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const X = x + u, Y = y + v; if (X >= 0 && Y >= 0 && X < BW && Y < BH) h = Math.max(h, m[Y * BW + X]); } high.push(h); } high.sort((a, b) => a - b); by[k] = J[k] - high[3]; if (by[k] > most && J[k] > 1.8 * high[3]) (hot[k] = 1), (sum += by[k]); }
      each.push([j, +sum.toFixed(1)]);
      const seen = new Uint8Array(BW * BH); for (let k = 0; k < BW * BH; k++) if (hot[k] && !seen[k]) { const pile = [k], all = []; seen[k] = 1; while (pile.length) { const o = pile.pop(); all.push(o); const x = o % BW, y = (o / BW) | 0; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const X = x + u, Y = y + v, n = Y * BW + X; if (X >= 0 && Y >= 0 && X < BW && Y < BH && hot[n] && !seen[n]) (seen[n] = 1), pile.push(n); } }
        const score = all.reduce((a, o) => a + by[o], 0), cx = all.reduce((a, o) => a + (o % BW) * by[o], 0) / score, cy = all.reduce((a, o) => a + ((o / BW) | 0) * by[o], 0) / score, f = { j, score, blocks: all.length, x: Math.round(cx * 32 + 16), y: Math.round(cy * 32 + 16), t: +t.toFixed(2) };
        if (found.length >= 14 && score < found[found.length - 1].score) continue; // cut it out now, before the pictures are written over
        const x0 = Math.min(Math.max(f.x - CUT / 2, 0), W - CUT), y0 = Math.min(Math.max(f.y - CUT / 2, 0), H - CUT), row = Math.ceil((CUT * 4) / 256) * 256, buf = d.createBuffer({ size: row * CUT * 4, usage: 1 | 8 }), en = d.createCommandEncoder(); [-2, -1, 0, 1].forEach((o, n) => en.copyTextureToBuffer({ texture: pics[(j + o) % KEEP], origin: [x0, y0] }, { buffer: buf, offset: row * CUT * n, bytesPerRow: row }, [CUT, CUT])); d.queue.submit([en.finish()]); await buf.mapAsync(1); f.cut = new Uint8Array(buf.getMappedRange().slice(0)); f.row = row; buf.destroy();
        found.push(f); found.sort((a, b) => b.score - a.score); found.length = Math.min(found.length, 14); }
    }
    const sheet = new OffscreenCanvas((CUT * 2 + 6) * 4, (CUT * 2 + 6) * Math.max(found.length, 1)), s = sheet.getContext('2d'); s.imageSmoothingEnabled = false; const bgr = format.startsWith('bgra');
    for (let n = 0; n < found.length; n++) for (let o = 0; o < 4; o++) { const f = found[n], im = new ImageData(CUT, CUT); for (let y = 0; y < CUT; y++) for (let x = 0; x < CUT; x++) { const a = f.row * (CUT * o + y) + x * 4, z = (y * CUT + x) * 4; im.data[z] = f.cut[a + (bgr ? 2 : 0)]; im.data[z + 1] = f.cut[a + 1]; im.data[z + 2] = f.cut[a + (bgr ? 0 : 2)]; im.data[z + 3] = 255; } s.drawImage(await createImageBitmap(im), o * (CUT * 2 + 6), n * (CUT * 2 + 6), CUT * 2, CUT * 2); }
    const u = new Uint8Array(await (await sheet.convertToBlob({ type: 'image/png' })).arrayBuffer()); let text = ''; for (let j = 0; j < u.length; j += 32768) text += String.fromCharCode(...u.subarray(j, j + 32768));
    return { found: found.map(({ cut, row, ...f }) => f), each, sheet: btoa(text), size: [W, H] };
  }, way, +kmh, +seconds, E.FIRST === '1', (E.STEP ?? String(1000 / 60)).split(',').map(Number), +(E.FROM ?? 1), E.CODE ?? '', Object.fromEntries((E.AT ?? '').split(';').filter(Boolean).map(s => [s.slice(0, s.indexOf(':')), s.slice(s.indexOf(':') + 1)])), +(E.MOST ?? 5));
  writeFileSync(`shots/${prefix}_pops.png`, Buffer.from(out.sheet, 'base64'));
  const sum = out.each.map(e => e[1]).sort((a, b) => a - b); console.log(`${out.size.join('x')}, ${sum.length} pictures; what jumps in one: middle ${sum[sum.length >> 1]}, one in ten ${sum[Math.floor(sum.length * 0.9)]}, worst ${sum.at(-1)}`);
  for (const f of out.found) console.log(`picture ${f.j} (${f.t} s)  at ${f.x},${f.y}  ${f.blocks} squares of 32 dots  ${f.score.toFixed(0)}`);
  if (E.ALL) console.log(out.each.map(e => e.join(':')).join(' '));
} finally { await b.close(); }
