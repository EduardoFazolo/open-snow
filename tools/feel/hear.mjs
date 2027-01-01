// The sound of a ride that was written down with STATES=ride.json by clip.mjs, made again with the present engine and mix. No graphics, no waiting.
//   TWEAK='a.mix.layers.silk = -20' tries something on the engine (a) without changing the game
//   HUSH=sound,sound leaves these out
//   OLD=shots/old makes it with the engine that lies there (the version before: git archive <commit> src mountains site | tar -x -C shots/old)
//   VOICES=voices.json writes down who sounds when, and how loud
//   node tools/feel/hear.mjs <port> ride.json out.wav [sound,sound: only these]     FROM=20 TO=60: only these seconds
import puppeteer from '../chrome.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const [, , port = 5317, from, out, solo] = process.argv;
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  protocolTimeout: 300000,
  args: ['--disable-gpu', '--mute-audio'],
});
const p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
await p.evaluateOnNewDocument(() => {
  // a file saved meanwhile must not reload the page in the middle of a recording
  window.WebSocket = class {
    addEventListener() {}
    close() {}
    send() {}
  };
});
await p.goto(`http://localhost:${port}/lab.html`);
await p.evaluate(
  (t, solo, hush, tweak) => ((window.S = JSON.parse(t)), (window.solo = solo), (window.hush = hush), (window.tweak = tweak)),
  JSON.stringify(JSON.parse(readFileSync(from, 'utf8')).slice((process.env.FROM ?? 0) * 60, (process.env.TO ?? 1e6) * 60)),
  solo ?? '',
  process.env.HUSH?.split(',') ?? [],
  process.env.TWEAK ?? '',
);
const pcm = await p.evaluate(async old => {
  const { GameAudio } = await import(`${old}/src/sound/engine.js`),
    S = window.S,
    rate = 48000,
    lead = 2,
    total = S.reduce((a, s) => a + s.dt, 0),
    real = new OfflineAudioContext(2, Math.ceil(rate * (total + lead)), rate);
  let now = 0;
  const ctx = new Proxy(real, {
      get(o, k) {
        if (k === 'currentTime') return now;
        if (k === 'resume') return async () => {};
        const v = o[k];
        return typeof v === 'function' ? v.bind(o) : v;
      },
    }),
    a = new GameAudio({ context: ctx });
  let seed = 4242;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  a.setVolume('music', 0);
  for (const k of window.hush) a.mix.layers[k] = -90;
  if (solo) for (const k in a.mix.layers) if (!solo.split(',').includes(k)) a.mix.layers[k] = -90;
  await a.start();
  a.diary = window.diary = [];
  await a.bank.load(Object.keys(a.bank.takes));
  const settle = async () => {
    for (const e of [...Object.values(a.bank.textures), ...Object.values(a.bank.takes)]) if (e.loading) await e.loading;
  };
  for (let i = 0; i < lead * 60; i++) {
    now = i / 60;
    a.update(1 / 60, { ...S[0], events: [] });
    await settle();
  }
  // Who sounds, when and how loud: single events with their gain, steady voices four times a second.
  if (window.tweak) new Function('a', window.tweak)(a);
  const log = (window.voices = { shots: [], steady: [] }),
    shot = a.shot.bind(a);
  a.shot = (layer, family, o) => {
    const n = a.peaks[layer]?.n ?? 0,
      src = shot(layer, family, o);
    if ((a.peaks[layer]?.n ?? 0) > n)
      log.shots.push([now - lead + (o?.wait ?? 0), layer, family, 20 * Math.log10(a.peaks[layer].level)]);
    return src;
  };
  for (const [i, s] of S.entries()) {
    if (i % 15 === 0)
      log.steady.push([
        now - lead,
        Object.fromEntries(
          Object.entries(a.layers)
            .filter(([, l]) => l.level > 0.0005)
            .map(([k, l]) => [k, 20 * Math.log10(l.level)]),
        ),
      ]);
    a.update(s.dt, s);
    now += s.dt;
    if (i % 4 === 0) await settle();
  }
  const o = await real.startRendering(),
    l = o.getChannelData(0),
    r = o.getChannelData(1),
    x = new Int16Array((l.length - lead * rate) * 2);
  for (let i = 0, j = lead * rate; j < l.length; i++, j++) {
    x[i * 2] = Math.max(-1, Math.min(1, l[j])) * 32767;
    x[i * 2 + 1] = Math.max(-1, Math.min(1, r[j])) * 32767;
  }
  const u = new Uint8Array(x.buffer);
  let t = '';
  for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(t);
}, process.env.OLD ? `/${process.env.OLD}` : '');
if (process.env.VOICES) writeFileSync(process.env.VOICES, JSON.stringify(await p.evaluate(() => window.voices)));
await b.close();
spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 's16le', '-ar', '48000', '-ac', '2', '-i', '-', out], {
  input: Buffer.from(pcm, 'base64'),
});
console.log(out);
process.exit(0);
