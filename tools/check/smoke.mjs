// Does the game really start, ride, walk and draw without an error? node tools/check/smoke.mjs <port>
import puppeteer from 'puppeteer-core';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  port = process.argv[2] ?? 5173,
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
// A hard stop on a run must throw snow that everybody can see: the same moment drawn with and without it.
const powder = bad.length
  ? null
  : await p.evaluate(async () => {
      const g = game,
        P = g.play,
        raf = () => new Promise(requestAnimationFrame),
        look = () => {
          const k = new OffscreenCanvas(96, 54).getContext('2d');
          k.drawImage(g.renderer.domElement, 0, 0, 96, 54);
          return k.getImageData(0, 0, 96, 54).data;
        };
      P.start(-4231, 331, 6.1, 15);
      for (let i = 0; i < 105; i++) {
        Object.assign(P.rider.input, { tuck: i < 60 ? 1 : 0, brake: i < 60 ? 0 : 1, steer: i < 42 ? 0 : 0.5 });
        g.sim(1 / 60);
        if (i > 80) {
          await raf();
          g.frame();
        }
      }
      const on = look();
      g.powder.mesh.visible = g.powder.shade.visible = g.spray.mesh.visible = false;
      for (let i = 0; i < 12; i++) {
        await raf();
        g.frame();
      }
      const off = look();
      g.spray.mesh.visible = true;
      let n = 0;
      for (let i = 0; i < on.length; i += 4) n += Math.max(...[0, 1, 2].map(j => Math.abs(on[i + j] - off[i + j]))) > 9;
      return +((400 * n) / on.length).toFixed(1);
    });
if (powder !== null && powder < 6)
  bad.push(`a hard stop throws no visible snow: it changes ${powder} % of the picture, at least 6 wanted (src/snow/powder.js)`);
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
