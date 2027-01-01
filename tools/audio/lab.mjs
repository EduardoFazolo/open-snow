// Plays the lab's test scenes through the real sound engine without speakers and writes one WAV per scene, then measures them.
// node tools/audio/lab.mjs <port of the running game> <output folder> [scene,scene] [seconds]   SOLO=glide_piste,rush renders each of those sounds alone
import puppeteer from '../chrome.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const wav = pcm => {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(48000, 24);
  h.writeUInt32LE(192000, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
};
const [, , port = '5173', out = '/tmp/lab', pick, secs = '40'] = process.argv;
mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--disable-gpu', '--mute-audio'],
});
let failed = 0;
// a file saved meanwhile must not reload the page in the middle of a scene
const deaf = () => (window.WebSocket = class { addEventListener() {} close() {} send() {} });
try {
  const first = await browser.newPage();
  await first.evaluateOnNewDocument(deaf);
  await first.goto(`http://localhost:${port}/lab.html`);
  const all = await first.evaluate(async () => Object.keys((await import('/src/sound/scenes.js')).SCENES));
  await first.close();
  const alone = process.env.SOLO?.split(',') ?? [''],
    queue = (pick ? pick.split(',') : all).flatMap(n => alone.map(a => [n, a]));
  const worker = async () => {
    const p = await browser.newPage();
    p.on('pageerror', e => {
      failed++;
      console.log('ERROR', String(e).slice(0, 300));
    });
    p.on('console', m => m.type() === 'error' && !m.text().includes('404') && console.log(m.text().slice(0, 200)));
    await p.evaluateOnNewDocument(deaf);
    await p.goto(`http://localhost:${port}/lab.html`);
    while (queue.length) {
      const [name, solo] = queue.shift();
      const r = await p.evaluate(
        async (name, seconds, solo, extra) => {
          const [{ GameAudio }, { SCENES, fresh }] = await Promise.all([
              import('/src/sound/engine.js'),
              import('/src/sound/scenes.js'),
            ]),
            rate = 48000,
            lead = 3,
            real = new OfflineAudioContext(2, rate * (seconds + lead), rate);
          let now = 0;
          const ctx = new Proxy(real, {
              get(o, k) {
                if (k === 'currentTime') return now;
                if (k === 'resume') return async () => {};
                const v = o[k];
                return typeof v === 'function' ? v.bind(o) : v;
              },
            }),
            a = new GameAudio({ context: ctx, ...extra });
          let seed = 4242;
          Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
          a.setVolume('music', 0);
          await a.start();
          a.solo = solo || null;
          a.diary = [];
          const settle = async () => {
            for (const e of [...Object.values(a.bank.textures), ...Object.values(a.bank.takes)]) if (e.loading) await e.loading;
          };
          await a.bank.load(Object.keys(a.bank.takes));
          const dt = 1 / 60,
            drive = [];
          let cost = 0;
          for (let i = 0; i < (seconds + lead) * 60; i++) {
            now = i / 60;
            const s = fresh();
            SCENES[name](s, Math.max(0, now - lead + 3), dt);
            const c = performance.now();
            a.update(dt, s);
            cost += performance.now() - c;
            if (i % 3 === 0) {
              await settle();
              drive.push([s.speed, Math.abs(s.edge), s.skid]);
            }
          }
          const b = await real.startRendering(),
            l = b.getChannelData(0),
            r = b.getChannelData(1),
            x = new Int16Array((l.length - lead * rate) * 2);
          let peak = 0;
          for (let i = 0, j = lead * rate; j < l.length; i++, j++) {
            peak = Math.max(peak, Math.abs(l[j]), Math.abs(r[j]));
            x[i * 2] = Math.max(-1, Math.min(1, l[j])) * 32767;
            x[i * 2 + 1] = Math.max(-1, Math.min(1, r[j])) * 32767;
          }
          const u = new Uint8Array(x.buffer);
          let t = '';
          for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768));
          return {
            pcm: btoa(t),
            peak,
            cost: cost / ((seconds + lead) * 60),
            missing: [...a.bank.missing],
            events: Object.fromEntries(Object.entries(a.peaks).map(([k, v]) => [k, v.n])),
            drive: drive.slice(lead * 20),
            diary: a.diary
              .map(([t, f, i]) => [+(t - lead).toFixed(1), f, i])
              .filter(e => e[0] > 0 && !/^(step|jacket|bump)/.test(e[1])),
          };
        },
        name,
        +secs,
        solo,
        JSON.parse(process.env.OPTIONS ?? '{}'),
      );
      const file = `${out}/${(name + (solo && ' ' + solo)).toLowerCase().replaceAll(' ', '_')}`;
      writeFileSync(`${file}.wav`, wav(Buffer.from(r.pcm, 'base64')));
      writeFileSync(
        `${file}.json`,
        JSON.stringify({
          name: solo ? solo : name,
          peak: r.peak,
          cost: r.cost,
          missing: r.missing,
          events: r.events,
          diary: r.diary,
          drive: r.drive,
        }),
      );
    }
  };
  await Promise.all([worker(), worker(), worker()]);
} finally {
  await browser.close();
}
execFileSync('python3', [new URL('./measure.py', import.meta.url).pathname, out], { stdio: 'inherit' });
process.exit(failed ? 1 : 0);
