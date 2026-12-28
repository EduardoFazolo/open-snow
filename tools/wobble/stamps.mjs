// The chip's own clock for every pass of a picture, for cost.mjs and pair.mjs. `early` runs before the page, `ready` once the game stands; then T.on = true, T.nr = number of the picture, await T.read().
// Passes overlap: each counts for the time it adds.
export const early = () => { window.WebSocket = class { addEventListener() {} close() {} send() {} };
      globalThis.pictures = 0; const sizes = (globalThis.sizes = new WeakMap()), view = GPUTexture.prototype.createView; // each drawing pass is named by the picture it draws into
      GPUTexture.prototype.createView = function (o) { const v = view.call(this, o); sizes.set(v, `${this.width >> (o?.baseMipLevel ?? 0)}x${this.height >> (o?.baseMipLevel ?? 0)} ${this.format} ${/^bgra8/.test(this.format) ? 'the screen' : `${this.label ?? ''} ${this.nr ??= ++globalThis.pictures}`}`); return v; };
    };
export const ready = () => {
      const g = game, d = g.renderer.backend.device, N = 4096, set = d.createQuerySet({ type: 'timestamp', count: N }), sum = d.createBuffer({ size: N * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }), was = d.createCommandEncoder.bind(d);
      const T = (globalThis.T = { on: false, names: [], where: '', nr: 0 }); // nr: which picture, when several are read at once
      const stamp = name => { const i = T.names.length; if (i * 2 + 2 > N) return undefined; T.names.push([T.nr, name]); return { querySet: set, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 }; };
      const sizes = globalThis.sizes;
      d.createCommandEncoder = o => {
        const e = was(o); if (!T.on) return e;
        const draw = e.beginRenderPass.bind(e), work = e.beginComputePass.bind(e);
        e.beginRenderPass = o => { const v = o.colorAttachments?.[0]?.view ?? o.depthStencilAttachment?.view; return draw(o.timestampWrites ? o : { ...o, timestampWrites: stamp('draw ' + (sizes.get(v) ?? 'screen') + (o.colorAttachments?.length ? '' : ' depth')) }); };
        e.beginComputePass = o => {
          if (o?.timestampWrites) return work(o);
          if (!T.where) return work({ ...o, timestampWrites: stamp('compute ' + (o?.label || '')) });
          let real = null, name = null;
          return { setPipeline(q) { const n = T.where + ' ' + (q.label || '?').replace('wobble ', ''); if (n !== name) { real?.end(); real = work({ timestampWrites: stamp(n) }); name = n; } real.setPipeline(q); }, setBindGroup: (...a) => real.setBindGroup(...a), dispatchWorkgroups: (...a) => real.dispatchWorkgroups(...a), dispatchWorkgroupsIndirect: (...a) => real.dispatchWorkgroupsIndirect(...a), end: () => real?.end() };
        };
        return e;
      };
      const s = globalThis.newSnow;
      if (s?.near) {
        for (const k of ['near', 'wide']) { const f = s[k], old = f.step; f.step = function (...a) { T.where = k; try { return old.apply(this, a); } finally { T.where = 'snow'; } }; }
        for (const k of ['step', 'air']) { const old = s[k]; s[k] = function (...a) { T.where = 'snow'; try { return old.apply(this, a); } finally { T.where = ''; } }; }
      }
      T.read = async () => { const n = T.names.length, up = d.createBuffer({ size: N * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), e = was(); e.resolveQuerySet(set, 0, n * 2, sum, 0); e.copyBufferToBuffer(sum, 0, up, 0, N * 8); d.queue.submit([e.finish()]); await up.mapAsync(1); const v = [...new BigUint64Array(up.getMappedRange(), 0, n * 2)]; up.destroy(); const all = [];
        for (const nr of new Set(T.names.map(q => q[0]))) { const by = {}; let lo = 0n, hi = 0n; T.names.map(([k, q], i) => [q, v[2 * i], v[2 * i + 1], k]).filter(([, a, b, k]) => k === nr && a && b >= a).sort((a, b) => (a[2] < b[2] ? -1 : 1)).forEach(([q, a, b]) => { lo ||= a; if (a < lo) lo = a; by[q] = (by[q] ?? 0) + Number(b - (a > hi ? a : hi)) / 1e6; hi = b; }); by['= first to last'] = Number(hi - lo) / 1e6; all.push(by); }
        T.names.length = 0; return all; };
    };
