// His hands in the snow of src/wobble/, through his own eyes, sharp.   bash tools/turn.sh node tools/wobble/hands.mjs <port> <prefix> <name=scene:x:z:heading:hour,...> ['&query']
// scenes: roll (he rolls a ball: held, small, large, its groove, left behind), shape (kneels, heaps, digs, pulls, pats: before and after), prints (steps from 1.7 and 0.6 m), all three also with ?wobble=0. PROFILE=<folder>: a browser that remembers its programs.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, list, query = '&day=clear'] = process.argv;
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, ...(process.env.PROFILE ? { userDataDir: process.env.PROFILE } : {}), protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1000, height: 620, deviceScaleFactor: 2 } }),
  late = setTimeout(() => { console.log('time is up'); b.close().finally(() => process.exit(1)); }, +(process.env.MOST ?? 110) * 1000), t0 = Date.now();
try {
  const p = await b.newPage(), seen = new Set(); let broke = false; const say = t => { t = t.slice(0, 1800); if (!seen.has(t) && seen.size < 8) { seen.add(t); console.log(t); } };
  p.on('pageerror', e => { broke = true; say('ERR ' + (e.stack ?? e)); }); p.on('console', m => (m.type() === 'error' || /invalid|Error while/i.test(m.text())) && !/404/.test(m.text()) && (say(m.text()), /Invalid|parsing WGSL/.test(m.text()) && (broke = true)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=1&warm=0${query}`);
  for (let i = 0; !(await p.evaluate(() => !!window.game?.ready).catch(() => false)); i++) { if (broke || i > 300) throw new Error('the game did not start'); await new Promise(r => setTimeout(r, 250)); }
  console.log(`ready after ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  await p.addStyleTag({ content: '#ui{opacity:0!important}' });
  await p.evaluate(() => {
    const g = game, P = g.play, D = Math.PI / 180, H = P.hands;
    g.ui.show('ride'); P.manual = true; P.paused = false;
    window.go = async (n, how, draw = 1) => { for (let i = 0; i < n; i++) { how?.(i); g.sim(1 / 60); if (i % draw === 0 || i === n - 1) { await new Promise(requestAnimationFrame); g.frame(); } } await g.renderer.backend.device.queue.onSubmittedWorkDone(); };
    window.stand = async (x, z, a, hour) => { if (P.ride) P.leaveLift(true); if (P.walking) P.toggleWalk(); g.setHour(hour); P.start(x, z, a * D, 0); P.toggleWalk(); P.walker.place(x, z, a * D); if (P.behind) P.toggleView(); g.terrain.light(g.sky, g.renderer, true); if (globalThis.newSnow) newSnow.fast = true; await go(25); H.moved = true; };
    window.walk = (y, n, draw = 3) => go(n, () => Object.assign(P.walker.input, { x: 0, y, run: false }), draw).then(() => Object.assign(P.walker.input, { x: 0, y: 0 }));
    /** The lens somewhere else: from (x, z) up over the snow towards (X, Y, Z). */
    window.from = async (at, to) => { for (let i = 0; i < 12; i++) { g.sim(1 / 60); g.cam.position.set(...at); g.cam.lookAt(...to); await new Promise(requestAnimationFrame); g.frame(); } };
    window.shot = async () => { await new Promise(requestAnimationFrame); g.frame(); const e = g.renderer.domElement, k = Object.assign(document.createElement('canvas'), { width: e.width, height: e.height }); k.getContext('2d').drawImage(e, 0, 0); await g.renderer.backend.device.queue.onSubmittedWorkDone(); return k.toDataURL('image/jpeg', 0.92); };
  });
  for (const one of list.split(',')) { if (broke) throw new Error('a shader is broken');
    const [name, rest] = one.split('='), [scene, ...n] = rest.split(':'), at = n.map(Number), shoot = async v => { const u = await p.evaluate(() => shot()); writeFileSync(`shots/${pre}_${name}_${v}.jpg`, Buffer.from(u.split(',')[1], 'base64')); };
    await p.evaluate(at => stand(...at), at);
    if (scene === 'roll') {
      await p.evaluate(async () => { const H = game.play.hands, w = game.play.walker; w.pitch = -0.8; H.input.ballHit = true; await go(75, null, 3); w.pitch = -0.45; await go(20); }); await shoot('held');
      await p.evaluate(async () => { const H = game.play.hands; H.input.ballHit = true; await go(40, null, 2); await walk(1, 150); }); await shoot('small');
      await p.evaluate(async () => { await walk(1, 600, 4); await go(10); }); await shoot('large');
      console.log(name, 'ball', await p.evaluate(() => { const b = game.play.hands.roll.ball; return b ? `${b.r.toFixed(3)} m` : 'none: ' + game.play.hands.mode; }));
      await p.evaluate(async () => { const P = game.play, b = P.hands.roll.ball ?? P.hands.pieces.at(-1), h = P.walker.yaw, G = P.afoot ?? P.ground, sx = Math.cos(h), sz = Math.sin(h); window.B = b; const x = b.pos.x + sx * 1.3 - Math.sin(h) * 0.5, z = b.pos.z + sz * 1.3 + Math.cos(h) * 0.5; await from([x, G.height(x, z) + 0.75, z], [b.pos.x - Math.sin(h) * 0.25, b.pos.y - 0.1, b.pos.z + Math.cos(h) * 0.25]); }); await shoot('side');
      await p.evaluate(async () => { const P = game.play, w = P.walker; P.hands.input.kneelHit = true; await go(40); w.yaw += Math.PI; w.pitch = -0.7; await go(60, null, 2); }); await shoot('groove');
      await p.evaluate(async () => { const P = game.play, w = P.walker; w.yaw += Math.PI; w.pitch = -0.6; await go(30, null, 2); const b = window.B; P.hands.aim(); P.hands.input.ballHit = true; await go(60); P.hands.input.otherHit = true; await go(110, null, 2); P.hands.moved = true; w.pitch = -0.6; await walk(-1, 30); await go(20); }); await shoot('left');
      console.log(name, await p.evaluate(() => { const H = game.play.hands; return `${H.mode}, blocks ${H.snow?.clay.blocks.size}, pieces ${H.pieces.length}`; }));
    } else if (scene === 'shape') {
      await p.evaluate(async () => { const w = game.play.walker; w.pitch = -0.95; await go(20); }); await shoot('before');
      await p.evaluate(async () => { const H = game.play.hands; H.input.kneelHit = true; await go(80, null, 2); }); await shoot('knees');
      await p.evaluate(async () => { const H = game.play.hands; H.input.main = true; await go(210, null, 3); H.input.main = false; await go(40, null, 2); }); await shoot('heap');
      await p.evaluate(async () => { const H = game.play.hands, i = H.input; H.look.yaw += 0.42; await go(30, null, 2); i.dig = i.main = true; await go(80, null, 3); i.dig = i.main = false; await go(30, null, 2); H.look.yaw -= 0.42; H.look.pitch += 0.2; await go(30, null, 2); i.other = true; await go(50, () => { i.y -= 0.011; }, 2); i.other = false; await go(40, null, 2); }); await shoot('work');
      await p.evaluate(async () => { const H = game.play.hands; H.input.pack = true; await go(70, null, 3); H.input.pack = false; H.input.kneelHit = true; await go(60, null, 2); H.moved = true; const w = game.play.walker; w.pitch = -0.75; await go(20); }); await shoot('stands');
      console.log(name, await p.evaluate(async () => { const H = game.play.hands, C = H.cur.p, G = H.ground, h = game.play.walker.yaw; await from([C.x - Math.sin(h - 0.9) * 0.75, G.height(C.x, C.z) + 0.45, C.z + Math.cos(h - 0.9) * 0.75], [C.x, C.y - 0.05, C.z]); return `${H.mode}, touches ${H.snow?.did}, blocks ${H.snow?.clay.blocks.size}`; })); await shoot('near');
    } else {
      await p.evaluate(async () => { const w = game.play.walker; await walk(1, 210, 4); await go(15); w.yaw += Math.PI; w.pitch = -0.62; await go(50, null, 2); }); await shoot('stand');
      await p.evaluate(async () => { game.play.walker.pitch = -1.0; await go(20); }); await shoot('near');
      await p.evaluate(async () => { const P = game.play, w = P.walker, G = P.afoot ?? P.ground, X = w.pos.x + Math.sin(w.yaw) * 1.3, Z = w.pos.z - Math.cos(w.yaw) * 1.3; await from([X - Math.sin(w.yaw) * 0.5, G.height(X, Z) + 0.6, Z + Math.cos(w.yaw) * 0.5], [X, G.height(X, Z) - 0.05, Z]); }); await shoot('low');
    }
    await p.evaluate(async () => { const H = game.play.hands; H.snow?.forget(); for (const q of [...H.pieces]) H.drop(q); H.pieces.length = 0; });
  }
  console.log(`done after ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} catch (e) { console.log('BAD', String(e.stack ?? e).slice(0, 900)); process.exitCode = 1; } finally { clearTimeout(late); await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]); process.exit(); }
