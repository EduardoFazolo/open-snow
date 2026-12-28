// Every key on foot in the trial, with real keys and mouse: does it do something, does anything throw?   bash tools/turn.sh node tools/wobble/footkeys.mjs <port> ['&query']
import puppeteer from '../chrome.mjs';
const [, , port = 5242, query = ''] = process.argv, wait = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ headless: true, ...(process.env.PROFILE ? { userDataDir: process.env.PROFILE } : {}), protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=960,540'], defaultViewport: { width: 960, height: 540 } }), late = setTimeout(() => { console.log('time is up'); b.close().finally(() => process.exit(1)); }, 110000);
let bad = 0, broke = false;
const check = (n, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', n, more); };
try {
  const p = await b.newPage(), said = new Set(), say = t => { t = t.slice(0, 700); if (!said.has(t) && said.size < 12) { said.add(t); check('no error', false, t); } };
  p.on('pageerror', e => { say(String(e.stack ?? e)); broke = true; }); p.on('console', m => (m.type() === 'error' || /invalid|Error while/i.test(m.text())) && !/404/.test(m.text()) && say(m.text()));
  await p.goto(`http://localhost:${port}/?at=-4231,331,350&hour=14.5&day=clear&level=ultra${query}`);
  for (let i = 0; !(await p.evaluate(() => !!window.game?.ready).catch(() => false)); i++) { if (broke || i > 240) throw new Error('the game did not start'); await wait(250); }
  await p.click('#go'); await p.waitForFunction('!game.ui.sight.on', { timeout: 20000 });
  await p.evaluate(() => { const P = game.play; if (P.ride) P.leaveLift(true); game.play.start(-4231, 331, 6.1, 0); if (!P.walking) P.toggleWalk(); if (P.behind) P.toggleView(); });
  await p.mouse.click(480, 270); await wait(500);
  const at = () => p.evaluate(() => { const H = game.play.hands, S = H.snow; return { lock: !!document.pointerLockElement, mode: H.mode, held: H.held?.r ?? 0, ball: H.roll.ball?.r ?? 0, pieces: H.pieces.length, did: S?.did ?? -1, blocks: S?.clay.blocks.size ?? -1, kind: H.trim?.kind ?? null, things: H.trim?.list.length ?? -1, pushes: globalThis.newSnow?.pushed ?? -1, x: game.play.walker.pos.x, z: game.play.walker.pos.z }; }),
    key = async (k, ms = 80) => { await p.keyboard.down(k); await wait(ms); await p.keyboard.up(k); }, click = async (button, ms = 80) => { await p.mouse.down({ button }); await wait(ms); await p.mouse.up({ button }); },
    down = v => p.evaluate(v => { game.play.walker.pitch = v; }, v), until = (f, ms = 3500) => p.waitForFunction(f, { timeout: ms }).then(() => true, () => false);
  let s = await at(); check('the mouse is caught', s.lock);
  await down(-0.8); await key('KeyB'); check('B makes a ball', await until('game.play.hands.held && game.play.hands.mode === "free"'), JSON.stringify(await at()));
  await key('KeyB'); check('B puts it down to roll', await until('game.play.hands.mode === "roll"'));
  await wait(200); const r0 = (await at()).ball; await key('KeyW', 3500); s = await at(); check('W rolls it and it grows', s.ball > r0 * 1.3, `${r0.toFixed(3)} -> ${s.ball.toFixed(3)} m`);
  await click('right'); await wait(1800); s = await at(); check('right leaves it as part of the ground', s.mode === 'free' && s.ball === 0 && s.blocks > 0, JSON.stringify(s));
  await key('KeyS', 1500); await p.evaluate(() => { const w = game.play.walker; w.yaw += 1.2; w.pitch = -0.8; }); await wait(300);
  await key('KeyG'); check('G kneels', await until('game.play.hands.mode === "kneel"')); await wait(1200);
  s = await at(); await click('left', 1500); let t = await at(); check('left heaps up', t.did > s.did + 3, `${t.did - s.did} touches`);
  await p.mouse.down({ button: 'right' }); for (let i = 0; i < 12; i++) { await p.mouse.move(480 + i * 4, 270 - i * 6); await wait(40); } await p.mouse.up({ button: 'right' }); s = await at(); check('right pulls', s.did > t.did, `${s.did - t.did}`);
  await p.keyboard.down('ShiftLeft'); await wait(60); await click('left', 900); await p.keyboard.up('ShiftLeft'); t = await at(); check('Shift + left digs', t.did > s.did + 1, `${t.did - s.did}`);
  await key('Space', 900); s = await at(); check('Space pats', s.did > t.did + 3, `${s.did - t.did}`);
  await key('KeyT'); await wait(700); t = await at(); check('T takes a stone', !!t.kind, String(t.kind)); await click('left'); await wait(700); s = await at(); check('left presses it in', s.things === t.things + 1, String(s.things)); await click('right'); await click('right'); await wait(200);
  await p.keyboard.press('KeyG'); await wait(700); if ((await at()).mode !== 'free') await p.keyboard.press('KeyG'); check('G stands up', await until('game.play.hands.mode === "free"'));
  await p.evaluate(() => { const w = game.play.walker; w.yaw += 1; w.pitch = -0.7; }); await key('KeyB'); await until('game.play.hands.held && game.play.hands.mode === "free"'); await down(0.1); await click('left', 500); await wait(1600); s = await at(); check('left throws the ball', s.held === 0);
  await key('KeyV'); await wait(300); await key('KeyV'); await key('KeyE', 60); await wait(500); await p.evaluate(() => game.play.hands.snow?.forget());
} catch (e) { check('came to the end', false, String(e.message).slice(0, 300)); } finally { clearTimeout(late); await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]); }
console.log(bad ? `${bad} bad` : 'all well'); process.exit(bad ? 1 : 0);
