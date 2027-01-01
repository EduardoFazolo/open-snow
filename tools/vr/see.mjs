// bash tools/turn.sh node tools/vr/see.mjs <port> [gpu|gl] [piste,crest,forest,village]
// SEQUENCE=1 also keeps the two preceding pairs at speed. 'thick' is inside the woods.
// Both eyes above the ordinary game. Two visits for the same ride, so the three histories
// have seen precisely the same moments and the screen really is the ordinary game.
import { mkdirSync, writeFileSync } from 'node:fs';
import puppeteer from '../chrome.mjs';
import { kinds, listen } from '../check/seats.mjs';

const places = {
  piste: [-3130, 494, 347, 9.5],
  crest: [2219, -1180, 9, 14.5],
  forest: [-4700, 900, 270, 13],
  thick: [-5045, -1709, 300, 13],
  village: [-5901, 78, 180, 12.5],
};
const [, , port, path = 'gpu', which = 'piste,crest,forest,village'] = process.argv;
const out = process.env.OUT ?? 'shots/vr', bad = [], screens = new Map(), list = which.split(',');
mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  headless: true, protocolTimeout: 120000, defaultViewport: { width: 1440, height: 792, deviceScaleFactor: 2 },
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
});
try {
  for (const stereo of [false, true]) {
    const p = await browser.newPage();
    p.on('pageerror', e => bad.push(String(e)));
    p.on('console', m => { if (m.type() === 'error' || /INVALID_|validation error/i.test(m.text())) bad.push(m.text().slice(0, 400)); });
    await p.evaluateOnNewDocument(listen);
    await p.goto('http://localhost:' + port + '/?test&day=' + (process.env.DAY ?? 'clear') + (stereo ? '&vr=pretend' + (path === 'gl' ? '&gl' : '') : ''));
    await p.waitForFunction('window.game?.ready', { timeout: 90000 });
    await p.evaluate(kinds);
    await p.evaluate(async (stereo, sequence) => {
      const g = game, { play: P, renderer, cam, THREE, terrain } = g;
      P.manual = true;
      if (!P.first) P.toggleView();
      const r = P.rider, step = r.step.bind(r);
      P.stones = null;
      g.resort.collide = () => 0;
      let session, eyes;
      if (stereo) {
        const { Eyes } = await import('/src/vr/eyes.js'), { display } = await import('/src/vr/show.js');
        session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['webgpu'] });
        renderer.frameAutoUpdate = false; // the window's clock stands still, as in the game (src/vr/headset.js)
        eyes = new Eyes(g, g.stereo, display(renderer, session, !!globalThis.XRGPUBinding));
      }
      window.finish = async () => { eyes?.dispose(); await session?.end(); };
      const shot = document.createElement('canvas');
      shot.width = 2880;
      shot.height = stereo ? 3176 : 1584;
      const ctx = shot.getContext('2d', { willReadFrequently: true });
      let t = 0;
      // End with the same lens over both eyes. Even as the head turns the very same dots
      // should come out. A stale view, velocity, shadow, or alternating history shows up here.
      window.coincide = async () => {
        const seat = { at: new THREE.Vector3(), yaw: -P.rider.heading };
        const errors = [];
        for (let i = 0; i < 40; i++) {
          await new Promise(window.beat ?? requestAnimationFrame);
          renderer.updateFrame(1 / 72);
          g.sim(1 / 72);
          seat.at.copy(cam.position).sub(session.head.position);
          session.head.orientation.setFromEuler(new THREE.Euler(-0.16, 0.23 * Math.sin(i / 20), 0, 'YXZ'));
          session.requestAnimationFrame((time, f) => {
            const pose = f.getViewerPose();
            const [left, right] = pose.views;
            right.projectionMatrix = left.projectionMatrix;
            right.transform = left.transform;
            eyes.draw(pose, seat, time);
          });
          session.draw(t += 1000 / 72);
          if (i >= 37) {
            ctx.drawImage(session.canvas, 0, 0);
            const a = ctx.getImageData(0, 0, 1440, 1584).data, b = ctx.getImageData(1440, 0, 1440, 1584).data;
            let sum = 0, light = 0;
            for (let k = 1; k < a.length; k += 4) {
              sum += Math.abs(a[k] - b[k]);
              light += a[k];
            }
            if (!light) throw Error('empty pair');
            errors.push(sum * 4 / a.length);
          }
          await renderer.backend.device.queue.onSubmittedWorkDone();
        }
        return errors;
      };
      window.take = async ([x, z, direction, hour], kmh, ordinary) => {
        const dt = 1 / 72, v = kmh / 3.6, yaw = -direction * Math.PI / 180, pitch = -0.27;
        const seat = { at: new THREE.Vector3(), yaw }, forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
        const put = d => [x + forward.x * d, z + forward.z * d];
        let distance = -v * dt * 48;
        P.start(...put(distance), -yaw, v);
        P.time = g.resort.time = 100;
        dice();
        g.setHour(hour);
        KINDS.set(hour);
        terrain.light(g.sky, renderer, true);
        r.step = dt => {
          step(dt);
          r.crash = r.strain = r.stumble = 0;
          [r.pos.x, r.pos.z] = put(distance += dt * v);
          r.heading = -yaw;
          r.vel.set(v * forward.x, r.vel.y, v * forward.z);
        };
        if (stereo) session.head.orientation.setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch);
        const snaps = [], previous = [];
        for (let i = 0; i < 48; i++) {
          await new Promise(window.beat ?? requestAnimationFrame);
          if (stereo) renderer.updateFrame(dt);
          g.sim(dt);
          KINDS.on(dt);
          cam.rotation.set(pitch, yaw, 0, 'YXZ');
          cam.fov = 71;
          cam.updateProjectionMatrix();
          if (i === 4) g.resort.castShadows(renderer, g.sky.key, cam.position, true);
          if (stereo) {
            seat.at.copy(cam.position).sub(session.head.position);
            session.requestAnimationFrame((time, f) => eyes.draw(f.getViewerPose(), seat, time));
            session.draw(t += 1000 * dt);
          } else g.frame();
          if (i >= 45) {
            ctx.drawImage(stereo ? session.canvas : renderer.domElement, 0, 0);
            // Brightness and edge contrast, three pictures in a row on the same patch
            // (the two optical centres are 1296 dots apart in this pair).
            const luma = x => {
              const { data } = ctx.getImageData(x, 990, 512, 420);
              let sum = 0, edges = 0;
              for (let k = 4; k < data.length; k += 4) {
                sum += data[k + 1];
                if (k % 2048) edges += Math.abs(data[k + 1] - data[k - 3]);
              }
              return [sum, edges].map(n => +(n * 4 / data.length).toFixed(3));
            };
            snaps.push([luma(530), luma(1826)]);
            if (sequence && stereo && kmh && i < 47) {
              const strip = document.createElement('canvas');
              strip.width = 2880;
              strip.height = 1584;
              strip.getContext('2d').drawImage(shot, 0, 0);
              previous.push(strip.toDataURL('image/jpeg', 0.97).split(',')[1]);
            }
          }
          await renderer.backend.device.queue.onSubmittedWorkDone();
        }
        if (ordinary) {
          const photo = new Image();
          photo.src = 'data:image/jpeg;base64,' + ordinary.data;
          await photo.decode();
          ctx.drawImage(photo, 0, 1592);
          if (cam.position.distanceTo(new THREE.Vector3().fromArray(ordinary.at)) > 0.001) throw Error('the two runs diverged');
          const aa = g.aa;
          if (aa.rests) {
            const left = [aa._historyRenderTarget, aa._resolveRenderTarget, aa._reprojection.previousDepthNode.value, aa._squares.shade];
            const beat = aa._jitterIndex;
            eyes.other.swap();
            const right = [aa._historyRenderTarget, aa._resolveRenderTarget, aa._reprojection.previousDepthNode.value, aa._squares.shade];
            if (right.some(t => t && left.includes(t)) || aa._jitterIndex !== beat) throw Error('crossed eye histories');
            eyes.other.swap();
          }
        }
        if (snaps.flat(2).some(n => !n)) throw Error('empty eye');
        return { data: shot.toDataURL('image/jpeg', 0.97).split(',')[1], at: cam.position.toArray(), snaps, previous };
      };
    }, stereo, process.env.SEQUENCE === '1');
    for (const place of list) for (const speed of [0, 60]) {
      const key = place + '-' + speed;
      const shot = await p.evaluate((...a) => window.take(...a), places[place], speed, screens.get(key));
      console.log(stereo ? path : 'flat', key, JSON.stringify(shot.snaps));
      if (stereo) writeFileSync(out + '/' + path + '-' + key + '.jpg', Buffer.from(shot.data, 'base64'));
      else screens.set(key, shot);
      shot.previous.forEach((data, i) => writeFileSync(out + '/' + path + '-' + key + '-prev' + i + '.jpg', Buffer.from(data, 'base64')));
      if (bad.length) throw Error(bad.slice(0, 4).join('\n'));
    }
    if (stereo) {
      const errors = await p.evaluate(() => window.coincide());
      console.log('same lens, average difference out of 255', errors.map(v => v.toFixed(4)));
      if (Math.max(...errors) > 1) throw Error('eyes disagree');
    }
    await p.evaluate(() => window.finish());
    await p.close();
  }
} finally { await browser.close(); }
process.exit(0);
