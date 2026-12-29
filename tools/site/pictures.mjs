// The pictures of the website, taken in the game from the seat of its title (src/lay.js works that out for any mountain): public/maps/<id>/wide.webp, tall.webp, card.webp.
//   bash tools/turn.sh node tools/site/pictures.mjs <port> <id> [hour] [folder] [wide,tall,card,map] [day]      half a minute; several hours, "9,15.5", give wide_9.webp ... to choose from
// card.webp is only made when there is none, map.webp (runs and names on it, as in the game) only when it is asked for.
import puppeteer from '../chrome.mjs';
import { existsSync, mkdirSync, statSync } from 'node:fs';
const [, , port, id = 'les-2-alpes', hours = '15.6', dir = `public/maps/${id}`, kinds = 'wide,tall,card', day = 'clear'] = process.argv,
  list = hours.split(',').map(Number),
  SIZE = { wide: [1920, 1080, 4 / 3, 80], tall: [540, 1170, 2, 78], card: [960, 640, 1, 82], map: [1440, 900, 1.5, 80], maptall: [540, 1170, 2, 78] }; // width, height, dots to a point, quality
mkdirSync(dir, { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 110000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 960, height: 640 } });
try {
  const p = await b.newPage(),
    wait = ms => new Promise(r => setTimeout(r, ms));
  p.on('pageerror', e => console.log('ERR ' + (e.stack ?? e)));
  await p.goto(`http://localhost:${port}/?mountain=${id}&hour=${list[0]}&day=${day}&level=ultra&people=0`);
  await p.waitForFunction("window.game?.ready && document.querySelector('#ui.ready')", { timeout: 90000 });
  await p.addStyleTag({ content: '#ui{opacity:0!important}#ui.map{opacity:1!important}#ui.map>:not(#map):not(#shade),#ui.map #head,#ui.map #keys{display:none!important}#load{display:none!important}' });
  for (const kind of kinds.split(',')) {
    const [width, height, deviceScaleFactor, quality] = SIZE[kind];
    if (kind === 'card' && list.length < 2 && existsSync(`${dir}/card.webp`)) continue;
    await p.setViewport({ width, height, deviceScaleFactor });
    const map = kind.startsWith('map');
    await p.evaluate(m => { document.querySelector('#ui').classList.toggle('map', m); game.ui.show(m ? 'map' : 'title'); }, map); // prettier-ignore
    if (map) await p.waitForFunction('!game.ui.sight.flying', { timeout: 15000 });
    for (const hour of list) {
      await p.evaluate(h => { game.setHour(h); game.terrain.light(game.sky, game.renderer, true); }, hour); // prettier-ignore
      await wait(map ? 3500 : 2600); // shadows, clouds and the sharp picture come together
      const path = `${dir}/${kind}${list.length > 1 ? '_' + hour : ''}.webp`;
      await p.screenshot({ path, type: 'webp', quality });
      console.log(path, (statSync(path).size / 1024) | 0, 'KB');
    }
  }
} finally {
  await Promise.race([b.close(), wait5()]);
}
function wait5() {
  return new Promise(r => setTimeout(r, 5000));
}
process.exit();
