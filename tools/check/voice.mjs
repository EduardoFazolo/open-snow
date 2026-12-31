// Do the screens really sound? Listens at the way out of the sound engine while a real mouse and real keys go through them.  node tools/check/voice.mjs <port>
import puppeteer from '../chrome.mjs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  port = process.argv[2] ?? 5216,
  bad = [];
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1200,750'], defaultViewport: { width: 1200, height: 750 } });
const p = await b.newPage(),
  wait = ms => new Promise(r => setTimeout(r, ms));
p.on('pageerror', e => bad.push(String(e).slice(0, 300)));
p.on('console', m => (m.type() === 'error' || /Snow Trip Simulator/.test(m.text())) && bad.push(m.text().slice(0, 300)));
await p.goto(`http://localhost:${port}/?at=-3300,700,300&hour=11&scale=0.7`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
/** Loudest and average level over so many seconds, in dB. */
const hear = (seconds, own) =>
    p.evaluate(
      async (seconds, own) => {
        const a = game.sound.audio,
          c = a.ctx,
          e = c.createAnalyser(),
          d = new Float32Array((e.fftSize = 2048));
        (own ? game.ui.voice.out : a.master).connect(e);
        let top = 0,
          sum = 0,
          n = 0;
        for (const t = performance.now(); performance.now() - t < seconds * 1000; await new Promise(r => setTimeout(r, 20))) {
          e.getFloatTimeDomainData(d);
          for (const v of d) (top = Math.max(top, Math.abs(v))), (sum += v * v), n++;
        }
        (own ? game.ui.voice.out : a.master).disconnect(e);
        return { top: +(20 * Math.log10(top + 1e-9)).toFixed(1), mean: +(10 * Math.log10(sum / n + 1e-12)).toFixed(1), mode: game.ui.mode };
      },
      seconds,
      own,
    ),
  say = (what, h, ok) => (console.log(`${ok(h) ? 'ok  ' : 'BAD '} ${what.padEnd(34)} loudest ${h.top} dB, average ${h.mean} dB (${h.mode})`), ok(h) || bad.push(what)),
  sounds = h => h.top < -1 && h.mean > -62 && h.mean < -14;
await p.mouse.click(600, 120); // somewhere on the picture
await wait(7000);
say('title: music and wind', await hear(3, true), h => sounds(h) && h.mode === 'title');
await p.click('#openmap');
await wait(3800);
say('the mountain: air', await hear(2, true), h => sounds(h) && h.mode === 'map');
await p.keyboard.press('c');
await wait(300);
await p.keyboard.press('m');
await wait(4200);
say('back on the title', await hear(1, true), h => sounds(h) && h.mode === 'title');
await p.click('#go');
await wait(5500);
say('riding: the snow, everything', await hear(2), h => sounds(h) && h.mode === 'ride');
await wait(3500);
say('riding: the screens are quiet', await hear(1, true), h => h.mean < -60 && h.mode === 'ride');
await p.keyboard.press('n');
await wait(900);
say('muted', await hear(0.6), h => h.top < -80);
console.log(bad.length ? 'VOICE FAILED\n' + [...new Set(bad)].join('\n') : 'voice ok');
await b.close();
process.exit(bad.length ? 1 : 0);
