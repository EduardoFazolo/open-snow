// Does the rehearsed start (src/warm.js) change anything but the time?
//   node tools/check/warm.mjs <port>                      40 s: title, first metres, on a run, beside houses, in the forest
//   node tools/check/warm.mjs <port> index.html long      1 minute: the same and a film. After every change of a drawing pass
//   node tools/check/warm.mjs <port> index.html prove     1 minute: puts old faults back, one after the other, and fails unless each of them is caught
//   node tools/check/warm.mjs <port> index.html kept      40 s: the programs that lie ready (src/programs.js, public/programs.bin) against a start that makes its own
// The page is opened twice, with the rehearsal and without (?warm=0), and does exactly the same things. It fails when
//   - a program is made more often than without the rehearsal, or the rehearsal misses one, so that a real picture has to wait for it (at the start, title, Ride, the first metres),
//   - a program of the snow (src/wobble/) is made at once instead of side by side with the others before (src/ahead.js),
//   - the chip is told to draw anything else: another program, target, blending, depth or stencil rule, corner list, picture or number of pieces,
//   - the finished picture differs. Both pictures of every place land in shots/warm_*.png: look at them too.
// All houses are drawn here (unseen=0): which of them count as hidden depends on the pictures before.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  [, , port, page = 'index.html', what] = process.argv,
  FAULTS = {
    // made for a target with the wrong depth and stencil: the rider was drawn, but did not mark his place, and the snow was laid over him
    'the lost rider': ['/src/warm.js', /if \(target\) Object\.assign\(renderer, \{[^}]*\}\);/, ''],
    // the rehearsal comes by onAfterRender without having sent anything: the walls let go of their corners too early
    'the lost windows': [
      '/src/resort.js',
      /o\.onAfterRender = renderer => \{[^}]*\{ backend \} = renderer;\s*if \([^;]*\) return;/,
      'o.onAfterRender = (r, s, c, g0, used) => { if (used !== m) return;',
    ],
    // the shared material of a shadow picture gives the shape back before its program is made
    'the shadow made twice': ['/src/warm.js', /if \(over\) scene\.traverse\([^;]*\);/, ''],
    // rock walls come in after the start: without this their programs stop the picture right after the Ride button
    // a program of the snow that is only made when somebody looks closely
    'the lone program': ['/src/wobble/stars.js', /this\.bound = compute\(device, 'stars bound', bound\);/, "setTimeout(() => (this.bound = compute(device, 'stars bound', bound)));"],
    'the late rock walls': ['/src/main.js', /terrain\.walls\.ready = true/, ''],
  };

/** Runs in the page before anything else: writes down every program that is made and, while `log` is a list, every single draw. */
function listen() {
  const W = (window.W = { made: [], log: null, gone: null }),
    ids = new WeakMap(),
    names = new Map(),
    short = s => names.get(s) ?? (names.set(s, hash(s)), names.get(s)),
    hash = s => {
      let a = 5381,
        b = 52711;
      for (let i = 0; i < s.length; i++) {
        a = Math.imul(a, 33) ^ s.charCodeAt(i);
        b = Math.imul(b, 31) + s.charCodeAt(i);
      }
      return (a >>> 0).toString(36) + (b >>> 0).toString(36);
    },
    // names carry running numbers that say nothing: number them afresh in order of appearance
    plain = c => {
      const n = new Map();
      return c.replace(/\b([A-Za-z]+_?)(\d+)\b/g, (m, a) =>
        /^(vec|mat|f|u|i|texture_)$/.test(a) ? m : (n.has(m) || n.set(m, a + '#' + n.size), n.get(m)),
      );
    },
    wrap = (P, k, f) => {
      const o = P[k];
      P[k] = function (...a) {
        return f.call(this, (...b) => o.apply(this, b), ...a);
      };
    },
    D = GPUDevice.prototype,
    all = o => {
      const r = {};
      for (const k of Object.keys(o).sort()) if (o[k] != null && k !== 'module' && k !== 'layout' && k !== 'label') r[k] = o[k] && typeof o[k] === 'object' ? all(o[k]) : o[k];
      return r;
    };
  wrap(D, 'createShaderModule', (o, d) => {
    const m = o(d);
    ids.set(m, short(plain(d.code)));
    return m;
  });
  for (const k of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createComputePipelineAsync'])
    wrap(D, k, (o, d) => {
      const code = [d.vertex, d.fragment, d.compute].map(s => (s ? ids.get(s.module) : '-')).join(' '),
        r = { name: (d.label ?? '').replace(/_\d+$/, ''), code, all: code + ' ' + JSON.stringify(all(d)), ahead: k.endsWith('Async'), draws: k.includes('Render'), snow: !k.endsWith('Async') && /\/src\/wobble\//.test(new Error().stack) };
      W.made.push(r);
      const p = o(d);
      if (p.then) p.then(q => ids.set(q, r), () => {});
      else ids.set(p, r);
      return p;
    });
  wrap(D, 'createBuffer', (o, d) => {
    const b = o(d);
    ids.set(b, 'b' + d.size);
    return b;
  });
  wrap(D, 'createTexture', (o, d) => {
    const t = o(d);
    ids.set(t, `${d.format} ${[t.width, t.height, t.depthOrArrayLayers, t.mipLevelCount]}`);
    return t;
  });
  wrap(GPUTexture.prototype, 'createView', function (o, d) {
    const v = o(d);
    ids.set(v, ids.get(this) ?? 'screen');
    return v;
  });
  wrap(D, 'createBindGroup', (o, d) => {
    const g = o(d);
    ids.set(g, [...d.entries].map(e => ids.get(e.resource?.buffer ?? e.resource) ?? '').join());
    return g;
  });
  wrap(GPUCommandEncoder.prototype, 'beginRenderPass', (o, d) => {
    const p = o(d);
    ids.set(p, {
      to: [...d.colorAttachments].map(c => c && ids.get(c.view) + c.loadOp).join() + ' ' + (d.depthStencilAttachment ? ids.get(d.depthStencilAttachment.view) : ''),
      corners: [],
      groups: [],
    });
    return p;
  });
  const R = GPURenderPassEncoder.prototype;
  wrap(R, 'setPipeline', function (o, p) {
    ids.get(this).program = ids.get(p);
    return o(p);
  });
  wrap(R, 'setVertexBuffer', function (o, i, b, ...a) {
    ids.get(this).corners[i] = ids.get(b);
    return o(i, b, ...a);
  });
  wrap(R, 'setBindGroup', function (o, i, g, ...a) {
    ids.get(this).groups[i] = ids.get(g);
    return o(i, g, ...a);
  });
  for (const k of ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect'])
    wrap(R, k, function (o, ...a) {
      const s = ids.get(this),
        many = /Indirect/.test(k) ? 'as counted by the chip' : a.join();
      W.log?.push([s.program?.name, 'program ' + short(s.program?.all ?? ''), 'target ' + s.to, 'corners ' + s.corners, 'groups ' + s.groups.join('|'), k + ' ' + many].join('\n    '));
      return o(...a);
    });
  new MutationObserver(() => document.getElementById('load')?.style.opacity === '0' && (W.gone ??= W.made.length)).observe(document, {
    attributes: true,
    childList: true,
    subtree: true,
  });
}

/** The same start, the same metres, the same places, with the same dice. */
async function tour(far) {
  const g = game,
    P = g.play,
    W = window.W,
    out = { gone: W.gone, places: {} },
    raf = () => new Promise(requestAnimationFrame),
    step = async (n, drive) => {
      for (let i = 0; i < n; i++) {
        await raf();
        drive?.(i);
        g.sim(1 / 60);
        g.frame();
      }
    },
    dice = () => {
      let seed = 7;
      Math.random = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
    air = globalThis.newSnow,
    airs = air.layers,
    big = g.renderer.domElement,
    small = new OffscreenCanvas(240, 150).getContext('2d', { willReadFrequently: true }),
    full = new OffscreenCanvas(big.width, big.height),
    look = async (name, riding) => {
      await raf();
      W.log = [];
      g.frame();
      const draws = W.log;
      W.log = null;
      // how many pieces of snow are in the air is chance, from one start to the next
      if (riding) return (out.places[name] = { draws: draws.map(d => d.replace(/(drawIndexed \d+|draw \d+),([2-9]|\d\d+)(?=,|$)/, '$1,many')) });
      small.drawImage(big, 0, 0, 240, 150);
      full.getContext('2d').drawImage(big, 0, 0);
      const file = new Uint8Array(await (await full.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let text = '';
      for (let i = 0; i < file.length; i += 8192) text += String.fromCharCode(...file.subarray(i, i + 8192));
      out.places[name] = { draws, picture: [...small.getImageData(0, 0, 240, 150).data], file: btoa(text) };
    },
    // The other people move by the real clock: here everybody starts again from the same dice
    crowd = () => {
      const f = g.resort.people?.flow;
      if (!f) return;
      dice();
      f.rnd = Math.random;
      for (const r of f.runs) r.line = null;
      for (const p of f.people) p.alive = false;
      f.at = null;
      const { street } = g.resort.people; // and those in the village
      if (street) (street.rnd = Math.random), (street.at = null);
    },
    // Nothing moves any more, the rider neither. The grain of the film and the dither run in rounds of 61 pictures: always look at the same one.
    still = async name => {
      P.paused = true;
      crowd();
      if (g.replay.player) g.replay.player.paused = true;
      // The smoothing walks through its own 128 places: whoever has waited a round longer for something stood at another of them, and every thin twig differed. So first to the end of
      // the round, then two whole ones with both lined up: thin edges, a village or a wood, need a second to settle.
      for (let rounds = 2, i = 0; i < 250; i++) {
        if (g.terrain.tick.value === 60) {
          if (!rounds--) break;
          g.aa._jitterIndex = 0;
        }
        await raf();
        (air.fast = true), (air.layers = []); // its camera has got used to the light, and nothing flies
        g.frame();
      }
      await look(name);
      air.layers = airs;
      P.paused = false;
    };
  // walls of rock come in over the network: wait for all of them, however long it takes
  const walls = async () => {
    for (let i = 0; i < 300 && g.terrain.walls?.waiting; i++) {
      await raf();
      g.frame();
    }
  };
  P.manual = true;
  dice();
  g.ui.show('title');
  await step(3);
  await still('title');
  document.getElementById('go').click();
  P.rider.input.tuck = 1;
  await step(50, i => (P.rider.input.steer = Math.sin(i / 9)));
  await walls();
  g.resort.castShadows(g.renderer, g.sky.key, g.cam.position, true); // or it hangs on a hand's breadth of his way whether they are due in this very picture
  await look('ride', true);
  out.rode = W.made.length;
  const spots = { run: [2440, 40, 200, 10.5], houses: [-5901, 78, 180, 12.5], forest: [-4700, 900, 270, 13] };
  for (const [name, [x, z, h, hour]] of Object.entries(spots)) {
    if (far === 'prove' && name !== 'run') continue;
    dice();
    P.time = 100;
    P.rider.input.steer = P.rider.input.tuck = 0;
    g.setHour(hour);
    P.start(x, z, (h * Math.PI) / 180, 0);
    await step(2);
    await walls();
    g.terrain.light(g.sky, g.renderer, true);
    g.resort.castShadows(g.renderer, g.sky.key, g.cam.position, true);
    await still(name);
  }
  if (far === 'long') {
    const { decodeRide } = await import('/src/replay/format.js'),
      [first] = await (await fetch('/films/index.json')).json();
    dice();
    g.replay.start(decodeRide(await (await fetch(`/films/${first.id}.firn`)).arrayBuffer()));
    const q = g.replay.player;
    q.seek(q.ride.duration * 0.65);
    for (let i = 0; i < 4000 && q.seeking; i++) {
      await raf();
      g.sim(1 / 60);
    }
    await step(3);
    for (let i = 0; i < 300 && g.terrain.walls?.waiting; i++) {
      await raf();
      g.frame();
    }
    g.resort.castShadows(g.renderer, g.sky.key, g.cam.position, true);
    await still('film');
  }
  await g.renderer.backend.device.queue.onSubmittedWorkDone();
  return { ...out, made: W.made };
}

mkdirSync('shots', { recursive: true });
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1200,750'],
  defaultViewport: { width: 1200, height: 750 },
});
async function open(page, warm, fault, kept) {
  const p = await browser.newPage(),
    said = [];
  p.on('pageerror', e => said.push(String(e.stack ?? e).slice(0, 400)));
  p.on('console', m => {
    if (/favicon/.test(m.location()?.url)) return; // the test copy writes itself anew and loses its icon
    if (m.type() === 'error' || /No warm start/.test(m.text())) said.push(m.text().slice(0, 400));
  });
  await p.evaluateOnNewDocument(listen);
  if (fault) {
    const [file, from, to] = fault;
    await p.setRequestInterception(true);
    p.on('request', async r => {
      if (new URL(r.url()).pathname !== file) return r.continue();
      const code = await (await fetch(r.url())).text();
      if (!from.test(code)) said.push(`${file} no longer holds the line this fault is made of: bring FAULTS up to date`);
      r.respond({ contentType: 'text/javascript', body: code.replace(from, to) });
    });
  }
  await p.goto(`http://localhost:${port}/${page}?test&scale=0.85&day=clear&unseen=0${warm ? '' : '&warm=0'}${kept ? '&kept=1' : ''}${process.env.LEVEL ? '&level=' + process.env.LEVEL : ''}`);
  await p.waitForFunction('window.game?.ready', { timeout: 60000 }).catch(() => said.push('the game never got ready'));
  const got = said.length && !fault ? null : await p.evaluate(tour, what).catch(e => (said.push(String(e).slice(0, 400)), null));
  await p.close();
  return { ...got, said };
}

const tally = l => l.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map());
/** What is wrong with the rehearsed start `a`, compared with the plain one `b`. */
function compare(a, b) {
  const bad = [...a.said, ...b.said.map(s => 'without the rehearsal: ' + s)];
  if (!a.made || !b.made) return bad;
  if (what === 'kept') for (const r of [a, b]) for (const l of Object.values(r.places)) l.draws = l.draws.map(d => d.replace(/^.*/, 'a draw')); // those that lay ready carry no names
  const had = tally(b.made.map(p => p.code)),
    // begun early and, not yet done, asked for at once: the very same program is then made a second time (src/programs.js)
    hasty = p => what === 'kept' && p.ahead && !p.name && a.made.some(q => !q.ahead && q.all === p.all),
    twice = [...tally(a.made.filter(p => !hasty(p)).map(p => p.code))].filter(([c, n]) => n > Math.max(had.get(c) ?? 0, 1)),
    // The sun's three pictures are made ready side by side, and three.js now and then throws a program away there and makes it again: behind the loading
    // screen, for the same drawing. Anything more than that means the rehearsal prepared the wrong thing.
    CHANCE = 3,
    names = l => l.map(p => p.name.replace(/^(render|compute)Pipeline_/, '')).join(', ');
  if (twice.length > CHANCE) for (const [c, n] of twice) bad.push(`made ${n} times instead of ${had.get(c) ?? 1}: ${a.made.find(p => p.code === c).name}`);
  // the rehearsal asks for its programs ahead; what is made at once after that, the first real picture was missing
  const missed = a.made.slice(a.made.findLastIndex(p => p.ahead) + 1, a.gone).filter(p => p.draws && !/^mipmap/.test(p.name));
  if (missed.length) bad.push(`${missed.length} programs were missed by the rehearsal and made by the first real picture: ${names(missed)}`);
  // the snow gets its programs side by side before it is made (src/ahead.js): one made at once, now or later, slipped past that and stops the page
  const lone = a.made.filter(p => p.snow);
  if (lone.length) bad.push(`${lone.length} programs of the snow were not asked for ahead: ${names(lone)}`);
  const late = a.made.slice(a.gone, a.rode);
  if (late.length) bad.push(`${late.length} programs made after the loading screen: ${names(late)}`);
  for (const n in b.places) {
    const x = a.places[n],
      y = b.places[n],
      p = tally(x.draws),
      q = tally(y.draws),
      more = [...p].filter(([k, c]) => c > (q.get(k) ?? 0)),
      less = [...q].filter(([k, c]) => c > (p.get(k) ?? 0));
    if (more.length || less.length) {
      bad.push(`${n}: ${less.length} of ${y.draws.length} draws are missing, ${more.length} are other ones`);
      const l = (less[0] ?? more[0])[0].split('\n'),
        m = more.map(([k]) => k.split('\n')).find(k => k[0] === l[0]);
      bad.push(`   first: ${l[0]}` + (m && less.length ? l.map((s, i) => (s === m[i] ? '' : `\n   without ${s.trim()}\n   with    ${m[i].trim()}`)).join('') : ''));
    }
    if (!x.picture) continue;
    // squares of 10 by 10 points: a thing that is missing changes some of them a lot, a whole picture that is off changes all of them a little
    const S = 10;
    let worst = 0;
    for (let v = 0; v < 150; v += S)
      for (let u = 0; u < 240; u += S) {
        let s = 0;
        for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) for (let c = 0; c < 3; c++) s += Math.abs(x.picture[((v + j) * 240 + u + i) * 4 + c] - y.picture[((v + j) * 240 + u + i) * 4 + c]);
        worst = Math.max(worst, s / S / S / 3);
      }
    x.worst = worst;
    if (worst > 1.5) bad.push(`${n}: the picture differs by ${worst.toFixed(1)} of 255 in one place`);
  }
  return bad;
}
let failed = 0;
const b = await open(page, what === 'kept'),
  count = r => `${r.made.length} programs, ${r.gone} of them before the loading screen goes, ${r.rode - r.gone} until he has ridden 50 pictures`;
for (const [name, fault] of what === 'prove' ? Object.entries(FAULTS) : [[page]]) {
  const a = await open(page, !process.env.SAME, fault, what === 'kept'), // SAME=1: two plain starts, to see what is only chance
    bad = compare(a, b);
  for (const [n, x] of Object.entries(a.places ?? {}))
    for (const [how, f] of [
      ['with', x.file],
      ['without', b.places?.[n]?.file],
    ])
      if (f) writeFileSync(`shots/warm_${name.replace(/\W/g, '_')}_${n}_${how}.png`, f, 'base64');
  if (fault) {
    const caught = bad.length && !bad.some(s => /up to date|never got ready/.test(s));
    console.log(`${caught ? 'caught' : 'NOT CAUGHT'}: ${name}\n  ${bad.filter(s => !/^ /.test(s)).join('\n  ')}`);
    failed += !caught;
    continue;
  }
  if (a.made && b.made)
    console.log(
      `with the rehearsal: ${count(a)}\nwithout: ${count(b)}\ndraws and largest difference of 255: ` +
        Object.entries(a.places)
          .map(([n, x]) => `${n} ${x.draws.length} ${x.worst?.toFixed(2) ?? ''}`.trim())
          .join(', '),
    );
  console.log(bad.length ? `WARM START FAILED on ${page}\n  ${bad.slice(0, 12).join('\n  ')}` : `warm start ok on ${page}`);
  failed += bad.length > 0;
}
await browser.close();
process.exit(failed ? 1 : 0);
