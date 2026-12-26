// On foot in the real game: sheets of eight moments, from the side, from behind, through his eyes ahead and down.
// bash tools/turn.sh node tools/check/walk.mjs <port> <prefix> [walk,run,turn,back,side] [side,behind,eyes,down,v] [x:z:heading] ['&query']
// v: the view the player gets with V. Pictures: shots/<prefix>_<what>_<view>.png
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('shots', { recursive: true });
const [, , port = 5231, pre = 'walk', whats = 'walk,run,turn', views = 'side,behind,eyes,down', place = '-4231:331:350', query = ''] = process.argv,
  [x, z, a] = place.split(':').map(Number);
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--mute-audio', '--window-size=1600,900', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])], defaultViewport: { width: 1600, height: 900 } }),
  p = await b.newPage();
let bad = 0;
p.on('pageerror', e => (bad++, console.log('ERR', String(e.stack ?? e).slice(0, 900))));
p.on('console', m => m.type() === 'error' && (bad++, console.log(m.text().slice(0, 1500))));
try {
  await p.goto(`http://localhost:${port}/?test&scale=0.85${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 110000 });
  await p.addStyleTag({ content: '#ui{opacity:0!important}' });
  for (const what of whats.split(',')) for (const view of views.split(',')) {
    const url = await p.evaluate(async (what, view, x, z, a) => {
      const g = game, P = g.play, raf = () => new Promise(requestAnimationFrame), D = Math.PI / 180, out = view === 'side' || view === 'behind', W = out ? 480 : 800, H = out ? 480 : 450, cols = out ? 4 : 2;
      const k = Object.assign(document.createElement('canvas'), { width: W * cols, height: H * (8 / cols) }), c = k.getContext('2d');
      g.ui.show('ride');
      P.manual = true;
      P.paused = false;
      if (P.ride) P.leaveLift(true);
      if (P.walking) P.toggleWalk();
      P.start(x, z, a * D, 0);
      P.toggleWalk();
      const w = P.walker, f = P.figure;
      w.place(x, z, a * D);
      w.pitch = view === 'down' ? -1.15 : 0;
      if (P.behind !== (view === 'v')) P.toggleView();
      const every = what === 'run' ? 5 : what === 'turn' ? 9 : 8, all = 100 + every * 8;
      for (let i = 0; i < all; i++) {
        Object.assign(w.input, { x: what === 'side' ? 1 : 0, y: what === 'back' ? -1 : what === 'turn' || what === 'side' ? 0 : 1, run: what === 'run' });
        if (what === 'turn' && i > 90) w.yaw += 2.6 / 60;
        g.sim(1 / 60);
        if (i < 70) continue; // the smoothing needs some twenty pictures
        if (out) {
          f.outside = true; // the game sets it back in every step
          f.headless(P.first);
          const h = a * D + (view === 'side' ? Math.PI / 2 : Math.PI), far = 2.9, cam = P.cam;
          cam.position.set(w.pos.x + Math.sin(h) * far, w.pos.y + 1.15, w.pos.z - Math.cos(h) * far);
          cam.position.y = Math.max(cam.position.y, g.play.ground.height(cam.position.x, cam.position.z) + 0.5);
          cam.lookAt(w.pos.x, w.pos.y + 0.85, w.pos.z);
        }
        await raf();
        g.frame();
        const n = (i - 100) / every;
        if (n >= 0 && Number.isInteger(n)) { const e = g.renderer.domElement, s = e.width / 1600; c.drawImage(e, out ? 380 * s : 0, out ? 30 * s : 0, out ? 840 * s : e.width, out ? 840 * s : e.height, (n % cols) * W, Math.floor(n / cols) * H, W, H); }
      }
      return k.toDataURL('image/png');
    }, what, view, x, z, a);
    const file = `shots/${pre}_${what}_${view}.png`;
    writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    console.log(file);
  }
} finally {
  await b.close();
}
process.exit(bad ? 1 : 0);
