// What does every system of the game cost, and which one is worth making cheaper first? Nothing has to be listed or switched on for it: every pass of the graphics chip, every piece of the page's work and every thing in
// the scene is traced back to the file that asked for it, and files are added up by system (tools/check/systems.mjs).
//   ALONE=1 bash tools/turn.sh node tools/check/profile.mjs <port> [ultra|high|medium|low] [forest,powder,stop,village,fast,thick] ['&query']      a minute or so
// Three questions, each in every scene: on what does the chip spend a picture (its own clock), on what the page (the browser's own sampler, three.js counts for whoever called it), and how much sooner is the chip done
// when all things of one system are gone from the scene. "triangles" is the scene painted in next to no dots: what would be left if every dot were free, so nothing that only saves triangles can win more than that.
// How much is gone without a thing takes long to find out: GONE=forest,village names the scenes for it (GONE=0: none). FILES=1: by file. STEPS=1: every step of the chip by itself. DOTS=0.05: the scene painted in next to no dots, so what is left of it is the price of its triangles. JSON=<path>: the numbers. DPR, W, H: the screen (2, 1512, 860). PAGE=<path>: another version on the same server.
import { writeFileSync } from 'node:fs';
import puppeteer from '../chrome.mjs';
import { clock } from './clock.mjs';
import { system } from './systems.mjs';
const [, , port, level = 'ultra', which = 'forest,powder,stop,village,fast,thick', query = ''] = process.argv, { env } = process;
const turns = 't=>({tuck:1,steer:Math.max(-1,Math.min(1,1.4*Math.sin(t*1.9)))})';
const SCENES = { // at: x, z, heading, hour, m/s; from: seconds until it gets busy; still: when to stand still and take things away
  forest: { at: [-4231, 331, 350, 13.9, 15], from: 1, still: 1.6, keys: turns },
  powder: { at: [2440, 40, 200, 13.9, 9], from: 1, still: 1.5, keys: turns, first: true },
  stop: { at: [-2860, -2270, 257, 11, 12], from: 1.1, still: 1.5, keys: 't=>({tuck:t<0.8?1:0,brake:t<0.8?0:1,steer:t<0.6?0:0.5})', first: true, long: 1.6 },
  village: { at: [-5901, 78, 180, 18.6, 5], from: 0.6, still: 1, keys: 't=>({tuck:0,steer:0.2*Math.sin(t)})' },
  fast: { at: [-3130, 494, 347, 9.5, 28], from: 0.6, still: 1, keys: 't=>({tuck:1,steer:0.3*Math.sin(t*1.5)})' },
  thick: { at: [-5045, -1709, 300, 13, 8], from: 0.5, still: 0.8, keys: turns },
};
/** On the page, before the game: who makes what. */
const spy = () => {
  const GLUE = /^src\/(main|onesend|shared|lean|thin|finer|slices|moved|halves|recoil|glow|ahead|warm|rehearse|looks)\.js$/;
  const who = (window.who = () => { const l = Error.stackTraceLimit; Error.stackTraceLimit = 80; const files = [...new Error().stack.matchAll(/\/(src\/[\w/.-]+\.js)/g)].map(m => m[1]); Error.stackTraceLimit = l; return files.find(f => !GLUE.test(f)) ?? files[0] ?? 'three.js'; });
  // Steps of the chip that are written down one after the other in one pass get a pass each, or nobody could tell them apart.
  const begin = GPUCommandEncoder.prototype.beginComputePass;
  GPUCommandEncoder.prototype.beginComputePass = function (d) {
    if (!window.clock.on || !d?.label || d.label.startsWith('computeGroup')) return begin.call(this, d);
    let pass = null, last, ended = false; const e = this, given = new Map(), open = pipe => { if (pass && pipe.label === last) return; pass?.end(); last = pipe.label; pass = begin.call(e, { ...d, label: `${d.label}: ${pipe.label || '?'}` }); for (const a of given.values()) pass.setBindGroup(...a); };
    return { setPipeline(p) { open(p); pass.setPipeline(p); }, setBindGroup(...a) { given.set(a[0], a); pass?.setBindGroup(...a); }, dispatchWorkgroups(...a) { pass.dispatchWorkgroups(...a); }, dispatchWorkgroupsIndirect(...a) { pass.dispatchWorkgroupsIndirect(...a); }, end() { if (!ended) pass?.end(); ended = true; } };
  };
  // three.js says `this.isObject3D = true` in every thing it makes
  Object.defineProperty(Object.prototype, 'isObject3D', { configurable: true, set(v) { Object.defineProperty(this, 'isObject3D', { value: v, writable: true, enumerable: true, configurable: true }); Object.defineProperty(this, 'madeBy', { value: who(), configurable: true, writable: true }); } });
};
const mid = v => (v.length ? [...v].sort((a, b) => a - b)[v.length >> 1] : 0), mean = v => v.reduce((a, b) => a + b, 0) / Math.max(v.length, 1);
/** What every pass added to a picture: from the end of the one before it or from its own start, whichever is later. Apple's chips begin the next pass while the last one still paints; so the parts add up to the whole. */
const added = ({ each }) => { let end = 0; const out = {}; for (const [name, a, z] of [...each].sort((p, q) => p[2] - q[2])) { out[name] = (out[name] ?? 0) + Math.max(0, z - Math.max(a, end)); end = Math.max(end, z); } return out; };
const b = await puppeteer.launch({ headless: true, protocolTimeout: 110000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--enable-dawn-features=allow_unsafe_apis', '--disable-dawn-features=timestamp_quantization'], defaultViewport: { width: +(env.W ?? 1512), height: +(env.H ?? 860), deviceScaleFactor: +(env.DPR ?? 2) } });
const all = { level, made: new Date().toISOString(), scenes: {} }; let bad = 0;
try {
  const p = await b.newPage(), cdp = await p.createCDPSession(); p.on('pageerror', e => (bad++, console.log('ERR ' + (e.stack ?? e)))); p.on('console', m => /GPU\w*Error|is invalid due to/.test(m.text()) && !bad++ && console.log('ERR the chip refuses: ' + m.text().slice(0, 300)));
  await p.evaluateOnNewDocument(clock); await p.evaluateOnNewDocument(spy);
  await p.goto(`http://localhost:${port}/${env.PAGE ?? ''}?test&level=${level}&day=bright${query}`); await p.waitForFunction('window.game?.ready', { timeout: 90000, polling: 200 });
  await p.evaluate(() => {
    delete Object.prototype.isObject3D;
    const g = game, d = g.renderer.backend.device, P = g.play; if (!d.features.has('timestamp-query')) throw Error('this chip has no clock'); clock.make(d); clock.fresh = true;
    const known = new Map(); clock.who = (kind, d2, name) => `${window.who()}|${name}`;
    g.ui.show('ride'); P.manual = true;
    const raf = () => new Promise(requestAnimationFrame), sent = []; let keys, t;
    const one = async (dt, into) => { await raf(); if (sent.length > 2) await sent.shift(); t += dt; Object.assign(P.rider.input, { steer: 0, tuck: 0, brake: 0, jump: false }, keys(t)); g.sim(dt); into ? clock.time(() => g.frame(), into) : g.frame(); sent.push(d.queue.onSubmittedWorkDone()); };
    const idle = async () => { while (sent.length) await sent.shift(); await Promise.all([...clock.busy]); };
    window.P = {
      async go(s, to) { keys = (0, eval)(s.keys); t = 0; if (P.first !== !!s.first) P.toggleView(); const [x, z, h, hour, v] = s.at; if (Math.abs(g.day.hour - hour) > 0.01) g.setHour(hour); P.start(x, z, (h * Math.PI) / 180, v); g.sharp(s.dots || g.size.scene); while (t < to) await one(1 / 60); await idle(); },
      async ride(seconds, timed) { const L = []; for (let i = 0; i < seconds * 90; i++) await one(1 / 90, timed && L); await idle(); return clock.sound(L); },
      /** He stands still; what every system adds to the picture, by taking it away. */
      async without(names, rounds) {
        const root = g.resort.group.parent, own = new Map(); root.traverse(o => { if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return; let m = o; while (m && !m.madeBy) m = m.parent; const s = names[m?.madeBy] ?? m?.madeBy ?? '?'; (own.get(s) ?? own.set(s, []).get(s)).push(o); });
        const off = l => l.map(o => { let now = o.visible; Object.defineProperty(o, 'visible', { configurable: true, enumerable: true, get: () => false, set: v => (now = v) }); return () => { delete o.visible; o.visible = now; }; }), T = new Map([...own.keys()].map(k => [k, []])); T.set('', []); T.set('*', []);
        const from = performance.now(), full = g.size.scene;
        for (let r = 0; r < rounds && performance.now() - from < 9000; r++) for (const k of T.keys()) { const back = k === '*' ? (g.sharp(0.05), [() => g.sharp(full)]) : off(own.get(k) ?? []); await one(1e-4); for (let i = 0; i < (k ? 3 : 8); i++) await one(1e-4, T.get(k)); for (const f of back) f(); }
        await idle(); const out = {}; for (const [k, l] of T) out[k] = { ms: clock.sound(l).map(x => x.whole), things: own.get(k)?.length ?? 0 }; return out;
      },
    };
  });
  const names = await p.evaluate(() => { const s = new Set(); game.resort.group.parent.traverse(o => o.madeBy && s.add(o.madeBy)); return [...s]; }), called = Object.fromEntries(names.map(f => [f, env.FILES ? f : system(f)]));
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 120 });
  for (const name of which.split(',')) {
    const s = SCENES[name] ?? (([x, z, h, hour, v = 14]) => ({ at: [x, z, h, hour, +v], from: 1, still: 1.5, keys: turns }))(name.split(':').map(Number)), long = s.long ?? 1.4, go = to => p.evaluate((s, to) => window.P.go(s, to), { ...s, dots: +env.DOTS }, to), ride = (sec, timed) => p.evaluate((sec, timed) => window.P.ride(sec, timed), sec, timed);
    const S = (all.scenes[name] = { chip: {}, steps: {}, page: {}, gone: {} });
    await go(s.from); const L = await ride(long, true); if (!L.length) { console.log(`${name}: no picture at full clock`); continue; }
    const usual = mid(L.map(l => l.whole)); for (let i = L.length; i--; ) if (L[i].whole > 4 * usual) L.splice(i, 1); // another program took the chip away in the middle of it
    const passes = L.map(added), files = new Set(passes.flatMap(Object.keys)); S.fps = Math.round(1000 / mean(L.map(l => l.whole))); S.whole = mean(L.map(l => l.whole));
    for (const f of files) { const [file, what] = f.split('|'), ms = mean(passes.map(l => l[f] ?? 0)), k = env.FILES ? file : /^draw air drawn/.test(what) ? 'snow that flies' : /four looks/.test(what) ? 'edges: four looks a point' : /^(src\/(main|looks)|three)\.js$/.test(file) ? 'the scene, painted' : system(file); S.chip[k] = (S.chip[k] ?? 0) + ms; const step = `${k}: ${what.replace(/^\w+ +/, '')}`; S.steps[step] = (S.steps[step] ?? 0) + ms; }
    // the page: whose work runs at every sample
    await go(s.from); await cdp.send('Profiler.start'); const pictures = Math.ceil(long * 90); await ride(long, false); const { profile } = await cdp.send('Profiler.stop');
    const node = new Map(profile.nodes.map(n => [n.id, n])); for (const n of profile.nodes) for (const c of n.children ?? []) node.get(c).up = n;
    const file = n => /\/(src\/[\w/.-]+\.js)/.exec(n.callFrame.url)?.[1], whose = n => {
      if (n.whose) return n.whose; if (n.callFrame.functionName === '(garbage collector)') return (n.whose = 'garbage collector');
      let own, inGame = false, paint = false; for (let m = n; m; m = m.up) { const f = file(m), fn = m.callFrame.functionName; if (f && f !== 'src/main.js' && !own && !/^src\/(onesend|lean|shared|moved|recoil|halves|looks)\.js$/.test(f)) own = f; if (/three_webgpu|chunk-/.test(m.callFrame.url) && /^(render|_renderScene)$/.test(fn) && !own) paint = true; if (f === 'src/main.js' && /^(sim|frame|first|second)$/.test(fn)) inGame = true; }
      return (n.whose = !inGame ? 'outside' : paint && !own ? 'drawing (three.js)' : own ? (env.FILES ? own : system(own)) : 'glue');
    };
    profile.samples.forEach((id, i) => { const w = whose(node.get(id)); if (w !== 'outside') S.page[w] = (S.page[w] ?? 0) + profile.timeDeltas[i] / 1000 / pictures; });
    const tell = () => console.log(`${name.padEnd(8)} chip ${S.whole.toFixed(1)} ms (${S.fps} FPS), page ${Object.values(S.page).reduce((a, b) => a + b, 0).toFixed(1)} ms   (${L.length} of ${Math.ceil(long * 90)} pictures at full clock)${S.still ? `; still ${S.still.toFixed(1)}, of that triangles and what does not depend on dots ${S.triangles.toFixed(1)}` : ''}`);
    if (!(env.GONE ?? 'forest,village').split(',').includes(name)) { tell(); continue; }
    await go(s.still); const gone = await p.evaluate((n, r) => window.P.without(n, r), called, 12), as = mid(gone[''].ms);
    for (const [k, v] of Object.entries(gone)) if (k && k !== '*') S.gone[k] = { ms: as - mid(v.ms), things: v.things }; S.still = as; S.triangles = mid(gone['*'].ms);
    tell();
  }
} finally { await Promise.race([b.close(), new Promise(d => setTimeout(d, 4000))]); }
const S = Object.entries(all.scenes).filter(([, s]) => s.whole);
const table = (title, get) => {
  const keys = new Set(S.flatMap(([, s]) => Object.keys(get(s)))), rows = [...keys].map(k => { const v = S.map(([n, s]) => [get(s)[k] ?? 0, n]), top = v.reduce((a, b) => (b[0] > a[0] ? b : a)); return [k, mean(v.map(x => x[0])), top]; }).sort((a, b) => b[1] - a[1]), sum = rows.reduce((a, r) => a + Math.max(r[1], 0), 0);
  console.log(`\n${title}`); for (const [k, v, [most, where]] of rows) if (Math.abs(v) > 0.03 || most > 0.06) console.log(`${v.toFixed(2).padStart(7)} ms ${((100 * v) / sum).toFixed(0).padStart(3)} %   most ${most.toFixed(2).padStart(5)} ${where.padEnd(8)} ${k}`);
  return rows;
};
all.chip = table('THE CHIP, pass by pass', s => s.chip); if (env.STEPS) all.steps = table('THE CHIP, step by step', s => s.steps); all.gone = table('THE CHIP, how much sooner it is done without', s => Object.fromEntries(Object.entries(s.gone).map(([k, v]) => [k, v.ms]))); all.page = table('THE PAGE', s => s.page);
if (env.JSON) writeFileSync(env.JSON, JSON.stringify(all));
process.exit(bad ? 1 : 0);
