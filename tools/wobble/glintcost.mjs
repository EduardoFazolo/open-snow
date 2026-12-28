// What glints, crystals, bloom and glare cost: the same standing picture drawn with and without each, in short turns.   bash tools/turn.sh node tools/wobble/glintcost.mjs <port> ['&query']
import puppeteer from '../chrome.mjs';
const [, , port, query = '&day=clear'] = process.argv;
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR ' + e)); p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 200), m.location()?.url));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=1${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  console.log(await p.evaluate(async () => {
    const g = game, n = newSnow, cam = g.cam, P = g.play, q = g.renderer.backend.device.queue, wait = () => new Promise(requestAnimationFrame), out = [], none = () => {};
    g.ui.show('ride'); g.setHour(15.6); const k = g.sky.key, a = Math.atan2(k.x, -k.z), layers = [...n.layers], glare = n.glare, step = glare.step;
    const seat = (up, e) => { const x = -4353, z = 364, y = g.ground.height(x, z) + up; cam.position.set(x, y, z); cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)); };
    P.start(-4353, 364, a, 0);
    const one = async (up, e, times) => { let sum = []; for (let i = 0; i < times; i++) { await wait(); seat(up, e); await q.onSubmittedWorkDone(); const t = performance.now(); g.frame(); await q.onSubmittedWorkDone(); sum.push(performance.now() - t); } return sum.slice(2); };
    const mid = v => v.sort((x, y) => x - y)[v.length >> 1];
    for (const [name, up, e, off] of [['glints', 1.7, -0.3, () => (n.layers = layers.filter(l => l !== n.glints))], ['crystals', 0.35, -0.9, () => (n.layers = layers.filter(l => l !== n.stars))], ['bloom and glare', 1.7, 0, () => (glare.step = none)]]) {
      const w = [], o = [];
      for (let r = 0; r < 6; r++) { n.layers = layers; glare.step = step; w.push(...(await one(up, e, 10))); off(); o.push(...(await one(up, e, 10))); }
      n.layers = layers; glare.step = step; out.push(`${name}: with ${mid(w).toFixed(2)} ms, without ${mid(o).toFixed(2)} ms`);
    }
    return out.join('\n');
  }));
} finally { await b.close(); }
