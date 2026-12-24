// Renders fixed views in real Chrome, saves them and reports GPU time. node tools/shots.mjs [outdir] [query]
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import fs from 'node:fs';
const out = process.argv[2] ?? 'shots',
  extra = process.argv[3] ?? '',
  only = process.argv[4]?.split(',');
fs.mkdirSync(out, { recursive: true });
const views = {
  village: [-5760, -420, 26, -5800, 1665, 300],
  forest: [-6350, -900, 3, -5500, 1690, -300],
  lift: [-3700, 330, 14, -2300, 2250, 330],
  village_up: [-5950, 60, 60, -2000, 2500, 300],
  mid_mountain: [-2900, 900, 12, 2400, 3300, 600],
  glacier: [2440, 40, 6, 5200, 3500, 900],
  glacier_west: [3300, 300, 25, -9000, 2300, 600],
  rider_eye: [-1200, 500, 1.7, -3500, 2200, 700],
};
const hours = [
  [7.9, 'mid_mountain'],
  [8.7, 'rider_eye'],
  [16.4, 'glacier_west'],
  [17.0, 'village'],
  [17.5, 'glacier_west'],
  [21, 'village'],
];
const pistes = JSON.parse(fs.readFileSync('data/baked/resort.json')).pistes,
  run = n => {
    const p = pistes.filter(p => p.name === n && !p.area).sort((a, b) => b.pts.length - a.pts.length)[0].pts;
    return p[p.length >> 1];
  };
const srv = await createServer({ server: { port: 0, hmr: false, watch: null }, logLevel: 'silent' });
await srv.listen();
const { port } = srv.httpServer.address();
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: +(process.env.DPR ?? 1) },
});
let bad = 0;
const seen = new Set();
try {
  const p = await b.newPage();
  p.on('console', m => {
    if (!['error', 'warn'].includes(m.type())) return;
    bad++;
    const t = m.text().slice(0, 700);
    if (!seen.has(t) && seen.size < 6) {
      seen.add(t);
      console.log(m.type(), t);
    }
  });
  p.on('pageerror', e => {
    bad++;
    console.log('pageerror', String(e).slice(0, 900));
  });
  const broken = new Promise((_, no) => {
    p.on('response', r => {
      if (r.status() >= 500) r.text().then(t => no(new Error(`${r.url()} -> ${t.replace(/<[^>]+>/g, ' ').slice(0, 500)}`)), no);
    });
    p.on('pageerror', e => {
      if (!p.up) no(e);
    });
  });
  broken.catch(() => {});
  const t0 = Date.now();
  await p.goto(`http://localhost:${port}/?test&${extra}`);
  await Promise.race([broken, p.waitForFunction('window.game?.ready', { timeout: 45000 })]);
  p.up = true;
  if (process.env.CLEAN) await p.addStyleTag({ content: '#ui{display:none!important}' });
  console.log('loaded in', Date.now() - t0, 'ms');
  for (const [name, v] of Object.entries(views)) {
    if (only && !only.includes(name)) continue;
    const r = await p.evaluate(async v => {
      const g = game,
        raf = () => new Promise(requestAnimationFrame);
      g.look(...v);
      let gpu = 0;
      for (let i = 0; i < 30; i++) {
        g.frame();
        await raf();
      }
      for (let i = 0; i < 20; i++) {
        g.timer.begin();
        g.frame();
        gpu += (await g.timer.end())?.delta ?? NaN;
        await raf();
      }
      return { gpu: +(gpu / 20).toFixed(1), tris: g.renderer.info.render.triangles };
    }, v);
    await p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 90 });
    console.log(name, JSON.stringify(r));
  }
  for (const [h, v] of hours) {
    if (only && !only.includes('time')) continue;
    const gpu = await p.evaluate(
      async (h, v) => {
        const g = game;
        g.look(...v);
        g.setHour(h);
        for (let i = 0; i < 24; i++) {
          g.frame();
          await new Promise(requestAnimationFrame);
        }
        g.timer.begin();
        g.sim(1 / 60);
        g.look(...v);
        g.frame();
        return (await g.timer.end())?.delta;
      },
      h,
      views[v],
    );
    const n = `time_${String(h).replace('.', 'h')}_${v}`;
    await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 90 });
    console.log(n, 'gpu with moving sun', gpu?.toFixed(1));
  }
  if (!only || only.includes('time')) await p.evaluate(() => game.setHour(10.5));
  for (const [name, secs, inp] of [
    ['ride_carve', 5, { steer: 0.8 }],
    ['ride_skid', 2, { brake: 0.8, steer: -0.5 }],
    ['ride_air', 0.9, { steer: 0, brake: 0, tuck: 1, jump: true }],
  ]) {
    if (only && !only.includes('ride')) continue;
    const r = await p.evaluate(
      async (secs, inp, name) => {
        const g = game,
          raf = () => new Promise(requestAnimationFrame),
          R = g.play.rider;
        g.play.manual = true;
        Object.assign(R.input, inp);
        let js = 0,
          n = Math.round(secs * 60);
        for (let i = 0; i < n; i++) {
          const t = performance.now();
          g.sim(1 / 60);
          js += performance.now() - t;
          g.frame();
          await raf();
        }
        if (name === 'ride_air') {
          R.input.jump = false;
          for (let i = 0; i < 20; i++) {
            g.sim(1 / 60);
            g.frame();
            await raf();
          }
        }
        g.timer.begin();
        g.frame();
        const gpu = (await g.timer.end())?.delta;
        await raf();
        return { kmh: +(R.vel.length() * 3.6).toFixed(), air: !R.grounded, gpu: +gpu?.toFixed(1), simMs: +(js / n).toFixed(2) };
      },
      secs,
      inp,
      name,
    );
    await p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 90 });
    console.log(name, JSON.stringify(r));
  }
  if (!only || only.includes('pov'))
    for (const [n, at, hour, secs, inp, look] of [
      ['pov_piste', run('Jandri'), 13.5, 4, { steer: 0.35, tuck: 0.4 }, 0],
      ['pov_carve', run('Jandri'), 13.5, 3.2, { steer: -0.8 }, -0.35],
      ['pov_powder', [-1500, 250], 12, 4, { steer: 0.6 }, 0],
      ['pov_down', run('Crêtes'), 14.2, 3, { steer: 0.3 }, -0.8],
    ]) {
      const r = await p.evaluate(
        async (at, hour, secs, inp, look) => {
          const g = game,
            P = g.play,
            R = P.rider;
          g.ui.show('ride');
          P.manual = true;
          if (P.walking) P.toggleWalk();
          P.leaveLift();
          g.setHour(hour);
          const k = g.ground.normal(at[0], at[1], new g.THREE.Vector3());
          P.start(at[0], at[1], Math.atan2(k.x, -k.z), 13);
          if (!P.first) P.toggleView();
          Object.assign(R.input, { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0 }, inp);
          for (let i = 0; i < secs * 60; i++) {
            if (look) {
              P.pitch = look;
              P.idle = 0;
            }
            g.sim(1 / 60);
            if (i > secs * 60 - 50) {
              g.frame();
              await new Promise(requestAnimationFrame);
            }
          }
          g.timer.begin();
          g.frame();
          return {
            gpu: +(await g.timer.end())?.delta.toFixed(1),
            kmh: Math.round(R.vel.length() * 3.6),
            eye: +(g.cam.position.y - g.ground.height(g.cam.position.x, g.cam.position.z)).toFixed(2),
            crash: R.crash > 0,
          };
        },
        at,
        hour,
        secs,
        inp,
        look,
      );
      await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 92 });
      console.log(n, JSON.stringify(r));
    }
  if (!only || only.includes('pov'))
    await p.evaluate(() => {
      if (game.play.first) game.play.toggleView();
    });
  if (!only || only.includes('walk'))
    for (const [n, x, z, hour, pitch, secs] of [
      ['walk_powder', -3060, 760, 11, -0.55, 5],
      ['walk_down', -3060, 760, 11, -1.25, 4],
      ['walk_piste', ...run('Jandri'), 14.5, -0.5, 5],
      ['walk_golden', -3060, 760, 15.7, -0.35, 5],
    ]) {
      const r = await p.evaluate(
        async (x, z, hour, pitch, secs) => {
          const g = game,
            P = g.play,
            W = P.walker;
          g.ui.show('ride');
          P.manual = true;
          if (P.walking) P.toggleWalk();
          P.leaveLift();
          P.start(x, z, 2.2, 0);
          P.dir.set(Math.sin(2.2), 0, -Math.cos(2.2));
          P.toggleWalk();
          g.setHour(hour);
          W.input.y = 1;
          for (let i = 0; i < secs * 60; i++) {
            g.sim(1 / 60);
            if (i % 2 === 0) g.frame();
            if (i % 30 === 0) await new Promise(requestAnimationFrame);
          }
          W.input.y = 0;
          W.yaw += Math.PI;
          W.pitch = pitch;
          for (let i = 0; i < 40; i++) {
            g.sim(1 / 60);
            g.frame();
            await new Promise(requestAnimationFrame);
          }
          g.timer.begin();
          g.frame();
          return { gpu: +(await g.timer.end())?.delta.toFixed(1), sink: +W.sink.toFixed(3), sources: g.sound.s.sources.length };
        },
        x,
        z,
        hour,
        pitch,
        secs,
      );
      await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 92 });
      console.log(n, JSON.stringify(r));
    }
  if (only?.includes('walk'))
    await p.evaluate(() => {
      if (game.play.walking) game.play.toggleWalk();
    });
  if (!only || only.includes('ui')) {
    // the parts a player clicks
    console.log(
      'lift',
      JSON.stringify(
        await p.evaluate(async () => {
          const g = game,
            R = g.play,
            l = g.resort.data.lifts.find(l => l.name === 'Diable');
          R.manual = true;
          Object.assign(R.rider.input, { steer: 0, tuck: 0, brake: 0, jump: false });
          R.start(l.pts[0][0] + 5, l.pts[0][2], 0, 0);
          g.setHour(15.6);
          const y0 = R.rider.pos.y,
            near = R.nearLift?.name;
          R.toggleLift();
          for (let i = 0; i < 60 * 45; i++) g.sim(1 / 60);
          R.yaw = 2.5;
          R.idle = -99;
          for (let i = 0; i < 60; i++) {
            g.sim(1 / 60);
            g.frame();
            await new Promise(requestAnimationFrame);
          }
          const mid = R.rider.pos.y;
          R.keys.add('Space');
          let n = 0;
          while (R.ride && n++ < 9000) g.sim(1 / 60);
          R.keys.clear();
          return { near, bottom: Math.round(y0), mid: Math.round(mid), top: Math.round(R.rider.pos.y), off: !R.ride };
        }),
      ),
    );
    await p.evaluate(async () => {
      const g = game;
      g.ui.drop(-3300, 700);
      g.setHour(11.5);
      for (let i = 0; i < 90; i++) {
        g.sim(1 / 60);
        g.frame();
        await new Promise(requestAnimationFrame);
      }
    });
    await p.screenshot({ path: `${out}/ui_ride.jpg`, type: 'jpeg', quality: 90 });
    await p.keyboard.press('m');
    await new Promise(r => setTimeout(r, 900));
    await p.screenshot({ path: `${out}/ui_map.jpg`, type: 'jpeg', quality: 90 });
    await p.mouse.click(760, 480);
    await new Promise(r => setTimeout(r, 300));
    console.log(
      'map click',
      JSON.stringify(
        await p.evaluate(() => ({
          mode: game.ui.mode,
          at: game.play.rider.pos.toArray().map(Math.round),
          piste: game.ui.piste(game.play.rider.pos.x, game.play.rider.pos.z)?.name,
        })),
      ),
    );
    await p.evaluate(async () => {
      game.ui.show('title');
      game.setHour(16.3);
      for (let i = 0; i < 30; i++) {
        game.sim(1 / 60);
        game.frame();
        await new Promise(requestAnimationFrame);
      }
    });
    await new Promise(r => setTimeout(r, 800));
    await p.screenshot({ path: `${out}/ui_title.jpg`, type: 'jpeg', quality: 90 });
  }
} finally {
  await Promise.race([Promise.allSettled([b.close(), srv.close()]), new Promise(r => setTimeout(r, 3000))]);
}
console.log('console problems:', bad);
process.exit(process.exitCode ?? 0); // the dev server can hold the process open
