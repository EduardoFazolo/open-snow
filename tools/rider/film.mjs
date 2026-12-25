// Short clips of the rider in the real game, for judging motion. node tools/rider/film.mjs <port> <out folder> scene[,scene] [view=near|side|front|game] [slow=1]
// Each scene gives <out>/<scene>-<view>.mp4 and a sheet of frames <scene>-<view>.jpg. Needs a running vite.
import puppeteer from 'puppeteer-core';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [, , port, out, list, view = 'near', slowText = '1'] = process.argv, slow = +slowText;
mkdirSync(out, { recursive: true });
// place: x z heading speed; from: seconds before filming; keys(t): what is pressed
const SCENES = {
  carve: { at: [-4231, 331, 350, 12], from: 1.5, long: 5, keys: t => ({ steer: Math.sin((t * 2 * Math.PI) / 3.2) > 0 ? 1 : -1, tuck: 1 }) },
  // Turn after turn on an even slope, keys as a player presses them, at a held speed (m/s): 25, 40 and 60 km/h on a run, 40 in deep snow.
  turns25: { at: [760, -60, 339, 7], from: 1.6, long: 8, hold: 7, keys: t => ({ steer: turns(t, 1.7), tuck: 1 }) },
  turns40: { at: [760, -60, 339, 11], from: 1.6, long: 8, hold: 11, keys: t => ({ steer: turns(t, 1.7), tuck: 1 }) },
  turns60: { at: [760, -60, 339, 16.7], from: 1.6, long: 8, hold: 16.7, keys: t => ({ steer: turns(t, 1.8), tuck: 1 }) },
  turnsdeep: { at: [2080, 120, 357, 11], from: 1.6, long: 8, hold: 11, keys: t => ({ steer: turns(t, 1.8), tuck: 1 }) },
  // The first hard heel turn on the bank of the ride `turns` in tools/feel/rides.mjs, and the way out of it.
  bank: { at: [-4231, 331, 350, 10], from: 2.6, long: 6, hour: 11.2, keys: t => ({ tuck: 1, steer: t < 1 ? 0 : Math.sin(((t - 1) * 2 * Math.PI) / 3.4) }) },
  gentle: { at: [2440, 40, 200, 7], from: 1, long: 5, keys: t => ({ steer: 0.55 * Math.sin((t * 2 * Math.PI) / 3.6) }) },
  stop: { at: [2440, 40, 200, 12], from: 1, long: 3.2, keys: t => ({ tuck: +(t < 1.2), brake: +(t > 1.2) }) },
  jump: { at: [-4231, 331, 350, 14], from: 1.2, long: 4.8, keys: t => ({ tuck: 1, jump: t > 1.3 && t < 1.95 }) },
  spin: { at: [-4231, 331, 350, 17], from: 1.2, long: 4, keys: t => ({ tuck: 1, jump: t > 1.2 && t < 1.85, steer: t > 1.6 && t < 2.8 ? 1 : 0 }) },
  fall: { at: [-4231, 331, 350, 13], from: 1.5, long: 8, keys: t => ({ tuck: 1, steer: t < 1.9 ? Math.sin(t * 2) : 0 }), fall: { t: 1.9, cause: 'edge' } },
  hard: { at: [2440, 40, 200, 19], from: 1, long: 8, keys: () => ({ tuck: 1 }), fall: { t: 1.4, cause: 'landing', vel: [0, -7, 0] } },
  knock: { at: [2440, 40, 200, 11], from: 1, long: 3.2, keys: () => ({}), knock: { t: 1.5, impulse: [120, 0, 0] } },
  save: { at: [2440, 40, 200, 12], from: 1, long: 3.6, keys: t => ({ steer: 0.3 }), stumble: t => (t > 1.4 ? Math.max(0, 1 - (t - 1.4) / 1.3) : 0) },
  tree: { at: [-4700, 900, 270, 9], from: 0.6, long: 7, keys: t => ({ tuck: 1 }) },
  onoff: { at: [2440, 40, 200, 1], from: 1, long: 5, keys: () => ({ brake: 1 }), walk: [1.4, 3.6] },
  straps: { at: [2440, 40, 200, 1], from: 1, long: 7.2, keys: () => ({ brake: 1 }), walk: [1.2, 5], buckle: true },
  lift: { at: [2440, 40, 200, 1], from: 1, long: 4, keys: () => ({}), lift: 1.2 },
  slowfall: { at: [2440, 40, 200, 4], from: 1, long: 7.5, keys: t => ({ steer: -0.4 }), fall: { t: 1.4, cause: 'edge' } },
};
const b = await puppeteer.launch({
  executablePath: CHROME, headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=960,540'],
  defaultViewport: { width: 960, height: 540 },
});
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 500)));
  p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 400)));
  await p.goto(`http://localhost:${port}/?test&scale=1`);
  await p.waitForFunction('window.game?.ready', { timeout: 60000 });
  await p.addStyleTag({ content: '#ui{opacity:0!important}' });
  for (const name of list.split(',')) {
    const s = SCENES[name], dir = `${tmpdir()}/open-snow-film-${process.pid}`;
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    await p.evaluate(async (s, keys, view, shaky, outfit) => {
      const g = game, P = g.play, [x, z, h, v] = s.at;
      g.ui.show('ride');
      P.figure.outfit(outfit);
      P.manual = true;
      g.setHour(s.hour ?? 11.5);
      P.walking && P.toggleWalk();
      if (P.first !== (view === 'first')) P.toggleView();
      P.start(x, z, (h * Math.PI) / 180, v);
      window.turns = (t, half) => ((t % half) < 0.12 ? 0 : (t / half) % 2 < 1 ? 1 : -1);
      window.filmLook = null;
      const K = (0, eval)('(' + keys + ')'), S = shaky && (0, eval)('(' + shaky + ')');
      P.rider.stumble = 0;
      let t = 0, done = false;
      window.tickFilm = async (dt, draw) => {
        Object.assign(P.rider.input, { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0 }, K(t));
        if (s.fall && !done && t >= s.fall.t) {
          done = true;
          const vel = P.rider.vel.clone();
          if (s.fall.vel) vel.add(new g.THREE.Vector3(...s.fall.vel));
          P.rider.onFall ? P.rider.onFall({ cause: s.fall.cause, vel }) : P.figure.fall({ cause: s.fall.cause, vel });
        }
        if (s.knock && t >= s.knock.t && !done) {
          done = true;
          const right = new g.THREE.Vector3(...s.knock.impulse).applyQuaternion(P.figure.root.quaternion);
          P.figure.knock({ part: 'shoulder', impulse: right, point: P.at });
        }
        if (S) Object.assign(P.rider, { stumble: S(t), stumbleSide: 1 });
        if (s.walk && t >= s.walk[0]) (s.walk = s.walk.slice(1), s.walk.length || (s.walk = null), s.buckle ? P.strap() : P.toggleWalk(), (P.walker.input.y = 1));
        if (s.lift && t >= s.lift) {
          s.lift = 0;
          const l = g.resort.data.lifts.find(l => l.ride && l.kind === 'chair_lift');
          P.start(l.pts[0][0] + 3, l.pts[0][2] + 3, 0, 0);
          P.toggleLift();
          window.filmAt = null;
        }
        g.sim(dt);
        if (s.hold && P.rider.grounded) P.rider.vel.multiplyScalar(1 + (s.hold / Math.max(P.rider.vel.length(), 1) - 1) * Math.min(1, 3 * dt));
        t += dt;
        const c = g.cam, F = P.figure, at = F.ragdoll?.active ? F.ragdoll.center : P.at;
        if (P.walking && view !== 'game' && view !== 'first') ((F.mesh.material = F.exterior), (F.seen = true));
        if (view !== 'game' && view !== 'first') {
          const d = (window.filmDir ??= P.rider.vel.clone());
          d.lerp(P.rider.vel.clone().setY(0), F.ragdoll?.active ? 0 : 0.04);
          const f = d.clone().setY(0).normalize(), side = new g.THREE.Vector3(-f.z, 0, f.x);
          const o = view === 'side' ? side.multiplyScalar(3.6).addScaledVector(f, 0.2) : view === 'front' ? f.multiplyScalar(3.6).addScaledVector(side, 1.4) : f.multiplyScalar(-2.9).addScaledVector(side, 1.7);
          const m = (window.filmAt ??= at.clone());
          // During a fall he is looked for at his hips, riding at his feet: the aim moves over in a third of a second.
          const down = +!!F.ragdoll?.active, was = window.filmLook ?? down;
          window.filmLook = was + Math.max(-3 * dt, Math.min(3 * dt, down - was));
          m.lerp(at, window.filmLook === down ? 0.5 : 0.12);
          c.position.copy(m).add(o);
          c.position.y = Math.max(m.y + 1.25, g.ground.height(c.position.x, c.position.z) + 0.6);
          c.fov = 46;
          c.updateProjectionMatrix();
          c.lookAt(m.x, m.y + 0.75 - 0.55 * window.filmLook, m.z);
        }
        if (draw) {
          await new Promise(requestAnimationFrame);
          g.frame();
        }
      };
      window.filmDir = window.filmAt = null;
      const n = Math.round(s.from * 60);
      for (let i = 0; i < n; i++) await window.tickFilm(1 / 60, i > n - 12);
      g.terrain.light(g.sky, g.renderer, true);
    }, { ...s, keys: null, stumble: null }, s.keys.toString(), view, s.stumble?.toString(), process.env.OUTFIT ?? 'own');
    const n = Math.round(((s.long - s.from) * 60) / slow / 2); // 30 pictures a second
    for (let i = 0; i < n; i++) {
      await p.evaluate(async slow => {
        await window.tickFilm(slow / 60, false);
        await window.tickFilm(slow / 60, true);
        await game.renderer.backend.device.queue.onSubmittedWorkDone();
      }, slow);
      writeFileSync(`${dir}/${String(i).padStart(4, '0')}.jpg`, await p.screenshot({ type: 'jpeg', quality: 90 }));
    }
    const file = `${out}/${name}-${view}`;
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', `${dir}/%04d.jpg`, '-pix_fmt', 'yuv420p', '-crf', '20', `${file}.mp4`]);
    const every = Math.max(1, Math.floor(n / 20));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', `${dir}/%04d.jpg`, '-vf', `select=not(mod(n\\,${every})),crop=540:540,scale=400:-1,tile=5x4`, '-frames:v', '1', '-q:v', '3', `${file}.jpg`]);
    rmSync(dir, { recursive: true, force: true });
    console.log(file, n, 'frames');
  }
} finally {
  await b.close();
}
