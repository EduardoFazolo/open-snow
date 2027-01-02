// bash tools/turn.sh node tools/vr/sharp.mjs <port> <prefix> 'least:0.6,least:1.8,least:3.2:low:0.6' [slope,forest,village,hands]
// How sharp is it on the glass? One set of pictures for every <level>:<million dots an eye>[:<trees and ground>[:<scene's step>]], cut out of the middle of the left eye, dot for dot.
// GLASS=2576x2696 is what SteamVR asks for with a Quest 2. He rides at 30 km/h in the real loop, so the moments are near each other but never the same.
import { mkdirSync, writeFileSync } from 'node:fs';
import puppeteer from '../chrome.mjs';
const [, , port, prefix, ways = 'least:0.6,least:1.8', which = 'slope,forest,village'] = process.argv,
  { GLASS = '2576x2696', CUT = '1100x1100', KMH = 30 } = process.env,
  places = { slope: [-3130, 494, 347, 9.5], forest: [-4231, 331, 350, 13.9], village: [-5901, 78, 180, 12.5], powder: [2440, 40, 200, 13.9], hands: [-3130, 494, 347, 9.5, -0.75] },
  [cw, ch] = CUT.split('x').map(Number);
mkdirSync('shots/vr', { recursive: true });
const browser = await puppeteer.launch({ headless: true, protocolTimeout: 180000, defaultViewport: { width: 1440, height: 792, deviceScaleFactor: 1 }, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'] });
const wrong = [];
try {
  for (const way of ways.split(',')) {
    const [level, dots, more, step] = way.split(':'), p = await browser.newPage();
    p.on('pageerror', e => wrong.push(String(e.stack ?? e).slice(0, 600)));
    p.on('console', m => { if (/INVALID_|validation error|Could not enter VR|Device Lost/i.test(m.text())) wrong.push(m.text().slice(0, 600)); });
    await p.evaluateOnNewDocument((level, dots, more) => {
      window.sharper = import('/src/graphics.js').then(({ LEVELS, SHARP }) => {
        SHARP[LEVELS[level].sharp].most = dots * 1e6;
        if (more) Object.assign(LEVELS[level], { trees: more, ground: more });
      });
    }, level, +dots, more);
    await p.goto(`http://localhost:${port}/?flight=0&day=clear&vr=pretend&level=${level}&glass=${GLASS}${step ? `&scale=${step}` : ''}`);
    await p.waitForFunction('window.game?.ready', { timeout: 90000 });
    await p.waitForFunction('game.vr?.ready && game.play.time > 0.5', { timeout: 90000, polling: 50 }); // the window's own clock stands still meanwhile
    for (const name of which.split(',')) {
      const got = await p.evaluate(async ([x, z, compass, hour, down = -0.16], kmh, cw, ch) => {
        const { play, vr, THREE } = game, wait = s => new Promise(r => setTimeout(r, s * 1000)), { session } = navigator.xr, a = (compass * Math.PI) / 180;
        game.setHour(hour);
        play.restart({ x, z, heading: a });
        vr.recentre();
        session.head.orientation.setFromEuler(new THREE.Euler(down, 0, 0, 'YXZ'));
        await wait(3);
        play.rider.vel.set(Math.sin(a) * (kmh / 3.6), 0, -Math.cos(a) * (kmh / 3.6));
        const from = play.time;
        for (let i = 0; i < 400 && play.time < from + 1.4; i++) await wait(0.05);
        const sheet = Object.assign(document.createElement('canvas'), { width: cw, height: ch });
        // the canvas holds a picture only until the page gives way
        await new Promise(done => { const { draw } = session; session.draw = function (t) { draw.call(this, t); delete session.draw; const c = session.canvas; sheet.getContext('2d').drawImage(c, Math.round(c.width * 0.25 - cw / 2 + c.width * 0.02), Math.round(c.height * 0.52 - ch / 2), cw, ch, 0, 0, cw, ch); done(); }; });
        return { picture: sheet.toDataURL('image/jpeg', 0.97).split(',')[1], canvas: [session.canvas.width, session.canvas.height], share: +game.size.share.toFixed(3), scene: game.size.scene, kmh: +(play.rider.vel.length() * 3.6).toFixed() };
      }, places[name], +KMH, cw, ch);
      writeFileSync(`shots/vr/${prefix}_${name}_${way.replaceAll(':', '-')}.jpg`, Buffer.from(got.picture, 'base64'));
      console.log(way.padEnd(20), name.padEnd(8), JSON.stringify({ ...got, picture: undefined }));
    }
    await p.close();
  }
} finally { await browser.close(); }
console.log(wrong.length ? wrong.slice(0, 4).join('\n') : 'no error');
process.exit(wrong.length ? 1 : 0);
