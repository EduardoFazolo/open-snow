// The flight recorder: keeps the last minutes of pictures and names what was different in the late ones. On localhost only (?flight=0 without), never in a check with ?test.
// F9 saves it as a file, `game.flight.tell()` in the console names the causes at once, tools/check/flight.mjs reads a saved one. ?flight=passes also times every pass of the chip.
// It only writes numbers into lists made at the start: less than 0.1 ms a picture. What runs hundreds of times in one is counted, never timed: to ask the clock twice for every small upload cost more than all the rest.
const KEEP = 30000, // pictures: four minutes at 120 a second
  RING = 6, // answers of the chip that may be on their way
  PASSES = 120;
/** One number each for every picture, before the times of what ran. gap: until the next picture; js: the page's own work; aside: its work between two pictures (keys, answers, files); chip: from its first pass to the finished picture. */
export const FACTS = ['t', 'gap', 'js', 'chip', 'aside', 'x', 'z', 'speed', 'mode', 'sharp', 'near map', 'wide map', 'far map', 'walls in', 'bytes', 'maps sent', 'buffers', 'textures', 'programs', 'passes', 'steps', 'garbage', 'heap'];
const F = Object.fromEntries(FACTS.map((n, i) => [n, i])),
  COUNTED = ['near map', 'wide map', 'far map', 'walls in', 'maps sent', 'buffers', 'textures', 'programs', 'garbage'];

const mid = l => (l.length ? l.sort((a, b) => a - b)[l.length >> 1] : 0);
/** What made pictures late. d: { names, rows } with the facts first. A picture is late when it took `much` times as long as the usual one round it. Answers { late: [...], causes: [[name, ms, times, most]], ... }. */
export function blame({ names, rows }, much = 1.25) {
  const late = [], causes = new Map(), all = rows.map(r => r[F.gap]).filter(g => g > 0 && g < 1000), own = names.slice(FACTS.length);
  for (let from = 0; from < rows.length; from += 120) {
    const part = rows.slice(from, from + 120), round = rows.slice(Math.max(0, from - 60), from + 180), usual = names.map((_, k) => (k < 2 ? 0 : mid(round.map(r => r[k])))), gap = mid(round.map(r => r[F.gap]).filter(g => g > 0));
    part.forEach((r, n) => {
      if (!(r[F.gap] > gap * much) || r[F.gap] >= 1000) return; // longer: the page lay in the background
      // The picture before may be what the chip was still busy with.
      const before = rows[from + n - 1] ?? r, more = r[F.gap] - gap, js = Math.max(r[F.js] - usual[F.js], 0), chip = Math.max(r[F.chip], before[F.chip]) - usual[F.chip],
        list = own.map((name, k) => [name, r[FACTS.length + k] - usual[FACTS.length + k]]).filter(([name, v]) => v > 0.3 && !name.startsWith('chip: ')).sort((a, b) => b[1] - a[1]),
        named = list.reduce((s, [, v]) => s + v, 0), seen = COUNTED.filter(name => r[F[name]] > usual[F[name]] || before[F[name]] > usual[F[name]]),
        bytes = Math.max(r[F.bytes], before[F.bytes]) - usual[F.bytes];
      if (bytes > 3e5) seen.push(`${(bytes / 1e6).toFixed(1)} MB sent`);
      if (r[F.sharp] !== before[F.sharp]) seen.push('sharpness');
      if (js - named > 0.5) list.push(['the rest of the page' + (r[F.garbage] || rows[from + n + 1]?.[F.garbage] ? ' (garbage)' : ''), js - named]);
      const passes = own.map((name, k) => [name, Math.max(r[FACTS.length + k], before[FACTS.length + k]) - usual[FACTS.length + k]]).filter(([name, v]) => v > 0.2 && name.startsWith('chip: ')).sort((a, b) => b[1] - a[1]);
      list.sort((a, b) => b[1] - a[1]);
      const where = js > more * 0.5 && js >= chip ? 'page' : chip > more * 0.35 ? 'chip' : js > more * 0.25 ? 'page' : 'neither',
        aside = Math.max(r[F.aside], before[F.aside]) - usual[F.aside],
        why = aside > more * 0.5 && aside > js ? 'page: between two pictures (keys, answers, files)' : where === 'page' ? 'page: ' + (list[0]?.[0] ?? '?') : where === 'chip' ? 'chip: ' + (passes[0]?.[0].slice(6) ?? (seen.join(', ') || 'the picture itself')) : 'neither page nor chip' + (seen.length ? ': ' + seen.join(', ') : '');
      late.push({ n: from + n, t: r[F.t], gap: r[F.gap], usual: gap, js: r[F.js], aside, chip: Math.max(r[F.chip], before[F.chip]), speed: r[F.speed], x: r[F.x], z: r[F.z], why, more: list.slice(0, 5), passes: passes.slice(0, 4), seen });
      const c = causes.get(why) ?? causes.set(why, [why, 0, 0, 0]).get(why);
      c[1] += more; c[2]++; c[3] = Math.max(c[3], r[F.gap] / gap);
    });
  }
  const spread = l => { l = l.sort((a, b) => a - b); const at = q => l[Math.min(l.length - 1, Math.floor(q * l.length))] ?? 0; return { mid: at(0.5), p99: at(0.99), most: at(1) }; };
  // chip, page: how long each of them worked on a picture. A screen shows only whole steps of its own beat, so how evenly the game runs is seen better here.
  return { late, causes: [...causes.values()].sort((a, b) => b[1] - a[1]), pictures: all.length, fps: (1000 * all.length) / all.reduce((a, b) => a + b, 0), chip: spread(rows.map(r => r[F.chip]).filter(v => v > 0)), page: spread(rows.map(r => r[F.js])), ...spread(all) };
}

/** How much longer chip and page work on the pictures in which a thing happens, against the others: [[name, chip ms, page ms, share of the pictures], ...]. */
export function costs({ rows }) {
  const mean = (l, k) => l.reduce((s, r) => s + r[F[k]], 0) / Math.max(l.length, 1), timed = rows.filter(r => r[F.chip] > 0);
  return COUNTED.map(name => {
    const [yes, no] = [true, false].map(on => timed.filter(r => r[F[name]] > 0 === on));
    return [name, mean(yes, 'chip') - mean(no, 'chip'), mean(yes, 'js') - mean(no, 'js'), yes.length / Math.max(timed.length, 1), yes.length > 2 && no.length > 2];
  }).filter(c => c[4]).sort((a, b) => b[1] - a[1]);
}

export class Flight {
  #data; #wide; #names; #n = 0; // pictures begun
  #row = 0; #open = false; #stack = new Float64Array(64); #deep = 0; #own = [];
  #clock = null; #pass = 0; #screen = false; #from = 0; #keep; #last = 0; #bell = new MessageChannel();
  /** own: what to time, { name: [object, 'method', ...] }. fine: every pass of the chip by itself. */
  constructor(game, own, { snow = null, fine = false } = {}) {
    Object.assign(this, { game, snow, fine });
    this.#own = Object.entries(own).filter(([, [o, f]]) => o?.[f]);
    this.#names = [...FACTS, ...this.#own.map(e => e[0])];
    this.#wide = this.#names.length + (fine ? 48 : 0);
    this.#keep = fine ? KEEP >> 1 : KEEP;
    this.#data = new Float32Array(this.#keep * this.#wide);
    this.#from = performance.now();
    this.#own.forEach(([, [o, ...names]], k) => { for (const name of names) o[name] && this.#time(o, name, FACTS.length + k); });
    this.#listen(game.renderer.backend.device);
    const again = () => new FinalizationRegistry(() => { this.#data[this.#row + F.garbage]++; (this.registry = again()).register({}, 0); });
    (this.registry = again()).register({}, 0); // told when the garbage collector has been round
    addEventListener('keydown', e => e.code === 'F9' && (e.preventDefault(), this.save()));
  }
  /** Its own time only: what is timed inside of it counts there. */
  #time(o, name, k) {
    while (!Object.hasOwn(o, name)) o = Object.getPrototypeOf(o); // where it is written: some ask an object whether it has a method of its own
    const f = o[name], me = this;
    o[name] = function () {
      const from = performance.now(), d = ++me.#deep;
      me.#stack[d] = 0;
      try { return f.apply(this, arguments); }
      finally { const took = performance.now() - from; me.#data[me.#row + k] += took - me.#stack[d]; me.#stack[--me.#deep] += took; }
    };
  }
  #count(o, name, k) {
    const f = o[name], me = this;
    o[name] = function () { me.#data[me.#row + k]++; return f.apply(this, arguments); };
  }
  #listen(device) {
    const { queue } = device, write = queue.writeBuffer, own = this;
    queue.writeBuffer = function (to, at, data, from = 0, n) {
      own.#data[own.#row + F.bytes] += n === undefined ? data.byteLength - from * (data.BYTES_PER_ELEMENT ?? 1) : n * (data.BYTES_PER_ELEMENT ?? 1);
      return n === undefined ? write.call(this, to, at, data, from) : write.call(this, to, at, data, from, n);
    };
    this.#count(queue, 'writeTexture', F['maps sent']);
    this.#count(device, 'createBuffer', F.buffers);
    this.#count(device, 'createTexture', F.textures);
    this.#bell.port1.onmessage = e => { const late = performance.now() - e.data[1]; if (late > 0.5) this.#data[e.data[0] + F.aside] = late; };
    for (const f of ['createRenderPipeline', 'createComputePipeline', 'createRenderPipelineAsync', 'createComputePipelineAsync']) this.#count(device, f, F.programs);
    this.#count(GPUComputePassEncoder.prototype, 'dispatchWorkgroups', F.steps);
    if (device.features.has('timestamp-query')) {
      const most = this.fine ? PASSES : 1, B = GPUBufferUsage;
      this.#clock = Array.from({ length: RING }, () => ({
        set: device.createQuerySet({ type: 'timestamp', count: 2 * most }), put: device.createBuffer({ size: 16 * most, usage: B.QUERY_RESOLVE | B.COPY_SRC }), read: device.createBuffer({ size: 16 * most, usage: B.COPY_DST | B.MAP_READ }), free: true, row: 0, whose: 0, names: [],
      }));
      this.device = device;
    }
    const me = this, stamp = (kind, f) => function (d) {
      const c = me.now;
      me.#data[me.#row + F.passes]++;
      if (c && !d?.timestampWrites) {
        const n = me.#pass++, last = me.#screen && kind === 'draw';
        if (last) me.#screen = false;
        if (me.fine) { if (n < PASSES) { c.names[n] = me.#name(kind, d); d = { ...d, timestampWrites: { querySet: c.set, beginningOfPassWriteIndex: 2 * n, endOfPassWriteIndex: 2 * n + 1 } }; } }
        else if (!n) d = { ...d, timestampWrites: { querySet: c.set, beginningOfPassWriteIndex: 0 } };
        else if (last && !c.whole) { c.whole = true; d = { ...d, timestampWrites: { querySet: c.set, endOfPassWriteIndex: 1 } }; }
      }
      return f.call(this, d);
    };
    const E = GPUCommandEncoder.prototype, screen = GPUCanvasContext.prototype.getCurrentTexture;
    E.beginRenderPass = stamp('draw', E.beginRenderPass);
    E.beginComputePass = stamp('step', E.beginComputePass);
    GPUCanvasContext.prototype.getCurrentTexture = function () { me.#screen = true; return screen.call(this); }; // the next pass draws what he sees
  }
  /** v.of: the texture of a view, written there by tools/check/drops.mjs. */
  #name(kind, d) {
    if (d?.label && !/^renderContext/.test(d.label)) return `chip: ${d.label}`;
    const v = d?.colorAttachments?.[0]?.view ?? d?.depthStencilAttachment?.view, t = v && (v.of ?? v), n = d?.colorAttachments?.length ?? 0;
    return `chip: ${kind}${t?.width ? ` ${t.width}x${t.height}x${n} ${t.format}` : ''}`;
  }
  /** Before a picture. t: the clock of the screen. */
  begin(t) {
    const d = this.#data, was = this.#row;
    t -= this.#from;
    if (this.#n) d[was + F.gap] = t - this.#last;
    this.#last = t;
    const row = (this.#row = (this.#n++ % this.#keep) * this.#wide), g = this.game, at = g.play.at, s = this.snow, w = g.terrain.walls;
    d.fill(0, row, row + this.#wide);
    d[row + F.t] = t; d[row + F.x] = at.x; d[row + F.z] = at.z;
    d[row + F.speed] = g.play.rider.vel.length() * 3.6; d[row + F.mode] = g.ui.mode === 'ride' ? (g.play.walking ? 2 : g.play.falling ? 3 : g.play.first ? 4 : 1) : 0;
    d[row + F.sharp] = g.size.scene;
    this.maps = s ? [s.near.mid.x + 7 * s.near.mid.y, s.wide.mid.x + 7 * s.wide.mid.y, s.vast.mid.x + 7 * s.vast.mid.y] : [];
    this.#deep = 0; this.#pass = 0; this.#open = true;
    this.now = this.#clock?.find(c => c.free) ?? null;
    if (this.now) { this.now.free = this.now.whole = false; this.now.row = row; this.now.whose = this.#n; }
    d[row + F['walls in']] = w?.sent ?? 0;
    this.started = performance.now();
  }
  /** Right before all of it is sent to the chip: with it goes the question how long it took. */
  seal() {
    const c = this.now;
    if (!c || !(this.fine ? this.#pass : c.whole)) return;
    const e = this.device.createCommandEncoder(), n = this.fine ? 2 * Math.min(this.#pass, PASSES) : 2;
    e.resolveQuerySet(c.set, 0, n, c.put, 0); e.copyBufferToBuffer(c.put, 0, c.read, 0, 8 * n);
    this.device.queue.submit([e.finish()]);
    c.asked = n;
  }
  end() {
    if (!this.#open) return;
    this.#open = false;
    const d = this.#data, row = this.#row, s = this.snow, c = this.now;
    d[row + F.js] = performance.now() - this.started;
    if (s) [s.near, s.wide, s.vast].forEach((f, i) => (d[row + F['near map'] + i] = +(f.mid.x + 7 * f.mid.y !== this.maps[i])));
    d[row + F.heap] = (performance.memory?.usedJSHeapSize ?? 0) / 1e6;
    this.now = null;
    this.#bell.port2.postMessage([row, performance.now()]); // it comes as soon as the page has nothing else to do
    if (!c) return;
    if (!c.asked) return void (c.free = true);
    const n = c.asked;
    c.asked = 0;
    c.read.mapAsync(GPUMapMode.READ, 0, 8 * n).then(() => {
      const t = new BigUint64Array(c.read.getMappedRange(0, 8 * n)), here = this.#n - c.whose < this.#keep;
      if (this.fine && here) this.#passes(c, t, n);
      else if (here && t[1] > t[0]) d[c.row + F.chip] = Number(t[1] - t[0]) / 1e6;
      c.read.unmap(); c.free = true;
    }, () => {});
  }
  #passes(c, t, n) {
    let first = 0n, last = 0n;
    for (let i = 0; i < n; i += 2) {
      if (!t[i] || t[i + 1] < t[i]) continue;
      if (!first || t[i] < first) first = t[i];
      if (t[i + 1] > last) last = t[i + 1];
      const name = c.names[i / 2];
      let k = this.#names.indexOf(name);
      if (k < 0) { if (this.#names.length >= this.#wide) continue; k = this.#names.push(name) - 1; }
      this.#data[c.row + k] += Number(t[i + 1] - t[i]) / 1e6;
    }
    this.#data[c.row + F.chip] = Number(last - first) / 1e6;
  }
  /** Everything it knows, oldest first. since: only pictures from that second on (performance.now() / 1000). */
  all(since = 0) {
    const many = Math.min(this.#n, this.#keep), w = this.#wide, rows = [], least = since * 1000 - this.#from;
    for (let i = this.#n - many; i < this.#n - 1; i++) { const o = (i % this.#keep) * w; if (this.#data[o] >= least) rows.push(Array.from(this.#data.subarray(o, o + this.#names.length), v => +v.toFixed(2))); }
    return { made: new Date().toISOString(), screen: [innerWidth, innerHeight, devicePixelRatio], names: this.#names, rows };
  }
  tell(since) {
    const b = blame(this.all(since));
    console.log(`${b.pictures} pictures, ${b.fps.toFixed(0)} FPS, middle ${b.mid.toFixed(1)} ms, slowest hundredth ${b.p99.toFixed(1)}, longest ${b.most.toFixed(1)}`);
    console.table(b.causes.map(([why, ms, times, most]) => ({ why, 'ms lost': Math.round(ms), times, 'worst, x usual': +most.toFixed(1) })));
    return b;
  }
  save() {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(this.all())])), download: `flight-${new Date().toISOString().slice(0, 19).replace(/\D/g, '-')}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
}
