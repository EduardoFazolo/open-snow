// The pictures of the website, taken in the game from the seat of its title (src/lay.js works that out for any mountain): public/maps/<id>/wide.webp, tall.webp, card.webp.
//   bash tools/turn.sh node tools/site/pictures.mjs <port> <id> [hour] [folder] [wide,tall,card,map] [day]      half a minute; several hours, "9,15.5", give wide_9.webp ... to choose from
// card.webp is only made when there is none. "map" and "maptall" are the whole resort from above without a line on it, and still.json beside them says how to lay the runs of map.json over them
// (site/still.js): the matrix of the camera, and for every run which of its points can be seen from there.
import puppeteer from '../chrome.mjs';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
const [, , port, id = 'les-2-alpes', hours = '15.6', dir = `public/maps/${id}`, kinds = 'wide,tall,card', day = 'clear'] = process.argv,
  list = hours.split(',').map(Number),
  about = `public/maps/${id}/map.json`,
  { overview } = JSON.parse(readFileSync(`mountains/${id}/mountain.json`, 'utf8')),
  runs = existsSync(about) ? JSON.parse(readFileSync(about, 'utf8')).runs.map(r => r.pts) : [],
  still = existsSync(`${dir}/still.json`) ? JSON.parse(readFileSync(`${dir}/still.json`, 'utf8')) : {},
  SIZE = { wide: [1920, 1080, 4 / 3, 80], tall: [540, 1170, 2, 78], card: [960, 640, 1, 82], map: [1440, 900, 1.5, 80], maptall: [540, 1170, 2, 78] }; // width, height, dots to a point, quality
mkdirSync(dir, { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 110000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 960, height: 640 } });
try {
  const p = await b.newPage(),
    wait = ms => new Promise(r => setTimeout(r, ms));
  p.on('pageerror', e => console.log('ERR ' + (e.stack ?? e)));
  await p.goto(`http://localhost:${port}/?mountain=${id}&hour=${list[0]}&day=${day}&level=ultra&people=0`);
  await p.waitForFunction("window.game?.ready && document.querySelector('#ui.ready')", { timeout: 90000 });
  await p.addStyleTag({ content: '#ui,#load{display:none!important}' });
  for (const kind of kinds.split(',')) {
    const [width, height, deviceScaleFactor, quality] = SIZE[kind];
    if (kind === 'card' && list.length < 2 && existsSync(`${dir}/card.webp`)) continue;
    await p.setViewport({ width, height, deviceScaleFactor });
    const map = kind.startsWith('map');
    await p.evaluate(m => game.ui.show(m ? 'map' : 'title'), map);
    if (map) {
      await p.waitForFunction('!game.ui.sight.flying', { timeout: 15000 });
      still[kind] = await p.evaluate(frame, runs, kind === 'maptall' ? { left: -0.8, right: 0.8, top: 0.66, bottom: -0.36, along: true } : { left: -0.2, right: 0.86, top: 0.7, bottom: -0.86, a: overview?.a ?? 0 });
    }
    for (const hour of list) {
      await p.evaluate(h => { game.setHour(h); game.terrain.light(game.sky, game.renderer, true); }, hour); // prettier-ignore
      await wait(map ? 3500 : 2600); // shadows, clouds and the sharp picture come together
      const path = `${dir}/${kind}${list.length > 1 ? '_' + hour : ''}.webp`;
      await p.screenshot({ path, type: 'webp', quality });
      console.log(path, (statSync(path).size / 1024) | 0, 'KB');
    }
  }
  if (kinds.includes('map')) writeFileSync(`${dir}/still.json`, JSON.stringify(still));
} finally {
  await Promise.race([b.close(), wait5()]);
}
/** Holds the camera so that every run lies in the given part of the picture (-1..1 each way), as near as that allows. along: the way up the mountain runs up the picture, for a phone. */
function frame(runs, { left, right, top, bottom, along, a }) {
  const { cam, ground, ui } = game, { atan2, sin, cos, hypot, max } = Math, // prettier-ignore
    all = runs.flat(),
    mean = (P, k) => P.reduce((s, q) => s + q[k], 0) / P.length,
    high = mean(all, 1),
    at = [0, 2].map(k => mean(all, k)), sum = f => all.reduce((s, q) => s + f(q[0] - at[0], q[2] - at[1]), 0), // prettier-ignore
    axis = atan2(2 * sum((x, z) => x * z), sum((x, z) => x * x - z * z)) / 2, // the way the resort is longest, turned so that it goes uphill
    up = Math.sign(all.reduce((s, q) => s + (cos(axis) * (q[0] - at[0]) + sin(axis) * (q[2] - at[1])) * (q[1] - high), 0)) || 1,
    s = { x: at[0], z: at[1], d: 7000, a: along ? atan2(cos(axis) * up, -sin(axis) * up) : a, p: along ? 0.9 : 0.7 };
  Object.assign(ui.sight, { mode: 'rest', still: true, flight: null }); // it holds still and leaves the camera where it is put
  cam.fov = along ? 58 : 50;
  cam.updateProjectionMatrix();
  const place = () => {
      const y = ground.height(s.x, s.z), c = cos(s.p); // prettier-ignore
      cam.position.set(s.x - sin(s.a) * c * s.d, y + sin(s.p) * s.d, s.z + cos(s.a) * c * s.d);
      cam.lookAt(s.x, y, s.z);
      cam.updateMatrixWorld();
      return cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse).elements;
    },
    put = (m, [x, y, z]) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w]; }; // prettier-ignore
  let m;
  for (let i = 0; i < 60; i++) {
    m = place();
    if (all.some(([x, y, z]) => m[3] * x + m[7] * y + m[11] * z + m[15] < s.d * 0.15)) { s.d *= 1.25; continue; } // prettier-ignore, a run beside or behind the camera has no place in the picture: step back first
    const P = all.map(q => put(m, q)), box = [0, 1].map(k => { const v = P.map(q => q[k]).sort((a, b) => a - b); return [v[(v.length * 0.07) | 0], v[(v.length * 0.93) | 0]]; }); // prettier-ignore, one run far off does not push all others away
    s.d *= max((box[0][1] - box[0][0]) / (right - left), (box[1][1] - box[1][0]) / (top - bottom)) ** 0.5;
    const r = ((box[0][0] + box[0][1] - left - right) / 2) * s.d * 0.3 * cam.aspect, f = ((box[1][0] + box[1][1] - top - bottom) / 2) * s.d * 0.4; // prettier-ignore
    s.x += cos(s.a) * r + sin(s.a) * f;
    s.z += sin(s.a) * r - cos(s.a) * f;
  }
  m = place();
  const sees = ([x, , z]) => {
    const y = ground.height(x, z) + 6, o = cam.position, [dx, dy, dz] = [o.x - x, o.y - y, o.z - z], L = hypot(dx, dy, dz); // prettier-ignore
    for (let t = 30; t < L; t = t * 1.25 + 8) if (ground.height(x + (dx * t) / L, z + (dz * t) / L) > y + (dy * t) / L + 6) return 0;
    return 1;
  };
  return { m: [...m].map(v => +v.toPrecision(7)), view: s, seen: runs.map(r => r.map(sees).join('')) };
}
function wait5() {
  return new Promise(r => setTimeout(r, 5000));
}
process.exit();
