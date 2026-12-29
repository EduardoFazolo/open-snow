// What stands along the streets (mountains/les-2-alpes/town/things.bin), from close by. bash tools/turn.sh node tools/check/things.mjs <port> <prefix> [kinds box,boulder] [hours 11,21] [nth 0]
// kinds: names of src/resort/thingfile.js, `lamp0` and `lamp1` (the two kinds of lamps), or name=x:z:heading[:up[:pitch]]. One picture each, from the street, as sharp as one sees it. cost (ALONE=1): the same streets with and without all of it.
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
import { NAMES } from '../../src/resort/thingfile.js';
mkdirSync('shots', { recursive: true });
const [, , port = 5199, pre = 'things', what = Object.keys(NAMES).join(','), hours = '11', nth = 0] = process.argv, FAR = { box: 5.5, basket: 4, bin: 2.6, hydrant: 2.2, meter: 2.6, ways: 4, give: 3.6, park: 3.6, boulder: 5, wall: 7, parasol: 6, fir: 17 };
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'], defaultViewport: { width: 1600, height: 900 } }), p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 900)));
p.on('console', m => ['error', 'warn'].includes(m.type()) && !/powerPreference|inline 'Fn|"net"/.test(m.text()) && console.log(m.text().slice(0, 900)));
await p.goto(`http://localhost:${port}/?test&scale=1${process.env.QUERY ?? ''}`);
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
await p.evaluate(() => {
  game.ui.show('ride'), (game.play.manual = true), (game.play.paused = true);
  window.raf = () => new Promise(requestAnimationFrame);
  window.stand = async (x, z, a, up, e, hour, n = 26) => {
    const g = game, y = g.ground.height(x, z) + up;
    g.setHour(hour), g.terrain.light(g.sky, g.renderer, true), g.play.start(x, z, a, 0), (g.play.figure.root.visible = false), (g.play.paused = true);
    for (let i = 0; i < n; i++) {
      g.play.at.set(x, y, z), g.cam.position.set(x, y, z), (g.cam.fov = 71), g.cam.updateProjectionMatrix(), g.cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)), g.cam.updateMatrixWorld();
      g.resort.update(1 / 60, g.cam.position), await raf(), g.frame();
    }
    await g.renderer.backend.device.queue.onSubmittedWorkDone();
  };
});
if (what === 'cost') {
  const out = await p.evaluate(async hours => {
    const g = game, R = g.resort, rows = [], mine = R.group.children.filter(o => o.userData.street);
    for (const [name, x, z, a] of [['avenue', -6041, -305, 199], ['middle', -5903, -729, 180], ['square', -6000, -10, 200]]) for (const hour of hours) {
      await stand(x, z, (a * Math.PI) / 180, 1.7, -0.05, hour);
      const sums = [[], []], layers = mine.map(o => o.material);
      for (let n = 0; n < 16; n++) { const off = n % 2; mine.forEach(o => (o.visible = !off)); for (let i = 0; i < 18; i++) { await raf(); const s = performance.now(); g.frame(); await g.renderer.backend.device.queue.onSubmittedWorkDone(); if (i > 5) sums[off].push(performance.now() - s); } }
      mine.forEach(o => (o.visible = true));
      const mid = v => v.sort((a, b) => a - b)[v.length >> 1]; rows.push([name, hour, ...sums.map(mid).map(v => +v.toFixed(2)), layers.length]);
    }
    return rows;
  }, hours.split(',').map(Number));
  for (const [name, hour, a, c, n] of out) console.log(name, hour, `with ${a} ms, without ${c} ms, ${(a - c).toFixed(2)} more, ${n} drawing calls`);
} else for (const kind of what.split(',')) for (const hour of hours.split(',').map(Number)) {
  const name = kind.split('=')[0], at = kind.includes('=') ? kind.split('=')[1].split(':').map(Number) : null;
  const place = await p.evaluate(async (at, k, far, hour, nth, lamp) => {
    if (at) return await stand(at[0], at[1], (at[2] * Math.PI) / 180, at[3] ?? 1.7, ((at[4] ?? -4) * Math.PI) / 180, hour), at;
    const g = game, list = lamp >= 0 ? g.resort.lamps.filter(l => l.kind === lamp) : g.resort.things.filter(o => o.kind === k), mid = [-6000, -300], o = list.map(o => [Math.hypot(o.x - mid[0], o.z - mid[1]), o]).sort((a, b) => a[0] - b[0])[Math.min(nth, list.length - 1)][1];
    const a = o.a + 0.5, x = o.x + far * Math.sin(a), z = o.z - far * Math.cos(a);
    return await stand(x, z, a + Math.PI, 1.65, lamp >= 0 ? 0.12 : k === 11 ? 0.2 : -0.12, hour), [o.x, o.z, o.a];
  }, at, NAMES[name], FAR[name] ?? 9, hour, +nth, name.startsWith('lamp') ? +name[4] : -1);
  const file = `shots/${pre}_${name}_${String(hour).replace('.', '')}.png`;
  await p.screenshot({ path: file });
  console.log(file, place.map(v => v.toFixed(1)).join(' '));
}
await b.close();
process.exit(0);
