// The second stick, as sheets of pictures: does he slide, brake and turn the board in the air like a rider?
//   bash tools/turn.sh node tools/feel/drift.mjs <port> <prefix> [tap,hold,left,into,counter,brake,shifty,shiftyleft,grab,tweak,across] [behind,side] [x z heading hour]     in the game
//   node tools/feel/drift.mjs draw <prefix> [cases] [views]                                                  no browser: the body only, stiff clothes, seconds
// Writes shots/drift/<prefix>_<case>_<view>.jpg (or .png), eight moments each, read from left to right, and says what the board did.
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port = '5314', pre = 'drift', list = 'tap,hold,left,into,counter,brake,shifty,shiftyleft,grab,tweak,across', views = process.argv[2] === 'draw' ? 'behind' : 'behind,side', X = '-4231', Z = '331', H = '350', hour = '13.9'] = process.argv;
mkdirSync('shots/drift', { recursive: true });
// v: speed at the start, from and to: the seconds the pictures are taken from, jump: pressed from this second for a quarter of one
const CASES = {
  // Plain turns, no second stick: toes, heels, toes, held as long as a player holds them.
  turns: { v: 15, from: 1.2, to: 5.2, keys: `t=>({tuck:1,steer:t<0.6?0:(((t-0.6)%1.6)<0.1?0:(((t-0.6)/1.6)%2<1?1:-1))})` },
  long: { v: 17, from: 1.0, to: 5.8, keys: `t=>({tuck:1,steer:t<0.6?0:(t<3?1:t<3.12?0:-1)})` },
  soft: { v: 11, from: 1.2, to: 5.2, keys: `t=>({tuck:0,steer:0.5*Math.sin((t-0.4)*Math.PI/1.6)})` },
  tap: { v: 13, from: 0.9, to: 2, keys: `t=>({tuck:1,slide:t>1&&t<1.1?1:0})` },
  hold: { v: 15, from: 0.9, to: 3, keys: `t=>({tuck:1,slide:t>1&&t<2.2?1:0})` },
  left: { v: 15, from: 0.9, to: 3, keys: `t=>({tuck:1,slide:t>1&&t<2.2?-1:0})` },
  into: { v: 15, from: 0.8, to: 2.9, keys: `t=>({tuck:1,steer:t>0.5?-1:0,slide:t>1?-0.65:0})` },
  counter: { v: 15, from: 0.8, to: 2.9, keys: `t=>({tuck:1,steer:t>0.5?-1:0,slide:t>1?0.65:0})` },
  brake: { v: 15, from: 0.9, to: 3.4, keys: `t=>({tuck:t<1?1:0,slideBrake:t>1?1:0})` },
  shifty: { v: 14, jump: 0.7, air: 1, keys: `t=>({tuck:t<0.9?1:0,slide:t>1.05&&t<1.45?1:0})` },
  shiftyleft: { v: 14, jump: 0.7, air: 1, keys: `t=>({tuck:t<0.9?1:0,slide:t>1.05&&t<1.45?-1:0})` },
  grab: { v: 14, jump: 0.7, air: 1, keys: `t=>({tuck:t<0.9?1:0,slide:t>1.05&&t<1.5?1:0,jump:t>1.15&&t<1.7,grab:'indy'})` },
  tweak: { v: 14, jump: 0.7, air: 1, keys: `t=>({tuck:t<0.9?1:0,tweak:t>1.05&&t<1.55?1:0,jump:t>1.15&&t<1.7,grab:'melon'})` },
  across: { v: 14, jump: 0.7, air: 1, more: 0.7, keys: `t=>({tuck:t<0.9?1:0,slide:t>1.05&&t<2.4?1:0})` },
};
const OFF = { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '', slide: 0, slideBrake: 0, tweak: 0 };
const names = list.split(',');
if (port === 'draw') {
  const { Figure, Rider, THREE, orient } = await import('../rider/headless.mjs'),
    { sheet } = await import('../rider/sketch.mjs'),
    { plane } = await import('./plane.mjs');
  for (const name of names) {
    const c = CASES[name],
      ground = plane(16, 1, c.air ? d => -Math.min(Math.max(d - 19, 0) * 0.35, 3) : undefined),
      r = new Rider(ground),
      fig = new Figure(),
      q = new THREE.Quaternion(),
      keys = (0, eval)(c.keys),
      rows = [],
      said = [];
    r.place(0, 0, 0, c.v);
    r.onCrash = (_, why) => said.push('FALL ' + why);
    let left = 0,
      landed = 0;
    for (let i = 0; i < 60 * 5; i++) {
      const t = i / 60;
      Object.assign(r.input, OFF, keys(t));
      if (c.jump && t >= c.jump && t < c.jump + 0.25) r.input.jump = true;
      const was = r.grounded;
      (r.step(1 / 120), r.step(1 / 120));
      if (was && !r.grounded) left ||= t;
      if (!was && r.grounded && left) landed ||= t;
      fig.update(r, r.pos, orient(r, q), 1 / 60, t);
      rows.push(fig.save(new Array(Figure.size).fill(0)));
      if (i % 9 === 0) said.push(`${t.toFixed(2)}:${((r.slip * 180) / Math.PI).toFixed()}`);
      if (landed && t > landed + (c.more ?? 0.35)) break;
    }
    const from = Math.round(60 * (c.air ? left - 0.1 : c.from)),
      to = c.air ? rows.length : Math.round(60 * c.to),
      n = 240,
      step = 0.25,
      [x0, , z0] = rows[from],
      y = [];
    for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) y.push(ground.height(x0 - 30 + k * step, z0 - 50 + j * step));
    const e = Math.max(1, Math.floor((to - from) / 12));
    for (const view of views.split(',')) {
      writeFileSync(`shots/drift/${pre}_${name}_${view}.png`, sheet({ rows: rows.slice(0, from + 12 * e), notes: rows.map((_, i) => (i / 60).toFixed(2) + ' s 0'), from, dt: 1 / 60, dir: [0, 0, -1], ground: { n, step, x: x0 - 30, z: z0 - 50, y } }, view, e));
      console.log(`shots/drift/${pre}_${name}_${view}.png  every ${((e * 1000) / 60).toFixed()} ms`);
    }
    console.log('  board across (s:deg)', said.join(' '));
  }
  process.exit(0);
}
const { default: puppeteer } = await import('../chrome.mjs');
const b = await puppeteer.launch({ headless: true, protocolTimeout: 170000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1280,800'], defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 1.5 } });
let bad = 0;
try {
  const p = await b.newPage();
  p.on('pageerror', e => (bad++, console.log('ERR', String(e.stack ?? e).slice(0, 600))));
  await p.evaluateOnNewDocument(() => {
    // a file saved meanwhile must not reload the page in the middle
    window.WebSocket = class {
      addEventListener() {}
      close() {}
      send() {}
    };
  });
  await p.goto(`http://localhost:${port}/?test&scale=1&day=clear&hour=${hour}`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  for (const name of names)
    for (const view of views.split(',')) {
      const o = await p.evaluate(
        async (c, view, OFF, X, Z, H) => {
          const g = game,
            P = g.play,
            r = P.rider,
            keys = (0, eval)(c.keys),
            raf = () => new Promise(requestAnimationFrame),
            W = 640,
            HI = 420,
            sheet = new OffscreenCanvas(4 * W, 2 * HI),
            k = sheet.getContext('2d'),
            eye = r.pos.clone(),
            said = [];
          k.imageSmoothingQuality = 'high';
          g.ui.show('ride');
          P.manual = true;
          document.getElementById('tip').style.display = 'none';
          if (P.first) P.toggleView();
          P.start(X, Z, (H * Math.PI) / 180, c.v);
          let n = 0,
            left = 0,
            landed = 0,
            next = c.from ?? 1e9,
            every = c.air ? 0.16 : (c.to - c.from) / 7;
          for (let i = 0; i < 60 * 6 && n < 8; i++) {
            const t = i / 60;
            Object.assign(r.input, OFF, keys(t));
            if (c.jump && t >= c.jump && t < c.jump + 0.25) r.input.jump = true;
            const was = r.grounded;
            g.sim(1 / 60);
            if (P.falling) said.push('FELL');
            if (was && !r.grounded && c.jump && t > c.jump && !left) ((left = t), (next = t + 0.05));
            if (!was && r.grounded && left && !landed) ((landed = t), said.push(`landed after ${(t - left).toFixed(2)} s, ${((r.slip * 180) / Math.PI).toFixed()} across`));
            if (view === 'side' && t > next - 0.6) {
              // from beside him, level with his hips
              const s = r.vel.clone().setY(0).normalize(),
                e = g.cam;
              eye.set(P.at.x - s.z * 3.4 + s.x * 0.3, P.at.y + 1.1, P.at.z + s.x * 3.4 + s.z * 0.3);
              eye.y = Math.max(eye.y, g.ground.height(eye.x, eye.z) + 0.5);
              e.position.copy(eye);
              e.up.set(0, 1, 0);
              e.lookAt(P.at.x, P.at.y + 0.75, P.at.z);
              e.updateMatrixWorld();
            }
            if (t < next - 0.6) continue;
            await raf();
            g.frame();
            if (t < next) continue;
            next += every;
            const d = g.renderer.domElement,
              w = d.width * (view === 'side' ? 0.62 : 0.5),
              h = (w * HI) / W,
              at = P.at.clone().setY(P.at.y + 0.8).project(g.cam),
              cx = Math.min(Math.max((at.x * 0.5 + 0.5) * d.width, w / 2), d.width - w / 2),
              cy = Math.min(Math.max((0.5 - at.y * 0.5) * d.height, h / 2), d.height - h / 2);
            k.drawImage(d, cx - w / 2, cy - h / 2, w, h, (n % 4) * W, (n >> 2) * HI, W, HI);
            said.push(`${t.toFixed(2)}:${((r.slip * 180) / Math.PI).toFixed()}/${(r.vel.length() * 3.6).toFixed()}`);
            n++;
          }
          const u = new Uint8Array(await (await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer());
          let s = '';
          for (let j = 0; j < u.length; j += 32768) s += String.fromCharCode(...u.subarray(j, j + 32768));
          return { jpg: btoa(s), said: said.join(' ') };
        },
        CASES[name],
        view,
        OFF,
        +X,
        +Z,
        +H,
      );
      writeFileSync(`shots/drift/${pre}_${name}_${view}.jpg`, Buffer.from(o.jpg, 'base64'));
      console.log(`shots/drift/${pre}_${name}_${view}.jpg  (s:deg across/km/h) ${o.said}`);
    }
} finally {
  await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]);
}
process.exit(bad ? 1 : 0);
