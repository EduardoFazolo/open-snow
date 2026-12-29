// Does the game really start, ride, walk and draw without an error? node tools/check/smoke.mjs <port>
import puppeteer from '../chrome.mjs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  port = process.argv[2] ?? 5173,
  LEAST = 6, // per cent of the picture: a hard stop changes 7.7 to 8.4 since thrown snow is pieces and no cloud (it was 19 as a cloud), riding straight 2
  bad = [];
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=960,540'],
  defaultViewport: { width: 960, height: 540 },
});
const p = await b.newPage();
p.on('pageerror', e => bad.push(String(e).slice(0, 400)));
p.on('console', m => m.type() === 'error' && bad.push(m.text().slice(0, 400)));
await p.goto(`http://localhost:${port}/?test&scale=0.7`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 }).catch(() => bad.push('the game never got ready'));
const seen = bad.length
  ? null
  : await p.evaluate(async () => {
      const g = game,
        P = g.play,
        c = new OffscreenCanvas(96, 54),
        k = c.getContext('2d');
      g.ui.show('ride');
      P.manual = true;
      P.start(-4231, 331, 6.1, 9);
      for (let i = 0; i < 150; i++) {
        P.rider.input.tuck = 1;
        P.rider.input.steer = Math.sin(i / 25);
        g.sim(1 / 60);
        if (i > 110) {
          await new Promise(requestAnimationFrame);
          g.frame();
        }
      }
      k.drawImage(g.renderer.domElement, 0, 0, 96, 54);
      const d = k.getImageData(0, 0, 96, 54).data;
      let s = 0,
        q = 0;
      for (let i = 0; i < d.length; i += 4) {
        s += d[i];
        q += d[i] ** 2;
      }
      const n = d.length / 4;
      return { mean: s / n, spread: Math.sqrt(q / n - (s / n) ** 2), speed: P.rider.vel.length() };
    });
// A hard stop on a run must throw snow that everybody can see: three moments of one stop, each drawn standing still with and without it.
// Always the same throw (fixed dice), and nothing else moves between the two pictures, so the number means only the snow.
const powder = bad.length
  ? null
  : await p.evaluate(async () => {
      const g = game,
        P = g.play,
        dice = Math.random,
        flying = [g.powder.mesh, g.powder.shade, g.spray.mesh],
        S = globalThis.newSnow, // the snow the board itself throws: it only moves in pictures that are drawn
        blank = function () {
          const { layers } = this; // the snow of the trial (src/wobble/): without its layers nothing flies
          if (layers) this.layers = [];
          else this.flies = false;
          Object.getPrototypeOf(this).air.call(this);
          if (layers) this.layers = layers;
        },
        look = async () => {
          for (let i = 0; i < 9; i++) {
            await new Promise(requestAnimationFrame);
            g.frame();
          }
          const k = new OffscreenCanvas(96, 54).getContext('2d');
          k.drawImage(g.renderer.domElement, 0, 0, 96, 54);
          return k.getImageData(0, 0, 96, 54).data;
        };
      let seed = 7,
        sum = 0;
      Math.random = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      try {
        // Twice: where the dust curls is chance, and one throw alone gave 7 to 11 for the same snow.
        for (let turn = 0; turn < 2; turn++) {
          g.powder.clear();
          P.start(-4231, 331, 6.1, 15);
          for (let i = 0; i < 106; i++) {
            Object.assign(P.rider.input, { tuck: i < 60 ? 1 : 0, brake: i < 60 ? 0 : 1, steer: i < 42 ? 0 : 0.5 });
            g.sim(1 / 60);
            if (i > 45) {
              await new Promise(requestAnimationFrame);
              g.frame();
            }
            if (i !== 85 && i !== 95 && i !== 105) continue;
            const on = await look(),
              was = flying.map(m => m.visible);
            for (const m of flying) m.visible = false;
            if (S) S.air = blank;
            const off = await look();
            if (S) delete S.air;
            flying.forEach((m, k) => (m.visible = was[k]));
            let n = 0;
            for (let k = 0; k < on.length; k += 4) n += Math.max(...[0, 1, 2].map(c => Math.abs(on[k + c] - off[k + c]))) > 9;
            sum += (400 * n) / on.length / 3;
          }
        }
      } finally {
        Math.random = dice;
      }
      return +(sum / 2).toFixed(1);
    });
if (powder !== null && powder < LEAST)
  bad.push(
    `a hard stop throws no visible snow: it changes ${powder} % of the picture, at least ${LEAST} wanted (src/grain/game.js, src/snow/powder.js)`,
  );
// The film replay draws with its own snow, sky and lens: a change anywhere in the ground can break it unseen.
const film = bad.length
  ? null
  : await p.evaluate(async () => {
      const { decodeRide } = await import('/src/replay/format.js'),
        g = game,
        raf = () => new Promise(requestAnimationFrame),
        list = await (await fetch('/films/index.json')).json(),
        c = new OffscreenCanvas(96, 54),
        k = c.getContext('2d');
      if (!list.length) return null;
      g.replay.start(decodeRide(await (await fetch(`/films/${list[0].id}.firn`)).arrayBuffer()));
      const q = g.replay.player;
      q.seek(q.ride.duration * 0.78);
      for (let i = 0; i < 4000 && q.seeking; i++) {
        await raf();
        g.sim(1 / 60);
      }
      for (let i = 0; i < 12; i++) {
        await raf();
        g.sim(1 / 60);
        g.frame();
      }
      k.drawImage(g.renderer.domElement, 0, 0, 96, 54);
      const d = k.getImageData(0, 0, 96, 54).data;
      let s = 0,
        n = 0;
      for (let i = 0; i < d.length; i += 4, n++) s += d[i];
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
      return { name: list[0].name, mean: s / n };
    });
if (film && film.mean < 15) bad.push('the film replay is black ' + JSON.stringify(film));
if (seen && (seen.spread < 8 || seen.mean < 15 || !(seen.speed > 1)))
  bad.push('picture or ride looks wrong ' + JSON.stringify(seen));
console.log(bad.length ? 'SMOKE FAILED\n' + bad.slice(0, 5).join('\n') : 'smoke ok ' + JSON.stringify({ ...seen, powder, film }));
await b.close();
process.exit(bad.length ? 1 : 0);
