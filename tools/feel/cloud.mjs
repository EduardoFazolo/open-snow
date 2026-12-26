// What the thrown snow costs, on a busy machine too: one deep turn is frozen, then drawn with and without cloud in turns, for the old way of throwing and the new.
//   ALONE=1 bash tools/turn.sh node tools/feel/cloud.mjs <port>
import puppeteer from '../chrome.mjs';
const [, , port = 5317] = process.argv;
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  protocolTimeout: 120000,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
try {
  const p = await b.newPage();
  await p.evaluateOnNewDocument(() => {
    window.WebSocket = class {
      addEventListener() {}
      close() {}
      send() {}
    };
  });
  await p.goto(`http://localhost:${port}/?test&day=clear`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  for (const old of process.argv[3] === 'new' ? [false, false] : [true, false, true, false]) {
    const r = await p.evaluate(async old => {
      const g = game,
        P = g.play,
        R = P.rider,
        raf = () => new Promise(requestAnimationFrame),
        done = () => g.renderer.backend.device.queue.onSubmittedWorkDone();
      g.ui.show('ride');
      P.manual = true;
      g.setHour(14.6);
      delete R.sink;
      if (old) Object.defineProperty(R, 'sink', { get: () => null, set() {}, configurable: true });
      else R.sink = R.sinking = 0;
      P.start(2440, 40, (200 * Math.PI) / 180, 9);
      for (let k = 0; k < 342; k++) {
        Object.assign(R.input, { steer: Math.max(-1, Math.min(1, 1.3 * Math.sin(k / 32))), tuck: 1, brake: 0 });
        g.sim(1 / 60);
        if (k > 330) {
          await raf();
          g.frame();
        }
      }
      const veil = P.figure.root.parent.children.find(o => o.renderOrder === 4);
      const seen = P.figure.root.parent.children.filter(
          o => o === g.spray.mesh || (!old && o === g.powder.mesh) || o.renderOrder === 4,
        ),
        t = [[], []];
      for (let i = 0; i < 90; i++) {
        const on = i & 1;
        for (const o of seen) o.visible = !!on;
        await raf();
        await done();
        const a = performance.now();
        g.frame();
        await done();
        t[on].push(performance.now() - a);
      }
      const w = [[], []];
      for (const o of seen) o.visible = true;
      for (let i = 0; i < 60; i++) {
        veil.visible = !!(i & 1);
        await raf();
        await done();
        const a = performance.now();
        g.frame();
        await done();
        w[i & 1].push(performance.now() - a);
      }
      let cpu = performance.now();
      for (let i = 0; i < 200; i++) g.powder.update(R, 0, g.ground, true, g.sky.key, 0.3);
      cpu = (performance.now() - cpu) / 200;
      const low = a => a.sort((x, y) => x - y)[Math.floor(a.length / 4)];
      return `without ${low(t[0]).toFixed(2)} ms, with ${low(t[1]).toFixed(2)} ms: the thrown snow costs ${(low(t[1]) - low(t[0])).toFixed(2)} ms, of it the veil ${(low(w[1]) - low(w[0])).toFixed(2)}; moving it ${cpu.toFixed(2)} ms`;
    }, old);
    console.log(old ? 'old' : 'new', r);
  }
} finally {
  await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]);
}
process.exit(0);
