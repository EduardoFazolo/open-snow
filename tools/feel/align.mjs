// Does the board lie in its own track, and is nothing drawn over it or his shadow? Seen from the player's own camera, 12 pictures a case, with numbers.
//   bash tools/turn.sh node tools/feel/align.mjs <prefix> <port> <page> brake,tb,turn,slow,pivot,none,slide,half [hour]
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import puppeteer from '../chrome.mjs';
const [, , pre = 'al', port = '5199', page = 'index.html', cs = 'brake', hour = '15.5', x0='-4231', z0='331', h0='6.1', js=''] = process.argv, D = 'shots/align/', files = [];
mkdirSync(D, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1500,900'], defaultViewport: { width: 1500, height: 900, deviceScaleFactor: 2 } });
try { const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 600))); p.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && console.log(m.text().slice(0, 600)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/${page}?test&scale=1&hour=${hour}`); await p.waitForFunction('window.game?.ready', { timeout: 70000 });
  await p.exposeFunction('keep', (n, d) => { const f = `${D}${pre}_${n}.jpg`; files.push(f); writeFileSync(f, Buffer.from(d, 'base64')); });
  if (js) await p.evaluate(js); for (const one of cs.split(',')) { files.length = 0; console.log(one); console.log(await p.evaluate(async (cs, X, Z, H) => { const g = game, P = g.play, r = P.rider, G = g.ground; g.ui.show('ride'); P.manual = true; document.getElementById('tip').style.display = 'none';
    const raf = () => new Promise(requestAnimationFrame), V = r.vel.clone(), out = [];
    const shot = async name => { V.copy(P.at).project(g.cam); const W = g.renderer.domElement.width, h = g.renderer.domElement.height, cx = (V.x * .5 + .5) * W, cy = (.5 - V.y * .5) * h, s = W * .30, c = new OffscreenCanvas(800, 560), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(g.renderer.domElement, cx - s / 2, cy - s * .45, s, s * .7, 0, 0, 800, 560); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.93 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); await keep(cs + '_' + name, btoa(t)); };
    const cases = { brake: t => ({ brake: t > 1.2 && t < 2.6 ? 1 : 0 }), none: t => ({}), slow: t => ({ steer: t > 1 ? .9 : 0 }), turn: t => ({ steer: Math.sin(t * 2.2) , tuck: 1}), pivot: t => ({ steer: 1, tuck: t > 3 ? 1 : 0 }), tb: t => ({ steer: t < 1.2 ? 0 : 1, brake: t > 1.2 ? .6 : 0 }), slide: t => ({ tuck: 1, slide: t > 1 ? 1 : 0 }), half: t => ({ tuck: 1, slide: t > 1 ? -.5 : 0 }) }, v0 = { brake: 9, none: 9, slow: 2.5, turn: 10, tb: 8, slide: 11, half: 11, pivot: 1.2 };
    P.start(X, Z, H, v0[cs]); if (P.first) P.toggleView(); let n = 0; const A = V.clone(), B = V.clone();
    for (let i = 0; i < 216; i++) { Object.assign(r.input, { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '', slide: 0 }, cases[cs](i / 60)); if (P.falling) return 'fell'; g.sim(1 / 60); await raf(); g.frame();
      if (i >= 60 && i % 13 === 0) { const w = P.figure.world, bd = w[P.bi ??= w.length - 1]; await shot(n); const BD = newBoard(P);
        const at = [-.6, 0, .6].map(u => [-.12, .12].map(s => { A.set(s, 0, -u).applyQuaternion(BD.q).add(BD.p); return ((A.y - G.height(A.x, A.z)) * 100).toFixed(1); }).join('/')); A.set(0, 0, -1).applyQuaternion(BD.q); const way = Math.atan2(r.vel.x, -r.vel.z), hd = Math.atan2(A.x, -A.z), y = Math.atan2(Math.sin(hd - way), Math.cos(hd - way));
        out.push(`${n++} ${r.grounded ? "" : "AIR "}job ${P.tracks.lay ? "lay" : "none"} v ${(r.vel.length() * 3.6).toFixed(0)} edge ${r.edge.toFixed(2)} slip ${r.slip.toFixed(2)} yaw to path ${(y * 57.3).toFixed(0)}° sink ${(r.sink * 100).toFixed(1)}cm firm ${G.surface(r.pos.x, r.pos.z, 0).toFixed(2)} corners tail|mid|nose L/R ${at.join(' | ')}`); } }
    return out.join('\n'); function newBoard(P) { return P.figure.world[0]; } }, one, +x0, +z0, +h0));
execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap(f => ['-i', f]), '-filter_complex', `xstack=inputs=${files.length}:layout=${files.map((_, i) => `${['0', 'w0', 'w0+w0'][i % 3]}_${i > 2 ? Array(i / 3 | 0).fill('h0').join('+') : 0}`).join('|')},scale=2000:-1`, '-q:v', '3', D + pre + '_' + one + '.jpg']); }
} finally { await b.close(); }
process.exit(0);
