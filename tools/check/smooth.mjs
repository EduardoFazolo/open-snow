// Does a single picture ever hang? Plays the game as it is played, with real time and real keys, and names what ran in every slow frame.
//   ALONE=1 bash tools/turn.sh node tools/check/smooth.mjs <port>          everything, about a minute and a half
//   ALONE=1 bash tools/turn.sh node tools/check/smooth.mjs <port> ride     start and fast riding only (or: rest)
// JS: the longest work of the processor in one frame. gap: the longest wait between two pictures, the graphics chip and its driver included.
// SHOW=20: list frames from that many milliseconds (usual 12). WAY=1000: metres of each fast ride (three of them). JSON=<file>: keep the numbers. DEEP=1: longer lists.
// PLAIN=1: without watching what runs. The watching itself costs a little; the figures without it are the honest ones.
import puppeteer from '../chrome.mjs';
import { writeFileSync } from 'node:fs';
const [, , port = 5313, part = 'all'] = process.argv,
  { env } = process,
  SHOW = +(env.SHOW ?? 12),
  WAY = +(env.WAY ?? 1000),
  wait = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({
  executablePath: env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1280,720', '--autoplay-policy=no-user-gesture-required'],
  defaultViewport: { width: 1280, height: 720, deviceScaleFactor: +(env.DPR ?? 1) },
});
let bad = 0;
try {
  const p = await b.newPage();
  p.on('pageerror', e => (bad++, console.log('ERR', String(e.stack ?? e).slice(0, 400))));
  p.on('console', m => /No warm start|Uncaptured|Device Lost/i.test(m.text()) && (bad++, console.log('ERR', m.text().slice(0, 400))));
  // Every drawing callback is timed. SYNC spins for a moment, so that the profile and the clock of the page can be laid over each other.
  await p.evaluateOnNewDocument(() => {
    const S = (window.S = { at: 'load', frames: [], sync: [], pipes: [] }),
      raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = f =>
      raf(t => {
        const a = performance.now(),
          l = S.frames.at(-1);
        try {
          f(t);
        } finally {
          const z = performance.now();
          if (l && l.t === t) l.js += z - a;
          else S.frames.push({ t, a, js: z - a, at: S.at });
        }
      });
    // How quick this computer is right now: the same small sum every time a scene begins. Other programs can make it half as fast, and every figure twice as large.
    S.pace = {};
    window.YARD = () => {
      const l = [];
      for (let k = 0; k < 7; k++) {
        const a = performance.now();
        let s = 0;
        for (let i = 0; i < 400000; i++) s += Math.sqrt(i ^ (s & 7));
        l.push(performance.now() - a, s * 0);
      }
      return l.filter((v, i) => !(i & 1)).sort((a, b) => a - b)[3];
    };
    window.SYNC = function smoothSync() {
      const a = performance.now();
      while (performance.now() - a < 6);
      S.sync.push(a);
    };
    for (const k of ['createRenderPipeline', 'createComputePipeline', 'createRenderPipelineAsync', 'createComputePipelineAsync']) {
      const o = GPUDevice.prototype[k];
      GPUDevice.prototype[k] = function (d) {
        S.pipes.push([performance.now(), (d.label ?? '').replace(/^(render|compute)Pipeline_/, ''), k.endsWith('Async')]);
        return o.call(this, d);
      };
    }
    const gone = () => {
      const l = document.getElementById('load');
      if (l?.style.opacity === '0') return void (S.at = 'start: first pictures');
      setTimeout(gone, 0);
    };
    gone();
  });
  const cdp = await p.createCDPSession(),
    prof = !env.PLAIN,
    profiles = [],
    begin = async () => {
      if (!prof) return;
      await cdp.send('Profiler.start');
      await p.evaluate(() => SYNC());
    },
    end = async () => {
      if (!prof) return;
      const { profile } = await cdp.send('Profiler.stop');
      profiles.push({ profile, sync: await p.evaluate(() => S.sync.at(-1)) });
    },
    at = name =>
      p.evaluate((n, plain) => {
        S.at = '-'; // the measuring itself belongs to no scene
        if (plain && n !== '-') (S.pace[n] ??= []).push(YARD());
        S.at = n;
      }, name, !prof);
  if (prof) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  }
  const t0 = Date.now();
  await p.goto(`http://localhost:${port}/?scale=${env.SCALE ?? 0.7}&hour=11&day=bright&at=2440,40,200`);
  await begin();
  await p.waitForFunction('window.game?.ready', { timeout: 90000, polling: 50 });
  console.log(`loading ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await wait(2500);
  await at('start: Ride to him');
  await p.click('#go');
  await p.waitForFunction('!game.ui.sight.on', { timeout: 20000 });
  await at('start: first metres');
  await wait(1500);
  await at('-');
  await end();
  await p.evaluate(() => {
    const g = game,
      P = g.play,
      R = P.rider,
      B = g.resort.data.pistes,
      box = g.resort.boxes;
    // Every stretch of a run, a kilometre long, that has the most forest beside it, the most houses, or neither.
    const ways = {};
    window.WAYS = far => {
      const all = [];
      for (const l of B) {
        if (l.kind !== 'downhill') continue;
        const q = [];
        for (let i = 1; i < l.pts.length; i++) {
          const [x0, z0] = l.pts[i - 1],
            [x1, z1] = l.pts[i],
            n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 10));
          for (let k = 0; k < n; k++) q.push([x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n]);
        }
        if (g.ground.height(...q[0]) < g.ground.height(...q.at(-1))) q.reverse();
        const trees = q.map(([x, z]) => {
            let s = 0;
            for (const r of [15, 40]) for (let a = 0; a < 6; a++) s += g.ground.surface(x + r * Math.cos(a), z + r * Math.sin(a), 2);
            return s;
          }),
          homes = q.map(([x, z]) => {
            let s = 0;
            for (let i = 0; i < box.length; i += 6) s += Math.hypot(box[i] - x, box[i + 1] - z) < 90;
            return s;
          }),
          n = Math.round(far / 10),
          sum = (v, i) => v.slice(i, i + n).reduce((a, c) => a + c, 0);
        for (let i = 0; i + n < q.length; i += 10) all.push({ name: l.name, q: q.slice(i, i + n + 1), trees: sum(trees, i), homes: sum(homes, i), drop: g.ground.height(...q[i]) - g.ground.height(...q[i + n]) });
      }
      const best = f => all.reduce((a, c) => (f(c) > f(a) ? c : a));
      ways.forest = best(w => w.trees);
      ways.village = best(w => w.homes);
      ways.slope = best(w => (w.trees + w.homes > 20 ? -1 : w.drop));
      return Object.entries(ways).map(([k, w]) => `${k}: ${w.name}, ${Math.round(w.drop)} m down`).join('; ');
    };
    // The game rides, only the way and the speed are given: each step of the physics runs as always and is then put back on the line.
    const step = R.step.bind(R),
      { collide } = g.resort;
    window.DROP = name => g.ui.drop(...ways[name].q[0]); // as a click on the mountain does
    window.RIDE = (name, kmh) => {
      const q = ways[name].q,
        v = kmh / 3.6;
      let s = 0;
      const put = to => {
        const i = Math.min(Math.floor(to / 10), q.length - 2),
          k = to / 10 - i,
          c = j => q[Math.min(Math.max(j, 0), q.length - 1)],
          bend = (a, b, c0, d, t) => 0.5 * (2 * b + (c0 - a) * t + (2 * a - 5 * b + 4 * c0 - d) * t * t + (3 * b - a - 3 * c0 + d) * t ** 3),
          [A, D, E, F] = [c(i - 1), c(i), c(i + 1), c(i + 2)];
        return [bend(A[0], D[0], E[0], F[0], k), bend(A[1], D[1], E[1], F[1], k)];
      };
      const [x, z] = put(0);
      g.resort.collide = () => 0;
      const { stones, manual } = P;
      P.stones = null;
      P.manual = true;
      Object.assign(R.input, { steer: 0, tuck: 1, brake: 0, jump: false, pitch: 0 });
      return new Promise(done => {
        const free = () => {
          R.step = step;
          g.resort.collide = collide;
          P.stones = stones;
          P.manual = manual;
          R.input.tuck = 0;
          done();
        };
        R.step = dt => {
          s += v * dt;
          step(dt);
          R.crash = R.strain = R.stumble = 0;
          const [x, z] = put(s),
            [a, c] = put(s + 1.5),
            h = Math.atan2(a - x, z - c);
          R.pos.x = x;
          R.pos.z = z;
          R.heading = h;
          const y = R.vel.y;
          R.vel.set(Math.sin(h) * v, y, -Math.cos(h) * v);
          if (s > (q.length - 3) * 10) free();
        };
        window.TURN = () => {
          let left = Math.PI;
          const f = () => {
            const d = Math.min(left, 0.35);
            P.look(d, 0);
            if ((left -= d) > 0) requestAnimationFrame(f);
          };
          f();
        };
      });
    };
  });
  const quiet = async f => {
    await at('-');
    await f();
    await wait(400);
  };
  if (part !== 'rest') {
    console.log(await p.evaluate(w => WAYS(w), WAY));
    await begin();
    for (const n of ['forest', 'village', 'slope']) {
      await at('-');
      await p.keyboard.press('KeyM', { delay: 40 });
      await wait(700);
      await at('dropped in ' + n);
      await p.evaluate(n => DROP(n), n);
      await wait(200);
      await p.waitForFunction('!game.ui.sight.on', { timeout: 20000 });
      const over = p.evaluate(n => RIDE(n, 130), n);
      await wait(300);
      await at('130 km/h ' + n);
      await wait(Math.max((WAY / 36.1) * 500, 1000));
      await at('130 km/h ' + n + ', view turned round');
      await p.evaluate(() => TURN());
      await wait(1500);
      await at('130 km/h ' + n);
      await over;
      await at('-');
    }
    await end();
  }
  if (part !== 'ride') {
    const key = (k, ms = 60) => p.keyboard.press(k, { delay: ms }),
      spot = (v, x = 2440, z = 40) =>
        p.evaluate(([v, x, z]) => {
          const n = game.ground.normal(x, z, new game.THREE.Vector3());
          game.play.start(x, z, Math.atan2(n.x, -n.z), v);
        }, [v, x, z]);
    await quiet(() => spot(10));
    await begin();
    await at('riding, nothing else');
    await wait(1500);
    for (let i = 1; i < 3; i++) {
      await at('C, weather ' + i);
      await key('KeyC');
      await wait(2200);
    }
    await quiet(() => spot(6));
    await at('M, the mountain from above');
    await key('KeyM');
    await wait(4500);
    await at('M, back to him');
    await key('KeyM');
    await p.waitForFunction('!game.ui.sight.on', { timeout: 20000 });
    await wait(500);
    await quiet(() => spot(0));
    await at('X, off the board');
    await p.keyboard.down('KeyS');
    await key('KeyX');
    await p.waitForFunction('game.play.walking', { timeout: 15000 }).catch(() => (bad++, console.log('ERR he never got off the board')));
    await p.keyboard.up('KeyS');
    await wait(900);
    await at('walking');
    await p.keyboard.down('KeyW');
    await wait(1500);
    await p.keyboard.up('KeyW');
    await at('G, kneeling');
    await key('KeyG');
    await wait(1600);
    await at('hands in the snow');
    for (const dig of [false, true, true]) {
      await p.evaluate(d => {
        const i = game.play.hands.input;
        i.main = i.mainHit = true;
        d && game.play.keys.add('ShiftLeft');
      }, dig);
      for (let i = 0; i < 12; i++) {
        await p.evaluate(i => game.play.look(0.03 * Math.cos(i), 0.02 * Math.sin(i)), i);
        await wait(70);
      }
      await p.evaluate(() => {
        game.play.hands.input.main = false;
        game.play.keys.delete('ShiftLeft');
      });
      await wait(350);
    }
    await at('standing up, onto the board');
    await key('KeyG');
    await wait(1200);
    await key('KeyX');
    await wait(3200);
    await quiet(() => spot(17));
    await at('a fall');
    await p.evaluate(() => game.play.rider.fall('edge', 9));
    await wait(5000);
    await quiet(() => spot(8));
    await at('E, the time of day');
    await p.keyboard.down('KeyE');
    await wait(3500);
    await p.keyboard.up('KeyE');
    await at('-');
    await end();
  }
  const { frames, pipes, pace } = await p.evaluate(() => ({ frames: S.frames, pipes: S.pipes, pace: S.pace })),
    quick = Math.min(...Object.values(pace).flat());
  frames.forEach((f, i) => (f.gap = frames[i + 1] ? frames[i + 1].t - f.t : 0));

  // What the processor did when: the profile's samples on the page's own clock. Work between two pictures counts for the picture it holds up.
  const SELF = /^\((idle|program|root)\)$/,
    ways = [];
  for (const { profile, sync } of profiles) {
    const by = new Map(profile.nodes.map(n => [n.id, n]));
    for (const n of profile.nodes) for (const c of n.children ?? []) by.get(c).up = n;
    let t = profile.startTime,
      off = null;
    const T = profile.timeDeltas.map((d, i) => {
      t += d;
      if (off === null && by.get(profile.samples[i]).callFrame.functionName === 'smoothSync') off = t / 1000 - sync;
      return t / 1000;
    });
    if (off === null) throw Error('the clocks could not be laid over each other');
    ways.push({ by, samples: profile.samples, T: Float64Array.from(T, v => v - off) });
  }
  // A tree of who called whom, with milliseconds, for a stretch of time.
  const sprout = () => ({ ms: 0, self: 0, kids: new Map() }),
    names = new Map(),
    name = n => {
      if (names.has(n)) return names.get(n);
      const c = n.callFrame,
        file = c.url.replace(/^.*\//, '').replace(/\?.*/, ''),
        k = `${c.functionName || 'nameless'}${file ? ` ${file}:${c.lineNumber + 1}` : ''}`;
      names.set(n, k);
      return k;
    },
    grow = (tree, from, to) => {
      for (const { by, samples, T } of ways) {
        if (T[0] > from || T.at(-1) < to) continue;
        let i = 0;
        for (let hi = T.length - 1; i < hi; ) T[(i + hi) >> 1] < from ? (i = ((i + hi) >> 1) + 1) : (hi = (i + hi) >> 1);
        for (; i < T.length - 1 && T[i] < to; i++) {
          const ms = Math.min(T[i + 1], to) - T[i],
            line = [];
          let u = by.get(samples[i]);
          if (SELF.test(u.callFrame.functionName)) continue;
          for (; u?.up; u = u.up) line.push(name(u));
          let o = tree;
          o.ms += ms;
          while (line.length) {
            const k = line.pop();
            o = o.kids.get(k) ?? o.kids.set(k, sprout()).get(k);
            o.ms += ms;
          }
          o.self += ms;
        }
      }
      return tree;
    },
    // Only what took longer than it usually does, and only where the ways part.
    tell = (o, usual, times, least, out, depth = 0) => {
      const list = [...o.kids].map(([k, c]) => [k, c, usual?.kids.get(k), c.ms - (usual?.kids.get(k)?.ms ?? 0) / times]).filter(c => c[3] > least).sort((x, y) => y[3] - x[3]);
      for (const [k, c, u, more] of list) {
        const own = c.self - (u?.self ?? 0) / times,
          one = [...c.kids].some(([j, d]) => d.ms - (u?.kids.get(j)?.ms ?? 0) / times > 0.8 * more);
        if (!one) out.push({ k, more, own, depth });
        tell(c, u, times, least, out, one ? depth : depth + 1);
      }
      return out;
    };
  const scenes = new Map();
  frames.forEach((f, i) => {
    if (f.at === '-' || f.at === 'load') return;
    const e = scenes.get(f.at) ?? scenes.set(f.at, { n: 0, js: 0, gap: 0, between: 0, over: 0, all: [], gaps: [], slow: [] }).get(f.at),
      next = frames[i + 1]?.a ?? f.a + f.js;
    e.n++;
    f.other = 0;
    if (f.gap > SHOW && prof) f.other = grow(sprout(), f.a + f.js, next).ms;
    e.js = Math.max(e.js, f.js);
    e.between = Math.max(e.between, f.other);
    e.gap = Math.max(e.gap, f.gap);
    e.all.push(f.js);
    e.gaps.push(f.gap);
    e.over += f.js > SHOW;
    if (f.js > SHOW || f.other > SHOW || f.gap > Math.max(50, 2.5 * SHOW)) e.slow.push({ ...f, next });
  });
  const mid = l => [...l].sort((x, y) => x - y)[l.length >> 1],
    n = (v, w = 7) => v.toFixed(1).padStart(w);
  const blame = new Map();
  if (prof)
    for (const [scene, e] of scenes) {
      if (!e.slow.length) continue;
      const usual = sprout(),
        half = mid(e.all),
        calm = frames.filter(f => f.at === scene && f.js <= half);
      for (const f of calm) grow(usual, f.a, f.a + f.js);
      console.log(`\n${scene}: usual ${(usual.ms / calm.length).toFixed(1)}`);
      if (env.DEEP) for (const o of tell(usual, null, 1, 0.25 * calm.length, [])) console.log(`    ${' '.repeat(o.depth * 2)}${(o.more / calm.length).toFixed(2)} ${o.k}`);
      e.slow.sort((x, y) => Math.max(y.js, y.other, y.gap / 3) - Math.max(x.js, x.other, x.gap / 3)).forEach((f, i) => {
        const list = tell(grow(sprout(), f.a, f.a + f.js), usual, calm.length, 1.2, []),
          after = f.next - f.a - f.js > 1 ? tell(grow(sprout(), f.a + f.js, f.next), null, 1, 1.5, []) : [],
          made = pipes.filter(q => q[0] >= f.a && q[0] < f.next);
        for (const o of [...list, ...after]) if (o.own > 0.8) {
          const w = blame.get(o.k) ?? blame.set(o.k, { ms: 0, n: 0, most: 0 }).get(o.k);
          w.ms += o.own;
          w.n++;
          w.most = Math.max(w.most, o.own);
        }
        if (i >= (env.DEEP ? 12 : 4)) return;
        console.log(`  JS ${f.js.toFixed(1)}, between ${f.other.toFixed(1)}, gap ${f.gap.toFixed(1)} at ${(f.a / 1000).toFixed(2)} s${made.length ? `; ${made.length} programs made: ${made.slice(0, 6).map(q => q[1]).join(', ')}` : ''}`);
        for (const [l, tag] of [[list, '+'], [after, 'between: ']]) for (const o of l) console.log(`    ${'  '.repeat(Math.min(o.depth, 8))}${tag}${o.more.toFixed(1)} ${o.k}`);
      });
    }
  if (blame.size) {
    console.log('\nWhat made frames slow, over everything (ms in all, times, most at once)');
    for (const [k, w] of [...blame].sort((x, y) => y[1].ms - x[1].ms).slice(0, 25)) console.log(`${w.ms.toFixed(0).padStart(7)}${String(w.n).padStart(6)}${n(w.most)}  ${k}`);
  }
  console.log(`\n${'milliseconds'.padEnd(40)}frames  JS mid JS longest  between  gap mid gap longest  frames over ${SHOW} ms JS  computer slowed by others`);
  for (const [name, e] of scenes) console.log(name.padEnd(40) + String(e.n).padStart(6) + n(mid(e.all), 8) + n(e.js, 11) + n(e.between, 9) + n(mid(e.gaps), 9) + n(e.gap, 12) + String(e.over).padStart(8) + (pace[name] ? `${' '.repeat(16)}x ${(Math.max(...pace[name]) / quick).toFixed(1)}` : ''));
  console.log(`\nthe same small sum took ${quick.toFixed(2)} ms at best; compare two runs only when this number is about the same in both`);
  if (env.JSON) writeFileSync(env.JSON, JSON.stringify([...scenes].map(([name, e]) => ({ name, frames: e.n, js: e.js, mid: mid(e.all), between: e.between, gap: e.gap, over: e.over, slowed: pace[name] && Math.max(...pace[name]) / quick }))));
} finally {
  await Promise.race([b.close(), wait(4000)]);
}
process.exit(bad ? 1 : 0); // a browser that closes slowly must not hold the turn
