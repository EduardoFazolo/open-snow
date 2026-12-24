// ALONE=1 bash tools/turn.sh node tools/replay/check.mjs <your Vite port>
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const port = Number(process.argv[2]);
assert(port > 1023 && port !== 5173);
mkdirSync('shots', { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'],
  defaultViewport: { width: 1120, height: 700, deviceScaleFactor: 1 },
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => {
    console.error(e);
    errors.push(e.message);
  });
  page.on('console', m => {
    if (m.type() === 'error') {
      console.error(m.text().slice(0, 500));
      errors.push(m.text());
    }
  });
  await page.goto('http://localhost:' + port + '/?test&at=2440,40,200&hour=14.6');
  await page.waitForFunction('window.game?.ready', { timeout: 30000 });
  const shot = label => page.screenshot({ path: 'shots/replay-' + label + '.png' });
  await page.evaluate(async () => {
    const { play, cam, replay } = game;
    window.live = [];
    window.frame = async dt => {
      await new Promise(requestAnimationFrame);
      game.sim(dt);
      game.frame();
    };
    window.read = () => [play.rider.pos.clone(), play.at.clone(), cam.position.clone(), cam.quaternion.clone()];
    await frame(0);
    if (!replay) throw Error('Missing replay');
  });
  await page.keyboard.down('w');
  for (let i = 0; i < 20; i++) {
    const k = i % 8;
    if (k === 1) await page.keyboard.down('d');
    if (k === 3) await page.keyboard.up('d');
    if (k === 5) await page.keyboard.down('a');
    if (k === 7) await page.keyboard.up('a');
    if (i === 6) await page.keyboard.down('Space');
    if (i === 8) await page.keyboard.up('Space');
    if (i === 12 || i === 16) await page.keyboard.press('v');
    await page.evaluate(async () => {
      for (let j = 0; j < 18; j++) await frame(1 / 60);
      live.push(read());
    });
    if (i === 19) await shot('live');
  }
  await page.keyboard.up('w');
  await page.keyboard.press('p');
  await page.click('#library form button');
  await page.waitForSelector('#rides .row');
  await new Promise(resolve => setTimeout(resolve, 750));
  await shot('library');
  await page.click('#rides .row button');
  await page.waitForFunction('game.replay.player');
  const result = await page.evaluate(async () => {
    const { replay } = game,
      player = replay.player;
    window.settle = async () => {
      for (let i = 0; replay.busy; i++) {
        if (i > 200) throw Error('Stalled seek');
        await frame(0);
      }
    };
    await settle();
    const max = (window.errorsAtTime = [0, 0, 0, 0]);
    window.compare = i =>
      read().forEach((v, j) => {
        const error = j === 3 ? (v.angleTo(live[i][j]) * 180) / Math.PI : 1000 * v.distanceTo(live[i][j]);
        max[j] = Math.max(max[j], error);
      });
    for (let i = 0; i < 20; i++) {
      for (let j = 0; j < 18; j++) await frame(1 / 60);
      compare(i);
    }
    return { max, events: player.ride.events.map(e => e.type) };
  });
  console.log('20 moments [physics mm, board mm, camera mm, angle degrees]', result);
  await page.mouse.move(450, 680);
  await new Promise(resolve => setTimeout(resolve, 750));
  await shot('play');
  await page.evaluate(async () => {
    const p = game.replay.player;
    p.seek(3);
    await settle();
    compare(9);
    p.seek(6);
    await settle();
    compare(19);
    for (let i = 0; i < 5; i++) await frame(0);
  });
  await shot('seek');
  const more = await page.evaluate(async () => {
    const { replay, play, cam, day } = game,
      p = replay.player;
    const { encodeRide, decodeRide } = await import('/src/replay/format.js');
    const { Recorder } = await import('/src/replay/recorder.js');
    const { importRide, listRides, loadRide } = await import('/src/replay/store.js');
    for (const i of [16, 8, 4, 15]) {
      p.seek((i + 1) * 0.3);
      await settle();
      compare(i);
    }
    p.paused = true;
    const t = p.time;
    await frame(1 / 60);
    if (t !== p.time) throw Error('pause');
    p.toggleView();
    p.speed = 0.125;
    p.paused = false;
    await frame(0.08);
    if (Math.abs(p.time - t - 0.01) > 1e-7) throw Error('speed');
    const ride = p.ride;
    const film = {
      ...ride,
      film: true,
      tracks: {
        ...ride.tracks,
        headPosition: { hz: 60, values: [2440, 3500, 40] },
        headOrientation: { hz: 60, values: [0, 0, 0, 1] },
      },
      lens: { fovY: 78 },
    };
    const id = await importRide(new File([encodeRide(film)], 'Example.firn'));
    if (!(await listRides()).some(r => r.id === id && r.film)) throw Error('film import');
    replay.start(await loadRide(id));
    await settle();
    if (cam.position.y !== 3500 || cam.fov !== 78 || cam.quaternion.w !== 1) throw Error('film lens');
    replay.stop();
    await settle();
    const bench = new Recorder();
    const samples = [];
    for (let pass = 0; pass < 10; pass++) {
      const start = performance.now();
      for (let i = 0; i < 10000; i++) bench.record(play, day.hour, 0.01);
      samples.push((performance.now() - start) / 10000);
    }
    // Repeat the real six-second input for a ten-minute storage stress test.
    const tracks = {};
    for (const [name, { hz, values }] of Object.entries(ride.tracks)) {
      const width = Math.round(values.length / (hz * ride.duration + 1));
      if (width < 1) {
        tracks[name] = ride.tracks[name];
        continue;
      }
      const part = values.subarray(0, values.length - width);
      const all = new Float64Array(part.length * 100);
      for (let i = 0; i < 100; i++) all.set(part, i * part.length);
      tracks[name] = { hz, values: all };
    }
    const events = Array.from({ length: 100 }, (_, i) =>
      ride.events.map(e => ({ ...e, time: e.time + i * ride.duration })),
    ).flat();
    const bytes = encodeRide({ ...ride, duration: 600, tracks, events });
    decodeRide(bytes);
    return { seekMax: errorsAtTime, bytes: bytes.byteLength, msPerFrame: samples.sort((a, b) => a - b)[5] };
  });
  console.log(more);
  assert(result.max.slice(0, 3).every(v => v < 1) && result.max[3] < 0.01);
  assert(more.seekMax.slice(0, 3).every(v => v < 1) && more.seekMax[3] < 0.01);
  assert(more.bytes < 1e6);
  await page.click('#back');
  await page.keyboard.down('w');
  await page.keyboard.down('a');
  const between = await page.evaluate(async () => {
    const { Recorder } = await import('/src/replay/recorder.js');
    const { encodeRide, decodeRide } = await import('/src/replay/format.js');
    const rec = new Recorder(2);
    live.length = 0;
    errorsAtTime.fill(0);
    rec.record(game.play, game.day.hour, 0);
    for (let i = 1; i <= 125; i++) {
      await frame(0.01);
      rec.record(game.play, game.day.hour, 0.01);
      if (i % 6 === 0) live.push(read());
    }
    game.replay.start(decodeRide(encodeRide(rec.snapshot())));
    await settle();
    for (let i = 0; i < 20; i++) {
      for (let j = 0; j < 6; j++) await frame(0.01);
      compare(i);
    }
    return errorsAtTime;
  });
  await page.keyboard.up('w');
  await page.keyboard.up('a');
  console.log('100 Hz at 20 more moments [physics mm, board mm, camera mm, angle degrees]', between);
  assert(between.slice(0, 3).every(v => v < 5) && between[3] < 0.1);
  await page.click('#closeReplay');
  await page.evaluate(() => settle());
  await page.click('#back');
  await page.evaluate(() => {
    if (game.ui.mode !== 'ride') throw Error('Did not resume');
    game.play.start(-3966, 831, 5.2, 0);
  });
  await page.keyboard.press('x');
  await page.keyboard.down('w');
  await page.evaluate(async () => {
    for (let i = 0; i < 60; i++) await frame(1 / 30);
  });
  await page.keyboard.up('w');
  await page.keyboard.press('x');
  await page.evaluate(() => {
    const { play, resort } = game,
      l = resort.data.lifts.find(l => l.ride);
    play.start(l.pts[0][0] + 4, l.pts[0][2] + 4, 0, 0);
  });
  await page.keyboard.press('f');
  await page.evaluate(async () => {
    for (let i = 0; i < 12; i++) await frame(1 / 30);
    const { encodeRide, decodeRide } = await import('/src/replay/format.js');
    const ride = decodeRide(encodeRide(game.replay.recorder.snapshot()));
    if (!ride.events.some(e => e.type === 'step')) throw Error('Missing boot print');
    game.replay.start(ride);
    const p = game.replay.player;
    p.seek(ride.duration - 0.1);
    await settle();
    if (!game.play.ride) throw Error('Lift');
    p.seek(ride.duration - 1);
    await settle();
    if (!game.play.walking) throw Error('Walk');
  });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
