// The first screen of the website, by rule: which mountain, from where, at what hour, and its still picture, which stands there with the first byte and in whose place the living map comes up.
//   bash tools/turn.sh node tools/site/front.mjs <port> [id]      half a minute. Run it after a mountain was added or baked anew; an id leaves the choice of the mountain out
// The summit: of all mountains that are ready the one that stands highest over the land 1.2 km round it. The eye: on the line from the resort's first village, as far off as makes the summit fill a third of the picture.
// The hour: first or last light, whichever comes more from the side. Writes site/front.json, public/maps/<id>/front.webp, fronttall.webp (the views) and lines.svg (the summit as lines of equal height).
import puppeteer from '../chrome.mjs';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { sunAt } from '../../site/map/light.js';
import { lines } from './lines.mjs';
const [port, only] = process.argv.slice(2),
  ready = JSON.parse(readFileSync('site/ready.json', 'utf8')).filter(m => !only || m.id === only),
  { atan2, sin, cos, round, PI, abs } = Math,
  RING = 1200,
  SHAPE = { wide: { file: 'front.webp', width: 3120, height: 1200, lens: 32 }, tall: { file: 'fronttall.webp', width: 1240, height: 2000, lens: 42 } }; // the shapes stand in site/home.css too: a picture never shows less than the screen
const b = await puppeteer.launch({ headless: true, args: ['--use-angle=metal', '--mute-audio'] });
const page = async (viewport, q) => {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('page:', e.message));
  await p.setViewport(viewport);
  await p.goto(`http://localhost:${port}/tools/map/try.html?words=0&${new URLSearchParams(q)}`);
  await p.waitForFunction('window.ready', { timeout: 40000 });
  return p;
};
try {
  // ---- which summit
  const tops = await Promise.all(ready.map(async m => {
    const p = await page({ width: 400, height: 300 }, { m: m.id }),
      { peaks, places } = JSON.parse(readFileSync(`public/maps/${m.id}/map.json`, 'utf8')),
      rises = await p.evaluate((peaks, r) => peaks.map(s => s.y - Array.from({ length: 24 }, (_, i) => map.tiles.height(s.x + Math.cos((i * Math.PI) / 12) * r, s.z + Math.sin((i * Math.PI) / 12) * r)).reduce((a, h) => a + h / 24, 0)), peaks, RING); // prettier-ignore
    await p.close();
    const i = rises.indexOf(Math.max(...rises));
    return { m, s: peaks[i], rise: rises[i], from: places[0] };
  })); // prettier-ignore
  tops.sort((a, b) => b.rise - a.rise);
  for (const t of tops) console.log(`${t.m.name}: ${t.s.name}, ${round(t.rise)} m over the land round it`);
  const { m, s, rise, from } = tops[0],
    { runs, lifts, ...about } = JSON.parse(readFileSync(`public/maps/${m.id}/map.json`, 'utf8')),
    a = atan2(s.x - from.x, from.z - s.z),
    near = rise * 0.72,
    view = { x: round(s.x - sin(a) * near), z: round(s.z + cos(a) * near), d: round(rise * 4.9), a: +a.toFixed(3), p: 0.02 };
  // ---- which hour: the sun some degrees over the horizon, before noon and after it
  const up = (deg, step, h = 12) => { while (sunAt(h, about).up > deg) h += step; return h; }, // prettier-ignore
    side = h => abs(abs(atan2(sin((sunAt(h, about).round * PI) / 180 - a), cos((sunAt(h, about).round * PI) / 180 - a))) - 1.75),
    way = side(up(3, -0.02)) <= side(up(3, 0.02)) ? -0.02 : 0.02,
    front = { id: m.id, summit: s.name, hour: [+up(3.2, way).toFixed(2), +up(9.5, way).toFixed(2)], dusk: +up(-4.5, 0.02).toFixed(2), wide: { ...view, lens: SHAPE.wide.lens }, tall: { ...view, lens: SHAPE.tall.lens } };
  // ---- the pictures: the land with nothing where the sky is, so that the title can stand behind it, and the sky by itself, so small that it lies in the page
  await Promise.all(Object.entries(SHAPE).map(async ([kind, { file, width, height, lens }]) => {
    const p = await page({ width: width / 2, height: height / 2, deviceScaleFactor: 2 }, { m: m.id, lens, least: 0, hour: front.hour[0], ...view }), path = `public/maps/${m.id}/${file}`; // prettier-ignore
    await new Promise(r => setTimeout(r, 1200)); // the last tiles have faded in
    const shot = async sky => {
      await p.evaluate(async sky => {
        const picture = new OffscreenCanvas(1, 1), c = picture.getContext('2d'); // prettier-ignore
        (c.fillStyle = sky), c.fillRect(0, 0, 1, 1);
        map.sign(sky ? { picture, x: 0, y: 0, w: innerWidth, h: innerHeight } : null);
        if (!sky) map.tiles.choose = () => [];
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      }, sky);
      return `data:image/png;base64,${await p.screenshot({ type: 'png', encoding: 'base64' })}`;
    };
    front[kind].peak = await p.evaluate(s => { const o = [0, 0]; map.eye.put(s.x, s.y, s.z, o); return +(o[1] / innerHeight).toFixed(4); }, s); // prettier-ignore
    if (kind === 'wide') {
      const n = 300, size = rise * 4.6, h = await p.evaluate((x, z, n, size) => Array.from({ length: n * n }, (_, i) => map.tiles.height(x + ((i % n) / (n - 1) - 0.5) * size, z + (Math.floor(i / n) / (n - 1) - 0.5) * size)), s.x, s.z, n, size); // prettier-ignore
      const svg = lines(h, n, { step: 40, bold: 200 }), out = `public/maps/${m.id}/lines.svg`;
      writeFileSync(out, svg);
      console.log(out, round(svg.length / 1024), 'KB');
    }
    const [land, sky] = await p.evaluate(matte, await shot('#000'), await shot('#fff'), await shot(''));
    writeFileSync(path, Buffer.from(land.split(',')[1], 'base64'));
    front[kind].sky = sky;
    console.log(path, round(statSync(path).size / 1024), 'KB, its sky', sky.length, 'bytes');
    await p.close();
  })); // prettier-ignore
  writeFileSync('site/front.json', JSON.stringify(front, null, 1) + '\n');
} finally {
  await b.close();
}
/** In the page: from the land before a black and before a white sky, how much of every point is land, and its colour. */
async function matte(...urls) {
  const [black, white, sky] = await Promise.all(urls.map(async u => { const i = new Image(); i.src = u; await i.decode(); return i; })), // prettier-ignore
    { width: w, height: h } = black,
    sheet = (w, h, i) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true }); (c.imageSmoothingQuality = 'high'), c.drawImage(i, 0, 0, w, h); return c; }, // prettier-ignore
    c = sheet(w, h, black), a = c.getImageData(0, 0, w, h), b = sheet(w, h, white).getImageData(0, 0, w, h).data, d = a.data; // prettier-ignore
  for (let i = 0; i < d.length; i += 4) {
    const k = 1 - (b[i] - d[i] + b[i + 1] - d[i + 1] + b[i + 2] - d[i + 2]) / 765;
    if (k < 0.996) for (let j = 0; j < 3; j++) d[i + j] = k > 0.004 ? d[i + j] / k : 0;
    d[i + 3] = k < 0.996 ? k * 255 : 255;
  }
  c.putImageData(a, 0, 0);
  return [c.canvas.toDataURL('image/webp', 0.62), sheet(32, 128, sky).canvas.toDataURL('image/webp', 0.98)];
}
