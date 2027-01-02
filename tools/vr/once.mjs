// bash tools/turn.sh node tools/vr/once.mjs <port> [gpu|gl] [slope,forest,village,stop,turn]      about a minute
// The same moment drawn both ways, as the browser inside a headset draws it: the right eye really painted (?twice=1) and the right eye out of the left one's landscape (src/vr/once.js).
// Says how many dots are off by more than is seen (a dot and its neighbours together by more than 12 of 255), for the left eye too: that is what two ways of smoothing differ by anyway.
// LEAST=1: instead of that, Low as it is for everybody above the level of a headset by itself (src/vr/light.js).
// FPS=36: so many pictures a second; what is moved from picture to picture is the worse the fewer there are.
// `restless`: how many dots of the right eye change by as much from one picture to the next, and change back. Pictures in shots/vr/: once-<place>.jpg has the right eye really painted, shifted, and red where they differ;
// once-<place>-ten.jpg ten pictures in a row, painted above shifted. AT=x,y: where that piece lies (shares of the eye). LEVEL=ultra COMPUTER=1: as a computer with a headset on its cable.
import { mkdirSync, writeFileSync } from 'node:fs';
import puppeteer from '../chrome.mjs';
import { kinds, listen } from '../check/seats.mjs';
import { asQuest } from './quest.mjs';

const places = { // x, z, heading, hour, km/h, how far down he looks
  slope: [-3130, 494, 347, 9.5, 60, -0.3],
  forest: [-5044.1, -1706.6, 300, 13, 15, -0.1], // a tree two metres beside him
  woods: [-4700, 900, 270, 13, 15, -0.1],
  trunk: [-5045, -1709, 300, 13, 15, -0.1], // through a tree, a hand's breadth beside his eyes
  village: [-5901, 78, 180, 12.5, 15, -0.1],
  stop: [-3130, 494, 347, 9.5, 55, -0.45],
  chair: [-3130, 494, 347, 9.5, 0, -0.2], // on a lift
  cabin: [-3130, 494, 347, 9.5, 0, -0.2],
  turn: [-5044.1, -1706.6, 300, 13, 15, -0.1],
  back: [-4700, 900, 20, 13, 25, -0.45], // the sun behind him: his shadow lies in front of him
  dusk: [-5901, 78, 180, 18.6, 15, -0.1],
  powder: [-4700, 900, 270, 13, 45, -0.45], // a hard turn off the runs
};
const [, , port, path = 'gpu', which = 'slope,forest,village,stop,turn'] = process.argv, { env } = process, list = which.split(','), out = 'shots/vr', bad = [], was = new Map();
mkdirSync(out, { recursive: true });
const at = (env.AT ?? '0.25,0.3').split(',').map(Number);
const save = (name, data) => writeFileSync(`${out}/${env.NAME ?? 'once'}-${name}.jpg`, Buffer.from(data, 'base64'));
const browser = await puppeteer.launch({ headless: true, protocolTimeout: 120000, defaultViewport: { width: 1440, height: 792, deviceScaleFactor: 2 }, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
try {
  for (const twice of [1, 0]) {
    const p = await browser.newPage();
    if (!env.COMPUTER) await asQuest(p);
    p.on('pageerror', e => bad.push(String(e.stack ?? e).slice(0, 600)));
    p.on('console', m => { if ((m.type() === 'error' && !/ERR_CACHE/.test(m.text())) || /INVALID_|validation error/i.test(m.text())) bad.push(m.text().slice(0, 900)); });
    await p.evaluateOnNewDocument(listen);
    await p.goto(`http://localhost:${port}/?test&day=${env.DAY ?? 'clear'}&level=${env.LEAST && !twice ? 'least' : env.LEVEL ?? 'low'}&vr=pretend&twice=${env.LEAST ? 0 : twice}${path === 'gl' ? '&gl' : ''}${env.QUERY ?? ''}`);
    for (let i = 0; !(await p.evaluate('!!window.game?.ready')); i++) { // says at once what is wrong, and not after a minute
      if (bad.length || i > 200) throw Error(bad[0] ?? 'the game does not start');
      await new Promise(r => setTimeout(r, 200));
    }
    await p.evaluate(kinds);
    await p.evaluate(async (scale, fps) => {
      const g = game, { play: P, renderer, cam, THREE, terrain } = g, r = P.rider, step = r.step.bind(r), W = Math.round(1440 * scale), H = Math.round(1584 * scale);
      P.manual = true;
      if (!P.first) P.toggleView();
      P.stones = null;
      g.resort.collide = () => 0;
      const { Eyes } = await import('/src/vr/eyes.js'), { display } = await import('/src/vr/show.js'), session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['webgpu'] });
      renderer.frameAutoUpdate = false;
      const eyes = (window.eyes = new Eyes(g, g.stereo, display(renderer, session, !!globalThis.XRGPUBinding, scale)));
      window.finish = async () => { eyes.dispose(); await session.end(); };
      const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), both = canvas(2 * W, H), k = both.getContext('2d', { willReadFrequently: true });
      const jpg = (c, q = 0.95) => c.toDataURL('image/jpeg', q).split(',')[1], dt = 1 / (fps || 72);
      // the middle of 3 by 3 dots: what one sees of a single dot is next to nothing
      const soft = ({ data: d, width: w, height: h }) => {
        const o = new Float32Array(w * h * 3);
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) for (let c = 0; c < 3; c++) {
          let s = 0;
          for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) s += d[((y + j) * w + x + i) * 4 + c];
          o[(y * w + x) * 3 + c] = s / 9;
        }
        return o;
      };
      const apart = (a, b, i) => Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      let t = 0;
      window.take = async (place, [x, z, direction, hour, kmh, pitch], at, known) => {
        const v = kmh / 3.6, yaw = -direction * Math.PI / 180, seat = { at: new THREE.Vector3(), yaw }, fx = -Math.sin(yaw), fz = -Math.cos(yaw), many = place === 'stop' ? 84 : 48;
        let way = -v * dt * 48;
        r.step = step;
        P.start(x + fx * way, z + fz * way, -yaw, v);
        P.time = g.resort.time = 100;
        dice();
        g.setHour(hour);
        KINDS.set(hour);
        terrain.light(g.sky, renderer, true);
        Object.assign(r.input, { steer: 0, tuck: 1, brake: 0, jump: false, pitch: 0 });
        if (place !== 'stop' && place !== 'powder') r.step = dt => {
          step(dt);
          r.crash = r.strain = r.stumble = 0;
          way += dt * v;
          [r.pos.x, r.pos.z] = [x + fx * way, z + fz * way];
          r.heading = -yaw;
          r.vel.set(v * fx, r.vel.y, v * fz);
        };
        const ten = canvas(5 * 400, 2 * 400), strip = ten.getContext('2d'), marks = [], last = [];
        let handfuls = 0;
        P.ride = null;
        if (place === 'chair' || place === 'cabin') { // on his way up
          const lift = g.resort.data.lifts.find(l => !!g.resort.room(l) === (place === 'cabin') && (place === 'cabin' || /chair/.test(l.kind)));
          P.ride = { lift, room: g.resort.room(lift), s: 150, v: 3 };
        }
        for (let i = 0; i < many; i++) {
          await new Promise(window.beat);
          if (place === 'stop' && i === 30) Object.assign(r.input, { tuck: 0, brake: 1, steer: 0.6 });
          renderer.updateFrame(dt);
          if (place === 'powder' && i === 12) Object.assign(r.input, { tuck: 0, steer: 0.9 });
          g.sim(dt, eyes.steps);
          KINDS.on(dt);
          session.head.orientation.setFromEuler(new THREE.Euler(pitch, place === 'turn' ? 1.5 * (i - many) * dt : 0, 0, 'YXZ')); // 86 degrees a second
          seat.at.copy(cam.position).sub(session.head.position);
          if (i === 4) g.resort.castShadows(renderer, g.sky.key, cam.position, true);
          session.requestAnimationFrame((time, f) => eyes.draw(f.getViewerPose(), seat, time));
          session.draw(t += 1000 * dt);
          const n = i - many + 10;
          if (n >= 0) handfuls += g.stereo.newSnow.powder.up / 10;
          if (n >= 0) {
            k.drawImage(session.canvas, 0, 0);
            strip.drawImage(both, W + at[0] * W, at[1] * H, 400, 400, (n % 5) * 400, (n / 5 | 0) * 400, 400, 400);
            if (n > 6) last.push(soft(k.getImageData(W, 0, W, H)));
          }
          await renderer.backend.device.queue.onSubmittedWorkDone();
        }
        // off and on again within three pictures: that is no movement
        let restless = 0;
        for (let i = 0; i < last[0].length; i += 3) if (apart(last[0], last[1], i) > 12 && apart(last[1], last[2], i) > 12 && apart(last[0], last[2], i) < 6) restless++;
        const size = W * H, answer = { handfuls: Math.round(handfuls), restless: +(100 * restless / size).toFixed(3), ten: jpg(ten), him: cam.position.toArray() };
        if (!known) return { ...answer, pair: both.toDataURL('image/png').split(',')[1] };
        const old = canvas(2 * W, H), ok = old.getContext('2d', { willReadFrequently: true }), photo = new Image();
        photo.src = 'data:image/png;base64,' + known;
        await photo.decode();
        ok.drawImage(photo, 0, 0);
        const sheet = canvas(W, 3 * H), sk = sheet.getContext('2d'), off = {};
        sk.drawImage(old, -W, 0);
        sk.drawImage(both, -W, H);
        for (const [name, x0] of [['left', 0], ['right', W]]) {
          const a = soft(ok.getImageData(x0, 0, W, H)), b = soft(k.getImageData(x0, 0, W, H)), red = sk.createImageData(W, H);
          let n = 0, sum = 0;
          for (let i = 0, j = 0; i < a.length; i += 3, j += 4) {
            const e = apart(a, b, i), much = e > 12;
            n += much; sum += e;
            red.data.set(much ? [255, 90 - Math.min(90, e), 60, 255] : [b[i] * 0.35, b[i + 1] * 0.35, b[i + 2] * 0.35, 255], j);
          }
          off[name] = [+(100 * n / size).toFixed(2), +(sum / size).toFixed(2)];
          if (name === 'right') sk.putImageData(red, 0, 2 * H);
        }
        return { ...answer, off, sheet: jpg(sheet), pair: jpg(both) };
      };
    }, env.COMPUTER ? 1 : 0.8, +env.FPS);
    for (const place of list) {
      const old = was.get(place), shot = await p.evaluate((...a) => window.take(...a), place, places[place], at, old?.pair);
      if (bad.length) throw Error(bad.slice(0, 3).join('\n'));
      if (!old) { was.set(place, shot); continue; }
      if (Math.hypot(...shot.him.map((v, i) => v - old.him[i])) > 0.001) console.log(place, 'THE TWO RIDES WERE NOT THE SAME');
      console.log(place.padEnd(8), 'dots off: left', shot.off.left[0] + ' %', 'right', shot.off.right[0] + ' %', '| average of 255: left', shot.off.left[1], 'right', shot.off.right[1], '| restless %: painted', old.restless, 'shifted', shot.restless, '| handfuls of snow in the air', old.handfuls, shot.handfuls);
      save(place, shot.sheet); save(place + '-pair', shot.pair); save(place + '-ten-painted', old.ten); save(place + '-ten', shot.ten);
    }
    await p.evaluate(() => window.finish());
    if (bad.length) throw Error(bad.slice(0, 3).join('\n'));
    await p.close();
  }
} finally { await browser.close(); }
process.exit(0);
