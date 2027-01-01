// Flying with real keys in the real game, once through: the wheel, a run over an edge, close over the snow, a dive and out of it, a roll aside, the canopy, on his feet, back on the board and away; then into the snow and one key back.
//   bash tools/turn.sh node tools/feel/wings.mjs <port> [x:z:heading of an edge, from edges.mjs] [prefix for pictures] ['&query']      PART=1 (the flight, down on his feet, the board) or PART=2 (the falls, the one key back, off the board in the air)
// Every time is the game's own: on a chip that others use too a second there may take two.
// Somebody who can fly holds the keys near the snow (pilot.mjs). About a minute.
//   '&mountain=zermatt' as the query: on another mountain (its edges: edges.mjs mountains/zermatt/maps); then nothing of the first one may be asked for.
import { readFileSync } from 'node:fs';
import puppeteer from '../chrome.mjs';
const [, , port = 5317, edge = '3983:710:180', shots = '', query = ''] = process.argv, [ex, ez, deg] = edge.split(':').map(Number), a = (deg * Math.PI) / 180;
const part = +(process.env.PART ?? 0);
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=960,540'], defaultViewport: { width: 960, height: 540, deviceScaleFactor: shots ? 2 : 1 } });
const p = await b.newPage(), k = p.keyboard, rest = ms => new Promise(r => setTimeout(r, ms));
const clock = () => p.evaluate(() => (globalThis.newSnow?.time ?? 0) * 1000), wait = async ms => { const to = (await clock()) + ms, most = Date.now() + 6 * ms + 500; while (Date.now() < most && (await clock()) < to) await rest(15); };
let bad = 0, pics = 0;
const check = (n, ok, more = '') => (ok || bad++, console.log(ok ? 'ok  ' : 'BAD ', n, typeof more === 'string' ? more : JSON.stringify(more)));
const pic = async n => shots && (await p.screenshot({ path: `${shots}_${String(++pics).padStart(2, '0')}_${n}.jpg`, type: 'jpeg', quality: 90 }));
p.on('pageerror', e => check('no error', false, String(e).slice(0, 300)));
p.on('console', m => m.type() === 'error' && check('no error', false, m.text().slice(0, 300)));
const json = f => JSON.parse(readFileSync(new URL(`../../mountains/${f}`, import.meta.url))), first = json('index.json')[0], foreign = new Set(), other = /[&?]mountain=([\w-]+)/.exec(query)?.[1],
  theirs = [`/mountains/${first}/`, json(`${first}/mountain.json`).maps?.at].filter(Boolean);
if (other && other !== first) p.on('request', r => theirs.some(t => new URL(r.url()).pathname.startsWith(t)) && foreign.add(new URL(r.url()).pathname));
await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; }); // a file saved meanwhile must not load the page again
const now = () => p.evaluate(() => {
  const P = game.play, w = P.wing, f = w.flight, v = P.flying ? f.vel : P.rider.vel;
  return { gear: P.gear, flying: P.flying, falling: P.falling, walking: P.walking, off: P.gear === 'board' && !P.rider.grounded ? (performance.now() - (window.off0 ??= performance.now())) / 1000 : ((window.off0 = null), 0), stage: w.stage, v: +v.length().toFixed(1), up: +v.y.toFixed(1), air: +f.air.toFixed(1), heading: +f.heading.toFixed(2), x: +P.at.x.toFixed(1), z: +P.at.z.toFixed(1), wheel: game.ui.wheel.on, slow: +P.ponders.toFixed(2), metres: Math.round(w.metres) };
});
const until = async (what, most = 8000) => { const t = await clock(), last = Date.now() + 5 * most; while (Date.now() < last && (await clock()) - t < most) { const s = await now(); if (what(s)) return s; await rest(20); } return null; };
/** Holds the key of the wheel, points, lets go. */
async function wheel(gear, point) {
  await k.down('x');
  const open = await until(s => s.wheel, 1500);
  await wait(250);
  const slow = (await now()).slow;
  for (const c of point) await k.down(c);
  await wait(120);
  await pic(`wheel_${gear}`);
  await k.up('x');
  const t = Date.now(), s = await until(s => s.gear === gear, 1000);
  for (const c of point) await k.up(c);
  check(`the wheel, held, pointed at and let go: ${gear}`, open && s && slow > 0.5, { ms: Date.now() - t, slow });
}
const HOLDS = { KeyW: 0, KeyS: 0, KeyA: 0, KeyD: 0 };
const hold = async want => { for (const c in HOLDS) if (!!want[c] !== !!HOLDS[c]) { HOLDS[c] = want[c]; await (want[c] ? k.down(c) : k.up(c)); } };
/** Somebody who can fly, for so many seconds. */
async function pilots(ms, low) {
  await p.evaluate(async low => { const { Pilot } = await import('/tools/feel/pilot.mjs'); window.pilot = new Pilot(game.ground, { low, solid: game.play.wing.solid }); }, low);
  const t = await clock(); let near = 99, most = 0, far = 0;
  while ((await clock()) - t < ms) {
    const s = await p.evaluate(() => { const P = game.play, f = P.wing.flight; if (!P.flying || P.wing.stage !== 'fly') return { off: !P.flying }; const h = window.pilot.hold(f, 0.12); return { pitch: h.pitch, bank: h.bank, air: f.air, v: f.speed, metres: P.wing.metres }; });
    if (s.off) break;
    await hold({ KeyW: s.pitch > 0, KeyS: s.pitch < 0, KeyA: s.bank < 0, KeyD: s.bank > 0 });
    if (s.air) (near = Math.min(near, s.air)), (most = Math.max(most, s.v)), (far = Math.max(far, s.metres));
    await rest(25);
  }
  await hold({});
  return { near: +near.toFixed(1), kmh: Math.round(most * 3.6), metres: Math.round(far) };
}
const run = async () => { await k.down('ShiftLeft'); await k.down('w'); const s = await until(s => s.flying, 9000); await k.up('w'); await k.up('ShiftLeft'); return s; };
await p.goto(`http://localhost:${port}/?at=${(ex - 9 * Math.sin(a)).toFixed(1)},${(ez + 9 * Math.cos(a)).toFixed(1)},${deg},walk&hour=14&scale=${shots ? 1 : 0.6}${query}`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
await p.evaluate(() => { const e = game.play.wing.events, push = e.push; e.push = (...a) => (a.forEach(x => x.type === 'crash' && (window.crash = { cause: x.cause, into: +x.into.toFixed(1), kmh: Math.round(3.6 * x.speed) })), push.apply(e, a)); }); // what he hit
await p.click('#go');
await p.waitForFunction('!game.ui.sight.on');
await rest(400);
let s;
if (part !== 2) {
await wheel('suit', ['a', 's']);
await wait(500);
await pic('suit');
s = await run();
check('running over the edge he flies', !!s, s ?? (await now()));
s = await until(s => s.stage === 'fly', 3000);
check('and lies down on the air', !!s, s ?? (await now()));
await pic('flies');
const skim = await pilots(9000, 3);
s = await now();
check('close over the snow he stays in the air', s.flying && skim.near < 9, { ...skim, ...s });
await pic('close');
await pilots(3500, 45);
await until(s => s.up < -8 && s.v > 34, 4500); // free hands, until he glides evenly: a dive that begins slow or on the way up shows nothing
const h0 = await now();
await k.down('w');
await wait(1300);
const dive = await now();
await k.up('w');
await k.down('s');
await wait(1500);
const out = await now();
await k.up('s');
check('a dive gives speed, pulling up gives height back', dive.v > h0.v + 2 && out.up > dive.up + 8, [h0, dive, out].map(s => [s.v, s.up, s.air]));
await pilots(2500, 45); // on a flat glacier the dive has cost most of the air under him
const h1 = await now();
await k.down('d');
await wait(900);
const h2 = await now();
await k.up('d');
await k.press('ArrowLeft', { delay: 60 });
const rolls = await p.evaluate(async () => { for (let i = 0; i < 20; i++) { if (game.play.wing.flight.dodging) return game.play.wing.flight.dodging; await new Promise(requestAnimationFrame); } return 0; });
check('he turns right and rolls aside to the left', Math.sin(h2.heading - h1.heading) > 0.1 && rolls === -1, { turned: +(h2.heading - h1.heading).toFixed(2), rolls });
await wait(900);
await k.press('Space', { delay: 60 });
s = await until(s => s.stage === 'chute' || !s.flying, 1500);
await wait(1500);
await pic('canopy');
const hangs = await now();
check('the canopy opens and carries him', s?.stage === 'chute' && (hangs.walking || (hangs.v < 17 && hangs.up > -11)), hangs);
// Down to the snow as one does it on a hill: toward a place one can stand on, steeply, and near the snow only as fast as legs can take.
await p.evaluate(async () => { const { Pilot } = await import('/tools/feel/pilot.mjs'); window.pilot = new Pilot(game.ground); });
for (let t0 = await clock(), t = t0, air = null, sinks = 0, did = false, asks = 0, to = null; t - t0 < 70000; await rest(25)) {
  s = await now();
  if (!s.flying) break;
  const t1 = await clock();
  if (t1 > t && air !== null) sinks += ((1000 * (air - s.air)) / (t1 - t) - sinks) * 0.4;
  (air = s.air), (t = t1);
  if (s.air <= 9) to = { bank: 0, steep: true };
  else if (t1 > asks) (asks = t1 + 250), (to = await p.evaluate(() => window.pilot.land(game.play.wing.flight)));
  await hold({ KeyW: s.air > 7 ? to.steep : sinks < 1.2, KeyS: s.air < 7 && sinks > 2.8, KeyA: to.bank < 0, KeyD: to.bank > 0 });
  if (s.air < 5 && !did) (did = true), await pic('flare');
}
await hold({});
s = await now();
check('and he comes down on his feet', s?.walking && !s.falling, { ...s, crash: await p.evaluate(() => window.crash) });
await wait(300);
await pic('stands');
await wait(1200);
await wheel('board', ['d', 's']);
await wait(500);
await k.down('w');
await wait(3500);
await k.up('w');
s = await now();
check('the board is under him and runs', s.gear === 'board' && s.v > 1.5, s);
await pic('board');
await k.down('ArrowDown');
await until(s => s.v < 1, 6000);
await wheel('suit', ['a', 's']); // on a hill he stands only as long as he brakes
await k.up('ArrowDown');
await k.press('Tab', { delay: 60 });
await wait(300);
s = await now();
check('one key takes him back to the edge', Math.hypot(s.x - ex, s.z - ez) < 25 && s.walking, s);
}
if (part !== 1) {
if (part === 2) await wheel('suit', ['a', 's']);
s = await run();
await k.down('w');
s = await until(s => s.falling, 25000);
await k.up('w');
check('straight down into the snow he falls', !!s, s ?? (await now()));
await wait(700);
await pic('fell');
await k.press('Tab', { delay: 60 });
await wait(300);
s = await now();
check('and one key takes him back up', s.walking && !s.falling && Math.hypot(s.x - ex, s.z - ez) < 25, s);
// On the board over the same edge, and into the suit while he is in the air.
await wheel('board', ['d', 's']);
await p.evaluate(([x, z, a]) => game.play.start(x, z, a, 13), [ex - 2 * Math.sin(a), ez + 2 * Math.cos(a), a]);
await until(s => s.off > 0.25, 6000);
await wheel('suit', ['a', 's']);
s = await until(s => s.flying && s.stage === 'fly', 2500);
check('off the board in the air he flies', !!s, s ?? (await now()));
await wait(500);
await pic('off_the_board');
await pilots(3000, 12);
s = await now();
check('and goes on flying', s.flying && s.v > 18, s);
}
if (other) check(`on ${other} nothing of ${first} is asked for`, !foreign.size && (await p.evaluate(() => new URLSearchParams(location.search).get('mountain'))) === other, [...foreign].slice(0, 9));
await b.close();
console.log(bad ? `${bad} of them BAD` : 'all good');
process.exit(bad ? 1 : 0);
