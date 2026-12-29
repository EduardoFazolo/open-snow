// False pads in the real game, one of each kind, one of them not in the standard layout: the title, a ride, a carve, a jump, the pause, the mountain from above, the way back,
// on foot, kneeling, and the page Controls. No key and no mouse is touched.  bash tools/turn.sh node tools/check/pads.mjs <port> [prefix] [xbox,ps5,ps4,raw,deck] [map,foot,lost,page]
// The first kind goes through everything, the others through title, ride, carve, jump and pause. Pictures: shots/<prefix>_pad_*.png
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
const [, , port = 5311, pre = 'pads', list = 'ps5,xbox,ps4,raw,deck', parts = 'map,foot,lost,page'] = process.argv,
  part = n => parts.split(',').includes(n);
mkdirSync('shots', { recursive: true });
const KINDS = {
  xbox: { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', signs: 'xbox' },
  ps5: { id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', signs: 'ps', buttons: 18 },
  ps4: { id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', signs: 'ps', buttons: 18 },
  raw: { id: '054c-0ce6-Wireless Controller', signs: 'ps', raw: true },
  deck: { id: 'Steam Deck (STANDARD GAMEPAD Vendor: 28de Product: 1205)', signs: 'xbox', buttons: 24 },
};
const b = await puppeteer.launch({
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const p = await b.newPage(),
  wait = ms => new Promise(r => setTimeout(r, ms));
let bad = 0;
const check = (n, ok, more = '') => {
  if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'BAD ', n, ok ? '' : typeof more === 'string' ? more : JSON.stringify(more));
};
const said = new Set();
p.on('pageerror', e => said.size < said.add(String(e.stack ?? e).slice(0, 400)).size && check('no error', false, [...said].at(-1)));
await p.evaluateOnNewDocument(() => {
  window.PADS = [null, null];
  window.shook = 0;
  navigator.getGamepads = () => window.PADS;
  // o: { b: { place: value }, a: [four axes] } in the standard layout; laid out raw if the kind is
  window.PRESS = (k, o = {}) => {
    const B = Array.from({ length: k.buttons ?? 17 }, (_, i) => o.b?.[i] ?? 0), A = o.a ?? [0.02, -0.03, 0.01, 0.02];
    let buttons = B, axes = A;
    if (k.raw) {
      buttons = Array(14).fill(0);
      [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11].forEach((r, i) => (buttons[r] = B[i]));
      const x = (B[15] ? 1 : 0) - (B[14] ? 1 : 0), y = (B[13] ? 1 : 0) - (B[12] ? 1 : 0);
      axes = [A[0], A[1], A[2], B[6] * 2 - 1, B[7] * 2 - 1, A[3], 0, 0, 0, x || y ? { '0,-1': -1, '1,0': -0.428, '0,1': 0.143, '-1,0': 0.714 }[`${x},${y}`] : 1.286];
    }
    window.PADS[0] = {
      index: 0, id: k.id, mapping: k.raw ? '' : 'standard', connected: true, axes,
      buttons: buttons.map(value => ({ value, pressed: value > 0.5, touched: value > 0 })),
      vibrationActuator: { effects: ['dual-rumble'], playEffect: async () => void window.shook++, reset: async () => {} },
    };
  };
});
await p.goto(`http://localhost:${port}/?at=2440,40,200&hour=13&scale=0.6`);
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
let K;
const T0 = Date.now();
const hold = o => p.evaluate((k, o) => PRESS(k, o), K, o ?? {}),
  tap = async (n, ms = 90) => {
    await hold({ b: { [n]: 1 } });
    await wait(ms);
    await hold();
    await wait(110);
  },
  until = f => p.waitForFunction(f, { timeout: 6000, polling: 50 }).then(() => true, () => false),
  state = () =>
    p.evaluate(() => {
      const P = game.play, s = game.ui.sight;
      return { mode: game.ui.mode, flying: s.flying, paused: P.paused, focus: document.activeElement?.id || document.activeElement?.textContent.slice(0, 20), by: P.input.by, signs: P.input.signs, walking: P.walking, hands: P.hands.mode, kmh: P.rider.vel.length() * 3.6, edge: P.rider.edge, first: P.first, hour: game.day.hour, tip: document.querySelector('#tip').textContent, sight: s.now && { ...s.now } };
    }),
  shot = n => p.screenshot({ path: `shots/${pre}_pad_${n}.png` }),
  riding = () => until(`game.ui.mode === 'ride' && !game.ui.sight.on && !game.play.paused`),
  slope = () => p.evaluate(() => {
    const n = game.ground.normal(2440, 40, game.play.rider.vel.clone());
    game.play.start(2440, 40, Math.atan2(n.x, -n.z), 14);
  });
let s;
for (const [turn, kind] of list.split(',').entries()) {
  K = KINDS[kind];
  console.log(`--- ${kind}`);
  if (turn) {
    await p.evaluate(() => (PADS[0] = null));
    await wait(200);
    await hold();
    await p.evaluate(() => (game.ui.show('title'), (window.shook = 0)));
    await wait(300);
  }
  await tap(12);
  s = await state();
  check('the title: the focus lies on a word, and the pad is known', s.mode === 'title' && s.focus && s.by === 'pad' && s.signs === K.signs, s);
  if (!turn) {
    await tap(15);
    const next = (await state()).focus;
    check('to the right lies the next word', next !== s.focus, next);
    await wait(600);
    await shot('title');
    await hold({ a: [-1, 0, 0, 0] });
    await wait(120);
    await hold();
    await wait(100);
    check('the stick goes back', (await state()).focus === s.focus);
  }
  await p.evaluate(() => { const r = game.play.rider, was = (window.wasPop ??= r.onPop); window.pops = 0; r.onPop = v => (pops++, was(v)); });
  await tap(9);
  check('Menu begins the ride', await riding(), await state());
  await slope();
  await hold({ a: [0.35, 0, 0, 0], b: { 7: 1 } });
  await wait(900);
  const small = (await state()).edge;
  await hold({ a: [1, 0, 0, 0], b: { 7: 1 } });
  await wait(900);
  s = await state();
  check('a small push is a small carve, a full one a full carve', small > 0.03 && small < 0.45 * s.edge && s.edge > 0.6, [small, s.edge]);
  check('the hands feel it, and not all the time', await p.evaluate(() => shook > 1 && shook < 40), await p.evaluate(() => shook));
  await hold();
  await slope();
  await wait(200);
  await tap(0, 220);
  check('A jumps, once', (await p.evaluate(() => pops)) === 1, await p.evaluate(() => pops));
  if (!turn) {
    await tap(11);
    check('the right stick pressed: his own eyes', (await state()).first);
    await tap(11);
    const h = (await state()).hour;
    await hold({ b: { 15: 1 } });
    await wait(500);
    await hold();
    check('the cross turns the sky', Math.abs((await state()).hour - h) > 0.05);
    await slope();
    await until(`document.querySelector('#tip').textContent.length > 5`);
    await wait(700);
    await shot('ride');
  }
  await slope();
  await hold({ b: { 6: 1 } });
  await wait(2600);
  check('the left trigger stops him', (await state()).kmh < 18, (await state()).kmh);
  await tap(9);
  s = await state();
  check('Menu is the pause, with the focus on a word', s.mode === 'pause' && s.paused && s.focus, s);
  if (turn) continue;
  await wait(700);
  await shot('pause');
  if (part('map')) {
  // the mountain from above
  await tap(8);
  check('View opens the mountain', await until(`game.ui.mode === 'map' && !game.ui.sight.flying`));
  const from = (await state()).sight;
  await hold({ a: [0.8, 0, 0, 0] });
  await wait(700);
  await hold({ a: [0, 0, 0.8, -0.6] });
  await wait(700);
  await hold({ b: { 7: 1 } });
  await wait(600);
  await hold();
  await wait(600);
  const to = (await state()).sight;
  check('left stick moves, right stick turns, trigger comes closer', Math.hypot(to.x - from.x, to.z - from.z) > 100 && Math.abs(to.a - from.a) > 0.3 && to.d < 0.8 * from.d, [from, to]);
  await shot('map');
  const told = () => p.evaluate(() => !!document.querySelector('#keys').offsetHeight), first = await told();
  await tap(13);
  check('the cross downwards: what the pad does, away and back', first !== (await told()), first);
  await p.evaluate(() => game.ghosts.runs.length || game.ghosts.runs.push({ id: 'none', date: Date.now(), name: '', long: 900, drop: 200, time: 60, top: 15, x: 2440, z: 40, endX: 2440, endZ: 340, bytes: new Uint8Array(1) }));
  await tap(3);
  await wait(400);
  s = await p.evaluate(() => ({ on: game.ghosts.list.on, focus: !!document.activeElement?.closest('#runs li'), way: game.ui.sight.goal.a }));
  check('Y opens his runs, the focus lies on the first', s.on && s.focus, s);
  await shot('runs');
  await tap(1);
  s = await p.evaluate(() => ({ on: game.ghosts.list.on, mode: game.ui.mode }));
  check('B closes them, not the mountain', !s.on && s.mode === 'map', s);
  await tap(1);
  check('B goes back to the pause\'s ride', await riding(), await state());
  await tap(8);
  await until(`game.ui.mode === 'map' && !game.ui.sight.flying`);
  await wait(500);
  await p.evaluate(() => (window.pops = 0));
  const spot = await p.evaluate(() => ({ ...game.ui.marks.spot, piste: 0, mode: game.ui.mode }));
  await tap(0);
  await riding();
  const at = await p.evaluate(() => ({ x: game.play.at.x, z: game.play.at.z, pops }));
  check('A sets him down where the middle points, and is no jump', Math.hypot(at.x - spot.x, at.z - spot.z) < 60 && !at.pops, [spot, at]);
  }
  const again = async () => (await p.evaluate(() => (game.play.walking && game.play.toggleWalk(), game.ui.show('ride'))), await slope());
  if (part('foot')) {
  // on foot
  await again();
  await hold({ b: { 6: 1 } });
  await until('game.play.rider.vel.length() < 1');
  await hold();
  await tap(2);
  check('X takes the board off', await until('game.play.walking'), await state());
  await wait(900);
  const w = await p.evaluate(() => game.play.walker.pos.toArray());
  await hold({ a: [0, -1, 0, 0], b: { 10: 1 } });
  await wait(100);
  await hold({ a: [0, -1, 0, 0] });
  await wait(1100);
  s = await p.evaluate(w => ({ way: Math.hypot(game.play.walker.pos.x - w[0], game.play.walker.pos.z - w[2]), runs: game.play.walker.input.run }), w);
  check('he walks, and one press makes him run on', s.way > 0.4 && s.runs, s);
  await hold();
  await wait(300);
  await tap(3);
  check('Y kneels down', await until(`game.play.hands.mode === 'kneel'`), await state());
  await wait(900);
  const size = await p.evaluate(() => game.play.hands.size);
  await hold({ b: { 5: 1 }, a: [0, 0, 0, -1] });
  await wait(300);
  await hold({ b: { 7: 1 } });
  await wait(1200);
  await hold();
  check('RB and the stick: finger or hand', Math.abs((await p.evaluate(() => game.play.hands.size)) - size) > 0.1);
  await wait(200);
  await shot('kneel');
  await tap(3);
  check('Y stands up again', await until(`game.play.hands.mode !== 'kneel'`), await state());
  }
  if (part('lost')) {
  // pulled out
  await again();
  await wait(200);
  await tap(9);
  await tap(0);
  check('pause and on again, quickly', await riding(), await state());
  await hold({ a: [0, -1, 0, 0] });
  await wait(200);
  await p.evaluate(() => (PADS[0] = null));
  await wait(400);
  s = await state();
  check('pulled out: he waits, and is told why', s.mode === 'pause' && s.paused && s.by === 'keys' && (await p.evaluate(() => document.querySelector('#mast p').textContent)).includes('pad is gone'), s);
  await hold();
  await wait(100);
  await tap(9);
  check('plugged in again: Menu and on', await riding(), await state());
  }
  if (!part('page')) continue;
  // the real settings, from the pause: in, a slider, the next page, a choice, and back out
  await p.evaluate(() => game.ui.show('pause'));
  await wait(300);
  await p.evaluate(() => document.querySelector('#choose').focus());
  await tap(0);
  await wait(500);
  const page = () => p.evaluate(async () => { const { settings } = await import('/src/settings.js'), at = document.activeElement; return { on: game.ui.page.on, title: game.ui.page.title, at: at?.getAttribute('aria-label') || at?.textContent, master: settings.get('sound.master'), units: settings.get('ride.units'), paused: game.play.paused, mode: game.ui.mode }; });
  s = await page();
  check('A opens the settings, the first title has the focus', s.on && s.title === 'Sound' && s.at === 'Sound', s);
  await tap(15);
  await tap(14);
  await tap(14);
  s = await page();
  check('right into the rows, and two steps less', s.at === 'Everything' && s.master < 1 && s.master > 0.8, s);
  await tap(5);
  s = await page();
  check('the right shoulder turns the page', s.title === 'Ride' && s.at === 'Ride', s);
  await tap(15);
  await tap(15);
  s = await page();
  check('a choice by left and right', s.units === 'mph', s);
  await shot('ride');
  await tap(5); // Graphics
  await wait(300);
  await tap(5);
  await wait(400);
  s = await page();
  check('two more: the controls', s.title === 'Controls', s);
  await shot('settings');
  await tap(1);
  s = await page();
  check('B goes back to the pause and no further', !s.on && s.mode === 'pause' && s.paused, s);
  await p.evaluate(async () => { const { settings } = await import('/src/settings.js'); for (const n of ['sound.master', 'ride.units']) settings.reset(n); });
  // the page, in a screen that focus.js never heard of
  await p.evaluate(async () => {
    game.ui.show('pause');
    const { draw } = await import('/src/ui/controls.js'), { pages } = await import('/src/ui/pages.js');
    const box = document.createElement('div');
    box.id = 'trial';
    box.style.cssText = 'position:absolute;inset:0;overflow-y:auto;background:rgba(10,26,48,.86);pointer-events:auto;padding:40px 24vw;box-sizing:border-box';
    box.innerHTML = '<label>Rumble <input id="tryslide" type="range" min="0" max="1" step="0.05" value="0.5"></label><br><br><select id="trypick"><option>one<option>two</select><br><br><label><input type="radio" name="tr" checked>low</label> <label><input type="radio" name="tr" id="tryradio">high</label>';
    game.ui.el.append(box);
    draw(box, game.play.input);
    window.rows = pages().find(p => p.title === 'Controls').rows.length;
  });
  await wait(500);
  check('a new screen over the pause has the focus', await p.evaluate(() => document.querySelector('#trial').contains(document.activeElement)), await state());
  await p.evaluate(() => document.querySelector('#tryslide').focus());
  await tap(15);
  await tap(15);
  await tap(13);
  await tap(15);
  await tap(13);
  await tap(15);
  s = await p.evaluate(() => [document.querySelector('#tryslide').value, document.querySelector('#trypick').value, rows, document.querySelector('#tryradio').checked]);
  check('a slider and a choice by left and right', +s[0] > 0.55 && s[1] === 'two' && s[2] === 7 && s[3], s);
  for (let i = 0; i < 9; i++) await tap(13);
  await wait(200);
  await shot('controls');
  await p.evaluate(() => [...document.querySelectorAll('#trial .act')].find(r => r.textContent.startsWith('First person')).querySelectorAll('button')[1].focus());
  await tap(0);
  await wait(100);
  await shot('controls_ask');
  await tap(2);
  s = await p.evaluate(() => ({ view: game.play.input.bound('view', 'pad'), strap: game.play.input.bound('strap', 'pad'), said: document.querySelector('.said').textContent }));
  check('a new button: the two change places and it says so', s.view[0] === 'b2' && s.strap[0] === 'b11' && /changed places/.test(s.said), s);
  await shot('controls_swap');
  await p.evaluate(() => { document.querySelector('#trial .back').click(); document.querySelector('#trial').remove(); });
  check('back to standard', await p.evaluate(() => game.play.input.bound('view', 'pad')[0] === 'b11'));
  // what it costs
  s = await p.evaluate(() => {
    const I = game.play.input, U = game.ui, T = [];
    for (let k = 0; k < 40; k++) {
      const t = performance.now();
      for (let i = 0; i < 200; i++) I.poll(), U.fingers(0.01);
      T.push((performance.now() - t) / 200);
    }
    return T.sort((a, b) => a - b)[20];
  });
  check(`under 0.05 ms a picture (${s.toFixed(4)})`, s < 0.05);
}
await b.close();
console.log(`${((Date.now() - T0) / 1000).toFixed(0)} s`);
console.log(bad ? `${bad} BAD` : 'pads ok');
process.exit(bad ? 1 : 0);
