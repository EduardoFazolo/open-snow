// The gate: nothing ships that costs pictures a second or looks worse. Plays what is on main and what is about to ship side by side in one browser, a third of a second each by turns over the same stretch of the same ride,
// so that both feel the same warmth of the machine and the same other programs. Part of tools/ship.sh; run it for every feature before you hand it over.
//           bash tools/turn.sh node tools/check/gate.mjs <port of the new version> looks           the pictures, a minute
//   ALONE=1 bash tools/turn.sh node tools/check/gate.mjs <port of the new version> ultra|low [forest,village,slope,carve,eyes,night]      the speed, a minute or two for each level
// The version on main gets a checkout and a server of its own in the temporary folder (OLD=<port>: a server that already runs; BASE=<commit>: another version than origin/main).
// More places, for the pictures and for the speed: MORE='ice=x:z:heading:hour[:skis],...' (he carves and stops there, on the board or on what is named): name the places where your work is busiest. Every sport the old version does not know (src/crafts/) is measured against its board.
// It says no (1) when the chip or the page needs longer than before, beyond what chance explains, or when a picture has changed and nobody has looked at it:
//   shots/gate/<seat>.jpg holds each of those, above as it is on main, below the new one, at full size. Look at every one. If all are at least as good, say what changed: LOOKED='runs are smoother, ice shines' ...
// TRY='js': run on the new page before it is measured, to see whether the gate notices (game.sharp(0.57) paints 3.6 % more dots).
// 75: too much else was going on to tell. Try again when the computer is quiet.
import puppeteer from '../chrome.mjs';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { clock, pairedRatios } from './clock.mjs';
import { SEATS, kinds, listen, seat } from './seats.mjs';
import { riding } from './way.mjs';
const { env } = process, [, , port, part = 'ultra', which = part === 'low' ? 'forest,village,carve' : 'forest,village,slope,carve,eyes,night'] = process.argv,
  base = env.BASE ?? 'origin/main',
  CHIP = 1.01, PAGE = 1.03, // so many times as long is still the same: less cannot be told apart in a minute
  SHAKEN = 0.06, // in a calm moment what chance leaves open about the chip is 1 to 4 % wide. Wider, somebody else was drawing: such a "slower" is neither a yes nor a no, and is measured again
  level = part === 'looks' ? 'ultra' : part,
  LOOKS = ['glacier', 'middle', 'toura', 'village', 'night', 'forest', 'valley', 'summitwest', 'carve', 'eyes'], // the last two: himself in a turn, his track and the snow he throws
  OTHER = 0.004, // share of the dots that may differ clearly between two runs of the same code
  SOFT = 0.985; // of the fine contrast: below that the picture has become less sharp
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim(), wait = ms => new Promise(r => setTimeout(r, ms));
if (!env.OLD) {
  try { execFileSync('git', ['diff', '--quiet', base, 'HEAD', '--', 'src', 'public', 'index.html', 'mountains', 'data/manifest.json', 'package.json', 'vite.config.js']); console.log('gate: nothing of the game has changed'); process.exit(0); } catch { /* it has */ }
}
let server;
/** The version it is measured against, on a port of its own. */
async function live() {
  if (env.OLD) return +env.OLD;
  // Never in the system's folder for temporary things: a Mac clears that every night of what was long untouched, and borrowed files are as old as their originals.
  const home = env.XDG_CACHE_HOME || join(homedir(), '.cache'), dir = join(home, 'snow-trip-gate');
  mkdirSync(home, { recursive: true });
  git('worktree', 'prune');
  if (existsSync(join(dir, '.git'))) git('-C', dir, 'checkout', '-q', '--force', '--detach', git('rev-parse', base));
  else rmSync(dir, { recursive: true, force: true }), git('worktree', 'add', '-q', '--detach', dir, base);
  execFileSync('bash', ['tools/setup.sh'], { cwd: dir, stdio: 'ignore' });
  const own = await new Promise(r => { const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => r(port)); }); });
  server = spawn('npx', ['vite', '--port', own, '--strictPort'], { cwd: dir, stdio: 'ignore', detached: true });
  for (let i = 0; i < 90; i++) { if (await fetch(`http://localhost:${own}/`).then(r => r.ok, () => false)) return own; await wait(500); }
  throw Error('the server of the old version did not start');
}
const stop = () => { try { server && process.kill(-server.pid); } catch { /* gone already */ } };
process.on('exit', stop); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(130));
/** On the page: begin(place) sets him down, block(n) rides n pictures on and says how long they took. */
const player = () => {
  const g = game, P = g.play, R = P.rider, C = window.clock, Q = g.renderer.backend.device.queue, raf = () => new Promise(requestAnimationFrame), sent = [];
  let i = 0, free = null;
  C.make(g.renderer.backend.device);
  const one = async into => {
    await raf();
    if (sent.length > 2) await sent.shift(); // more on their way only pile up
    if (free) {
      const t = i / 100, stops = t % 4.4 > 3.4; // three turns, then a hard stop
      Object.assign(R.input, { steer: stops ? 0.4 : Math.sin(t * 2.4), brake: stops ? 1 : 0, tuck: stops ? 0 : 1 });
      if (P.falling || (t % 4.4 < 0.01 && i)) P.start(...free(i));
    }
    i++;
    const t = performance.now();
    g.sim(1 / 100); KINDS.on(1 / 100);
    if (into) C.time(() => g.frame(), into.chip), into.page.push(performance.now() - t); else g.frame();
    sent.push(Q.onSubmittedWorkDone());
  };
  const idle = async () => { while (sent.length) await sent.shift(); await Promise.all([...C.busy]); };
  window.BEGIN = async (name, at, wear) => {
    REST(); // the ride of the seat before, or he would go on down its run instead of sitting here
    g.ui.show('ride');
    P.manual = true;
    P.time = g.resort.time = 100; dice(); // the same snow flies on both sides
    const sport = wear ?? 'board';
    if (P.wear && P.gear !== sport) {
      // He cannot take off a board at speed. A refused change once
      // counted the last run on the board as a run on skis.
      P.start(R.pos.x, R.pos.z, 0, 0);
      P.wear(sport);
      if (P.gear !== sport) throw Error(`wanted ${sport}, still on ${P.gear}`);
    }
    if (P.first !== (name === 'eyes')) P.toggleView();
    const hour = at?.[3] ?? (name === 'night' ? 20.5 : name === 'slope' ? 16.4 : 12.5); g.setHour(hour);
    i = 0; free = null;
    const way = name === 'night' ? 'village' : name;
    if (at || name === 'carve' || name === 'eyes') {
      const q = at ? null : WAY('slope');
      free = n => { if (at) return [at[0], at[1], (at[2] * Math.PI) / 180, 17]; const k = 8 + ((Math.floor(n / 440) * 9) % (q.length - 30)); return [...q[k], Math.atan2(q[k + 2][0] - q[k][0], q[k][1] - q[k + 2][1]), 19]; };
      P.start(...free(0));
    } else {
      const q = WAY(way);
      P.start(...q[0], Math.atan2(q[1][0] - q[0][0], q[0][1] - q[1][1]), 20);
      RIDE(way, 90, 900);
    }
    KINDS.set(hour);
    for (let k = 0; k < 100; k++) { await one(); if (k === 3) g.terrain.light(g.sky, g.renderer, true); }
    await idle();
  };
  /** Himself after three seconds of turns, every time the same three seconds. */
  window.SNAP = async (name, at, wear) => {
    await BEGIN(name, at, wear);
    dice();
    while (i < 330) await one();
    await idle();
    const c = g.renderer.domElement, full = new OffscreenCanvas(c.width, c.height);
    await one(); full.getContext('2d').drawImage(c, 0, 0);
    const u = new Uint8Array(await (await full.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let t = ''; for (let k = 0; k < u.length; k += 8192) t += String.fromCharCode(...u.subarray(k, k + 8192));
    return btoa(t);
  };
  window.BLOCK = async n => {
    const into = { chip: [], page: [] };
    for (let k = 0; k < 5; k++) await one({ chip: [], page: [] }); // the page has just come to the front
    await idle();
    const t = performance.now();
    for (let k = 0; k < n; k++) await one(into);
    await idle();
    const wall = (performance.now() - t) / n;
    C.added(into.chip);
    const mid = v => (v.length > 5 ? [...v].sort((a, b) => a - b)[v.length >> 1] : NaN);
    // Now and then the chip's clock gives nothing back for a whole block: that is no picture drawn in no time.
    const page = [...into.page].sort((a, b) => a - b), few = page.slice(0, -2); // the page's clock only ticks in tenths of a millisecond: a mean is finer than a middle
    return { wall, chip: mid(C.sound(into.chip).map(o => o.own).filter(v => v > 0.2)), page: few.reduce((a, v) => a + v, 0) / few.length, most: page.at(-1) };
  };
};
/** A picture's fine contrast: how much each dot stands out from its neighbours. On the page. */
const fine = async f => {
  const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + f)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext('2d'), w = i.width, h = i.height;
  c.drawImage(i, 0, 0);
  const d = c.getImageData(0, 0, w, h).data, y = k => d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11;
  let s = 0;
  for (let b = 2; b < h - 2; b += 2) for (let a = 2; a < w - 2; a += 2) { const k = (b * w + a) * 4; s += Math.abs(4 * y(k) - y(k - 4) - y(k + 4) - y(k - 4 * w) - y(k + 4 * w)); }
  return s / ((w * h) / 4);
};
/** Dots that differ by more than a grain. On the page. */
const clearly = async (a, b) => {
  const [x, y] = await Promise.all([a, b].map(async f => { const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + f)).blob()), c = new OffscreenCanvas(i.width / 2, i.height / 2).getContext('2d'); c.drawImage(i, 0, 0, i.width / 2, i.height / 2); return c.getImageData(0, 0, i.width / 2, i.height / 2).data; }));
  let n = 0;
  for (let i = 0; i < x.length; i += 4) if (Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2])) > 12) n++;
  return n / (x.length / 4);
};
const both = async (a, b) => {
  const [x, y] = await Promise.all([a, b].map(async f => createImageBitmap(await (await fetch('data:image/png;base64,' + f)).blob()))), c = new OffscreenCanvas(x.width, x.height * 2 + 12), k = c.getContext('2d');
  k.drawImage(x, 0, 0); k.drawImage(y, 0, x.height + 12);
  const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer());
  let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(t);
};
const q = (v, f) => [...v].sort((a, b) => a - b)[Math.min(Math.floor(v.length * f), v.length - 1)], mid = v => q(v, 0.5);
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** How many times as long, and between what chance leaves open nine times out of ten. */
function times(old, now) {
  const r = pairedRatios(old, now);
  if (r.length < 6) return { m: NaN, lo: NaN, hi: NaN };
  const b = Array.from({ length: 400 }, () => mid(r.map(() => r[Math.floor(rnd() * r.length)])));
  return { m: mid(r), lo: q(b, 0.05), hi: q(b, 0.95) };
}
const old = await live(), bad = [], unsure = [], seen = [], ask = [];
const b = await puppeteer.launch({ headless: true, protocolTimeout: 180000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--enable-dawn-features=allow_unsafe_apis', '--disable-dawn-features=timestamp_quantization', '--disable-frame-rate-limit', '--disable-gpu-vsync'], defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 } }); // prettier-ignore
try {
  const V = {};
  await Promise.all([['old', old], ['new', port]].map(async ([n, at]) => {
    const p = (V[n] = await b.newPage());
    p.on('pageerror', e => bad.push(`${n}: ${String(e).slice(0, 200)}`));
    p.on('console', m => /Uncaptured|Device Lost|invalid/i.test(m.text()) && bad.length < 6 && bad.push(`${n}: ${m.text().slice(0, 200)}`));
    await p.evaluateOnNewDocument(listen);
    await p.evaluateOnNewDocument(clock);
  }));
  for (const [n, at] of env.AGAIN === '2' ? [['new', port], ['old', old]] : [['old', old], ['new', port]]) {
    await V[n].bringToFront();
    await V[n].goto(`http://localhost:${at}/?test&level=${level}${level === 'low' ? '' : '&scale=0.56'}&day=clear`);
    await V[n].waitForFunction('window.game?.ready', { timeout: 90000, polling: 100 });
    await V[n].evaluate(riding);
    await V[n].evaluate(() => (game.ui.show('ride'), WAYS(1000)));
    await V[n].evaluate(kinds);
    await V[n].evaluate(player);
  }
  if (env.TRY) await V.new.evaluate(env.TRY);
  const sports = await V.new.evaluate(() => import('/src/crafts/index.js').then(m => Object.keys(m.CRAFTS ?? {}), () => [])), knows = await V.old.evaluate(() => import('/src/crafts/index.js').then(m => Object.keys(m.CRAFTS ?? {}), () => ['board']));
  // When both versions have skis, compare the same turn on skis. Only
  // a sport the old version never had needs a board for comparison.
  const gear = (n, wear) => n === 'new' || knows.includes(wear) ? wear : undefined;
  // How it looks: the same seats, with time, dice and crowd held still.
  mkdirSync('shots/gate', { recursive: true });
  const more = env.MORE?.split(',').filter(Boolean).map(m => { const [n, at] = m.split('='), [x, z, h, hour, wear] = at.split(':'); return [n, [+x, +z, +h, +hour], wear]; }) ?? [];
  for (const [s, at, wear] of part === 'looks' ? [...LOOKS.map(s => [s]), ...more] : []) {
    const f = {}, look = async () => {
      for (const n in V) await V[n].bringToFront(), (f[n] = SEATS[s] ? await V[n].evaluate(seat, [s, SEATS[s]]) : await V[n].evaluate((s, at, wear) => SNAP(s, at, wear), s, at, gear(n, wear)));
      const apart = await V.new.evaluate(clearly, f.old, f.new), [a, c] = [await V.new.evaluate(fine, f.old), await V.new.evaluate(fine, f.new)];
      return { apart, a, c, soft: c / a < SOFT };
    };
    let { apart, a, c, soft } = await look();
    // While somebody else holds the chip one of the two rides can come out otherwise (a change that touches nothing there: 1.5 %, and 0.00 the three times after). What has really changed is there every time.
    if (apart > OTHER || soft) console.log(`looks ${s.padEnd(10)} ${(apart * 100).toFixed(2).padStart(6)} % the first time, once more`), ({ apart, a, c, soft } = await look());
    if (apart > OTHER || soft) seen.push(s), writeFileSync(`shots/gate/${s}.jpg`, Buffer.from(await V.new.evaluate(both, f.old, f.new), 'base64'));
    console.log(`looks ${s.padEnd(10)} ${(apart * 100).toFixed(2).padStart(6)} % of the dots differ, fine contrast ${((c / a) * 100).toFixed(1)} %${soft ? '  LESS SHARP' : apart > OTHER ? '  look at it' : ''}`);
  }
  // How fast it is.
  const places = [...which.split(',').filter(Boolean).map(n => [n]), ...more, ...sports.filter(s => !env.AGAIN && !knows.includes(s)).flatMap(s => [['carve', null, s], ...(level === 'low' ? [] : [['eyes', null, s]])])];
  if (part === 'looks') places.length = 0; else console.log(`${`\n${level}, FPS`.padEnd(22)}    old    new      chip, ms a picture: old, new              page: old, new                  longest on the page`);
  for (const [name, at, wear] of places) {
    const m = { old: [], new: [] };
    for (const n in V) await V[n].bringToFront(), await V[n].evaluate((name, at, wear) => BEGIN(name, at, wear), name, at, gear(n, wear));
    let chip, page;
    for (let r = 0; r < 26; r++) {
      for (const n of r % 2 ? ['new', 'old'] : ['old', 'new']) await V[n].bringToFront(), m[n].push(await V[n].evaluate(() => BLOCK(20)));
      const of = k => times(m.old.map(v => v[k]), m.new.map(v => v[k]));
      (chip = of('chip')), (page = of('page'));
      if (r >= 9 && (chip.hi < CHIP || chip.lo > CHIP) && (page.hi < PAGE || page.lo > PAGE)) break; // it is clear
    }
    const v = (n, k) => mid(m[n].map(o => o[k]).filter(Number.isFinite)), fps = n => 1000 / v(n, 'wall'), pc = t => `${((t.m - 1) * 100).toFixed(1).padStart(5)} % (${((t.lo - 1) * 100).toFixed(1)} to ${((t.hi - 1) * 100).toFixed(1)})`,
      shaken = chip.hi - chip.lo > SHAKEN, slow = [chip.lo > CHIP && !shaken && 'the chip', page.lo > PAGE && 'the page'].filter(Boolean), label = name + (wear ? ` on ${wear}` : '');
    if (slow.join() === 'the page' && !env.AGAIN && (at || !wear)) ask.push([name, at]);
    else if (slow.length) bad.push(`${label}: ${slow.join(' and ')} need${slow.length > 1 ? '' : 's'} longer`);
    else if ((shaken && chip.lo > CHIP) || !(chip.m < CHIP + 0.004) || !(page.m < PAGE + 0.02)) unsure.push(label);
    console.log(`${label.padEnd(20)}${fps('old').toFixed(1).padStart(7)}${fps('new').toFixed(1).padStart(7)}   ${v('old', 'chip').toFixed(2).padStart(6)} ${v('new', 'chip').toFixed(2).padStart(6)} ${pc(chip).padEnd(26)} ${v('old', 'page').toFixed(2).padStart(6)} ${v('new', 'page').toFixed(2).padStart(6)} ${pc(page).padEnd(26)} ${v('old', 'most').toFixed(1)}, ${v('new', 'most').toFixed(1)}${slow.length ? '   SLOWER' : ''}`);
  }
} finally {
  await Promise.race([b.close(), wait(4000)]);
}
// How quick a page runs is also luck of its start: one and the same version against itself came out 4 and 6 % apart, each time "beyond chance", for all pairs of a run share that luck.
// So a no about the page alone is asked twice more, in browsers of their own, once with the new page opened first. Both have to take it back.
for (const [name, at] of bad.length ? [] : ask) {
  console.log(`\n${name}: the page again, twice, in a new browser`);
  const again = ['1', '2'].map(k => spawnSync(process.execPath, [process.argv[1], port, part, at ? '' : name], { stdio: 'inherit', env: { ...env, OLD: String(old), AGAIN: k, MORE: at ? env.MORE.split(',').filter(m => m.startsWith(name + '=')).join() : '' } }).status);
  if (again.some(c => c !== 0 && c !== 75)) bad.push(`${name}: the page needs longer`);
  else if (again.includes(75)) unsure.push(name);
}
if (seen.length) console.log(`\nIt looks different from: ${seen.join(', ')}. shots/gate/<name>.jpg: above as it is on main, below the new one.${env.LOOKED ? ` Looked at: ${env.LOOKED}` : ' Look at every one, then say what changed with LOOKED=\'...\'.'}`);
if (bad.length) console.log(`\nNO: ${bad.join('; ')}. Make it cheaper, not coarser.`);
else if (unsure.length) console.log(`\nCannot tell for ${unsure.join(', ')}: too much else is going on.`);
else if (!seen.length || env.LOOKED) console.log(part === 'looks' ? '\ngate: looks as before' : '\ngate: as fast as before');
process.exit(bad.length || (seen.length && !env.LOOKED) ? 1 : unsure.length ? 75 : 0);
