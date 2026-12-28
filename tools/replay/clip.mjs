// A moving piece of the game through the film's lens. node tools/replay/clip.mjs <port> <film id> <from> <to> <out.mp4> [frames per second, 30]   seconds in the original film
import puppeteer from '../chrome.mjs';
import { spawn } from 'node:child_process';
const [, , port, id, a, z, out, rate = '30'] = process.argv, fps = +rate;
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1280,720'], defaultViewport: { width: 1280, height: 720 } });
const p = await b.newPage(), bad = m => { console.log('ERR', String(m).slice(0, 900)); setTimeout(() => process.exit(1), 500); };
p.on('pageerror', e => bad(e.stack ?? e)); p.on('console', m => m.type() === 'error' && bad(m.text()));
await p.goto(`http://localhost:${port}/?test&scale=1.4`); await p.waitForFunction('window.game?.ready', { timeout: 60000 }); await p.addStyleTag({ content: '#ui{opacity:0!important}' });
const t0 = await p.evaluate(async id => { const { decodeRide } = await import('/src/replay/format.js'); const r = decodeRide(await (await fetch(`/films/own/${id}.firn`)).arrayBuffer()); game.ui.show('ride'); game.play.manual = true; game.replay.start(r); return r.source.from_; }, id);
await p.evaluate(async (t, n) => { const g = game, raf = () => new Promise(requestAnimationFrame), q = g.replay.player; q.seek(Math.max(t - 0.5, 0)); for (let i = 0; i < 4000 && q.seeking; i++) { await raf(); g.sim(1 / 60); } g.terrain.light(g.sky, g.renderer, true); for (let i = 0; i < 30 - n; i++) { await raf(); g.sim(1 / 60); g.frame(); } }, a - t0, Math.round(60 / fps));
const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(fps), '-i', '-', '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] });
for (let i = 0; i < (z - a) * fps; i++) {
  const s = await p.evaluate(async n => { const g = game; for (let k = 0; k < n; k++) { await new Promise(requestAnimationFrame); g.sim(1 / 60); g.frame(); } const c = g.renderer.domElement, o = (window.__o ??= new OffscreenCanvas(1280, 720)); o.getContext('2d').drawImage(c, 0, 0, 1280, 720); /* before anything waits, or the canvas is already empty */ const u = new Uint8Array(await (await o.convertToBlob({ type: 'image/jpeg', quality: 0.96 })).arrayBuffer()); let t = ''; for (let k = 0; k < u.length; k += 32768) t += String.fromCharCode(...u.subarray(k, k + 32768)); return btoa(t); }, Math.round(60 / fps));
  if (!ff.stdin.write(Buffer.from(s, 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
}
ff.stdin.end(); await new Promise(r => ff.on('close', r)); await b.close(); process.exit(0);
