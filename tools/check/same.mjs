// Is the picture still the same, dot for dot? For changes that must not be seen: moved code, numbers that now come from a file.
//   bash tools/turn.sh node tools/check/same.mjs <port> before          before the change: pictures of a dozen seats and the text of every program of the chip
//   bash tools/turn.sh node tools/check/same.mjs <port> after before    after it: the same again, compared with the first
//   ... after before,again                                              the best of several runs of the old code
//   ... after before title,forest                                       only these seats (they must be compared with a run of the same seats)
// The picture is put together from many, each a little aside: two runs of the same code may end in another step of that and then differ by a faint grain (a third of the dots by 1 or 2, a few by 30). So make two runs
// before the change; what differs from both, look at.
// Time, dice and crowd are held still, so two runs of the same code give the same dots. Everything lands in shots/same_<name>/.
import puppeteer from '../chrome.mjs';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const [, , port, name, old, only, query = ''] = process.argv,
  dir = `shots/same_${name}`;
// x z up heading pitch hour, in degrees, metres and hours; or a word for a screen
const SEATS = {
  title: 'title',
  map: 'map',
  glacier: [2440, 40, 1.8, 200, -8, 10.5],
  summit: [-4225, -300, 3, 200, 0, 12.5],
  summitwest: [-4150, -420, 6, 235, -8, 15],
  middle: [-3985, 770, 4, 190, -2, 12],
  toura: [-2125, 860, 5, 60, -2, 11],
  hall: [-5760, -400, 1.8, 75, 4, 12.5],
  plaza: [-5880, 190, 1.8, 40, 6, 13],
  village: [-5901, 78, 1.7, 180, 4, 12.5],
  night: [-5901, 78, 1.7, 180, 4, 21],
  forest: [-4700, 900, 7, 270, -5, 13],
  line: [-5000, -700, 5, 300, 2, 14],
  park: [-1900, 1980, 5, 200, -8, 13],
  valley: [-4231, 331, 60, 300, -9, 9.6],
  meije: [6000, 1500, 30, 75, -4, 14.5],
};
/** Runs before anything else: the text of every program, and a clock and dice that do the same every time once the game stands. */
function listen() {
  window.programs = [];
  const make = GPUDevice.prototype.createShaderModule;
  GPUDevice.prototype.createShaderModule = function (d) {
    window.programs.push(d.code);
    return make.call(this, d);
  };
  let seed = 7;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  window.dice = () => (seed = 7);
}
async function seat([name, s]) {
  const g = game, P = g.play, raf = () => new Promise(requestAnimationFrame), air = globalThis.newSnow?.layers ? globalThis.newSnow : null, airs = air?.layers,
    flying = [g.powder.mesh, g.powder.shade, g.powder.glass, g.spray.mesh],
    settle = async n => { for (let i = 0; i < 400 && (i < n || g.terrain.walls?.waiting || g.terrain.tick.value !== 60); i++) await one(); },
    one = async () => {
      await raf();
      for (const o of flying) o.visible = false;
      if (air) (air.fast = true), (air.layers = []);
      if (Array.isArray(s)) hold();
      g.frame();
    },
    crowd = () => {
      const f = g.resort.people?.flow;
      dice();
      if (!f) return;
      f.rnd = Math.random;
      for (const r of f.runs) r.line = null;
      for (const p of f.people) p.alive = false;
      f.at = null;
      const { street } = g.resort.people;
      if (street) (street.rnd = Math.random), (street.at = null);
    },
    hold = () => {
      const [x, z, up, turn, pitch] = s, a = (turn * Math.PI) / 180, e = (pitch * Math.PI) / 180, y = g.ground.height(x, z) + up;
      P.at.set(x, y, z);
      g.cam.position.set(x, y, z);
      g.cam.fov = 71;
      g.cam.updateProjectionMatrix();
      g.cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e));
      g.cam.updateMatrixWorld();
    };
  P.manual = true;
  P.time = 100;
  g.resort.time = 100;
  dice();
  if (s === 'title') g.ui.show('title'), g.ui.onIdle();
  else if (s === 'map') (g.ui.whole = true), g.ui.show('map');
  else {
    g.ui.show('ride');
    P.start(s[0], s[1], (s[3] * Math.PI) / 180, 0);
    P.figure.root.visible = false;
    hold();
    g.setHour(s[5]);
  }
  P.paused = true;
  g.resort.update(0, g.cam.position, g.cam);
  g.terrain.light(g.sky, g.renderer, true);
  crowd();
  await settle(30);
  if (s === 'map') for (let i = 0; i < 90; i++) g.sim(1 / 60), await one();
  g.resort.castShadows(g.renderer, g.sky.key, g.cam.position, true);
  crowd();
  await settle(80);
  await one();
  const c = g.renderer.domElement, full = new OffscreenCanvas(c.width, c.height), draw = full.getContext('2d');
  draw.drawImage(c, 0, 0);
  if (s === 'map') draw.drawImage(document.querySelector('#map canvas'), 0, 0, c.width, c.height);
  const file = new Uint8Array(await (await full.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let text = '';
  for (let i = 0; i < file.length; i += 8192) text += String.fromCharCode(...file.subarray(i, i + 8192));
  if (air) air.layers = airs;
  P.figure.root.visible = true;
  P.paused = false;
  return btoa(text);
}
/** How many dots differ, and by how much at most. */
async function differ(a, b) {
  const [x, y] = await Promise.all([a, b].map(async f => {
    const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + f)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext('2d');
    c.drawImage(i, 0, 0);
    return c.getImageData(0, 0, i.width, i.height).data;
  }));
  let n = 0, most = 0;
  for (let i = 0; i < x.length; i += 4) {
    const d = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]));
    if (d) n++, (most = Math.max(most, d));
  }
  return { n, most, of: x.length / 4 };
}
mkdirSync(dir, { recursive: true });
const browser = await puppeteer.launch({ headless: true, protocolTimeout: 240000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1200,750'], defaultViewport: { width: 1200, height: 750 } }),
  p = await browser.newPage();
let bad = 0;
p.on('pageerror', e => (bad++, console.log('ERR', String(e.stack ?? e).slice(0, 500))));
p.on('console', m => m.type() === 'error' && (bad++, console.log('said:', m.text().slice(0, 500))));
await p.evaluateOnNewDocument(listen);
await p.goto(`http://localhost:${port}/?test&scale=1&day=clear${query}`);
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
for (const [n, s] of Object.entries(SEATS)) {
  if (only && !only.split(',').includes(n)) continue;
  const file = await p.evaluate(seat, [n, s]), was = (old?.split(',') ?? []).map(o => `shots/same_${o}/${n}.png`).filter(existsSync);
  writeFileSync(`${dir}/${n}.png`, file, 'base64');
  if (!was.length) { console.log(n); continue; }
  let d = null;
  for (const w of was) { const e = await p.evaluate(differ, readFileSync(w, 'base64'), file); if (!d || e.n < d.n) d = e; }
  if (d.n) bad++;
  console.log(n, d.n ? `${d.n} of ${d.of} dots differ, at most by ${d.most} of 255` : 'the same');
}
const codes = [...new Set((await p.evaluate('window.programs')).map(c => createHash('sha1').update(c).digest('hex').slice(0, 12) + ' ' + c.length))].sort();
writeFileSync(`${dir}/programs.txt`, codes.join('\n'));
if (old && !only) {
  const was = new Set(readFileSync(`shots/same_${old.split(',')[0]}/programs.txt`, 'utf8').split('\n')), now = new Set(codes);
  console.log(`programs: ${now.size}, new ${codes.filter(c => !was.has(c)).length}, gone ${[...was].filter(c => !now.has(c)).length}`);
} else console.log(`programs: ${codes.length}`);
await browser.close();
process.exit(bad ? 1 : 0);
