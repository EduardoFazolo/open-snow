// Sharp stills of the clothes from close by: node tools/rider/close.mjs <port> <out.jpg> scene:second[:view[:hour]][,...]   view = near|side|front|back|low|game|first|chest|rear|knees. WEAR=skis for the same scenes on skis. DPR=2 STILLS=<folder> saves the individual pictures. QUERY='&day=clear'. Needs a running vite. OUTFIT=<name of the wardrobe> NEAR=<metres> AIM=<bone to look at, 11 a glove> UP=<metres along it; the knee: AIM=6 UP=0.42> BARE=1 keeps the snow off him. PITCH=-0.8 YAW=0.5 turns his head in the view first.
import puppeteer from '../chrome.mjs';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [, , port, out, list] = process.argv, D = +(process.env.NEAR ?? 1.9);
const wanted = [], dir = `${tmpdir()}/open-snow-close-${process.pid}`;
let k = 0;
// A different eye needs the ride from the start, even for two pictures at the same second.
for (const w of list.split(',')) {
  const [scene, t, view = 'near', hour] = w.split(':'), last = wanted.at(-1);
  if (last?.scene !== scene || last.view !== view || last.shots.at(-1)[0] >= +t) wanted.push({ scene, view, shots: [] });
  wanted.at(-1).shots.push([+t, view, hour && +hour]);
}
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
if (process.env.STILLS) mkdirSync(process.env.STILLS, { recursive: true });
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
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=640,640'],
  defaultViewport: { width: 480, height: 480, deviceScaleFactor: +(process.env.DPR ?? 2) },
});
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 500)));
  p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 400)));
  await p.goto(`http://localhost:${port}/?test&scale=1${process.env.QUERY ?? ''}`);
  await p.waitForFunction('window.game?.ready', { timeout: 60000 });
  if (process.env.FINE) await p.evaluate(d => { game.play.figure.fine = d; }, +process.env.FINE); // FINE=0.1: the lighter model from close by
  await p.addStyleTag({ content: '#ui,#load{opacity:0!important;transition:none!important}' });
  for (const { scene: name, shots, view } of wanted) {
    const s = SCENES[name];
    await p.evaluate(() => { window.filmTime = undefined; });
    await p.evaluate(async (s, keys, view, shaky, outfit, D, aim, bare, head, craft) => {
      const g = game, P = g.play, [x, z, h, v] = s.at;
      g.ui.show('ride');
      P.figure.outfit(outfit);
      if (bare) (P.figure.dress.snow.start(0), (P.figure.dress.snow.update = () => {}));
      P.manual = true;
      g.setHour(s.hour ?? 11.5);
      g.terrain.light(g.sky, g.renderer, true);
      P.walking && P.toggleWalk();
      if (P.first !== (view === 'first' || view === 'knees')) P.toggleView();
      if (craft && P.rider.craft.name !== craft) {
        P.start(x, z, (h * Math.PI) / 180, 0);
        P.wear(craft);
      }
      P.start(x, z, (h * Math.PI) / 180, v);
      window.turns = (t, half) => ((t % half) < 0.12 ? 0 : (t / half) % 2 < 1 ? 1 : -1);
      const K = (0, eval)('(' + keys + ')'), S = shaky && (0, eval)('(' + shaky + ')');
      P.rider.stumble = 0;
      let t = 0, done = false;
      window.tickFilm = async (dt, draw, view) => {
        if (P.first !== (view === 'first' || view === 'knees')) P.toggleView();
        if (head) ((P.pitch = head[0]), (P.yaw = head[1]), (P.idle = 0));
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
        if (view === 'knees') {
          // Inspect all cloth from the real eye. Looking down the run can otherwise hide the trousers.
          F.mesh.material = F.exterior;
          F.eye(c.position);
          const forward = new g.THREE.Vector3(1, 0, 0).applyQuaternion(F.world[14].q).setY(0).normalize();
          const knee = i => new g.THREE.Vector3(0, 0.42, 0).applyQuaternion(F.world[i].q).add(F.world[i].p);
          const target = knee(3).lerp(knee(5), 0.5).addScaledVector(forward, 0.1);
          c.up.copy(forward);
          c.lookAt(target);
          c.up.set(0, 1, 0);
        }
        if (P.walking && view !== 'game' && view !== 'first' && view !== 'knees') ((F.mesh.material = F.exterior), (F.seen = true));
        if (view !== 'game' && view !== 'first' && view !== 'knees') {
          const d = (window.filmDir ??= P.rider.vel.clone());
          d.lerp(P.rider.vel.clone().setY(0), F.ragdoll?.active ? 0 : 0.04);
          const f = d.clone().setY(0).normalize(), side = new g.THREE.Vector3(-f.z, 0, f.x);
          const o = view === 'side' ? side.multiplyScalar(D).addScaledVector(f, 0.1) : view === 'front' ? f.multiplyScalar(D).addScaledVector(side, D * 0.4) : view === 'back' ? side.multiplyScalar(-D).addScaledVector(f, -0.3 * D) : view === 'low' ? f.multiplyScalar(0.5 * D).addScaledVector(side, -0.86 * D) : f.multiplyScalar(-0.86 * D).addScaledVector(side, 0.5 * D);
          if (view === 'chest' || view === 'rear') {
            o.set(1, 0, 0).applyQuaternion(F.world[14].q).setY(0).normalize().multiplyScalar(view === 'chest' ? D : -D);
          }
          const m = (window.filmAt ??= at.clone());
          // During a fall he is looked for at his hips, riding at his feet: the aim moves over in a third of a second.
          const down = +!!F.ragdoll?.active, was = window.filmLook ?? down;
          window.filmLook = was + Math.max(-3 * dt, Math.min(3 * dt, down - was));
          m.lerp(at, 0.6);
          c.position.copy(m).add(o);
          c.position.y = Math.max(m.y + (view === 'low' ? 0.35 : 1.0), g.ground.height(c.position.x, c.position.z) + 0.6);
          c.fov = 46;
          c.updateProjectionMatrix();
          c.lookAt(m.x, m.y + 0.75 - 0.55 * window.filmLook, m.z);
          if (aim) { const [bone, up] = aim, h = F.world[bone].p.clone(); up ? h.add(new g.THREE.Vector3(0, up, 0).applyQuaternion(F.world[bone].q)) : (h.y -= 0.12); c.position.copy(h).add(o); c.position.y = Math.max(c.position.y, g.ground.height(c.position.x, c.position.z) + 0.35); c.lookAt(h); }
        }
        if (draw) {
          await new Promise(requestAnimationFrame);
          g.frame();
          await g.renderer.backend.device.queue.onSubmittedWorkDone();
        }
      };
      window.filmLook = undefined;
      window.filmDir = window.filmAt = null;
      const n = Math.round(s.from * 60);
      for (let i = 0; i < n; i++) await window.tickFilm(1 / 60, i > n - 3, view);
      g.terrain.light(g.sky, g.renderer, true);
    }, { ...s, keys: null, stumble: null }, s.keys.toString(), view, s.stumble?.toString(), process.env.OUTFIT ?? 'own', D, process.env.AIM ? [+process.env.AIM, +(process.env.UP ?? 0)] : null, !!process.env.BARE, process.env.PITCH ? [+process.env.PITCH, +(process.env.YAW ?? 0)] : null, process.env.WEAR);
    for (const [when, how, hour] of shots) {
      await p.evaluate(async ({ when, how, from, hour }) => {
        if (hour) game.setHour(hour);
        const n = Math.round((when - (window.filmTime ?? from)) * 60);
        window.filmTime = when;
        for (let i = 0; i < n; i++) await window.tickFilm(1 / 60, i > n - 10, how);
        if (hour) (game.terrain.light(game.sky, game.renderer, true), await window.tickFilm(1 / 60, true, how), await window.tickFilm(1 / 60, true, how));
        await game.renderer.backend.device.queue.onSubmittedWorkDone();
      }, { when, how, from: s.from, hour });
      const file = `${dir}/${String(k++).padStart(3, '0')}.jpg`;
      const photo = await p.screenshot({ type: 'jpeg', quality: 95 });
      writeFileSync(file, photo);
      if (process.env.STILLS) writeFileSync(`${process.env.STILLS}/${name}-${when}-${how}.jpg`, photo);
    }
  }
  const wide = Math.min(4, k);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1', '-i', `${dir}/%03d.jpg`, '-vf', `scale=720:-1,tile=${wide}x${Math.ceil(k / wide)}`, '-frames:v', '1', '-q:v', '3', out]);
  rmSync(dir, { recursive: true, force: true });
} finally {
  await b.close();
}
