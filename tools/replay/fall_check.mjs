// A real fall, recorded and shown again: how far is any joint from where it was? node tools/replay/fall_check.mjs <port>
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=960,540'], defaultViewport: { width: 960, height: 540 } });
const p = await b.newPage(), bad = [];
p.on('pageerror', e => bad.push(String(e.stack ?? e).slice(0, 500))); p.on('console', m => m.type() === 'error' && bad.push(m.text().slice(0, 500)));
await p.goto(`http://localhost:${process.argv[2]}/?test&scale=0.7`); await p.waitForFunction('window.game?.ready', { timeout: 60000 });
const r = await p.evaluate(async () => {
  const g = game, P = g.play, raf = () => new Promise(requestAnimationFrame), seen = []; g.ui.show('ride'); P.manual = true; P.start(-4231, 331, 6.1, 9); let t = 0, fell = 0;
  const now = () => { const m = {}; P.figure.root.updateMatrixWorld(true); P.figure.bones && Object.entries(P.figure.bones).forEach(([k, o]) => o?.getWorldPosition && (m[k] = o.getWorldPosition(new g.THREE.Vector3()).toArray())); return m; };
  for (let i = 0; i < 600; i++) { P.rider.input.tuck = 1; g.sim(1 / 60); if (i % 20 === 0) { await raf(); g.frame(); } t = g.replay.recorder.time; if (i === 90) P.figure.fall({}); if (P.figure.ragdoll.active) { fell++; if (fell % 25 === 12) seen.push([t, now(), P.figure.ragdoll.phase]); } else if (fell) break; }
  const ride = g.replay.recorder.snapshot(), out = []; g.replay.start(ride);
  for (const [at, m, phase] of seen) { const q = g.replay.player; q.paused = false; q.seek(at); for (let i = 0; i < 4000 && q.seeking; i++) { await raf(); g.sim(1 / 60); } q.paused = true; const n = now(); let worst = 0; for (const k in m) worst = Math.max(worst, Math.hypot(...m[k].map((v, i) => v - n[k][i]))); out.push([+at.toFixed(2), phase, +(worst * 1000).toFixed(1)]); }
  return { frames: fell, falls: ride.falls, out };
});
console.log(JSON.stringify(r)); console.log(bad.length ? 'ERRORS ' + bad.join('\n') : 'no errors'); await b.close(); process.exit(bad.length || !r.out.length || r.out.some(o => o[2] > 60) ? 1 : 0);
