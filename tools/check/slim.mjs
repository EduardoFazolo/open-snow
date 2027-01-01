// How far is each packed picture (src/slim.js) from the one it was made of? The game starts as always, and whatever it packs is compared on the chip, dot by dot, before the plain one goes.
//   bash tools/turn.sh node tools/check/slim.mjs <port>      half a minute. LEVEL=low, QUERY='&mountain=...'
// For its full size, the half and an eighth: the mean error of each channel (root of the mean square) and the largest, both in steps of 255. ms: what the packing takes the chip.
// It ends with 1 when a picture misses by more than its kind ever did (8 steps in the mean at full size; 10 with the smaller maps, where every point holds more), or when nothing was packed.
import puppeteer from '../chrome.mjs';
const [, , port] = process.argv, { env } = process, small = ['low', 'medium'].includes(env.LEVEL);
const watch = () => {
  window.packed = [];
  const code = `@group(0) @binding(0) var a: texture_2d<f32>; @group(0) @binding(1) var b: texture_2d<f32>; @group(0) @binding(2) var<storage, read_write> o: array<vec4f>;
    fn screen(c: vec4f) -> vec4f { return vec4f(select(1.055 * pow(max(c.rgb, vec3f(1e-9)), vec3f(1.0 / 2.4)) - 0.055, c.rgb * 12.92, c.rgb <= vec3f(0.0031308)), c.a); }
    override curve = false;
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3u) {
      let s = textureDimensions(a); var q = vec4f(0.0); var m = vec4f(0.0);
      for (var j = 0u; j < 64u; j++) { for (var i = 0u; i < 64u; i++) { let p = g.xy * 64u + vec2u(i, j); if (any(p >= s)) { continue; }
        var x = textureLoad(a, p, 0); var y = textureLoad(b, p, 0); if (curve) { x = screen(x); y = screen(y); } let e = abs(x - y) * 255.0; q += e * e; m = max(m, e); } }
      let k = g.y * ((s.x + 63u) / 64u) + g.x; o[k * 2u] = q; o[k * 2u + 1u] = m; }`;
  // the very module the game took: after a change of a file the server gives it a name of its own
  fetch('/src/graphics.js').then(r => r.text()).then(t => import(/["'](\/src\/slim\.js[^"']*)/.exec(t)[1])).then(({ Packer }) => {
    const pack = Packer.prototype.pack;
    Packer.prototype.pack = function (t) {
      const out = pack.call(this, t), d = this.device;
      if (!out) return out;
      const pipe = d.createComputePipeline({ layout: 'auto', compute: { module: d.createShaderModule({ code }), entryPoint: 'main', constants: { curve: +t.format.endsWith('srgb') } } }), row = { format: t.format, w: t.width, h: t.height, deep: t.depthOrArrayLayers, sizes: t.mipLevelCount, e: [] };
      for (const m of [0, 1, 3]) {
        if (m >= t.mipLevelCount) break;
        const w = t.width >> m, h = t.height >> m, X = Math.ceil(w / 64), Y = Math.ceil(h / 64), size = X * Y * 32, B = d.createBuffer({ size, usage: 132 }), R = d.createBuffer({ size, usage: 9 }), e = d.createCommandEncoder(), c = e.beginComputePass(), see = x => x.createView({ dimension: '2d', baseMipLevel: m, mipLevelCount: 1, arrayLayerCount: 1 });
        c.setPipeline(pipe);
        c.setBindGroup(0, d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: see(t) }, { binding: 1, resource: see(out) }, { binding: 2, resource: { buffer: B } }] }));
        c.dispatchWorkgroups(X, Y); c.end(); e.copyBufferToBuffer(B, 0, R, 0, size); d.queue.submit([e.finish()]);
        row.e.push(R.mapAsync(1).then(() => {
          const a = new Float32Array(R.getMappedRange()), q = [0, 0, 0, 0], most = [0, 0, 0, 0];
          for (let i = 0; i < a.length; i += 8) for (let k = 0; k < 4; k++) (q[k] += a[i + k]), (most[k] = Math.max(most[k], a[i + 4 + k]));
          return [q.map(v => Math.sqrt(v / w / h)), most];
        }));
      }
      const plain = t.destroy.bind(t); // kept a little longer: its packing is timed alone, once the game stands
      t.destroy = () => {};
      row.again = async () => { await d.queue.onSubmittedWorkDone(); const from = performance.now(); const x = pack.call(this, t); await d.queue.onSubmittedWorkDone(); const ms = performance.now() - from; x.destroy(); plain(); return ms; };
      packed.push(row);
      return out;
    };
  });
};
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1200, height: 750 } });
let bad = 0;
try {
  const p = await b.newPage();
  p.on('pageerror', e => (bad++, console.log('ERR', String(e.stack ?? e).slice(0, 400))));
  p.on('console', m => /Uncaptured|invalid|Device Lost/i.test(m.text()) && (bad++, console.log('said:', m.text().slice(0, 400))));
  await p.evaluateOnNewDocument(watch);
  await p.goto(`http://localhost:${port}/?test&level=${env.LEVEL ?? 'ultra'}&hour=13&day=clear${env.QUERY ?? ''}`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000, polling: 100 });
  const rows = await p.evaluate(async () => { const out = []; for (const { again, e, ...r } of packed) out.push({ ...r, e: await Promise.all(e), ms: await again() }); return out; });
  let was = 0, ms = 0;
  for (const t of rows) {
    const n = t.format.startsWith('rgba') ? 4 : t.format.startsWith('rg') ? 2 : 1, mb = ((t.w * t.h * t.deep * n) / 1e6) * (t.sizes > 1 ? 4 / 3 : 1), worse = Math.max(...t.e[0][0]) > (small ? 10 : 8);
    was += mb * (n === 1 ? 0.5 : n === 2 ? 0.5 : 0.75); ms += t.ms; bad += worse;
    console.log(`${t.format} ${t.w}x${t.h}${t.deep > 1 ? 'x' + t.deep : ''}, ${mb.toFixed(0)} MB, ${t.ms.toFixed(0)} ms${worse ? '  TOO FAR OFF' : ''}\n${t.e.map(([q, most], i) => `    ${['full ', 'half ', '1/8  '][i]} mean ${q.slice(0, n).map(v => v.toFixed(2).padStart(5)).join(' ')}   largest ${most.slice(0, n).map(v => v.toFixed(0).padStart(3)).join(' ')}`).join('\n')}`);
  }
  console.log(`${rows.length} pictures packed, ${was.toFixed(0)} MB less on the chip, ${ms.toFixed(0)} ms of its time`);
  if (!rows.length) bad++;
} finally {
  await Promise.race([b.close(), new Promise(d => setTimeout(d, 4000))]);
}
process.exit(bad ? 1 : 0);
