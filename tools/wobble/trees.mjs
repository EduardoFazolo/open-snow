// Pictures of the snow on one tree, near and far, with the sun behind you, from the side and against it:
//   bash tools/turn.sh node tools/wobble/trees.mjs <port> <prefix> [tree=x:z] ['2,8,30,150'] ['behind,side,against'] ['golden,noon,blue,dusk'] ['&query']
//   FIND=1: only lists trees that stand free beside a run (x:z, height, snow load), nearest to the seat given as tree=x:z first.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, tree = 'tree=-4753:921', fars = '2,8,30,150', sides = 'behind,side,against', lights = 'golden', query = ''] = process.argv, W = +(process.env.W ?? 1000), H = +(process.env.H ?? 620);
const SIDE = { behind: 180, side: 90, against: 0 }, // where the eye stands: turned from the sun, seen from the tree
  LIFT = { golden: 7.2, noon: 33, blue: 0.8, dusk: -3 };
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: W, height: H, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage(), seen = new Set(), say = t => { t = t.slice(0, 2500); if (!seen.has(t) && seen.size < 12) { seen.add(t); console.log(t); } };
  p.on('pageerror', e => say('ERR ' + (e.stack ?? e))); p.on('console', m => (/error|invalid|fail|No warm/i.test(m.text()) || m.type() === 'error') && say(m.text()));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=1&day=clear${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  const [x, z] = tree.split('=')[1].split(':').map(Number);
  if (process.env.FIND) for (const at of tree.split('=')[1].split(';')) {
    console.log(at + '\n' + await p.evaluate(([x, z]) => {
      const g = game, F = g.forest ?? g.resort.forest, out = [], suns = [8.5, 9, 9.5, 14.5, 15, 15.5, 16, 16.2].map(t => { g.setHour(t); return [`${t}(${g.sky.elevation.toFixed(0)})`, g.sky.key.toArray()]; });
      F.around(x, z, 260, (k, T) => {
        const o = k * 4, h = T[o + 3]; if (h < 6 || F.I[o + 3] < 0.4 || (F.I[o] % 1) > 0.05) return;
        let near = 0; F.around(T[o], T[o + 2], 7, () => near++); if (near > 1) return;
        const hours = suns.filter(([, s]) => { for (let d = 12; d < 9000; d *= 1.15) if (g.ground.height(T[o] + s[0] * d, T[o + 2] + s[2] * d) > T[o + 1] + 3 + s[1] * d) return false; return true; }).map(q => q[0]);
        out.push([Math.hypot(T[o] - x, T[o + 2] - z), `${T[o].toFixed(1)}:${T[o + 2].toFixed(1)} high ${h.toFixed(1)} kind ${F.I[o] | 0} snow ${F.I[o + 3].toFixed(2)} sun at ${hours.join(' ')} surface ${g.ground.surface(T[o] + 4, T[o + 2], 0).toFixed(2)}`]);
      });
      return out.sort((a, b) => a[0] - b[0]).slice(0, 12).map(([d, t]) => `${d.toFixed(0)} m  ${t}`).join('\n');
    }, at.split(':').map(Number)));
  } else for (const light of lights.split(',')) for (const side of sides.split(',')) for (const far of fars.split(',').map(Number)) {
    const data = await p.evaluate(async ({ x, z, far, turn, lift }) => {
      const g = game, F = g.forest ?? g.resort.forest, cam = g.cam, P = g.play, wait = () => new Promise(requestAnimationFrame);
      let k = -1, best = 1e9; F.around(x, z, 6, (i, T) => { const d = Math.hypot(T[i * 4] - x, T[i * 4 + 2] - z); if (d < best) (best = d), (k = i); });
      const X = F.T[k * 4], Y = F.T[k * 4 + 1], Z = F.T[k * 4 + 2], h = F.T[k * 4 + 3];
      // the hour of the afternoon at which the sun stands so high
      let lo = 12.6, hi = 21; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; g.setHour(m); if (g.sky.elevation > lift) lo = m; else hi = m; }
      const hour = lift > 20 ? 12.6 : lo; g.setHour(hour);
      const a = Math.atan2(g.sky.key.x, -g.sky.key.z) + turn * Math.PI / 180, crown = far < 4 ? Math.min(1.6 + far, h * 0.32) : h * 0.5, reach = far < 4 ? far + 1.4 : far;
      const ex = X - Math.sin(a) * reach, ez = Z + Math.cos(a) * reach, ground = g.ground.height(ex, ez), aim = [X, Y + (far < 4 ? 1.9 : crown), Z], ey = Math.max(ground + 1.7, far > 60 ? Y + h * 0.4 : -1e9);
      g.ui.show('ride'); P.start(ex, ez, a, 0); g.setHour(hour); document.getElementById('tip').style.display = 'none'; P.figure.root.visible = false;
      const fov = cam.fov;
      for (let i = 0; i < 24; i++) { await wait(); g.sim(1 / 60); cam.position.set(ex, ey, ez); cam.fov = far > 12 ? Math.min(fov, 2 * Math.atan(h * 0.75 / far) * 180 / Math.PI) : fov; cam.updateProjectionMatrix(); cam.lookAt(...aim); if (i < 2) g.setHour(hour); if (i > 9 && globalThis.newSnow) newSnow.fast = true; g.terrain.light(g.sky, g.renderer, i < 2); g.frame(); }
      const c = new OffscreenCanvas(g.renderer.domElement.width, g.renderer.domElement.height); c.getContext('2d').drawImage(g.renderer.domElement, 0, 0);
      const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.94 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768));
      await g.renderer.backend.device.queue.onSubmittedWorkDone(); cam.fov = fov; cam.updateProjectionMatrix();
      return [btoa(t), `tree ${X.toFixed(1)}:${Z.toFixed(1)} high ${h.toFixed(1)} hour ${hour.toFixed(2)} sun ${g.sky.elevation.toFixed(1)} exposure ${globalThis.newSnow?.exposure?.value.toFixed(3)}`];
    }, { x, z, far, turn: SIDE[side], lift: LIFT[light] });
    const name = `${pre}_${light}_${side}_${far}`; writeFileSync(`shots/${name}.jpg`, Buffer.from(data[0], 'base64')); console.log(name, data[1]);
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit();
