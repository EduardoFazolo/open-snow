// Film a pair of turns in the game with a made-up headset. No headset hardware, no second rendering path.
// bash tools/turn.sh node tools/vr/ride.mjs 5312 shots/vr-ride/board [board|skis]
// STILL=1 for pictures alone. STEREO=gpu or gl to film both submitted layers instead of the
// camera between the eyes. AT=x:z:heading:hour for another place. MENU=1 to point at the pause board and try every choice.
import puppeteer from '../chrome.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
const [, , port, prefix, gear = 'board'] = process.argv, film = !process.env.STILL, fps = 30, stereo = process.env.STEREO,
  [x, z, heading, hour] = (process.env.AT ?? '-4231:331:-10:12.8').split(':').map(Number);
mkdirSync(dirname(prefix), { recursive: true });
const browser = await puppeteer.launch({
  headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'],
  defaultViewport: { width: 540, height: 640, deviceScaleFactor: 2 }, protocolTimeout: 120000,
});
const dir = mkdtempSync(join(tmpdir(), 'snow-vr-ride-')), errors = [];
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => (m.type() === 'error' || /INVALID_|validation error/i.test(m.text())) && errors.push(m.text().slice(0, 400)));
  await page.exposeFunction('picture', (data, i, name) => {
    const image = Buffer.from(data, 'base64');
    if (name) writeFileSync(prefix + '-' + name + '.jpg', image);
    if (film && i !== null) writeFileSync(join(dir, ('0000' + i).slice(-4) + '.jpg'), image);
  });
  await page.goto(`http://localhost:${port}/?test&scale=1&level=ultra&day=clear&hour=${hour}${stereo ? '&vr=pretend' + (stereo === 'gl' ? '&gl' : '') : ''}`);
  await page.waitForFunction('window.game?.ready', { timeout: 90000 });
  if (stereo) {
    await page.evaluate(() => {
      game.ui.show('title');
      game.ui.$('vr').click(); // drive the headset itself, including the game's session loop
    });
    await page.waitForFunction('game.vr?.on', { timeout: 8000, polling: 50 });
    await page.evaluate(() => navigator.xr.session.ready(game.vr));
  }
  const report = await page.evaluate(async (gear, film, fps, stereo, menu, x, z, heading) => {
    const { ride } = await import('/src/vr/body.js'), { play: P, cam, THREE, renderer } = game,
      pose = (x, y, z) => ({ at: new THREE.Vector3(x, y, z), turn: new THREE.Quaternion() }),
      hand = x => ({ ...pose(x, 1.24, -0.39), aim: pose(x, 1.24, -0.39), stick: { x: 0, y: 0 }, down: {}, seen: true, buzz() {} }),
      head = pose(0.35, 1.62, -0.1), hands = { left: hand(0.11), right: hand(0.59) },
      vr = game.vr ??= { on: true, head, hands, parts: [], seat: { at: new THREE.Vector3(), yaw: 0 }, recentre() { part.recentre(); }, end() { part.end(); vr.on = false; } },
      queue = renderer.backend.device.queue, run = P.rider, frames = (gear === 'skis' ? 8 : 6) * fps,
      set = new Map([[12, 'start'], [42, 'turn'], [81, 'look'], [135, 'brake'], [frames - 4, 'stop']]),
      report = {};
    if (!stereo) game.ui.show('ride');
    if (P.gear !== gear) {
      P.start(x, z, 0, 0);
      if (!P.wear(gear)) throw Error('Failed to put on ' + gear);
    }
    P.start(x, z, (heading * Math.PI) / 180, 12);
    P.update(0);
    const session = stereo ? navigator.xr.session : null, part = !session ? ride(game) : vr.parts.find(p => p.body),
      source = session?.canvas ?? renderer.domElement, canvas = new OffscreenCanvas(source.width, source.height),
      k = canvas.getContext('2d', { willReadFrequently: true });
    if (!part) throw Error('No ride attached to the headset');
    if (session) {
      session.head = { position: head.at, orientation: head.turn };
      for (const source of session.inputSources) {
        const h = hands[source.handedness];
        source.gripSpace.transform = { position: h.at, orientation: h.turn };
        source.targetRaySpace.transform = { position: h.aim.at, orientation: h.aim.turn };
      }
    }
    game.terrain.light(game.sky, renderer, true);
    let most = 0, error = 0, elapsed = 0;
    async function draw(dt, i = null, name = null) {
      await new Promise(window.beat ?? requestAnimationFrame);
      if (session) {
        for (const source of session.inputSources) {
          const { down } = hands[source.handedness], { buttons } = source.gamepad;
          buttons[0].value = down.trigger || 0;
          buttons[5].value = down.b || 0;
        }
        session.draw(elapsed += dt * 1000);
        if (!vr.on) return;
      } else {
        for (const o of vr.parts) o.step(dt, game);
        if (!vr.on) return;
        game.sim(dt);
        cam.fov = 94;
        cam.updateProjectionMatrix();
        game.frame();
      }
      const expected = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), vr.seat.yaw).multiply(head.turn);
      error = Math.max(error, cam.quaternion.angleTo(expected));
      most = Math.max(most, run.vel.length());
      const take = name || (i !== null && i >= 0 && film);
      queue.submit([]);
      // The canvas is the current picture only until we yield to the browser.
      if (take) k.drawImage(source, 0, 0);
      await queue.onSubmittedWorkDone();
      if (!take) return;
      if (name && !k.getImageData(canvas.width / 2, canvas.height / 2, 8, 8).data.some((v, j) => j % 4 !== 3 && v)) throw Error('Blank picture');
      const b = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer());
      let image = '';
      for (let n = 0; n < b.length; n += 8192) image += String.fromCharCode(...b.subarray(n, n + 8192));
      await window.picture(btoa(image), i, name);
      if (name && i !== null) report[name] = [run.vel.length() * 3.6, run.input.steer, run.input.brake].map(n => +n.toFixed(2));
    }
    for (let i = -22; i < frames; i++) {
      const t = Math.max(i / fps, 0), turn = 0.145 * Math.sin(t * 2.1), brake = THREE.MathUtils.smoothstep(t, 2.95, 3.4),
        down = THREE.MathUtils.smoothstep(t, 1.6, 2.65) * (1 - THREE.MathUtils.smoothstep(t, 2.7, 3.7));
      head.at.set(0.35 + turn, 1.62 - 0.095 * down, -0.1 + (0.32 * brake - 0.16) * Math.min(1, t * 3));
      head.turn.setFromEuler(new THREE.Euler(-0.28 - 0.59 * down, -0.11 * Math.sin(t * 1.9), 0, 'YXZ'));
      for (const [j, h] of [hands.left, hands.right].entries()) {
        h.at.copy(head.at).add(new THREE.Vector3((j ? 1 : -1) * (0.24 + 0.35 * brake), -0.34 + 0.04 * Math.sin(3 * t + j), -0.36 + 0.05 * Math.sin(2 * t + j)));
        h.turn.setFromEuler(new THREE.Euler(-0.22, j ? 0.27 : -0.27, 0, 'YXZ'));
      }
      await draw(i < 0 ? 1 / 90 : 1 / fps, i, set.get(i));
    }
    if (error > 1e-5 || most < 7 || P.falling || run.vel.length() > 0.5 || run.input.brake < 0.9) throw Error(JSON.stringify({ error, most, falling: P.falling, report }));
    if (menu) {
      const { left: l, right: r } = hands, { board } = part, field = new THREE.Vector3(0, 0, -1),
        aim = (h, x, y) => {
          h.aim.at.copy(h.at);
          h.aim.turn.setFromUnitVectors(field, new THREE.Vector3(x, y, 0).applyQuaternion(board.turn).add(board.at).sub(h.at).normalize());
          h.turn.copy(h.aim.turn);
        },
        show = async (name, n = 6) => {
          for (let i = 1; i <= n; i++) await draw(1 / 72, null, i === n ? name : null);
        },
        pick = async (h, x, y) => {
          aim(h, x, y);
          h.down.trigger = 1;
          await draw(1 / 72);
          h.down.trigger = 0;
        };
      head.at.set(0.35, 1.62, -0.1);
      head.turn.setFromEuler(new THREE.Euler(-0.08, 0, 0));
      l.at.set(0.06, 1.18, -0.42);
      r.at.set(0.59, 1.22, -0.46);
      l.aim.turn.setFromEuler(new THREE.Euler(-1.15, 0, 0));
      r.down.b = 1;
      await draw(1 / 72);
      r.down.b = 0;
      const at = run.pos.clone(), hour = game.day.hour, toward = gear === 'board' ? 0.25 : -0.25;
      aim(r, toward, 0);
      await show('menu');
      await pick(r, toward, 0);
      await draw(1 / 72);
      await pick(r, 0.39, -0.21);
      game.terrain.light(game.sky, renderer, true);
      await show('hour');
      if (!P.paused || !run.pos.equals(at) || P.gear === gear || Math.abs(game.day.hour - hour - 1) > 0.01) throw Error('Changing gear or time moved the rider, or did nothing');
      await pick(l, 0.05, 0.17);
      game.terrain.light(game.sky, renderer, true);
      await show('next', 18);
      if (P.paused || run.pos.distanceTo(at) < 5) throw Error('Still on the old run');
      l.down.b = 1;
      await draw(1 / 72);
      l.down.b = 0;
      await pick(r, 0, 0.4);
      if (P.paused || !vr.on || run.input.tuck) throw Error('Go on also pressed the trigger');
      r.down.b = 1;
      await draw(1 / 72);
      r.down.b = 0;
      await pick(r, 0, -0.4);
      if (vr.on) throw Error('Did not leave the headset');
    } else await vr.end();
    if (session && (game.ui.mode !== 'pause' || game.vr)) throw Error('Did not restore the ordinary game');
    return report;
  }, gear, film, fps, stereo, !!process.env.MENU, x, z, heading);
  console.log(gear, 'km/h, steer, brake', report);
  if (errors.length) throw Error(errors.slice(0, 6).join('\n'));
  await browser.close();
  if (film) execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(fps), '-i', join(dir, '%04d.jpg'), '-c:v', 'libx264', '-preset', 'fast', '-crf', '15', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', prefix + '.mp4']);
} finally {
  if (browser.connected) await browser.close();
  rmSync(dir, { recursive: true, force: true });
}

// Puppeteer can leave its protocol timer running after Chrome closes. Release the shared graphics slot now.
process.exit(0);
