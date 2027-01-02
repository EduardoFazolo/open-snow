// ALONE=1 bash tools/turn.sh node tools/vr/light.mjs <port> [slope,forest,village,stop] ['name=js;;name=js']      a minute or so for two ways
// What one picture for both eyes costs the chip and the page in a headset by itself: several ways by turns on the same ride in one browser, the first one is the measure. Without names: Low as it is for
// everybody else against the level of a headset (`least` in src/graphics.js). A way is a line of js that sets everything it changes.
// STEPS=1: what every pass of the chip costs, each way. PAGE=1: what the page works on, by system. DRAWN=1: how many things and triangles every pass draws. ROUNDS=3. GL=1: the way through WebGL. RATE=36: as if so many pictures a second were shown: he then goes further in each, and a landscape lasts for fewer.
import puppeteer from '../chrome.mjs';
import { clock } from '../check/clock.mjs';
import { system } from '../check/systems.mjs';
import { asQuest } from './quest.mjs';

const [, , port, places = 'slope,forest,village,stop', said] = process.argv, { env } = process;
const WAYS = (said ?? "before=game.graphics.try('low');;now=game.graphics.try('least')").split(';;').map(w => [w.slice(0, w.indexOf('=')), w.slice(w.indexOf('=') + 1)]);
const AT = { // x, z, heading, hour, km/h, how far down he looks
  slope: [-3130, 494, 347, 9.5, 60, -0.3], forest: [-5044.1, -1706.6, 300, 13, 40, -0.1], village: [-5901, 78, 180, 12.5, 30, -0.1], stop: [-3130, 494, 347, 9.5, 55, -0.45], dusk: [-5901, 78, 180, 18.6, 30, -0.1],
};
// Where heavy and light pictures take turns (src/vr/light.js) the middle one says nothing: the mean, without those in which something else held the computer up.
const even = l => { const s = [...l].sort((a, b) => a - b), most = 1.5 * s[Math.floor(s.length * 0.9)], own = s.filter(v => v < most); return own.reduce((a, b) => a + b, 0) / own.length; };
const mid = l => [...l].sort((a, b) => a - b)[l.length >> 1] ?? NaN, mean = l => l.reduce((a, b) => a + b, 0) / Math.max(l.length, 1), errors = [];
const spy = () => {
  const GLUE = /^src\/(main|onesend|shared|lean|thin|finer|slices|moved|halves|recoil|glow|ahead|warm|rehearse|looks|vr\/\w+)\.js$/;
  window.who = () => { const l = Error.stackTraceLimit; Error.stackTraceLimit = 80; const files = [...new Error().stack.matchAll(/\/(src\/[\w/.-]+\.js)/g)].map(m => m[1]); Error.stackTraceLimit = l; return files.find(f => !GLUE.test(f)) ?? files[0] ?? 'three.js'; };
  window.drawn = null;
  Object.defineProperty(Object.prototype, 'isObject3D', { configurable: true, set(v) { Object.defineProperty(this, 'isObject3D', { value: v, writable: true, enumerable: true, configurable: true }); Object.defineProperty(this, 'madeBy', { value: window.who(), configurable: true, writable: true }); } });
  for (const f of ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect']) for (const C of [GPURenderPassEncoder, GPURenderBundleEncoder]) { const own = C.prototype[f]; C.prototype[f] = function (n, many = 1, ...r) { if (window.drawn) { const k = this.label || '?', d = (window.drawn[k] ??= [0, 0]); d[0]++; d[1] += /direct/.test(f) ? 0 : (n * many) / 3; } return own.call(this, n, many, ...r); }; }
};
const browser = await puppeteer.launch({ headless: true, protocolTimeout: 170000, defaultViewport: { width: 1440, height: 792, deviceScaleFactor: 2 }, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--enable-dawn-features=allow_unsafe_apis', '--disable-dawn-features=timestamp_quantization', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
try {
  const p = await browser.newPage(), cdp = await p.createCDPSession();
  p.on('pageerror', e => errors.push(String(e.stack ?? e).slice(0, 700)));
  p.on('console', m => { if ((m.type() === 'error' && !/ERR_CACHE/.test(m.text())) || /INVALID_|validation error|is invalid due to/i.test(m.text())) errors.push(m.text().slice(0, 700)); });
  await asQuest(p); await p.evaluateOnNewDocument(clock); await p.evaluateOnNewDocument(spy);
  await p.goto(`http://localhost:${port}/?test&vr=pretend&day=${env.DAY ?? 'clear'}${env.GL ? '&gl' : ''}&pieces=999&level=${env.LEVEL ?? 'low'}${env.QUERY ?? ''}`);
  for (let i = 0; !(await p.evaluate('!!window.game?.ready')); i++) { if (errors.length || i > 400) throw Error(errors[0] ?? 'the game does not start'); await new Promise(r => setTimeout(r, 200)); }
  await p.evaluate(() => { delete Object.prototype.isObject3D; clock.make(game.renderer.backend.device); clock.fresh = true; clock.who = (kind, d, name) => `${window.who()}|${name}`; if (!game.play.first) game.play.toggleView(); game.ui.$('vr').click(); });
  await p.waitForFunction('game.vr?.on', { timeout: 20000, polling: 50 });
  await p.evaluate(async rate => {
    const g = game, s = navigator.xr.session, P = g.play, r = P.rider, step = r.step.bind(r), Q = g.renderer.backend.device.queue, sent = []; let n = 0, place;
    await s.ready(g.vr); P.manual = true; P.stones = null; g.resort.collide = () => 0; g.vr.parts.length = 0;
    const one = async (chip, page) => { await new Promise(window.beat); if (sent.length > 2) await sent.shift(); const from = performance.now(), go = () => s.draw((++n * 1000) / rate); chip ? clock.time(go, chip) : go(); page?.push(performance.now() - from); if (!g.vr?.on) throw Error('he was let out'); sent.push(Q.onSubmittedWorkDone()); };
    window.T = {
      async go(name, [x, z, deg, hour, kmh, pitch]) {
        place = name; const yaw = (deg * Math.PI) / 180, v = kmh / 3.6, fx = Math.sin(yaw), fz = -Math.cos(yaw); let way = -v * 0.6;
        r.step = step; g.setHour(hour); P.start(x + fx * way, z + fz * way, yaw, v); g.vr.recentre(); s.head.orientation.setFromAxisAngle(new g.THREE.Vector3(1, 0, 0), pitch); Object.assign(r.input, { steer: 0, tuck: 1, brake: 0, jump: false, pitch: 0 }); g.terrain.light(g.sky, g.renderer, true);
        if (name === 'stop') T.again = () => { P.start(x, z, yaw, v); Object.assign(r.input, { tuck: 0, brake: 1, steer: 0.6 }); };
        else T.again = null, (r.step = dt => { step(dt); r.crash = r.strain = r.stumble = 0; way += dt * v; if (way > 90) way = -90; [r.pos.x, r.pos.z] = [x + fx * way, z + fz * way]; r.heading = yaw; r.vel.set(v * fx, r.vel.y, v * fz); });
        for (let i = 0; i < 40; i++) await one(); g.resort.castShadows(g.renderer, g.sky.key, g.cam.position, true);
      },
      async part(js, chip, page, many, lead = 16) { (0, eval)(js); T.again?.(); for (let i = 0; i < (T.again ? 50 : lead); i++) await one(); for (let i = 0; i < many; i++) await one(chip, page); while (sent.length) await sent.shift(); await Promise.all([...clock.busy]); },
    };
  }, +(env.RATE ?? 72));
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 120 });
  const all = [];
  for (const place of places.split(',')) {
    await p.evaluate((n, a) => window.T.go(n, a), place, AT[place] ?? place.split(':').map(Number));
    for (const [, js] of WAYS) await p.evaluate(js => window.T.part(js, null, null, 10, 30), js); // what is new is made before the clock runs
    const got = WAYS.map(() => ({ chip: [], page: [] })), share = [];
    for (let r = 0; r < +(env.ROUNDS ?? 3); r++) {
      const turn = WAYS.map((_, i) => i); if (r % 2) turn.reverse(); const now = [];
      for (const i of turn) { const a = await p.evaluate(async js => { const chip = [], page = []; await T.part(js, chip, null, 24); await T.part(js, null, page, 24, 4); return { chip: clock.added(clock.sound(chip)), page }; }, WAYS[i][1]); got[i].chip.push(...a.chip); got[i].page.push(...a.page); now[i] = [even(a.chip.map(c => c.own)), even(a.page)]; }
      share.push(now);
      if (errors.length) throw Error(errors.slice(0, 3).join('\n'));
    }
    const per = WAYS.map((_, i) => [0, 1].map(k => mid(share.map(s => s[i][k] / s[0][k]).filter(Number.isFinite))));
    all.push(per);
    WAYS.forEach(([name], i) => console.log(`${place.padEnd(8)} ${name.padEnd(14)} chip ${even(got[i].chip.map(c => c.own)).toFixed(2).padStart(6)} ms ${(100 * per[i][0]).toFixed(0).padStart(4)} %   page ${even(got[i].page).toFixed(2).padStart(6)} ms ${(100 * per[i][1]).toFixed(0).padStart(4)} %   (${got[i].chip.length} at full clock)`));
    if (env.STEPS) for (const [i, { chip }] of got.entries()) {
      const sum = {}; for (const { each } of chip) { let end = 0, was = ''; for (const [n, a, z] of [...each].sort((p, q) => p[2] - q[2])) { if (end && a - end > 0.005) { const k = `(between)|${was.split('|')[1]} -> ${n.split('|')[1]}`; sum[k] = (sum[k] ?? 0) + a - end; } was = n; sum[n] = (sum[n] ?? 0) + Math.max(0, z - Math.max(a, end)); end = Math.max(end, z); } }
      console.log('  ' + WAYS[i][0]); for (const [k, v] of Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, +env.STEPS > 1 ? +env.STEPS : 26)) { const [file, what] = k.split('|'); console.log(`   ${(v / chip.length).toFixed(3)} ms  ${system(file)}: ${what} (${file})`); }
    }
    if (env.THINGS) for (const [name, js] of WAYS) console.log('  things, ' + name, await p.evaluate(async js => {
      await T.part(js, null, null, 1); const b = game.renderer.backend, own = b.draw, d = {}, N = 8; b.draw = function (o, i) { const { object, material, camera } = o, q = o.getDrawParameters?.(), t = q ? (q.vertexCount * q.instanceCount) / 3 : 0, k = `${object.name || object.type} / ${material.name || material.type} / ${o.context?.width}x${o.context?.height} ${camera.isOrthographicCamera ? 'from above' : ''}${o.drawIndirect || object.geometry?.indirect ? ' indirect' : ''} ${object.madeBy ?? object.parent?.madeBy ?? ''}`, e = (d[k] ??= [0, 0]); e[0]++; e[1] += t; return own.call(this, o, i); };
      await T.part('0', null, null, N, 0); b.draw = own; return Object.entries(d).sort((a, b) => b[1][1] - a[1][1] || b[1][0] - a[1][0]).slice(0, 70).map(([k, [n, t]]) => `\n     ${(n / N).toFixed(1)}x ${(t / N / 1000).toFixed(1)}k ${k}`).join('') + '\n' + Object.values(d).reduce((a, b) => a + b[0], 0) / N + ' things'; }, js));
    if (env.DRAWN) for (const [name, js] of WAYS) console.log('  drawn, ' + name, await p.evaluate(async js => { await T.part(js, null, null, 1); window.drawn = {}; await T.part('0', null, null, 8, 0); const d = window.drawn; window.drawn = null; return Object.entries(d).sort((a, b) => b[1][1] - a[1][1]).slice(0, 14).map(([k, [n, t]]) => `\n     ${(n / 8).toFixed(1)} things ${Math.round(t / 8 / 1000)} thousand triangles ${k}`).join(''); }, js));
    if (env.PAGE) for (const [name, js] of WAYS) {
      await p.evaluate(js => window.T.part(js, null, null, 1), js); await cdp.send('Profiler.start'); await p.evaluate(() => window.T.part('0', null, null, 120, 0)); const { profile } = await cdp.send('Profiler.stop');
      const node = new Map(profile.nodes.map(n => [n.id, n])); for (const n of profile.nodes) for (const c of n.children ?? []) node.get(c).up = n;
      const sums = {}, file = n => /\/(src\/[\w/.-]+\.js)/.exec(n.callFrame.url)?.[1], whose = n => {
        if (n.whose) return n.whose; if (n.callFrame.functionName === '(garbage collector)') return (n.whose = 'garbage collector'); let own, inside = false, paint = ''; const way = [];
        for (let m = n; m; m = m.up) { const f = file(m), fn = m.callFrame.functionName; if (f && !own && !/^src\/(main|onesend|lean|shared|moved|recoil|halves|looks|vr\/(eyes|once|headset|show))\.js$/.test(f)) own = f; if (/three_webgpu|chunk-/.test(m.callFrame.url) && /^(render|_renderScene)$/.test(fn) && !own) paint = 'three.js draws'; if (/^(first|second|sim)$/.test(fn) && f === 'src/main.js') inside = fn; if (f === 'src/vr/eyes.js' || f === 'src/vr/headset.js') inside ||= 'vr'; if (f) way.push(fn || f); }
        return (n.whose = !inside ? 'outside' : own ? (env.PAGE === 'files' ? own + ' ' : '') + system(own) + (env.PAGE === 'fn' ? ' ' + way.slice(0, 4).join(' < ') : '') : paint || 'glue ' + inside);
      };
      profile.samples.forEach((id, i) => { const w = whose(node.get(id)); if (w !== 'outside') sums[w] = (sums[w] ?? 0) + profile.timeDeltas[i] / 1000 / 120; });
      console.log('  page, ' + name + ', sampled ' + Object.values(sums).reduce((a, b) => a + b, 0).toFixed(2) + ' ms'); for (const [k, v] of Object.entries(sums).sort((a, b) => b[1] - a[1]).slice(0, env.PAGE === 'fn' ? 50 : 22)) console.log(`   ${v.toFixed(3)} ms  ${k}`);
    }
  }
  if (errors.length) throw Error(errors.slice(0, 3).join('\n'));
} finally { await Promise.race([browser.close(), new Promise(d => setTimeout(d, 4000))]); }
process.exit(0);
