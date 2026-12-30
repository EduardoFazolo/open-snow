// The same view of the clouds drawn several ways, in one go.  bash tools/turn.sh node tools/check/heaps.mjs <port> <prefix> <day> title|x:z:heading[:up[:height]] <hour,hour> ['js;;js' run on `c` (game.clouds) before each picture] [x,y,w,h to cut out]
// up: degrees over level, height: metres above the sea (else he stands there and it is the game's own camera). SWING=4: the eye comes up from below by so many degrees a picture: new sky must come in soft, never in squares. MOUNTAIN=zermatt: another mountain. FPS=100: as on a machine that fast, where not every picture looks at the sky anew.
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
const [, , port, pre, day = 'bright', spots = 'title', hours = '13', ways = '', cut] = process.argv;
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--enable-dawn-features=allow_unsafe_apis', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1512, height: 900, deviceScaleFactor: 1 } });
const p = await b.newPage(), seen = new Set();
await p.evaluateOnNewDocument(() => (window.WebSocket = class { addEventListener() {} close() {} send() {} })); // somebody saves a file: the page stays
const say = s => { s = String(s).slice(0, 700); if (seen.size < 9 && !seen.has(s) && !/404/.test(s)) { seen.add(s); console.log('ERR', s); } }; // prettier-ignore
p.on('pageerror', e => say(e.stack ?? e));
p.on('console', m => ['error', 'warn'].includes(m.type()) && /clouds|WGSL|valid|Error/i.test(m.text()) && say(m.text()));
const end = async code => { await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit(code); }; // prettier-ignore
try {
  await p.goto(`http://localhost:${port}/?test&scale=0.85&hour=${hours.split(',')[0]}&day=${day}${process.env.MOUNTAIN ? '&mountain=' + process.env.MOUNTAIN : ''}${process.env.QUERY ?? ''}`);
  await p.waitForFunction('window.game?.ready', { timeout: 60000 });
  await p.evaluate(fps => {
    if (!fps) return;
    const c = game.clouds, draw = c.draw; let t = performance.now(); // prettier-ignore
    c.draw = function (...a) { t += 1000 / fps; performance.now = () => t; try { return draw.apply(this, a); } finally { delete performance.now; } }; // prettier-ignore
  }, +(process.env.FPS ?? 0));
  for (const [k, spot] of spots.split(',').entries()) {
    await p.evaluate(async (day, spot) => {
      const g = game, { days } = await import('/src/weather.js'); // prettier-ignore
      g.weather.set(days[day]); g.weather.day = day; g.play.manual = true; // prettier-ignore
      window.view = window.seat = null;
      if (spot === 'title') return g.ui.show('title');
      const [x, z, h, up, high] = spot.split(':').map(Number);
      g.ui.show('ride'); (window.seat = () => g.play.start(x, z, (h * Math.PI) / 180, 8))(); // prettier-ignore
      document.getElementById('ui').style.display = 'none';
      if (up !== undefined) window.view = { x, z, h, up, high };
    }, day, spot);
    for (const hour of hours.split(',')) for (const [i, js] of ways.split(';;').entries()) {
      const r = await p.evaluate(async (hour, js, swing) => {
        const g = game, c = g.clouds, over = window.view; // prettier-ignore
        g.setHour(hour);
        window.seat?.(); // every way from the same spot
        new Function('c', 'g', js)(c, g);
        for (let i = 0, wait = 0; i < 60; i++) {
          if (i === 20 && c.wanted && (c.seen < 1 || c.now !== c.wanted) && !c.off && !c.none && wait++ < 300) i--; // the sky is still being made
          await new Promise(requestAnimationFrame);
          g.sim(1 / 60); // also when the eye is put elsewhere below: the clouds, the star of the sun and much else follow its clock
          if (i === 4) g.terrain.light(g.sky, g.renderer, true);
          if (over && i >= 4) {
            const cam = g.cam; // prettier-ignore
            cam.position.set(over.x, over.high ?? g.ground.height(over.x, over.z) + 2, over.z);
            cam.rotation.set(((over.up - swing * Math.min(59 - i, 8)) * Math.PI) / 180, (-over.h * Math.PI) / 180, 0, 'YXZ');
            cam.updateMatrixWorld();
          }
          g.frame();
        }
        return { at: g.cam.position.toArray().map(Math.round).join(), sky: JSON.stringify(c.now), walks: c.walks };
      }, +hour, js, +(process.env.SWING ?? 0));
      const [x, y, width, height] = cut?.split(',').map(Number) ?? [0, 0, 1512, 900], path = `shots/${pre}_${k}_${hour}_${i}.jpg`; // prettier-ignore
      await p.screenshot({ path, type: 'jpeg', quality: 90, clip: { x, y, width, height } });
      console.log(path, r.at, i || k ? '' : r.sky, js, 'looks so far', r.walks);
    }
  }
} catch (e) {
  console.log('ERR', String(e).slice(0, 400));
  await end(1);
}
await end(0);
