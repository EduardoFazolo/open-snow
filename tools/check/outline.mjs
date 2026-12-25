// The outline of near ridges as the game draws them, for tools/check/outline.py to hold against the raw laser.
//   bash tools/turn.sh node tools/check/outline.mjs <port> <out.json> [c40a,...]     places come from the table in views.mjs
import puppeteer from 'puppeteer-core';
import { readFileSync, writeFileSync } from 'node:fs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [, , port, out, list] = process.argv,
  S = {};
for (const m of readFileSync('tools/check/views.mjs', 'utf8').matchAll(/^ {2}([cfgh]\d+[ab]): \['v', ([^\]]+)\]/gm))
  S[m[1]] = m[2].split(',').map(Number);
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'],
  defaultViewport: { width: 1600, height: 900 },
});
const p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
await p.goto(`http://localhost:${port}/?test&scale=1&aa=0&stones=0`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
const R = {};
for (const n of list ? list.split(',') : Object.keys(S))
  R[n] = await p.evaluate(async ([x, z, up, head, pitch]) => {
    const g = game,
      T = g.terrain,
      D = Math.PI / 180,
      c = new OffscreenCanvas(1600, 900),
      k = c.getContext('2d', { willReadFrequently: true }),
      out = {};
    g.ui.show('ride');
    document.querySelector('#ui').style.opacity = 0;
    g.play.paused = true;
    const scene = T.sheet.parent;
    if (!window.__bare) {
      T.blank();
      window.__bare = scene.children.slice();
    }
    window.__bare.forEach(o => (o.visible = o === T.sheet || o === T.floor));
    const y = g.ground.height(x, z) + up,
      a = head * D,
      e = pitch * D;
    for (const [n, v, w] of [
      ['blocks', 1, 1],
      ['laser', 0, 1],
      ['flat', 1, 0], // without the walls from the laser points
    ]) {
      T.blocks.value = v;
      if (T.walls) T.walls.on.value = w;
      for (let i = 0; i < 6; i++) {
        g.play.at.set(x, y, z);
        g.cam.position.set(x, y, z);
        g.cam.fov = 55;
        g.cam.updateProjectionMatrix();
        g.cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e));
        g.cam.updateMatrixWorld();
        await new Promise(requestAnimationFrame);
        g.frame();
      }
      k.drawImage(g.renderer.domElement, 0, 0);
      const d = k.getImageData(0, 0, 1600, 900).data,
        row = [];
      for (let i = 0; i < 1600; i += 2) {
        let j = 0;
        while (j < 900 && d[(j * 1600 + i) * 4 + 1] < 60) j++;
        row.push(j);
      }
      out[n] = row;
    }
    return { x, y, z, head, pitch, ...out };
  }, S[n]);
writeFileSync(out, JSON.stringify(R));
console.log(Object.keys(R).length, 'outlines');
await b.close();
process.exit(0);
