// ALONE=1 bash tools/turn.sh node tools/vr/speed.mjs <port> [ultra,high,medium,low] [slope,forest,village]
// Pairs per second, uncapped. GPU clock and the page alongside the complete loop.
// STEPS=0.53,0.56 compares two scene sizes by turns. GL=1 takes the canvas copy.
// PLAIN=1 leaves out the GPU clock and its fixed work. Keep the monitor copy in:
// Chrome limits animation frames on a motionless page to about 62 FPS even uncapped.
// RIM=1 compares the ordinary resting ground to the one with a softer threshold at
// the rim, by turns at the very same size. FLAT=1 is a single 1920 x 1080 view.
// WORN=1: as the browser inside a headset. TWICE=1 compares both eyes painted to one landscape for both (src/vr/once.js), by turns in the same ride, and to a single eye painted alone.
// STOP=1: before every sample he comes at 55 km/h and stops hard, and the snow he throws is in the air.
import puppeteer from '../chrome.mjs';
import { clock } from '../check/clock.mjs';
import { riding } from '../check/way.mjs';
import { asQuest } from './quest.mjs';

const [, , port, levels = 'ultra,high,medium,low', places = 'slope,forest,village'] = process.argv;
const { env } = process, configs = env.STEPS?.split(',').map(Number);
const browser = await puppeteer.launch({
  headless: true, protocolTimeout: 120000, defaultViewport: env.FLAT
    ? { width: 1920, height: 1080, deviceScaleFactor: 1 } : { width: 1440, height: 792, deviceScaleFactor: 2 },
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--enable-dawn-features=allow_unsafe_apis',
    '--disable-dawn-features=timestamp_quantization', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
});
const median = list => [...list].sort((a, b) => a - b)[(list.length - 1) >> 1];
const fps = blocks => (1000 / median(blocks)).toFixed(1);
const errors = [];
try {
  for (const level of levels.split(',')) {
    const p = await browser.newPage();
    p.on('pageerror', e => errors.push(String(e.stack ?? e).slice(0, 500)));
    p.on('console', m => {
      if (m.type() === 'error' || /INVALID_|validation error|Could not enter VR|Device Lost/i.test(m.text())) {
        errors.push(m.text().slice(0, 500));
        console.log('ERROR', errors.at(-1));
      }
    });
    if (env.WORN) await asQuest(p);
    await p.evaluateOnNewDocument(clock);
    await p.goto('http://localhost:' + port + '/?test&level=' + level + (env.FLAT ? '' : '&vr=pretend') + '&day=' + (env.DAY ?? 'clear') + (env.GL ? '&gl' : '') + (env.EYE ? '&glass=' + env.EYE : '') + (env.QUERY ?? ''));
    await p.waitForFunction('window.game?.ready', { timeout: 90000 });
    await p.evaluate(riding);
    await p.evaluate((plain, flat) => {
      WAYS(1000);
      if (plain) clock.time = draw => draw();
      else clock.make(game.renderer.backend.device);
      if (flat) {
        if (!game.play.first) game.play.toggleView();
      } else {
        window.normalRest = game.terrain.rest;
        game.ui.$('vr').click();
      }
    }, !!env.PLAIN, !!env.FLAT);
    if (!env.FLAT) await p.waitForFunction('game.vr?.on', { timeout: 5000, polling: 50 }), await p.evaluate(() => navigator.xr.session.ready(game.vr));
    const shares = configs ?? [await p.evaluate(() => game.size.scene)];
    if (env.RIM) shares.push(shares[0]);
    if (env.TWICE) shares.push(shares[0], shares[0]);
    for (const place of places.split(',')) {
      const result = await p.evaluate(async (where, shares, rounds, profile, flat, rim, twice, stop) => {
        const g = game, s = !flat && navigator.xr.session, Q = g.renderer.backend.device.queue, C = window.clock, path = WAY(where);
        g.setHour(13);
        g.play.start(...path[0], Math.atan2(path[1][0] - path[0][0], path[0][1] - path[1][1]), 60 / 3.6);
        if (stop) g.play.manual = true, g.vr && (g.vr.parts.length = 0); // nobody leans, or that would be his brake
        else RIDE(where, 60, 900);
        if (!flat) {
          g.vr.recentre();
          s.head.orientation.setFromAxisAngle(new g.THREE.Vector3(1, 0, 0), -0.2);
        }
        const sent = [], all = [], blocks = shares.map(() => []);
        let i = 0, count = 0;
        const eyes = g.vr?.eyes, once = eyes?.once, draw = eyes?.draw;
        if (twice && !once) throw Error('No single landscape to compare: WORN=1, or QUERY="&twice=0"');
        const one = async block => {
          await new Promise(window.beat ?? requestAnimationFrame);
          if (sent.length > 2) await sent.shift();
          const t = performance.now();
          C.time(() => {
            if (flat) { g.sim(1 / 72); g.frame(); }
            else s.draw(++i * 1000 / s.frameRate);
          }, block.gpu);
          block.page.push(performance.now() - t);
          count = Math.max(count, C.names.length);
          if (!flat && !g.vr?.on) throw Error('session ended unexpectedly');
          sent.push(Q.onSubmittedWorkDone());
        };
        const part = async n => {
          const block = { gpu: [], page: [] };
          all.push(block);
          const start = performance.now();
          for (let i = 0; i < n; i++) await one(block);
          block.wall = (performance.now() - start) / n;
          return block;
        };
        await part(4);
        g.terrain.light(g.sky, g.renderer, true);
        g.resort.castShadows(g.renderer, g.sky.key, g.cam.position, true);
        await part(56);
        const k = shares.length;
        // ABBA, BAAB. Both ways take the same turns on the same piece of the run.
        for (let r = 0; r < rounds; r++) for (let j = 0; j < k * 2; j++) {
          const n = j < k ? j : k * 2 - 1 - j, index = r % 2 ? k - 1 - n : n;
          g.sharp(shares[index]);
          if (rim) {
            if (!normalRest || normalRest === g.terrain.rest) throw Error('No rim to compare');
            normalRest.visible = !index;
            g.terrain.rest.visible = !!index;
          }
          if (twice) {
            eyes.once = index === 1 ? once : null;
            eyes.draw = index === 2 ? (pose, ...rest) => draw.call(eyes, { transform: pose.transform, views: pose.views.slice(0, 1) }, ...rest) : draw;
          }
          if (stop) {
            g.play.start(...path[2], Math.atan2(path[3][0] - path[2][0], path[2][1] - path[3][1]), 55 / 3.6);
            Object.assign(g.play.rider.input, { tuck: 0, brake: 1, steer: 0.6, jump: false, pitch: 0 });
          }
          await part(stop ? 110 : 12);
          blocks[index].push(await part(24));
        }
        if (twice) eyes.once = once, delete eyes.draw;
        await Promise.all([...sent, ...C.busy]);
        const timed = C.added(all.flatMap(b => b.gpu));
        C.sound(timed);
        const passes = {};
        let many = 0;
        if (profile) for (const sample of C.sound(blocks[twice ? 1 : 0].flatMap(b => b.gpu))) {
          many++;
          for (const [name, cost] of Object.entries(sample.passes)) passes[name] = (passes[name] ?? 0) + cost;
        }
        const total = Object.values(passes).reduce((a, v) => a + v, 0);
        return {
          count, parts: g.vr?.parts.length ?? 0, share: g.size.share,
          passes: Object.entries(passes).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => Math.round(1000 * v / total) / 10 + '% ' + (v / many).toFixed(3) + ' ms ' + k),
          blocks: blocks.map(list => list.map(({ page, gpu, wall }) => ({ wall, page, gpu: C.sound(gpu).map(t => t.own) }))),
        };
      }, place, shares, +(env.ROUNDS ?? 3), !!env.PROFILE, !!env.FLAT, !!env.RIM, !!env.TWICE, !!env.STOP);
      for (const [i, blocks] of result.blocks.entries()) {
        const chip = blocks.filter(b => b.gpu.length > 6).map(b => median(b.gpu));
        const pixels = Math.round((env.FLAT ? 1920 : +(env.EYE ?? '1440x1584').split('x')[0]) * shares[i] * result.share) + 'x' + Math.round((env.FLAT ? 1080 : +(env.EYE ?? '1440x1584').split('x')[1]) * shares[i] * result.share);
        console.log(env.FLAT ? 'flat' : env.GL ? 'GL' : 'GPU', level, place, env.RIM ? (i ? 'rim' : 'plain') : env.TWICE ? ['twice', 'once', 'one eye alone'][i] : '', shares[i], pixels, 'FPS', fps(blocks.map(b => b.wall)),
          'page', fps(blocks.map(b => median(b.page))), 'GPU', chip.length ? fps(chip) : env.PLAIN ? 'off' : 'busy',
          'full clock', chip.length + '/' + blocks.length, 'passes', result.count, 'ride parts', result.parts);
        if (result.count >= 127) throw Error('GPU clock ran out of queries');
      }
      if (result.passes.length) console.log(result.passes.join('\n'));
    }
    if (!env.FLAT) await p.evaluate(() => game.vr.end());
    await p.close();
  }
  for (let i = errors.length; i--; ) if (/ERR_CACHE/.test(errors[i])) errors.splice(i, 1); // the browser's own store was busy, it asked again
  if (errors.length) throw Error(errors.slice(0, 3).join('\n'));
} finally { await browser.close(); }
process.exit(0);
