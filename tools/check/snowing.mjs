// A snowy day (`snowing` in src/weather.js, src/wobble/flakes.js) from every seat. bash tools/turn.sh node tools/check/snowing.mjs <port> <prefix> [seats] ['&query'] [seats to film]
// seats: r30,r70,r110 (km/h, from behind), f30,f70,f110 (first person), still, forest, open, night, street, chair, cabin, map. film: of these seats also six pictures in a row on one sheet, 1/60 s apart, from the same page load.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('shots', { recursive: true });
const ALL = 'r30,r70,r110,f30,f70,f110,still,forest,open,street,night,chair,cabin,map',
  [, , port = 5231, pre = 'snowing', list = ALL, query = '&day=snowing', film] = process.argv;
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'], defaultViewport: { width: 1600, height: 900 } }),
  p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 900)));
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 1500)));
const t0 = Date.now();
await p.goto(`http://localhost:${port}/?test&scale=0.85${query}`);
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
for (const seat of (list || ALL).split(',')) {
  const sheet = await p.evaluate(async (seat, film) => {
    const g = game, P = g.play, R = P.rider, raf = () => new Promise(requestAnimationFrame), D = Math.PI / 180,
      k = film ? Object.assign(document.createElement('canvas'), { width: 1600, height: 1350 }) : null,
      ride = /^([rf])(\d+)/.exec(seat);
    g.ui.show('ride');
    P.manual = true;
    P.paused = false;
    if (P.ride) P.leaveLift(true);
    if (P.walking) P.toggleWalk();
    if (P.first !== (ride?.[1] === 'f' || seat === 'cabin')) (P.first = !P.first, P.figure.headless(P.first), (P.fresh = true));
    g.setHour(seat === 'night' ? 21 : 11);
    let frames = 60, step = () => g.sim(1 / 60);
    if (ride) {
      P.start(-4231, 331, 350 * D, ride[2] / 3.6);
      frames = 150;
      const v = ride[2] / 3.6;
      step = i => { const s = R.vel.length(); Object.assign(R.input, { tuck: s < v ? 1 : 0, steer: 0.5 * Math.sin(i / 32) }); if (s > 1 && R.grounded) R.vel.multiplyScalar(1 + (v / s - 1) * 0.2); g.sim(1 / 60); };
    } else if (seat === 'chair' || seat === 'cabin') {
      const l = g.resort.data.lifts.find(l => (seat === 'chair' ? l.kind === 'chair_lift' && l.name === 'Crêtes' : l.name === 'Jandri I')) ?? g.resort.data.lifts.find(l => l.kind === (seat === 'chair' ? 'chair_lift' : 'gondola'));
      P.start(l.pts[0][0], l.pts[0][2], 0, 0);
      R.vel.set(0, 0, 0);
      P.toggleLift();
      frames = 200;
      step = i => { if (i === 0) P.ride.s = l.ride.len * 0.3; g.sim(1 / 60); };
    } else if (seat === 'map') {
      P.start(-4231, 331, 350 * D, 0);
      for (let i = 0; i < 30; i++) g.sim(1 / 60);
      P.manual = false;
      dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM' }));
      frames = 160;
    } else {
      const [x, z, a] = { still: [-4231, 331, 350], forest: [-4700, 900, 270], open: [2440, 40, 200], street: [-6005, -173, 180], night: [-6005, -173, 180] }[seat];
      P.start(x, z, a * D, 0);
      if (seat !== 'still') { P.toggleWalk(); P.walker.place(x, z, a * D); P.walker.pitch = 0; }
    }
    for (let i = 0; i < frames; i++) {
      step(i);
      if (i < frames - 28 && seat !== 'map') continue; // only the last ones are drawn: the smoothing needs some twenty
      await raf();
      g.frame();
      const n = i - frames + 6;
      if (k && n >= 0) k.getContext('2d').drawImage(g.renderer.domElement, (n % 2) * 800, Math.floor(n / 2) * 450, 800, 450);
    }
    await g.renderer.backend.device.queue.onSubmittedWorkDone();
    return k?.toDataURL('image/jpeg', 0.93);
  }, seat, (film ?? '').split(',').includes(seat));
  if (sheet) writeFileSync(`shots/${pre}_${seat}_film.jpg`, Buffer.from(sheet.split(',')[1], 'base64'));
  await p.screenshot({ path: `shots/${pre}_${seat}.png` });
  console.log(`shots/${pre}_${seat}.png`, ((Date.now() - t0) / 1000).toFixed(0), 's');
}
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]);
process.exit(0);
