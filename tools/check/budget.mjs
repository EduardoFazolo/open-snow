// Does this version ask for more memory than the one before? He rides 1.2 km at 110 km/h and more over four parts of the mountain.
//   bash tools/turn.sh node tools/check/budget.mjs <port>          under a minute on a quiet machine; part of every ship
//   bash tools/turn.sh node tools/check/budget.mjs <port> list     also names the largest things on the graphics chip and in the download
//   bash tools/turn.sh node tools/check/budget.mjs <port> write    puts today's numbers into budget.json: only with a good reason, in the same commit
// It fails when one of the exact numbers (memory of the graphics chip, download, public/) grows more than 1 %, or when the fast ride leaves memory behind.
import puppeteer from '../chrome.mjs';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [, , port, what] = process.argv,
  BOOK = 'tools/check/budget.json',
  GROWTH = 1.01,
  mb = v => (v / 1e6).toFixed(1) + ' MB',
  bad = [];

/** Runs in the page before anything else: the same dice every time, and a list of everything the graphics chip holds. */
function count() {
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

/** Rides `metres` from a place, always at 30 m/s or more. After a fall he goes on from where he lies. */
async function ride([x, z, heading, hour], metres, fall) {
  const g = game,
    P = g.play,
    r = P.rider,
    FAST = 31.5,
    turn = (heading * Math.PI) / 180,
    way = [Math.sin(turn), -Math.cos(turn)];
  P.manual = true;
  g.setHour(hour);
  P.start(x, z, turn, FAST);
  if (fall) r.fall('landing', FAST);
  let gone = 0,
    falls = 0,
    time = 0;
  for (let i = 0; gone < metres && i < 6000; i++) {
    Object.assign(r.input, { tuck: 1, brake: 0, steer: 0.4 * Math.sin(i / 25), jump: false, pitch: 0 });
    if (r.crash > 0 && i > 30) {
      falls++;
      P.start(r.pos.x, r.pos.z, turn, FAST);
    }
    const v = Math.hypot(r.vel.x, r.vel.z);
    if (v < FAST) {
      r.vel.x += way[0] * (FAST - v);
      r.vel.z += way[1] * (FAST - v);
    }
    const { x: a, z: b } = r.pos;
    g.sim(1 / 60);
    time += 1 / 60;
    gone += Math.min(Math.hypot(r.pos.x - a, r.pos.z - b), 2);
    if (i % 4 === 3) {
      await new Promise(requestAnimationFrame);
      g.frame();
    }
  }
  await g.renderer.backend.device.queue.onSubmittedWorkDone();
  return { gone, falls, time };
}
const PLACES = [
    [2440, 40, 200, 14.6],
    [6000, 1500, 75, 14.5],
    [-4231, 331, 350, 13.9],
    [-4700, 900, 270, 13],
  ],
  files = d => readdirSync(d, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? files(join(d, f.name)) : f.name === '.DS_Store' ? [] : [join(d, f.name)])),
  shipped = files('public').reduce((n, f) => n + statSync(f).size, 0);

/** Opens the game once and weighs it. Null when the machine was too busy to start it properly. */
async function weighIn() {
  const begun = Date.now();
  let now = null,
    busy = false;
  const b = await puppeteer.launch({
    executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    protocolTimeout: 120000,
    args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--window-size=1512,982'],
    defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
  });
  try {
    const p = await b.newPage(),
      asked = new Map(); // file -> bytes, as large as it lies on the disk: what travels depends on the server
    let walls = 0;
    p.on('pageerror', e => bad.push('the page reports: ' + String(e).slice(0, 300)));
    p.on('console', m => (busy ||= /No warm start/.test(m.text())));
    p.on('console', m => m.type() === 'error' && bad.push('the page reports: ' + m.text().slice(0, 300)));
    // Vite reloads the page once after a file has changed, and nobody ever reports the end of what was under way then: a new page starts from nothing.
    const open = new Set();
    let last = 0;
    const quiet = async (ms, begun = Date.now()) => {
      while (open.size || Date.now() - last < ms) {
        if (Date.now() - begun > 90000) throw Error('still loading after 90 s: ' + [...open].slice(0, 3).map(r => r.url()).join(', '));
        await new Promise(done => setTimeout(done, 50));
      }
    };
    for (const k of ['requestfinished', 'requestfailed']) p.on(k, r => (open.delete(r), (last = Date.now())));
    p.on('framenavigated', f => f === p.mainFrame() && open.clear());
    p.on('request', r => {
      open.add(r);
      last = Date.now();
      const path = decodeURIComponent(new URL(r.url()).pathname),
        part = /bytes=(\d+)-(\d+)/.exec(r.headers().range ?? '');
      if (/walls\d*\.bin$/.test(path)) return (walls += part ? part[2] - part[1] + 1 : 0); // comes in while he rides, only what is near
      const at = ['public' + path, '.' + (path === '/' ? '/index.html' : path)].find(f => existsSync(f) && statSync(f).isFile());
      if (at && !asked.has(at)) asked.set(at, statSync(at).size);
    });
    await p.evaluateOnNewDocument(count);
    await p.goto(`http://localhost:${port}/?test&scale=0.77`, { timeout: 90000 });
    await p.waitForFunction('window.game?.ready', { timeout: 110000 });
    if (busy) throw Error('too busy');
    await p.evaluate(() => {
      dispatchEvent(new Event('open-snow-start')); // with sound, as in play
      game.ui.show('ride');
    });
    await quiet(1000);
    await p.waitForFunction('game.sound.audio.score', { timeout: 20000 }).catch(() => null); // the sound is built beside the picture
    // Music starts by chance, one of several pieces: that would blur the numbers.
    if (!(await p.evaluate(() => game.sound.audio.score && ((game.sound.audio.score.delay = 1e9), true)))) bad.push('the music could not be held back: bring budget.mjs up to date (src/sound/score.js)');
    const download = [...asked.values()].reduce((a, v) => a + v, 0),
      parts = asked.size,
      page = await p.createCDPSession(),
      weigh = async () => {
        await p.evaluate(ride, PLACES[0], 90);
        await quiet(500);
        for (let i = 0; i < 3; i++) await page.send('HeapProfiler.collectGarbage');
        const { usedSize, backingStorageSize = 0 } = await page.send('Runtime.getHeapUsage'),
          chip = await p.evaluate(() => [[...budget.held.values()].reduce((n, h) => n + h.bytes, 0), budget.held.size, budget.pipelines, budget.sounds()]);
        return { heap: usedSize + backingStorageSize - chip[3], sounds: chip[3], objects: usedSize, gpu: chip[0], things: chip[1], pipelines: chip[2] };
      };
    // A few metres along each way and a fall first: whatever is made once is there before the scales are read. Both times he is weighed after the same
    // metres at the same place, with the same rock walls round him.
    for (const [x, z, heading, hour] of PLACES)
      for (const on of [0, 150, 300]) {
        const a = (heading * Math.PI) / 180;
        await p.evaluate(ride, [x + on * Math.sin(a), z - on * Math.cos(a), heading, hour], 20, !on);
      }
    const before = await weigh(),
      rode = [];
    for (const at of PLACES) rode.push(await p.evaluate(ride, at, 300));
    const after = await weigh(),
      sum = k => rode.reduce((n, r) => n + r[k], 0);
    now = { gpuBefore: before.gpu, gpu: after.gpu, sounds: after.sounds, download, public: shipped, pipelines: after.pipelines, heapBefore: before.heap, heapAfter: after.heap };
    console.log(`rode ${(sum('gone') / 1000).toFixed(2)} km at ${((sum('gone') / sum('time')) * 3.6).toFixed(0)} km/h, ${sum('falls')} falls`);
    console.log(`graphics chip  ${mb(before.gpu)} -> ${mb(after.gpu)} (${after.gpu} bytes in ${after.things} pictures and buffers)`);
    console.log(`JavaScript     ${mb(before.heap)} -> ${mb(after.heap)} (objects alone ${mb(before.objects)} -> ${mb(after.objects)}), and sounds ${mb(before.sounds)} -> ${mb(after.sounds)}`);
    console.log(`download       ${mb(download)} (${download} bytes, ${parts} files) and ${mb(walls)} of rock walls on the way`);
    console.log(`public/        ${mb(shipped)} (${shipped} bytes)`);
    console.log(`programs       ${after.pipelines}`);
    console.log(`took           ${((Date.now() - begun) / 1000).toFixed(0)} s`);
    if (what === 'list') {
      const all = await p.evaluate(() => [...budget.held.values()]),
        groups = new Map();
      for (const h of all) {
        const k = h.name + ' ' + h.bytes;
        groups.set(k, { ...h, n: (groups.get(k)?.n ?? 0) + 1 });
      }
      console.log('\nlargest on the graphics chip');
      for (const h of [...groups.values()].sort((a, b) => b.bytes * b.n - a.bytes * a.n).slice(0, 40)) console.log(`  ${mb(h.bytes * h.n).padStart(9)}  ${h.n} x ${h.name}`);
      console.log('largest in the download');
      for (const [f, n] of [...asked].sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log(`  ${mb(n).padStart(9)}  ${f}`);
    }
  } catch (e) {
    bad.push(String(e).slice(0, 300));
  }
  await b.close();
  if (busy) bad.length = 0; // its errors come from the start that was given up, not from this version
  return busy ? null : (now ?? {});
}
const now = (await weighIn()) ?? (await weighIn());
if (!now) {
  console.log('BUDGET NOT MEASURED: twice the rehearsed start (src/warm.js) gave up waiting for the graphics chip. The machine is too busy, try again later.');
  process.exit(1);
}
const measured = now.gpu > 0;
if (measured && what === 'write' && !bad.length) {
  const old = existsSync(BOOK) ? JSON.parse(readFileSync(BOOK)) : {};
  writeFileSync(BOOK, JSON.stringify({ ...now, leak: old.leak ?? 6e6, heapNoise: old.heapNoise ?? 1.01 }, null, 2) + '\n');
  console.log(`written to ${BOOK}`);
} else if (measured && existsSync(BOOK)) {
  const was = JSON.parse(readFileSync(BOOK)),
    NAMES = { gpu: 'the memory of the graphics chip', download: 'what the page downloads', public: 'the folder public/' };
  for (const [k, name] of Object.entries(NAMES))
    if (now[k] > was[k] * GROWTH) bad.push(`${name} has grown from ${mb(was[k])} to ${mb(now[k])} (${mb(now[k] - was[k])} more, 1 % is allowed)`);
  const left = now.heapAfter - now.heapBefore, // the same version differs by up to 2 MB
    held = now.gpu - now.gpuBefore; // and here by nothing
  if (held > 1e6) bad.push(`the fast ride leaves ${mb(held)} behind on the graphics chip: something is made on the way and never destroyed`);
  if (now.heapAfter > was.heapAfter * was.heapNoise) bad.push(`JavaScript holds ${mb(now.heapAfter)} instead of ${mb(was.heapAfter)}`);
  // which layers sound differs from ride to ride (76 to 87 MB for the same game, so the number to compare with is the middle, 80); a recording that is unpacked whole again takes 25 MB
  if (was.sounds && now.sounds > was.sounds + 15e6) bad.push(`the sounds take ${mb(now.sounds)} instead of ${mb(was.sounds)}: is a long one unpacked whole?`);
  if (left > was.leak) bad.push(`the fast ride leaves ${mb(left)} behind in JavaScript, ${mb(was.leak)} is allowed: something is kept that should be let go`);
}
console.log(bad.length ? 'BUDGET FAILED\n  ' + [...new Set(bad)].slice(0, 6).join('\n  ') + '\n  "list" as last word shows the largest things. With a good reason: "write", and budget.json in the same commit.' : 'budget ok');
process.exit(bad.length ? 1 : 0);
