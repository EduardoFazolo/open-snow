// Houses from eye height in the street. bash tools/turn.sh node tools/check/houses.mjs <port> <prefix> [places] [hour]
// places: names from below, or name=x:z:tox:toz[:up] (where one stands, what one looks at, eye over the ground; the look goes a little up), separated by commas. Pictures: shots/<prefix>_<name>.jpg
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
mkdirSync('shots', { recursive: true });
const [, , port = 5199, pre = 'houses', list = 'spirit,bzzz,step,slope,south,valley,neige,windsor,lutins,etoile,mairie,soleil', hour = '11'] = process.argv;
const PLACES = {
  // six the first bake got most wrong, then six everybody knows
  spirit: [-6006.9, -362.1, -6036.3, -372.8], bzzz: [-6062.7, -313.6, -6051.8, -343.6], step: [-5842.5, -592.4, -5873.2, -592.4], slope: [-6128.1, -225.7, -6120, -248], south: [-6487.5, 211.5, -6481.8, 178.9], valley: [-5853.6, -928.2, -5834.4, -944.2],
  neige: [-6060, 126, -6079, 134], windsor: [-5900.5, -684.5, -5874.4, -684.5], lutins: [-5984.6, -403.2, -5952.8, -414.7], etoile: [-6087.2, 71.8, -6102.9, 99], mairie: [-5897.6, -769.8, -5862.9, -769.8], soleil: [-5567.8, -1565.8, -5599, -1511.7],
};
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'], defaultViewport: { width: 1600, height: 900 } }), p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 700)));
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 900)));
await p.goto(`http://localhost:${port}/?test&scale=1&people=0`);
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
await p.evaluate(h => (game.ui.show('ride'), (game.play.manual = true), game.setHour(h)), +hour);
await new Promise(f => setTimeout(f, 2500)); // the loading screen fades
for (const place of list.split(',')) {
  const [name, at] = place.includes('=') ? [place.split('=')[0], place.split('=')[1].split(':').map(Number)] : [place, PLACES[place]];
  await p.evaluate(async ([x, z, tx, tz, up = 1.7, pitch = 7]) => {
    const g = game, P = g.play, a = Math.atan2(tx - x, z - tz), y = Math.max(g.ground.height(x, z), 0) + up, e = (pitch * Math.PI) / 180, raf = () => new Promise(requestAnimationFrame);
    P.start(x, z, a, 0);
    P.figure.root.visible = false;
    P.paused = true;
    const look = () => { P.at.set(x, y, z); g.cam.position.set(x, y, z); g.cam.fov = 71; g.cam.updateProjectionMatrix(); g.cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)); g.cam.updateMatrixWorld(); };
    look();
    g.terrain.light(g.sky, g.renderer, true);
    for (let i = 0; i < 30; i++) { look(); g.resort.update(i ? 1 / 60 : 0, g.cam.position); await raf(); g.frame(); }
    await g.renderer.backend.device.queue.onSubmittedWorkDone();
  }, at);
  await p.screenshot({ path: `shots/${pre}_${name}.jpg`, quality: 88 });
  console.log(`shots/${pre}_${name}.jpg`);
}
await b.close();
process.exit(0);
