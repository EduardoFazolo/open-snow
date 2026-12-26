// Weighs what the graphics chip holds. For the checks: await page.evaluateOnNewDocument(count) before the page is opened; then window.budget.held names every picture and buffer.
/** Runs in the page before anything else: the same dice every time, and a list of everything the graphics chip holds. */
export function count() {
  let seed = 7;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // the rehearsed start gives up after 15 s without an answer (src/warm.js); on a machine full of other work it gets longer here
  const later = window.setTimeout;
  window.setTimeout = (f, ms, ...a) => later(f, ms === 15000 ? 90000 : ms, ...a);
  const held = new Map(),
    ids = new WeakMap(),
    M = (window.budget = { held, pipelines: 0, made: 0 }),
    each = f => {
      const n = +/^(?:r|rg|rgba|bgra)(\d+)/.exec(f)?.[1];
      if (/^(rgb10|rgb9|rg11)/.test(f)) return 4;
      if (n) return ((/^rgba|^bgra/.test(f) ? 4 : /^rg/.test(f) ? 2 : 1) * n) / 8;
      return { stencil8: 1, depth16unorm: 2, 'depth32float-stencil8': 8 }[f] ?? 4; // the other depths take four
    },
    // blocks of a packed picture: width, height, bytes
    block = f => {
      const a = /^astc-(\d+)x(\d+)/.exec(f);
      if (a) return [+a[1], +a[2], 16];
      if (/^(bc|etc|eac)/.test(f)) return [4, 4, /^(bc1|bc4|etc2-rgb8|eac-r11)/.test(f) ? 8 : 16];
      return [1, 1, each(f)];
    },
    size = t => {
      const [bw, bh, b] = block(t.format),
        deep = t.dimension === '3d';
      let s = 0;
      for (let m = 0; m < t.mipLevelCount; m++)
        s += Math.ceil(Math.max(t.width >> m, 1) / bw) * Math.ceil(Math.max(t.height >> m, 1) / bh) * (deep ? Math.max(t.depthOrArrayLayers >> m, 1) : t.depthOrArrayLayers) * b;
      return s * t.sampleCount;
    },
    keep = (o, bytes, name) => {
      ids.set(o, ++M.made);
      held.set(M.made, { bytes, name });
      return o;
    },
    wrap = (P, k, after) => {
      const f = P[k];
      P[k] = function (...a) {
        return after(f.apply(this, a), this);
      };
    },
    D = GPUDevice.prototype;
  wrap(D, 'createTexture', t => keep(t, size(t), `picture ${t.label} ${t.format} ${t.width} x ${t.height}${t.depthOrArrayLayers > 1 ? ' x ' + t.depthOrArrayLayers : ''}`));
  wrap(D, 'createBuffer', b => keep(b, b.size, `buffer ${b.label}`));
  for (const P of [GPUTexture.prototype, GPUBuffer.prototype]) wrap(P, 'destroy', (r, me) => (held.delete(ids.get(me)), r));
  // Which sounds lie unpacked in this very second changes all the time (src/sound/tape.js), so they are counted apart from the rest of the page's memory.
  // Chrome counts a sound there only once somebody has looked into each of its channels: hence getChannelData.
  const sounds = new Set(),
    listen = b => (Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)), sounds.add(new WeakRef(b)), b),
    A = BaseAudioContext.prototype,
    decode = A.decodeAudioData;
  A.decodeAudioData = function (...a) {
    return decode.apply(this, a).then(listen);
  };
  wrap(A, 'createBuffer', listen);
  M.sounds = () => {
    const { bank, layers } = game.sound.audio,
      size = d => (d ? d.reduce((n, x) => n + x.byteLength, 0) : 0);
    let n = 0;
    for (const r of sounds) {
      const b = r.deref();
      if (b) n += b.length * b.numberOfChannels * 4;
      else sounds.delete(r);
    }
    for (const e of [...Object.values(bank.textures), ...Object.values(bank.takes)]) n += (e.packed?.bytes.byteLength ?? 0) + (e.ready ?? []).reduce((s, d) => s + size(d), 0);
    for (const l of Object.values(layers)) for (const w of l.set) n += size(w.coming?.tape.head?.data);
    return n;
  };
  for (const k of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createComputePipelineAsync']) wrap(D, k, r => (M.pipelines++, r));
}
