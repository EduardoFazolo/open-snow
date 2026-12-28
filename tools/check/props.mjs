// The small things along the runs: what they cost, whether moving people stay sharp, and that the everyday resort comes back after a film.
//   ALONE=1 bash tools/turn.sh node tools/check/props.mjs <port> [film]      pictures land in shots/props_*.png
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
const [, , port, film = 'demo'] = process.argv;
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
const p = await b.newPage();
const bad = m => {
  console.log('ERR', String(m).slice(0, 700));
  setTimeout(() => process.exit(1), 300);
};
p.on('pageerror', e => bad(e.stack ?? e));
p.on('console', m => m.type() === 'error' && bad(m.text()));
await p.goto(`http://localhost:${port}/?test&scale=0.77`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
await p.evaluate(async film => {
  const { decodeRide } = await import('/src/replay/format.js');
  window.ride = decodeRide(await (await fetch(`/films/${film}.firn`)).arrayBuffer());
  const g = game;
  g.ui.show('ride');
  g.play.manual = true;
  window.raf = () => new Promise(requestAnimationFrame);
  window.look = async (x, z, up, heading, pitch, n = 20, step) => {
    const a = (heading * Math.PI) / 180,
      e = (pitch * Math.PI) / 180,
      y = g.ground.height(x, z) + up;
    g.play.paused = true;
    g.play.figure.root.visible = false;
    g.play.at.set(x, y, z);
    g.cam.position.set(x, y, z);
    g.cam.fov = 55;
    g.cam.updateProjectionMatrix();
    g.cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e));
    g.cam.updateMatrixWorld();
    for (let i = 0; i < n; i++) {
      step?.(i);
      g.resort.update(0, g.cam.position);
      await raf();
      g.frame();
    }
    await g.renderer.backend.device.queue.onSubmittedWorkDone();
  };
}, film);
const count = () =>
  p.evaluate(() => {
    const P = game.resort.props,
      out = { poles: P.poles.count };
    for (const [k, c] of Object.entries(P.crowds)) if (c.list.length) out[k] = c.list.length;
    return JSON.stringify(out);
  });
console.log('everyday', await count());

// 1. A gun and lances placed by rule, on a run no film was used for.
console.log(
  'rule gun at',
  await p.evaluate(async () => {
    const g = game,
      o = g.resort.props.crowds.gun.list.filter(q => q.x > -3400 && q.x < 1000).sort((a, b) => a.y - b.y)[3];
    g.setHour(13);
    g.play.start(o.x - 11, o.z + 6, 0, 0);
    await look(o.x - 11, o.z + 6, 2.2, 61, 0, 26);
    return [o.x, o.y, o.z].map(Math.round).join(' ');
  }),
);
await p.screenshot({ path: 'shots/props_rule.png' });

// 2. Somebody riding past: six pictures in a row, one sixtieth apart, after the smoothing has settled on the moving figure.
const way = await p.evaluate(async () => {
  const P = game.resort.props;
  P.show(ride.props);
  const o = ride.props.things.filter(t => t.way).sort((a, b) => b.way.length - a.way.length)[0],
    k = Math.floor(o.way.length / 2),
    t = o.way[k][0];
  game.setHour(14.05);
  const [, x, z] = o.way[k];
  game.play.start(x - 9, z + 9, 0, 0);
  await look(x - 5, z + 5, 1.7, 45, -9, 40, i => P.at(t - 0.67 + i / 60));
  window.next = i => look(x - 5, z + 5, 1.7, 45, -9, 1, () => P.at(t + i / 60));
  return `${o.pose} at ${t} s`;
});
console.log('moving:', way);
await p.screenshot({ path: 'shots/props_move0.png' });
for (const i of [1, 2]) {
  await p.evaluate(i => next(i), i);
  await p.screenshot({ path: `shots/props_move${i}.png` });
}

// 3. Cost, on and off in turns: other programs then disturb both alike.
for (const [name, x, z, up, heading] of [
  ['the restaurant, 40 m away', -4355, -296, 2, 330],
  ['whole slope, as in the film', -4336, 17, 2, 350],
]) {
  await p.evaluate(
    async a => {
      game.play.start(a[0], a[1], 0, 0);
      await look(...a, 0, 16);
    },
    [x, z, up, heading],
  );
  const ratio = [],
    ms = [[], []];
  for (let r = 0; r < 30; r++) {
    const m = [];
    for (const on of r % 2 ? [1, 0] : [0, 1])
      m[on] = await p.evaluate(async on => {
        const P = game.resort.props,
          own = [...Object.values(P.crowds).map(c => c.mesh), ...P.strips, P.streak],
          D = [];
        for (const o of own) o.visible = !!on;
        for (let i = 0; i < 5; i++) {
          await raf();
          game.timer.begin();
          game.frame();
          const d = (await game.timer.end())?.delta;
          if (i) D.push(d);
        }
        for (const o of own) o.visible = true;
        return Math.min(...D); // milliseconds on the graphics chip's own clock
      }, on);
    ms[0].push(m[0]);
    ms[1].push(m[1]);
    ratio.push(m[1] / m[0]);
  }
  const mid = a => a.sort((x, y) => x - y)[a.length >> 1];
  ratio.sort((x, y) => x - y);
  console.log(
    `${name}: without ${mid(ms[0]).toFixed(1)} ms, with ${mid(ms[1]).toFixed(1)} ms, ${(ratio[15] * 100 - 100).toFixed(0)} % more (middle half ${(ratio[7] * 100 - 100).toFixed(0)} to ${(ratio[22] * 100 - 100).toFixed(0)})`,
  );
}
await p.evaluate(() => game.resort.props.show(null));
console.log('after the film', await count());
await b.close();
process.exit(0);
