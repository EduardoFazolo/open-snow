// bash tools/turn.sh node tools/vr/menu.mjs <port> <prefix> ['&mountain=zermatt'] [map,suit]
// The menu in the headset as somebody uses it, with the real loop and no headset: open it, point at the map, pull the trigger, stand there. Then the wingsuit: an edge, the leap, turning by leaning and with the arms, a dive, the parachute, his feet, back to the edge, and off on the board again.
// Left eye of every step in shots/vr/<prefix>_*.jpg, and how long the longest picture took while the map came.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import puppeteer from '../chrome.mjs';
const [, , port, prefix = 'menu', query = '', parts = 'map,suit'] = process.argv, { LEVEL = 'least', GLASS = '1440x1584', AT = '2440,40,200' } = process.env;
mkdirSync('shots/vr', { recursive: true });
const browser = await puppeteer.launch({ headless: true, protocolTimeout: 120000, defaultViewport: { width: 1440, height: 792, deviceScaleFactor: 1 }, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'] });
const errors = [];
let n = 0;
try {
  const p = await browser.newPage();
  p.on('pageerror', e => errors.push(String(e.stack ?? e).slice(0, 900)));
  p.on('console', m => (m.type() === 'error' || /INVALID_|validation error|Could not enter VR|Device Lost|no map in the headset/i.test(m.text())) && errors.push(m.text().slice(0, 900)));
  await p.goto(`http://localhost:${port}/?flight=0&day=clear&hour=11&vr=pretend&level=${LEVEL}&glass=${GLASS}${query ? query : `&at=${AT}`}`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  await p.waitForFunction('game.vr?.ready && game.play.time > 0.5', { timeout: 60000, polling: 50 }); // the window's own clock stands still meanwhile
  await p.evaluate(() => {
    const { session } = navigator.xr, { THREE } = game, [left] = session.inputSources, { head } = session, draw = session.draw, ahead = new THREE.Vector3(0, 0, -1);
    let last = 0;
    const t = (window.T = {
      longest: 0, wait: s => new Promise(r => setTimeout(r, s * 1000)), part: game.vr.parts.find(o => o.board), head, shot: null,
      async until(f, s = 20) { for (let i = 0; i < s * 20; i++) { if (f()) return true; await t.wait(0.05); } return false; }, // prettier-ignore
      async press(b, s = 0.12) { left.gamepad.buttons[b].value = 1; await t.wait(s); left.gamepad.buttons[b].value = 0; await t.wait(0.12); }, // prettier-ignore
      /** The left hand points at a sheet, x and y in its widths from the middle. */
      aim(o, x, y) { const a = left.targetRaySpace.transform; a.orientation.setFromUnitVectors(ahead, new THREE.Vector3(x * o.wide, y * o.wide, 0).applyQuaternion(o.turn).add(o.at).sub(a.position).normalize()); }, // prettier-ignore
      eye: () => new Promise(done => (t.shot = done)),
    });
    session.draw = function (now) {
      const at = performance.now();
      if (last) t.longest = Math.max(t.longest, at - last);
      last = at;
      draw.call(this, now);
      if (!t.shot) return;
      const c = session.canvas, k = Object.assign(document.createElement('canvas'), { width: c.width / 2, height: c.height }); // the canvas holds a picture only until the page gives way
      k.getContext('2d').drawImage(c, 0, 0);
      t.shot(k.toDataURL('image/jpeg', 0.93).split(',')[1]);
      t.shot = null;
    };
  });
  const picture = async name => writeFileSync(`shots/vr/${prefix}_${String(++n).padStart(2, '0')}_${name}.jpg`, Buffer.from(await p.evaluate(() => T.eye()), 'base64')),
    say = (...o) => console.log(...o), at = () => p.evaluate(() => { const { play } = game, q = play.walking ? play.walker.pos : play.rider.pos; return [q.x, q.y, q.z].map(v => Math.round(v)).join(' '); }); // prettier-ignore
  if (parts.includes('map')) {
    await p.evaluate(async () => { T.longest = 0; await T.press(5); });
    const came = await p.evaluate(async () => { const { map } = T.part.board; return { map: !!map, came: map ? await T.until(() => map.living) : null }; }); // prettier-ignore
    await p.evaluate(() => T.wait(1.5));
    say('menu open', JSON.stringify(came), 'longest picture', (await p.evaluate(() => T.longest)).toFixed(0), 'ms');
    await picture('menu');
    const run = await p.evaluate(async () => {
      const { map } = T.part.board;
      if (!map) return null;
      for (const y of [0.05, -0.05, 0.12, -0.12, 0.18]) for (let x = -0.4; x < 0.4; x += 0.03) {
        T.aim(map, x, y);
        await T.wait(0.2); // a run lights up when the hand has been on it for a moment
        if (!map.run || !map.place) continue;
        await T.wait(0.6);
        if (map.run && map.place) return { name: map.run.name, place: map.place };
      }
    });
    say('points at', JSON.stringify(run));
    await picture('points');
    await p.evaluate(async () => { T.longest = 0; await T.press(0); await T.wait(1.2); }); // prettier-ignore
    say('stands at', await at(), 'menu', await p.evaluate(() => T.part.board.open), 'longest picture', (await p.evaluate(() => T.longest)).toFixed(0), 'ms');
    await picture('there');
  }
  if (parts.includes('suit')) {
    await p.evaluate(async () => { const { board } = T.part; if (!board.open) await T.press(5); await T.until(() => !board.map || board.map.living); T.aim(board, 0.29, -0.005); await T.wait(0.5); }); // prettier-ignore
    await picture('wingsuit');
    const edge = await p.evaluate(async () => { T.longest = 0; await T.press(0); const ok = await T.until(() => !T.part.board.open, 8); await T.wait(1.5); return { ok, gear: game.play.gear, longest: Math.round(T.longest) }; }); // prettier-ignore
    say('edge', JSON.stringify(edge), await at());
    await picture('edge');
    await p.evaluate(() => T.press(0));
    await p.evaluate(() => T.wait(0.5));
    await picture('leap');
    const state = () => p.evaluate(() => { const { play } = game, f = play.wing.flight; return `${play.flying ? play.wing.stage : play.falling ? 'FALLS' : play.gear} way ${(f.heading * 57.3).toFixed(0)} bank ${(f.bank * 57.3).toFixed(0)} ${(f.speed * 3.6).toFixed(0)} km/h, ${f.air.toFixed(0)} m over the snow`; }); // prettier-ignore
    await p.evaluate(() => T.wait(2));
    say('flies', await state());
    await picture('flies');
    await p.evaluate(async () => { T.head.position.x += 0.17; await T.wait(1.5); }); // prettier-ignore
    say('leans right', await state());
    await picture('right');
    await p.evaluate(async () => { T.head.position.x -= 0.17; const [l, r] = navigator.xr.session.inputSources; l.gripSpace.transform.position.set(-0.6, 1.1, -0.2); r.gripSpace.transform.position.set(0.6, 1.6, -0.2); await T.wait(1.5); }); // prettier-ignore
    say('left arm down', await state());
    await picture('arms');
    await p.evaluate(async () => { const [l, r] = navigator.xr.session.inputSources; l.gripSpace.transform.position.set(-0.29, 1.13, -0.36); r.gripSpace.transform.position.set(0.29, 1.13, -0.36); T.head.position.z += 0.17; await T.wait(1.2); T.head.position.z -= 0.17; }); // prettier-ignore
    say('leans back', await state());
    await p.evaluate(() => T.press(0));
    await p.evaluate(() => T.wait(2.5));
    say('parachute', await state());
    await picture('parachute');
    const landed = await p.evaluate(async () => { await T.until(() => !game.play.flying || (game.play.wing.stage === 'chute' && game.play.wing.flight.air < 7), 100); T.head.position.z += 0.17; await T.until(() => !game.play.flying, 15); T.head.position.z -= 0.17; await T.wait(1.5); return !game.play.falling; }); // prettier-ignore
    say('on the snow', landed ? 'on his feet' : 'FELL', await state(), await at());
    await picture('landed');
    await p.evaluate(async () => { const a = navigator.xr.session.inputSources[1].gamepad.buttons[4]; a.value = 1; await T.wait(0.15); a.value = 0; await T.wait(1); }); // prettier-ignore
    say('back at', await at(), await state());
    await p.evaluate(async () => { const { board } = T.part; await T.press(5); T.aim(board, 0, 0.19); await T.wait(0.3); await T.press(0); await T.wait(1.5); }); // prettier-ignore
    say('next run', await state(), await at());
    await picture('rides');
  }
  assert.deepEqual(errors, []);
  assert.ok(await p.evaluate(() => game.vr.on), 'out of VR');
  say('no error');
} catch (e) { console.log(String(e.message ?? e).slice(0, 1500)); process.exitCode = 1; } // prettier-ignore
finally { await browser.close(); } // prettier-ignore
process.exit();
