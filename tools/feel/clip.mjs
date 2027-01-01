// Rides a written-down ride in the real game and films it, with the sound the game makes to it.
//   bash tools/turn.sh node tools/feel/clip.mjs <port> <ride> <out.mp4> [mute]
// The same ride on two versions of the game gives a fair before and after.
// PAGE=shots/old/index.html films another page of the server, such as the version before.
// For showing: SIZE=2160x3840 (the film's own points; the game draws at the screen's two points a pixel, nothing left out), FPS=60, LONG=9 (seconds), HOUR=13.5, CRF=15, QUERY='&day=clear'.
// WALK=x:z,x:z,... instead of a ride: he walks from place to place there, any street of any village, seen from behind (FIRST=1: through his own eyes; PITCH=-6: how far he looks down).
// FLY=x:z:heading instead of a ride: he stands there in the suit (tools/feel/edges.mjs knows places), and PLAN presses real keys: 'KeyW+ShiftLeft@0.5-3,KeyD@6-8,ArrowLeft@9,Space@14'. Under the canopy he brakes by himself before the snow (or holds KeyW: down as fast as it goes).
//   PILOT=3@4-40: from second 4 to 40 somebody who can fly holds the keys and follows the snow 3 m over it (pilot.mjs; `edges.mjs data/baked 260 24 3` finds lines for it).
//   STILLS=2.5,4,6.2: no film, only pictures of these moments, <out>_2.5.jpg, and one sheet of all of them.
// WEAR=skis: the same ride on something else than the board (src/crafts/).
// STATES=ride.json also writes down what the game told the sound engine; hear.mjs makes sound of that without drawing anything.
import puppeteer from '../chrome.mjs';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RIDES } from './rides.mjs';
const [, , port = 5317, name = 'turns', out = `shots/${name}.mp4`, mute] = process.argv,
  [wide, high] = (process.env.SIZE ?? '1920x1080').split('x').map(Number),
  full = !!process.env.SIZE, // a film to show, not to compare
  walk = process.env.WALK?.split(',').map(p => p.split(':').map(Number)),
  fly = process.env.FLY?.split(':').map(Number),
  plan = (process.env.PLAN ?? '').split(',').filter(Boolean).flatMap(p => { const [keys, when] = p.split('@'), [a, b] = when.split('-').map(Number); return keys.split('+').map(k => [k, a, b ?? a + 0.08]); }),
  pilot = process.env.PILOT?.split(/[@-]/).map(Number),
  stills = process.env.STILLS?.split(',').map(Number),
  ride = { ...(fly ? { s: stills ? Math.max(...stills) + 0.05 : 30, hour: 14, fly, plan, stills, pilot } : {}), ...(walk ? { s: 7, hour: 17.6, walk, pitch: +(process.env.PITCH ?? -5) } : fly ? {} : RIDES[name]), ...(process.env.FPS && { fps: +process.env.FPS }), ...(process.env.LONG && { s: +process.env.LONG }), ...(process.env.HOUR && { hour: +process.env.HOUR }), ...(process.env.FIRST && { first: true }), ...(stills && { stills, s: Math.max(...stills) + 0.05 }), ...(process.env.WEAR && { wear: process.env.WEAR }) },
  dir = mkdtempSync(join(tmpdir(), 'open-snow-clip-'));
const plain = {
  ...ride,
  keys: (ride.keys ?? []).map(([a, b, k]) => [
    a,
    b,
    { ...k, steer: undefined },
    typeof k.steer === 'function' ? Array.from({ length: Math.ceil(ride.s * 60) + 1 }, (_, i) => k.steer(i / 60 - a)) : k.steer,
  ]),
};
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  protocolTimeout: 600000,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1280,720'],
  defaultViewport: { width: full ? wide / 2 : 1280, height: full ? high / 2 : 720, deviceScaleFactor: 2 }, // as sharp as on a real screen: at half of that thrown snow is only fog
});
let bad = 0;
try {
  const p = await b.newPage();
  p.on('pageerror', e => (bad++, console.log('ERR', String(e).slice(0, 300))));
  let n = 0;
  await p.exposeFunction('keep', (d, at) => (writeFileSync(join(dir, `${String(n++).padStart(5, '0')}.jpg`), Buffer.from(d, 'base64')), at !== undefined && writeFileSync(out.replace(/\.\w+$/, '') + `_${at}.jpg`, Buffer.from(d, 'base64'))));
  await p.evaluateOnNewDocument(() => {
    // a file saved meanwhile must not reload the page in the middle of a recording
    window.WebSocket = class {
      addEventListener() {}
      close() {}
      send() {}
    };
  });
  await p.goto(`http://localhost:${port}/${process.env.PAGE ?? ''}?test&scale=${full ? 1 : 0.85}&hour=${ride.hour}${process.env.QUERY ?? ''}${ride.day ? `&day=${ride.day}` : ''}`);
  await p.waitForFunction('window.game?.ready', { timeout: 60000 });
  const log = await p.evaluate(async (R, wide, high, fine) => {
    const g = game,
      P = g.play,
      r = P.rider,
      c = new OffscreenCanvas(wide, high),
      k = c.getContext('2d');
    k.imageSmoothingQuality = 'high';
    g.ui.show('ride');
    if (R.wear) P.wear(R.wear);
    if (R.first && !R.walk) P.toggleView();
    document.getElementById('tip').style.display = 'none';
    P.manual = true;
    const heard = [],
      A = g.sound.audio,
      log = [];
    A.update = (dt, s) =>
      heard.push(JSON.stringify({ ...s, dt, slopes: s.slopes, fwd: { ...s.fwd }, up: { ...s.up }, board: { ...s.board } }));
    window.heard = heard;
    let way = null;
    if (R.follow) {
      const len = q => q.reduce((n, e, i) => (i ? n + Math.hypot(e[0] - q[i - 1][0], e[1] - q[i - 1][1]) : 0), 0);
      way = g.resort.data.pistes
        .filter(e => e.name === R.follow && e.kind === 'downhill')
        .sort((a, b) => len(b.pts) - len(a.pts))[0]
        .pts.slice();
      for (let d = 0; d < R.skip && way.length > 9; way.shift()) d += Math.hypot(way[1][0] - way[0][0], way[1][1] - way[0][1]);
      R.at = [...way[0], (Math.atan2(way[2][0] - way[0][0], -(way[2][1] - way[0][1])) * 180) / Math.PI, 3];
    }
    const course = i => Math.atan2(R.walk[i][0] - R.walk[i - 1][0], R.walk[i - 1][1] - R.walk[i][1]);
    if (R.walk) R.at = [...R.walk[0], (course(1) * 180) / Math.PI, 0];
    if (R.fly) { // nine metres before the edge
      const a = (R.fly[2] * Math.PI) / 180;
      R.at = [R.fly[0] - 9 * Math.sin(a), R.fly[1] + 9 * Math.cos(a), R.fly[2], 0];
    }
    const [x, z, a, v] = R.at,
      nn = g.ground.normal(x, z, r.vel.clone()),
      down = Math.atan2(nn.x, -nn.z);
    P.start(x, z, a === null ? down : (a * Math.PI) / 180, v);
    g.setHour(R.hour);
    let next = 1;
    const settle = async n => {
      for (let i = 0; i < n; i++) { // the picture settles before the film begins
        g.sim(1 / 60);
        await new Promise(requestAnimationFrame);
        g.frame();
      }
    };
    if (R.fly) {
      P.manual = false;
      P.wear('suit');
      P.walker.place(x, z, (a * Math.PI) / 180);
      P.walker.pitch = -0.1;
      P.update(0);
      g.terrain.light(g.sky, g.renderer, true);
      await settle(50);
      heard.length = 0;
    }
    const lies = new Set(), press = (code, on) => {
      if (on === lies.has(code)) return;
      on ? lies.add(code) : lies.delete(code);
      dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true }));
    };
    if (R.walk) {
      P.toggleWalk();
      P.walker.place(x, z, course(1));
      P.walker.pitch = (R.pitch * Math.PI) / 180;
      if (P.behind === !!R.first) P.toggleView();
      g.terrain.light(g.sky, g.renderer, true);
      await settle(40);
      heard.length = 0;
    }
    for (const [ev, w] of [
      ['onLand', e => `land ${e.impact.toFixed(1)} m/s ${e.g?.toFixed(1) ?? ''} g`],
      ['onCrash', (v, why) => `FALL ${why ?? ''}`],
    ]) {
      const old = r[ev];
      r[ev] = (...q) => {
        old?.(...q);
        log.push([T, w(...q)]);
      };
    }
    const pilot = R.pilot && new (await import('/tools/feel/pilot.mjs')).Pilot(g.ground, { low: R.pilot[0], solid: P.wing.solid });
    let T = 0;
    const shown = new Set(), w1 = () => `${(P.rider.vel.length() * 3.6).toFixed()} km/h, ${P.wing.flight.air.toFixed()} m over the snow`;
    for (let i = 0; i < R.s * 60; i++) {
      T = i / 60;
      Object.assign(r.input, { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '' });
      for (const [f, t, inp, st] of R.keys)
        if (T >= f && T < t) {
          for (const q in inp) if (inp[q] !== undefined) r.input[q] = q === 'jump' ? !!inp[q] : inp[q];
          if (st !== undefined && st !== null) r.input.steer = Array.isArray(st) ? st[i] : st;
        }
      if (way) {
        // a relaxed rider: aims a little down the run, swings about it, checks his speed by himself
        while (way.length > 2 && Math.hypot(way[0][0] - r.pos.x, way[0][1] - r.pos.z) < 24) way.shift();
        const mood = 0.6 + 0.4 * Math.sin(T * 0.11 + 1),
          e =
            Math.atan2(way[0][0] - r.pos.x, -(way[0][1] - r.pos.z)) +
            0.62 * mood * Math.sin((T * 6.283) / R.turns + 0.6 * Math.sin(T * 0.23)) -
            r.heading;
        r.input.steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(e), Math.cos(e)) * 1.5));
        r.input.tuck = r.vel.length() < 2 || Math.sin(T * 0.19 + 2) > 1 - 2 * R.push ? 1 : 0;
      }
      if (R.walk) {
        const w = P.walker, to = R.walk[next];
        if (Math.hypot(to[0] - w.pos.x, to[1] - w.pos.z) < 1.5 && next < R.walk.length - 1) next++;
        const e = Math.atan2(R.walk[next][0] - w.pos.x, w.pos.z - R.walk[next][1]) - w.yaw;
        w.yaw += Math.atan2(Math.sin(e), Math.cos(e)) * 0.03;
        w.input.x = 0, w.input.y = 1;
      }
      if (R.fly) {
        const own = pilot && T >= R.pilot[1] && T < R.pilot[2];
        if (!own) for (const k of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) if (lies.has(k) && !R.plan.some(q => q[0] === k)) press(k, false); // what the pilot held as he let go
        for (const [k] of R.plan) if (!own) press(k, R.plan.some(q => q[0] === k && T >= q[1] && T < q[2]));
        const w = P.wing;
        if (own) {
          const { pitch, bank } = w.stage === 'fly' && P.flying ? pilot.hold(w.flight, 1 / 60) : { pitch: 0, bank: 0 };
          for (const [k, on] of [['KeyW', pitch > 0], ['KeyS', pitch < 0], ['KeyA', bank < 0], ['KeyD', bank > 0]]) press(k, on);
        }
        if (w.stage === 'chute' && P.flying) press('KeyS', w.flight.air < 5 && !lies.has('KeyW')); // with that key held the game catches him by itself
        else if (!pilot && !R.plan.some(q => q[0] === 'KeyS')) press('KeyS', false);
      }
      g.sim(1 / 60);
      if (R.fly) for (const e of P.aired) if (e.type !== 'graze' && e.type !== 'bough') log.push([T, `land ${e.type} ${e.gear ?? e.cause ?? ''} ${(e.speed ?? 0).toFixed(1)} m/s, ${w1()}`]);
      if (i % (60 / (R.fps ?? 30))) continue;
      if (R.stills && !R.stills.some(s => T > s - 0.7 && T <= s + 0.02)) { if (i % 6) continue; } // between two of them a few pictures are enough for what travels with him
      await new Promise(requestAnimationFrame);
      g.frame();
      const still = R.stills?.find(s => Math.abs(T - s) < 0.0168 && !(shown.has(s)));
      if (R.stills && still === undefined) continue;
      shown.add(still);
      k.drawImage(g.renderer.domElement, 0, 0, wide, high);
      const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: fine })).arrayBuffer());
      let t = '';
      for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768));
      await keep(btoa(t), still);
      if (i % (R.follow ? 600 : 30) === 0)
        log.push([
          T,
          `${(r.vel.length() * 3.6).toFixed()} km/h, ${(r.g ?? r.load).toFixed(1)} g, legs ${((1 - (r.strain ?? 0)) * 100).toFixed()} %`,
        ]);
    }
    return log;
  }, plain, wide, high, full ? 0.97 : 0.9);
  if (process.env.LOG) for (const [t, w] of log) console.log(t.toFixed(1).padStart(5), w);
  else for (const [t, w] of log) if (/land|FALL/.test(w)) console.log(t.toFixed(1).padStart(5), w);
  if (process.env.STATES) writeFileSync(process.env.STATES, '[' + (await p.evaluate(() => heard.join(','))) + ']'); // for hear.mjs
  if (!mute && !stills) {
    const pcm = await p.evaluate(async () => {
      const { GameAudio } = await import('/src/sound/engine.js'),
        S = heard.map(s => JSON.parse(s)),
        rate = 48000,
        lead = 2,
        total = S.reduce((a, s) => a + s.dt, 0),
        real = new OfflineAudioContext(2, Math.ceil(rate * (total + lead)), rate);
      let now = 0;
      const ctx = new Proxy(real, {
          get(o, k) {
            if (k === 'currentTime') return now;
            if (k === 'resume') return async () => {};
            const v = o[k];
            return typeof v === 'function' ? v.bind(o) : v;
          },
        }),
        a = new GameAudio({ context: ctx });
      let seed = 4242;
      Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      a.setVolume('music', 0);
      await a.start();
      await a.bank.load(Object.keys(a.bank.takes));
      const settle = async () => {
        for (const e of [...Object.values(a.bank.textures), ...Object.values(a.bank.takes)]) if (e.loading) await e.loading;
      };
      for (let i = 0; i < lead * 60; i++) {
        now = i / 60;
        a.update(1 / 60, { ...S[0], events: [] });
        await settle();
      }
      for (const [i, s] of S.entries()) {
        a.update(s.dt, s);
        now += s.dt;
        if (i % 4 === 0) await settle();
      }
      const o = await real.startRendering(),
        l = o.getChannelData(0),
        r = o.getChannelData(1),
        x = new Int16Array((l.length - lead * rate) * 2);
      for (let i = 0, j = lead * rate; j < l.length; i++, j++) {
        x[i * 2] = Math.max(-1, Math.min(1, l[j])) * 32767;
        x[i * 2 + 1] = Math.max(-1, Math.min(1, r[j])) * 32767;
      }
      const u = new Uint8Array(x.buffer);
      let t = '';
      for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768));
      return btoa(t);
    });
    writeFileSync(join(dir, 's.pcm'), Buffer.from(pcm, 'base64'));
  }
} finally {
  await b.close();
}
if (stills) execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '1', '-i', join(dir, '%05d.jpg'), '-vf', `scale=960:-1,tile=${Math.min(stills.length, 3)}x${Math.ceil(stills.length / 3)}:padding=6`, '-frames:v', '1', '-q:v', '3', out.replace(/\.\w+$/, '') + '.jpg']);
else execFileSync('ffmpeg', [
  '-v',
  'error',
  '-y',
  '-framerate',
  String(ride.fps ?? 30),
  '-i',
  join(dir, '%05d.jpg'),
  ...(mute ? [] : ['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', join(dir, 's.pcm')]),
  '-c:v',
  'libx264',
  '-crf',
  process.env.CRF ?? '19',
  '-pix_fmt',
  'yuv420p',
  ...(mute ? [] : ['-c:a', 'aac', '-b:a', '256k']),
  '-shortest',
  out,
]);
rmSync(dir, { recursive: true });
console.log(out, bad ? `${bad} errors` : '');
process.exit(bad ? 1 : 0);
