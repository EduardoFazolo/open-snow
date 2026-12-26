// Real keys and a pretended gamepad in the real game: does every hand movement arrive?  bash tools/turn.sh node tools/feel/hands.mjs <port>
import puppeteer from '../chrome.mjs';
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=960,540'],
  defaultViewport: { width: 960, height: 540 },
});
const p = await b.newPage(),
  wait = ms => new Promise(r => setTimeout(r, ms));
let bad = 0;
const check = (n, ok, more = '') => {
  if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'BAD ', n, more);
};
p.on('pageerror', e => check('no error', false, String(e).slice(0, 300)));
await p.evaluateOnNewDocument(() => {
  window.PAD = null;
  navigator.getGamepads = () => [window.PAD];
});
await p.goto(`http://localhost:${process.argv[2] ?? 5317}/?at=2440,40,200&hour=13&scale=0.6`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
await p.click('#go');
await p.waitForFunction('!game.ui.sight.on'); // the view comes down to him first
await p.evaluate(() => {
  const r = game.play.rider;
  window.L = { pops: [], grab: 0, kinds: new Set(), flip: 0, low: 9, falls: 0 };
  const pop = r.onPop;
  r.onPop = v => (pop?.(v), L.pops.push(+v.toFixed(2)));
  setInterval(() => {
    L.grab = Math.max(L.grab, r.grab);
    if (r.grabKind) L.kinds.add(r.grabKind);
    L.flip = Math.max(L.flip, Math.abs(r.flip));
  }, 15);
});
const again = () =>
    p.evaluate(() => {
      const n = game.ground.normal(2440, 40, game.play.rider.vel.clone());
      game.play.start(2440, 40, Math.atan2(n.x, -n.z), 14);
      Object.assign(L, { pops: [], grab: 0, kinds: new Set(), flip: 0 });
    }),
  look = () => p.evaluate(() => ({ ...L, kinds: [...L.kinds], v: game.play.rider.vel.length(), strain: game.play.rider.strain }));
await again();
await p.keyboard.press('Space');
await wait(400);
check('a very quick tap of Space jumps', (await look()).pops.length === 1, JSON.stringify((await look()).pops));
await again();
await p.keyboard.down('w');
await p.keyboard.down('Space');
await wait(220);
await p.keyboard.up('Space');
await wait(200);
await p.keyboard.down('Space');
await wait(260);
await p.keyboard.up('Space');
let s = await look();
check(
  'squeeze, jump, press again to grab, W held is no flip',
  s.pops[0] > 0.6 && s.grab > 0.5 && s.flip < 0.3,
  JSON.stringify(s),
);
await p.keyboard.up('w');
await again();
const pad = o =>
  p.evaluate(o => {
    const button = v => ({ value: v, pressed: v > 0.5 }),
      B = Array.from({ length: 17 }, (_, i) => button(o.b?.[i] ?? 0));
    window.PAD = {
      axes: o.a ?? [0, 0, 0, 0],
      buttons: B,
      vibrationActuator: {
        playEffect: async (_, e) =>
          void ((window.shook = (window.shook ?? 0) + 1), (window.most = Math.max(window.most ?? 0, e.strongMagnitude))),
      },
    };
  }, o);
await pad({ b: { 7: 1 }, a: [0.8, 0, 0, 0] });
await wait(900);
s = await p.evaluate(() => ({ edge: game.play.rider.edge, tuck: game.play.rider.input.tuck, shook }));
check(
  'stick turns, right trigger lets it run, hands feel the snow',
  s.edge > 0.5 && s.tuck === 1 && s.shook > 2,
  JSON.stringify(s),
);
await pad({ b: { 0: 1 } });
await wait(220);
await pad({});
await wait(230);
await pad({ b: { 6: 1 } });
await wait(250);
s = await look();
check(
  'A jumps, left trigger grabs in the air without braking into a flip',
  s.pops.length === 1 && s.kinds.includes('melon') && s.flip < 0.3,
  JSON.stringify(s),
);
await pad({});
await again();
await p.evaluate(() => (game.play.rider.vel.multiplyScalar(1.6), 0));
await pad({ b: { 6: 1 } });
await wait(2600);
s = await look();
check('left trigger stops', s.v < 5, `${s.v.toFixed(1)} m/s`);
check('strong shake was felt', (await p.evaluate(() => window.most)) > 0.15);
// The second stick: arrows, and the right stick of a pad. LB held, it looks round instead.
await pad({});
await again();
await p.keyboard.down('ArrowRight');
await wait(700);
s = await p.evaluate(() => ({ drift: game.play.rider.drift, edge: game.play.rider.edge }));
check('arrow right slides the board and does not carve', s.drift > 1 && Math.abs(s.edge) < 0.1, JSON.stringify(s));
await p.keyboard.up('ArrowRight');
await wait(900);
s = await p.evaluate(() => ({ drift: game.play.rider.drift }));
check('let go, the board is straight again', Math.abs(s.drift) < 0.09, JSON.stringify(s));
await again();
await pad({ a: [0, 0, -1, 0] });
await wait(600);
s = await p.evaluate(() => ({ drift: game.play.rider.drift, yaw: game.play.yaw }));
check('right stick slides, the view stays', s.drift < -0.9 && Math.abs(s.yaw) < 0.05, JSON.stringify(s));
await pad({ a: [0, 0, 0, 1] });
await wait(2600);
s = await look();
check('right stick down stops', s.v < 7, `${s.v.toFixed(1)} m/s`);
await again();
await pad({ b: { 4: 1 }, a: [0, 0, 1, 0] });
await wait(500);
s = await p.evaluate(() => ({ drift: game.play.rider.drift, yaw: game.play.yaw }));
check('LB held: the right stick looks round', Math.abs(s.drift) < 0.05 && Math.abs(s.yaw) > 0.3, JSON.stringify(s));
await b.close();
process.exit(bad ? 1 : 0);
