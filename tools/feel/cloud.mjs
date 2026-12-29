// How fast the game is where the most snow flies: a hard stop, one on a steep hill and two turns, from behind and through his own eyes, against the version before by turns in one browser.
//   ALONE=1 bash tools/turn.sh node tools/feel/cloud.mjs <port> [page of the version before, shots/old/index.html] [stop,slope,deep,hard] [behind,first]      about a minute
import puppeteer from '../chrome.mjs';
const [, , port = 5317, old = '', list = 'stop,slope,deep,hard', views = 'behind,first'] = process.argv, run = [-4231, 331, 350];
const S = {
  stop: { at: [...run, 15], from: 1.5, keys: `t=>({tuck:t<1?1:0,brake:t<1?0:1,steer:t<0.7?0:0.5})` },
  slope: { at: [-2860, -2270, 257, 11], from: 2.3, keys: `t=>({tuck:t<0.8?1:0,brake:t<0.8?0:1,steer:t<0.6?0:0.5})` }, // the snow he shoves together runs down the hill
  deep: { at: [2440, 40, 200, 9], from: 0.9, keys: `t=>({tuck:1,steer:Math.max(-1,Math.min(1,1.3*Math.sin(t*1.875)))})` },
  hard: { at: [...run, 15], from: 0.6, keys: `t=>({tuck:1,steer:Math.max(-1,Math.min(1,1.6*Math.sin(t*1.85)))})` },
};
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 } });
try {
  const V = [];
  for (const page of old ? [old, 'index.html'] : ['index.html']) {
    const p = await b.newPage(); await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
    await p.goto(`http://localhost:${port}/${page}?test&scale=${process.env.SCALE ?? 1}&day=clear&hour=13.9`); await p.waitForFunction('window.game?.ready', { timeout: 90000 });
    await p.evaluate(() => { game.ui.show('ride'); game.play.manual = true; }); V.push({ page, p });
  }
  for (const name of list.split(',')) for (const view of views.split(',')) {
    for (const v of V) v.d = [];
    for (let r = 0; r < 4; r++) for (const v of r % 2 ? [...V].reverse() : V) {
      await v.p.bringToFront();
      v.d.push(...await v.p.evaluate(async (s, first) => {
        const g = game, P = g.play, K = (0, eval)(s.keys), done = () => g.renderer.backend.device.queue.onSubmittedWorkDone(), out = []; let last = 0, wait = []; if (P.first !== first) P.toggleView(); const [x, z, a, fast] = s.at; P.start(x, z, (a * Math.PI) / 180, fast);
        for (let i = 1; i <= s.from * 60 + 24; i++) {
          Object.assign(P.rider.input, { steer: 0, tuck: 0, brake: 0, jump: false }, K(i / 60)); g.sim(1 / 60); if (i < s.from * 60 - 40) continue;
          await new Promise(requestAnimationFrame); g.frame(); const n = i; wait.push(done().then(() => { const now = performance.now(); if (n > s.from * 60) out.push(now - last); last = now; })); if (wait.length > 2) await wait.shift(); // as in play two pictures are on their way: a chip that is waited for after each turns its clock down
        }
        await Promise.all(wait); return out;
      }, S[name], view === 'first'));
    }
    const at = (d, f) => d.sort((x, y) => x - y)[Math.floor(d.length * f)], say = v => `${(1000 / at(v.d, 0.25)).toFixed(1)} FPS (quiet quarter), ${(1000 / at(v.d, 0.5)).toFixed(1)} (middle)`;
    console.log(name.padEnd(5), view.padEnd(7), V.length > 1 ? `before ${say(V[0])}   now ${say(V[1])}` : say(V[0]));
  }
} finally { await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]); }
process.exit(0);
