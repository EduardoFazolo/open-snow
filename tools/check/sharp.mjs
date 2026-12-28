// How sharp is the picture while he rides? The same ride twice: as the game shows it, and the truth, the same moment painted at every dot of the screen and laid over itself 28 times.
//   bash tools/turn.sh node tools/check/sharp.mjs <port> <prefix> [place,place] ['&query']      THIRD=1: from behind, in a turn
// Prints for each place how much of the truth's fine detail is there (1 = all of it) and how far it is the same detail (1 = to the dot), finer than 2, 4 and 8 dots. Pictures: shots/<prefix>_<place>.png and _truth.png.
// Look at the trees and thin poles at full size too: numbers do not say whether an edge draws combs or leaves a ghost.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre = 'sharp', only = 'cretes,forest,village', query = ''] = process.argv, third = !!process.env.THIRD;
// x, z, heading in degrees, km/h, hour
const places = { cretes: [-3980, 695, 352, 60, 14], forest: [-4700, 900, 270, 45, 13], village: [-5901, 78, 180, 18, 12.5] };
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1512, height: 860, deviceScaleFactor: 2 } });
const shots = {};
for (const truth of [false, true]) {
  const p = await b.newPage();
  p.on('pageerror', e => (console.log('ERR', String(e).slice(0, 300)), process.exit(1)));
  await p.goto(`http://localhost:${port}/?test&day=clear${third ? '' : '&people=0'}${truth ? '&finer=1' : ''}${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 60000 });
  for (const name of only.split(',')) {
    const shot = await p.evaluate(async ([x, z, head, kmh, hour], truth, third) => {
      const g = game, P = g.play, r = P.rider, done = () => g.renderer.backend.device.queue.onSubmittedWorkDone(), step = async t => { r.input.tuck = 0; r.input.steer = third ? 0.6 : 0; g.sim(t); await new Promise(requestAnimationFrame); g.frame(); };
      let seed = 7;
      Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      g.ui.show('ride'); P.manual = true; if (P.first === third) P.toggleView();
      document.querySelector('#ui').style.opacity = 0;
      const { smooth, scene } = g.size, { finer } = g.terrain, rest = g.aa.mayRest;
      P.start(x, z, (head * Math.PI) / 180, kmh / 3.6); g.setHour(hour); g.terrain.light(g.sky, g.renderer, true);
      for (let i = 0; i < 45; i++) { await step(1 / 75); if (i % 10 === 0) await done(); }
      if (truth) {
        g.aa.mayRest = false; g.size.smooth = 2; g.resize(); g.sharp(1); g.terrain.finer = 1;
        for (let i = 0; i < 28; i++) { await step(0); if (i % 10 === 0) await done(); }
      }
      const c = new OffscreenCanvas(g.renderer.domElement.width, g.renderer.domElement.height); c.getContext('2d').drawImage(g.renderer.domElement, 0, 0);
      if (truth) { g.aa.mayRest = rest; g.size.smooth = smooth; g.resize(); g.sharp(scene); g.terrain.finer = finer; }
      return URL.createObjectURL(await c.convertToBlob({ type: 'image/png' }));
    }, places[name], truth, third);
    const data = await p.evaluate(async u => { const a = new Uint8Array(await (await fetch(u)).arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); }, shot);
    writeFileSync(`shots/${pre}_${name}${truth ? '_truth' : ''}.png`, Buffer.from(data, 'base64'));
    (shots[name] ??= []).push(data);
  }
  if (!truth) { await p.close(); continue; }
  for (const [name, two] of Object.entries(shots)) {
    const says = await p.evaluate(async two => {
      const grey = async (data, soft) => {
        const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob()), c = new OffscreenCanvas(im.width, im.height), k = c.getContext('2d', { willReadFrequently: true });
        k.filter = soft ? `blur(${soft}px)` : 'none'; k.drawImage(im, 0, 0);
        const d = k.getImageData(0, 0, im.width, im.height).data; return Float32Array.from({ length: d.length / 4 }, (_, i) => 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]);
      }, out = [], plain = await Promise.all(two.map(d => grey(d)));
      for (const dots of [2, 4, 8]) {
        const [a, t] = await Promise.all(two.map(async (d, n) => (await grey(d, dots / 2)).map((v, i) => plain[n][i] - v))); let aa = 0, tt = 0, at = 0;
        for (let i = 0; i < a.length; i++) { aa += a[i] * a[i]; tt += t[i] * t[i]; at += a[i] * t[i]; }
        out.push(`${dots} dots: ${Math.sqrt(aa / tt).toFixed(2)} there, ${(at / Math.sqrt(aa * tt)).toFixed(2)} the same`);
      }
      return out.join('   ');
    }, two);
    console.log(name.padEnd(9), says);
  }
}
await Promise.race([b.close(), new Promise(d => setTimeout(d, 4000))]);
process.exit();
