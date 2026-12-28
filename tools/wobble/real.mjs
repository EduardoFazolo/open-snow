// The page as he opens it (no ?test, its own loop, real keys): title, ride, first person, a smaller and a larger window, on foot, the mountain from above, pause, a film and back. Does it go on drawing, without an error?
//   bash tools/turn.sh node tools/wobble/real.mjs <port> <prefix> ['&between=1'] [at x,z,compass]      pictures: shots/<prefix>_<step>.jpg
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
const [, , port, pre, query = '', at = '-4231,331,350'] = process.argv, bad = [], rest = ms => new Promise(r => setTimeout(r, ms));
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1512, height: 860, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage();
  p.on('pageerror', e => bad.push(String(e.stack ?? e).slice(0, 400)));
  p.on('console', m => (m.type() === 'error' || /invalid|error/i.test(m.text())) && !/404|WebSocket|favicon/.test(m.text()) && bad.push(m.text().slice(0, 500)));
  await p.goto(`http://localhost:${port}/?at=${at}&hour=14.5&day=clear${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 95000 });
  await rest(1500);
  /** Counts the pictures of a second and a half, and keeps one. */
  const step = async (name, before) => {
    const was = bad.length; await before?.(); await rest(700);
    const n = await p.evaluate(() => new Promise(done => { const g = game, old = g.next; let n = 0, slow = 0, last = 0; const t0 = performance.now(); g.next = dt => { old(dt); const t = performance.now(); if (last) slow = Math.max(slow, t - last); last = t; n++; if (t - t0 > 1500) { g.next = old; done([(n * 1000) / (t - t0), slow, g.between?.on]); } }; setTimeout(() => done([0, 0, g.between?.on]), 9000); }));
    await p.screenshot({ path: `shots/${pre}_${name}.jpg`, type: 'jpeg', quality: 88 });
    console.log(`${name.padEnd(8)} ${n[0].toFixed(0).padStart(4)} FPS, longest wait ${n[1].toFixed(0)} ms${n[2] ? ', in between' : ''}${bad.length > was ? '   ERRORS' : ''}`);
  };
  await step('title');
  await step('ride', async () => { await p.evaluate(() => { game.ui.show('ride'); game.play.paused = false; }); await p.keyboard.down('KeyW'); await rest(2500); });
  await step('turn', () => p.keyboard.down('KeyA'));
  await p.keyboard.up('KeyA');
  await step('first', () => p.keyboard.press('KeyV'));
  await p.keyboard.press('KeyV');
  await step('small', () => p.setViewport({ width: 1100, height: 700, deviceScaleFactor: 2 }));
  await step('large', () => p.setViewport({ width: 1512, height: 860, deviceScaleFactor: 2 }));
  await p.keyboard.up('KeyW');
  await step('foot', async () => { await p.evaluate(() => { const g = game, P = g.play, q = P.at; P.start(q.x, q.z, 0, 0); P.toggleWalk(); P.walker.place(q.x, q.z, 0); }); await p.keyboard.down('KeyW'); });
  await p.keyboard.up('KeyW');
  await step('map', () => p.keyboard.press('KeyM'));
  await p.keyboard.press('KeyM'); await rest(2500);
  await step('again');
  await step('film', () => p.evaluate(async () => {
    const list = await (await fetch('/films/index.json')).json(), { decodeRide } = await import('/src/replay/format.js');
    game.replay.start(decodeRide(await (await fetch(`/films/${list[0].id}.firn`)).arrayBuffer()));
  }));
  console.log([...new Set(bad)].join('\n') || 'no errors');
} catch (e) { console.log('FAILED', String(e.message ?? e).slice(0, 400)); } finally { await Promise.race([b.close(), rest(5000)]); }
process.exit(0);
