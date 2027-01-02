// bash tools/turn.sh node tools/vr/session.mjs <port> [none,gpu,gl,live]
// A click from title, a second from pause, an actual headset clock and a return to the desktop.
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import puppeteer from '../chrome.mjs';
const [, , port, paths = 'none,gpu,gl,live'] = process.argv;
const browser = await puppeteer.launch({
  headless: true, protocolTimeout: 120000, defaultViewport: { width: 1440, height: 792, deviceScaleFactor: 1 },
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'],
});
mkdirSync('shots/vr', { recursive: true });
const errors = [];
try {
  for (const path of paths.split(',')) {
    const p = await browser.newPage(), requests = [];
    const none = path === 'none', live = path === 'live';
    let denying = false;
    p.on('pageerror', e => errors.push(String(e.stack ?? e).slice(0, 500)));
    p.on('console', m => {
      if (denying && m.text().includes('Could not enter VR')) return;
      if (m.type() === 'error' || /INVALID_|validation error|Could not enter VR|Device Lost/i.test(m.text())) {
        errors.push(m.text().slice(0, 500));
        console.log('ERROR', errors.at(-1));
      }
    });
    p.on('request', r => { if (/\/(?:(?:src|tools)\/vr\/|assets\/(?:headset|pretend)-)/.test(r.url())) requests.push(r.url()); });
    await p.evaluateOnNewDocument(none => {
      const gpu = navigator.gpu, own = gpu.requestAdapter.bind(gpu);
      window.adapters = [];
      gpu.requestAdapter = options => { adapters.push(!!options?.xrCompatible); return own(options); };
      if (none) {
        window.XRGPUBinding = class {};
        Object.defineProperty(navigator, 'xr', { value: Object.assign(new EventTarget(), { isSessionSupported: async () => false }) });
      }
    }, none);
    await p.goto('http://localhost:' + port + '/?level=ultra&flight=0&day=clear' + (live ? '' : '&test') + (none ? '' : '&vr=pretend') + (path === 'gl' ? '&gl' : ''));
    await p.waitForFunction('window.game?.ready', { timeout: 90000 });
    const adapters = (await p.evaluate(() => window.adapters)).slice(1); // the first only asks what the chip can (src/sixteen.js)
    assert.ok(adapters.length >= 2 && adapters.every(v => v === !(none || path === 'gl')), String(adapters));
    if (!none) assert.ok(requests.length >= 2, 'missing headset or simulated device');
    if (none) {
      assert.deepEqual(requests, []);
      assert.equal(await p.$('#vr'), null);
      console.log(path, 'no headset modules, button or compatible adapter');
    } else if (live) {
      const until = (what, timeout = 30000) => p.waitForFunction(what, { timeout, polling: 50 }); // the window's own clock stands still meanwhile
      await until('game.vr?.hands.left?.seen && game.play.time > 0.5');
      await p.mouse.move(315, 210);
      await p.mouse.move(455, 300, { steps: 4 });
      await until('Math.abs(game.vr.head.turn.y) > 0.08');
      await p.screenshot({ path: 'shots/vr/mouse.jpg', quality: 97 });
      if (await p.evaluate(() => !!game.vr.parts[0]?.board)) {
        await p.mouse.click(455, 300, { button: 'right' });
        await until('game.vr.parts[0].board.open');
        const pitch = await p.evaluate(() => new game.THREE.Euler().setFromQuaternion(game.vr.head.turn, 'YXZ').x);
        const y = Math.max(1, Math.round(300 + (pitch - 0.17) / 0.003));
        await p.mouse.move(455, y, { steps: 6 });
        await until('game.vr.parts[0].board.hover === "go"', 3000);
        await p.screenshot({ path: 'shots/vr/menu.jpg', quality: 97 });
        await p.mouse.click(455, y);
        await until('!game.vr.parts[0].board.open');
        console.log('right click opens the menu, aim and click to resume');
      }
      await p.keyboard.press('Escape');
      await until('!game.vr?.on && game.ui.mode === "pause" && game.renderer.getAnimationLoop()');
      await p.click('#go');
      await until('game.ui.mode === "ride" && !game.ui.sight.on && !game.play.paused');
      console.log(path, 'both eyes, mouse, escape, resume');
    } else {
      await p.evaluate(async () => {
        const g = game;
        g.ui.show('title');
        g.ui.onIdle();
        const wait = () => new Promise(window.beat ?? requestAnimationFrame);
        for (let i = 0; i < 18; i++) {
          await wait();
          g.sim(1 / 72);
          g.frame();
          await g.renderer.backend.device.queue.onSubmittedWorkDone();
        }
        await Promise.all(g.ui.el.getAnimations({ subtree: true }).filter(a => a.effect.getTiming().iterations === 1).map(a => a.finished.catch(() => {})));
        await wait();
        g.between.on = true;
        g.next(1 / 72); // leave the desktop half-way through a picture
        await g.renderer.backend.device.queue.onSubmittedWorkDone();
        window.was = [g.play.first, g.play.behind, g.play.update, g.size.scene, g.renderer.getAnimationLoop(), g.renderer.domElement.width, g.renderer.domElement.height, g.terrain.rest];
      });
      if (path === 'gpu') await p.screenshot({ path: 'shots/vr/title.jpg', quality: 97 });
      if (path === 'gpu') {
        denying = true;
        await p.evaluate(() => {
          const xr = navigator.xr, ask = xr.requestSession;
          xr.requestSession = async () => {
            xr.requestSession = ask;
            throw new DOMException('Declined', 'NotAllowedError');
          };
        });
        await p.click('#vr');
        await p.waitForFunction('document.querySelector("#vr").textContent === "Retry VR"');
        assert.ok(await p.evaluate(() => !game.vr && game.ui.mode === 'title' && !game.ui.el.inert && !document.querySelector('#vr').disabled));
        denying = false;
      }
      for (let round = 0; round < 2; round++) {
        await p.click('#vr');
        await p.waitForFunction('game.vr?.on', { timeout: 5000, polling: 50 });
        await p.evaluate(() => navigator.xr.session.ready(game.vr));
        const result = await p.evaluate(async round => {
          const g = game, { renderer, vr, play } = g, s = navigator.xr.session, queue = renderer.backend.device.queue;
          if (!play.first || play.paused || !g.ui.el.inert) throw Error('did not take the ride');
          const sim = g.sim, calls = [], wait = () => new Promise(window.beat ?? requestAnimationFrame);
          g.sim = dt => { calls.push('sim'); return sim(dt); };
          vr.parts.push({ step(dt, game) {
            if (game !== g || !(dt > 0 && dt <= 0.1)) throw Error('bad step');
            calls.push('part');
          } });
          s.inputSources[0].gamepad.axes[2] = -0.5;
          s.inputSources[1].gamepad.buttons[0].value = 0.65;
          const tiny = document.createElement('canvas');
          tiny.width = 2; tiny.height = 1;
          const ctx = tiny.getContext('2d', { willReadFrequently: true }), light = [];
          for (let i = 0; i < 14; i++) {
            await wait();
            if (i === 3) s.space.dispatchEvent(new Event('reset'));
            if (i === 6) {
              s.visibilityState = 'hidden';
              s.draw((i - 0.5) * 1000 / 72);
              if (calls.length !== 2 * i) throw Error('the rider moved while the headset was off');
              s.visibilityState = 'visible';
              await wait();
            }
            if (i === 8) s.head.position.x += 0.1;
            s.draw(i * 1000 / 72);
            if (i < 3 || i === 13) {
              ctx.drawImage(s.canvas, 0, 0, 2, 1);
              const c = ctx.getImageData(0, 0, 2, 1).data;
              light.push([c[1], c[5]]);
            }
            await queue.onSubmittedWorkDone();
          }
          if (calls.join() !== Array(14).fill('part,sim').join()) throw Error('wrong number or order of steps');
          if (vr.hands.left.stick.x !== -0.5 || vr.hands.right.down.trigger !== 0.65 || !vr.hands.right.seen) throw Error('bad controls');
          if (!vr.hands.left.at.equals(s.inputSources[0].gripSpace.transform.position)) throw Error('bad grip pose');
          if (vr.head.at.x !== 0.1) throw Error('bad head pose');
          const at = play.at.clone();
          g.sim = sim;
          if (round) await vr.end(); else await s.end();
          if (g.vr?.on || vr.on || g.ui.el.inert || g.ui.mode !== 'pause' || !play.paused || !g.between.on || s.callbacks.size || document.getElementById('vr-display')) throw Error('still wearing headset');
          const now = [play.first, play.behind, play.update, g.size.scene, renderer.getAnimationLoop(), renderer.domElement.width, renderer.domElement.height, g.terrain.rest];
          if (now.some((v, i) => v !== was[i])) throw Error('desktop not restored');
          if (play.at.distanceTo(at) > 0.01) throw Error('moved on exit');
          if (g.aa.rests && g.aa.camera !== g.cam || g.view.camera !== g.cam) throw Error('kept headset camera');
          for (let i = 0; i < 8; i++) { await wait(); g.next(1 / 72); await queue.onSubmittedWorkDone(); }
          return light;
        }, round);
        console.log(path, round ? 'pause' : 'title', result);
        assert.ok(result.flat().every(n => n > 10), 'empty view');
        if (!round && path === 'gpu') {
          await p.evaluate(() => Promise.all(game.ui.el.getAnimations({ subtree: true }).filter(a => a.effect.getTiming().iterations === 1).map(a => a.finished.catch(() => {}))));
          await p.screenshot({ path: 'shots/vr/pause.jpg', quality: 97 });
        }
      }
      await p.evaluate(() => { navigator.xr.isSessionSupported = async () => false; navigator.xr.dispatchEvent(new Event('devicechange')); });
      await p.waitForFunction('!document.querySelector("#vr")');
      await p.evaluate(() => { navigator.xr.isSessionSupported = async () => true; navigator.xr.dispatchEvent(new Event('devicechange')); });
      await p.waitForFunction('document.querySelectorAll("#vr").length === 1');
    }
    await p.close();
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
process.exit(0);
