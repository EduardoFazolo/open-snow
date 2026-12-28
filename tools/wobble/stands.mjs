// Does he stand on the drifts one sees? The ground as the graphics chip measures it (with its drifts) against the sums of src/wobble/drift.js.   bash tools/turn.sh node tools/wobble/stands.mjs <port>
import puppeteer from '../chrome.mjs';
const b = await puppeteer.launch({ headless: true, ...(process.env.PROFILE ? { userDataDir: process.env.PROFILE } : {}), protocolTimeout: 90000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 640, height: 400 } }), late = setTimeout(() => (b.process()?.kill(), process.exit(2)), 100000);
try {
  const p = await b.newPage(); await p.goto(`http://localhost:${process.argv[2]}/?test&level=ultra&warm=0&day=clear`); await p.waitForFunction('window.game?.ready', { timeout: 60000 });
  const all = await p.evaluate(async () => {
    const g = game, P = g.play, out = []; g.ui.show('ride'); P.manual = true; P.paused = false; P.toggleWalk();
    for (const [x, z] of [[-4231, 331], [-4353, 364], [-4259, 823]]) {
      P.walker.place(x + 0.9, z, 0); newSnow.fast = true;
      for (let i = 0; i < 40; i++) { g.sim(1 / 60); await new Promise(requestAnimationFrame); g.frame(); } // the map that travels with him has to be there first
      const F = P.hands.snow.floor; let k = 0; while (P.hands.snow.asking) await new Promise(r => setTimeout(r, 20));
      const early = P.hands.snow.ready(x, z, 0.5); for (const q of [...F.squares.values()]) F.delete(q.i, q.k);
      for (; k < 200 && !P.hands.snow.ready(x, z, 0.5); k++) { P.hands.snow.know(x, z); g.sim(1 / 60); await new Promise(requestAnimationFrame); g.frame(); }
      let most = 0, sum = 0, n = 0, wind = 0;
      for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) { const X = x + i * 0.05, Z = z + j * 0.05, d = F.height(X, Z) - P.afoot.height(X, Z); most = Math.max(most, Math.abs(d)); sum += d; n++; wind = Math.max(wind, Math.abs(P.afoot.height(X, Z) - P.ground.height(X, Z))); }
      out.push({ x, z, known: k < 200, early, mean: +(sum / n).toFixed(4), most: +most.toFixed(4), drifts: +wind.toFixed(3) });
    } return out;
  });
  let bad = 0; for (const o of all) { const ok = o.known && o.most < 0.02 && o.most < 0.6 * o.drifts; bad += !ok; console.log(ok ? 'ok  ' : 'BAD ', JSON.stringify(o)); }
  process.exitCode = bad ? 1 : 0;
} catch (e) { console.log('BAD', String(e).slice(0, 400)); process.exitCode = 1; } finally { clearTimeout(late); await b.close(); }
