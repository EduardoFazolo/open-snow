import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=800,450'],
  defaultViewport: { width: 800, height: 450 },
});
const p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e).slice(0, 200)));
await p.goto('http://localhost:5199/?test&scale=1&aa=0&hour=13');
await p.waitForFunction('window.game?.ready', { timeout: 40000 });
console.log(
  await p.evaluate(async () => {
    const g = game,
      T = g.terrain,
      slice = T.slice.bind(T),
      full = T.group.children.map(m => m.geometry.index.count / 2),
      W = 400,
      H = 225,
      c = new OffscreenCanvas(W, H),
      k = c.getContext('2d', { willReadFrequently: true }),
      raf = () => new Promise(requestAnimationFrame);
    g.ui.show('ride');
    g.play.paused = true;
    g.play.figure.root.visible = false;
    g.spray.mesh.visible = false;
    g.shutter.value = 0;
    document.querySelector('#ui').style.opacity = 0;
    let seed = 7;
    const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
      bad = [],
      share = [];
    const snap = async () => {
      let d;
      for (let i = 0; i < 2; i++) {
        await raf();
        g.frame();
      }
      k.drawImage(g.renderer.domElement, 0, 0, W, H);
      return k.getImageData(0, 0, W, H).data;
    };
    for (let n = 0; n < 40; n++) {
      const x = -5500 + R() * 9000,
        z = -2500 + R() * 4500,
        up = [1.6, 4, 40, 400][n % 4],
        back = R() * 6.28,
        y = g.ground.height(x, z) + up;
      g.play.at.set(x + Math.sin(back) * 5, y - up, z + Math.cos(back) * 5);
      g.cam.position.set(x, y, z);
      g.cam.fov = 45 + R() * 45;
      g.cam.updateProjectionMatrix();
      const a = R() * 6.28,
        e = -1.45 + R() * 1.9;
      g.cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e));
      g.cam.rotateZ((R() - 0.5) * 0.8);
      g.cam.updateMatrixWorld();
      g.resort.update(0, g.cam.position);
      T.slice = slice;
      const s = await snap();
      if (Math.abs(e) < 0.6)
        share.push(T.group.children.reduce((q, m) => q + m.geometry.drawRange.count, 0) / full.reduce((a, b) => a + b, 0));
      T.slice = () => T.group.children.forEach((m, i) => m.geometry.setDrawRange(0, full[i]));
      const f = await snap(),
        f2 = await snap();
      let q = 0,
        calm = 0;
      for (let i = 0; i < s.length; i += 4) if (Math.abs(f2[i] - f[i]) + Math.abs(f2[i + 1] - f[i + 1]) > 60) calm++;
      for (let i = 0; i < s.length; i += 4) if (Math.abs(s[i] - f[i]) + Math.abs(s[i + 1] - f[i + 1]) > 60) q++;
      if (q > 40 + calm * 1.6) bad.push(`#${n} up ${up} pitch ${e.toFixed(2)}: ${q} px (control ${calm})`);
    }
    share.sort((a, b) => a - b);
    return `views with missing ground: ${bad.length} of 40 ${bad.join(' | ')}; ground drawn: middle ${(share[share.length >> 1] * 100).toFixed(0)} %`;
  }),
);
await b.close();
process.exit(0);
