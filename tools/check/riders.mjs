// How the other people ride, from right behind them, as the camera follows the player: bash tools/turn.sh node tools/check/riders.mjs <port> <prefix> [board|ski] [how many] ['&day=clear']
// Six moments of a turn for each one; pictures: shots/<prefix>_riders.jpg
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, kind = 'board', many = '3', query = '&day=clear'] = process.argv;
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 700, height: 700 } });
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=1${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 60000 });
  const jpg = await p.evaluate(async (kind, many) => {
    const g = game, P = g.play, R = g.resort, E = g.cam, raf = () => new Promise(requestAnimationFrame);
    g.ui.show('ride'); P.manual = true; g.setHour(12); P.start(-4231, 331, 6.1, 0); P.paused = true; P.figure.root.visible = false;
    E.position.set(-4231, g.ground.height(-4231, 331) + 2, 331);
    for (let i = 0; i < 100; i++) R.update(1 / 10, E.position);
    const c = new OffscreenCanvas(6 * 420, many * 420), k = c.getContext('2d');
    const near = R.people.flow.people.filter(q => q.alive && q.state === 'ride' && !!q.ski === (kind === 'ski') && !q.small && q.v > 5).sort((a, b) => Math.hypot(a.x + 4231, a.z - 331) - Math.hypot(b.x + 4231, b.z - 331)).slice(0, many);
    g.terrain.light(g.sky, g.renderer, true);
    let yaw = 0;
    for (const [row, q] of near.entries()) for (let n = 0; n < 6; n++) {
      if (!n) yaw = q.yaw;
      for (let i = 0; i < 24; i++) {
        R.update(1 / 60, E.position);
        yaw += Math.atan2(Math.sin(q.yaw - yaw), Math.cos(q.yaw - yaw)) * 0.03;
        const x = q.x - 3.4 * Math.sin(yaw), z = q.z + 3.4 * Math.cos(yaw), y = g.ground.height(q.x, q.z); // the eye goes along behind him, a little lazily
        P.at.set(x, y, z);
        E.position.set(x, Math.max(g.ground.height(x, z) + 1.1, y + 1.6), z); E.fov = 45; E.updateProjectionMatrix(); E.lookAt(q.x, y + 0.75, q.z); E.updateMatrixWorld();
        if (i < 15) continue;
        if (i === 15) R.castShadows(g.renderer, g.sky.sunDirection ?? g.terrain.sunDir.value, E.position, true);
        await raf(); g.frame();
      }
      k.drawImage(g.renderer.domElement, n * 420, row * 420, 420, 420);
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
    }
    const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.93 })).arrayBuffer()); let t = '';
    for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768));
    return btoa(t);
  }, kind, +many);
  writeFileSync(`shots/${pre}_riders.jpg`, Buffer.from(jpg, 'base64')); console.log(`shots/${pre}_riders.jpg`);
} finally { await b.close(); }
