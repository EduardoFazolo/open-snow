// What does each part of the ground's paint cost? The program of the ground is changed on its way to the chip, one part at a time answered by a plain number, and all these programs are drawn by turns in one page.
//   ALONE=1 bash tools/turn.sh node tools/check/paint.mjs <port> [stop,forest,slope,...] [crust,haze,...] ['&query']      a minute or so
// A place is a name below or x:z:heading:hour. ms: how much sooner the scene is done without this part; %: of the scene; dots: how many dots of the finished picture look other without it
// (what flies and drifts goes on meanwhile: the first line of a place says how many look other between two pictures of the same program).
// EDITS=<file.mjs>: its default export { name: text => text } is tried in place of the parts below: a change of the paint can be measured before it is written into the source.
// ROUNDS=8, DOTS=0 (leaves that count out), LEVEL=ultra, MOUNTAIN=<id>. PICS=<folder>: one picture of every program.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import puppeteer from '../chrome.mjs';
import { clock } from './clock.mjs';
const [, , port, where = 'stop,forest,slope', only = '', query = ''] = process.argv, { env } = process;
const PLACES = { // x, z, heading, hour, m/s, seconds ridden before, 1: through his own eyes
  stop: [-2860, -2270, 257, 11, 12, 1.5, 1], forest: [-4231, 331, 350, 13.9, 15, 1.6, 0], thick: [-5045, -1709, 300, 13, 8, 0.8, 0], village: [-5901, 78, 180, 18.6, 5, 1, 0], powder: [2440, 40, 200, 13.9, 9, 1.5, 1],
  slope: [-3130, 494, 347, 9.5, 28, 1, 0], rock: [-4225, -300, 200, 12.5, 4, 0.5, 0], far: [6000, 1500, 75, 14.5, 4, 0.5, 0], night: [-5901, 78, 180, 21, 5, 1, 0],
};
/** The function `name` answers `by` at once. */
const answers = (name, by) => text => text.replace(new RegExp(`(fn ${name}\\s*\\([^{]*\\{)`), `$1 if (true) { return ${by}; }`);
const both = (...l) => text => l.reduce((t, f) => f(t), text), line = (from, to) => text => text.replace(from, to);
const PARTS = {
  all: line(/(@fragment[\s\S]*?\{[\s\S]*?)(nodeVar0 = )/, '$1if (true) { output.m0 = vec4<f32>(0.5, 0.5, 0.5, 2.0); output.m1 = vec4<f32>(0.0, 0.0, 0.0, 1.0); return output; } $2'),
  snow: answers('wbLook', 'vec4<f32>(0.4, 0.4, 0.4, 1.0)'),
  crust: answers('wbCrust', 'vec3<f32>(0.0, 0.0, 0.37)'),
  lumps: both(answers('wbPieces', 'vec4<f32>(0.0)'), answers('wbCrumbs', 'vec4<f32>(0.0)')),
  meets: answers('wbMeets', 'vec3<f32>(p, 0.0)'),
  before: answers('wbBefore', 'vec4<f32>(0.0)'),
  ripples: answers('wbRipples', 'vec2<f32>(0.0)'),
  ribs: answers('wbCombed', 'vec4<f32>(0.0)'),
  patches: answers('wbLayered', '0.1'),
  sky: both(answers('wbSkylight', 'vec3<f32>(0.3)'), answers('wbSkyColor', 'vec3<f32>(0.3)')),
  hit: answers('wbHit', '0.0'),
  ice: answers('scraped', 'Scraped()'),
  squares: answers('iceField', 'vec4<f32>(0.0)'),
  firm: answers('wayFirm', '0.0'),
  rock: answers('surface', 'mat4x4<f32>(vec4<f32>(0.0, 1.0, 0.0, 0.7), vec4<f32>(0.91, 0.93, 0.95, 0.0), vec4<f32>(1.0, 0.0, 1.0, 0.0), vec4<f32>(0.5, 1.0, 0.0, 1.0))'),
  slopes: answers('slopeFar', 'vec3<f32>(y, 0.1, 0.1)'),
  crags: answers('cragAt', 'vec4<f32>(0.0)'),
  seams: answers('heldSeam', 'much'),
  lanes: answers('lane', 'vec4<f32>(999.0, 0.0, 1.0, 0.0)'),
  glints: answers('glints', '0.0'),
  clouds: answers('cloudShadeOnLand', '1.0'),
};
const TRIED = env.EDITS ? (await import(pathToFileURL(resolve(env.EDITS)).href)).default : PARTS, names = Object.keys(TRIED).filter(n => !only || only.split(',').includes(n));
/** Before the game: whoever asks for a program with the ground's paint in it gets it as always, and the page remembers how it was asked for. */
const spy = () => {
  const text = new WeakMap(), S = (window.PAINT = { now: '', of: new Map(), asked: [] }), D = GPUDevice.prototype, module = D.createShaderModule;
  D.createShaderModule = function (d) { const m = module.call(this, d); if (/fn surface\s*\(/.test(d.code) && /fn (wbLook|wbAway)\s*\(/.test(d.code)) text.set(m, d.code); return m; };
  const copy = v => (Array.isArray(v) ? v.map(copy) : v && Object.getPrototypeOf(v) === Object.prototype ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)])) : v), /* three.js asks with one and the same slip and wipes it afterwards */ kept = d => (text.has(d.fragment?.module) ? { ...d, vertex: copy({ ...d.vertex }), fragment: copy({ ...d.fragment }), depthStencil: copy({ ...d.depthStencil }), primitive: copy({ ...d.primitive }), multisample: copy({ ...d.multisample }) } : null);
  const note = (d, p, device) => { if (d) S.asked.push({ d, p, code: text.get(d.fragment.module), device }); return p; }, sync = D.createRenderPipeline, later = D.createRenderPipelineAsync;
  D.createRenderPipeline = function (d) { const own = kept(d); return note(own, sync.call(this, d), this); };
  D.createRenderPipelineAsync = function (d) { const own = kept(d); return later.call(this, d).then(p => note(own, p, this)); };
  S.code = () => S.asked.map(a => a.code);
  S.add = async (name, codes) => { for (const [i, code] of codes.entries()) { const { d, p, device, code: was } = S.asked[i]; if (code === was) continue; const m = module.call(device, { code }), bad = (await m.getCompilationInfo()).messages.find(x => x.type === 'error'); if (bad) throw Error(`${name}: ${bad.message} (line ${bad.lineNum}: ${code.split('\n')[bad.lineNum - 1].slice(Math.max(0, bad.linePos - 80), bad.linePos + 80)})`); const own = await later.call(device, { ...d, fragment: { ...d.fragment, module: m } }); (S.of.get(p) ?? S.of.set(p, {}).get(p))[name] = own; } };
  for (const C of [GPURenderPassEncoder, GPURenderBundleEncoder]) { const set = C.prototype.setPipeline; C.prototype.setPipeline = function (p) { return set.call(this, S.of.get(p)?.[S.now] ?? p); }; }
};
const b = await puppeteer.launch({ headless: true, protocolTimeout: 150000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--enable-dawn-features=allow_unsafe_apis', '--disable-dawn-features=timestamp_quantization', '--disable-frame-rate-limit', '--disable-gpu-vsync'], defaultViewport: { width: +(env.W ?? 1512), height: +(env.H ?? 860), deviceScaleFactor: +(env.DPR ?? 2) } });
let bad = 0;
try {
  const p = await b.newPage(); p.on('pageerror', e => (bad++, console.log('ERR ' + (e.stack ?? e)))); p.on('console', m => /GPU\w*Error|is invalid due to|Invalid/.test(m.text()) && !bad++ && console.log('ERR the chip refuses: ' + m.text().slice(0, 600)));
  await p.evaluateOnNewDocument(clock); await p.evaluateOnNewDocument(spy);
  await p.goto(`http://localhost:${port}/?test&level=${env.LEVEL ?? 'ultra'}&day=${env.DAY ?? 'bright'}${env.MOUNTAIN ? '&mountain=' + env.MOUNTAIN : ''}${query}`); await p.waitForFunction('window.game?.ready', { timeout: 90000, polling: 200 });
  await p.evaluate(() => {
    const g = game, d = g.renderer.backend.device, P = g.play, raf = () => new Promise(requestAnimationFrame), sent = []; clock.make(d); g.ui.show('ride'); P.manual = true; let t;
    const one = async (dt, into) => { await raf(); if (sent.length > 2) await sent.shift(); t += dt; Object.assign(P.rider.input, { steer: 0.8 * Math.sin(t * 1.9), tuck: 1, brake: 0, jump: false }); g.sim(dt); into ? clock.time(() => g.frame(), into) : g.frame(); sent.push(d.queue.onSubmittedWorkDone()); }, idle = async () => { while (sent.length) await sent.shift(); await Promise.all([...clock.busy]); };
    window.P = {
      async go([x, z, h, hour, v = 8, s = 1, eyes = 0]) { t = 0; PAINT.now = ''; if (P.first !== !!eyes) P.toggleView(); g.setHour(hour); P.start(x, z, (h * Math.PI) / 180, v); g.terrain.light(g.sky, g.renderer, true); for (let i = 0; i < s * 60; i++) await one(1 / 60); for (let i = 0; i < 20; i++) await one(1e-4); await idle(); },
      async turns(names, rounds) {
        const T = {}, L = []; for (const n of names) T[n] = [];
        const some = async n => { const into = []; PAINT.now = n; await one(1e-4); for (let i = 0; i < 3; i++) await one(1e-4, into); L.push(into); return into; };
        for (let r = 0; r < rounds; r++) { const order = names.map((n, i) => names[(i * 7 + r * 5) % names.length]), all = new Set([...order, ...names]); let last = await some(''); for (const n of all) { const own = await some(n), next = await some(''); T[n].push([last, own, next]); last = next; } } // neighbours in time feel the same warmth of the chip
        PAINT.now = ''; await idle(); clock.sound(L.flat()); // the best pace of the chip, from all of them
        const mid = v => (v.length ? [...v].sort((a, c) => a - c)[v.length >> 1] : NaN), scene = l => { const v = l.filter(x => x.fixed < clock.best * 1.25); return v.length > 1 ? mid(v.map(x => Object.entries(x.passes).reduce((s, [k, ms]) => s + (/x2 rgba16float/.test(k) ? ms : 0), 0))) : NaN; }, out = {};
        for (const n of names) { const d = T[n].map(([a, o, c]) => [(scene(a) + scene(c)) / 2, scene(o)]).filter(x => x.every(Number.isFinite)); const v = d.map(x => x[0] - x[1]).sort((a, c) => a - c); out[n] = { ms: mid(v), from: v[v.length >> 2], to: v[(v.length * 3) >> 2], of: mid(d.map(x => x[0])), n: v.length }; } return out;
      },
      async shot(n) { PAINT.now = n; for (let i = 0; i < 24; i++) await one(1e-5); const c = g.renderer.domElement, f = new OffscreenCanvas(c.width, c.height).getContext('2d'); f.drawImage(c, 0, 0); PAINT.now = ''; return f; },
      async seen(n, png) { const [a, c] = [await this.shot(''), await this.shot(n)], { width: w, height: h } = a.canvas, x = a.getImageData(0, 0, w, h).data, y = c.getImageData(0, 0, w, h).data; let k = 0; for (let i = 0; i < x.length; i += 4) k += Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2])) > 4; let out = null; if (png) { const r = new Uint8Array(await (await c.canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()); out = ''; for (let i = 0; i < r.length; i += 8192) out += String.fromCharCode(...r.subarray(i, i + 8192)); out = btoa(out); } return { share: (400 * k) / x.length, png: out }; },
    };
  });
  const codes = await p.evaluate('PAINT.code()');
  await Promise.all(names.map(async n => { const own = codes.map(TRIED[n]); if (own.every((t, i) => t === codes[i])) console.log(`${n}: changes nothing`); await p.evaluate((n, l) => PAINT.add(n, l), n, own); }));
  for (const name of where.split(',')) {
    await p.evaluate(s => window.P.go(s), PLACES[name] ?? name.split(':').map(Number)); const r = await p.evaluate((n, k) => window.P.turns(n, k), names, +(env.ROUNDS ?? 8)), rows = Object.entries(r).sort((x, y) => y[1].ms - x[1].ms);
    console.log(`\n${name}: the scene ${(rows.find(([, v]) => v.n)?.[1].of ?? NaN).toFixed(2)} ms${env.DOTS === '0' ? '' : `, ${(await p.evaluate(() => window.P.seen(''))).share.toFixed(1)} % of the dots by themselves`}`);
    for (const [n, v] of rows) { let s = null; if (env.DOTS !== '0') { s = await p.evaluate((n, x) => window.P.seen(n, x), n, !!env.PICS); if (env.PICS) { mkdirSync(env.PICS, { recursive: true }); writeFileSync(`${env.PICS}/${name}_${n}.png`, s.png, 'base64'); } } console.log(!v.n ? `no turn at full clock   ${n}` : `${v.ms.toFixed(2).padStart(7)} ms ${((100 * v.ms) / v.of).toFixed(1).padStart(5)} %  (${v.from.toFixed(2)} to ${v.to.toFixed(2)}, ${v.n} turns)  ${s ? s.share.toFixed(1).padStart(5) + ' % of the dots' : ''}   ${n}`); }
  }
} finally { await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]); }
process.exit(bad ? 1 : 0);
