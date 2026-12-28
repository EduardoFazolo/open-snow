// The sound our engine makes for a film ride, without speakers. node tools/replay/listen.mjs <port> <film id> <from> <to> <out.wav>   seconds of the original film
// The way of doing it is tools/audio/lab.mjs; here the ride file drives the engine.
import puppeteer from '../chrome.mjs';
import { writeFileSync } from 'node:fs';
const [, , port, id, from, to, out] = process.argv;
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--disable-gpu', '--mute-audio'] });
const p = await b.newPage(); p.on('pageerror', e => { console.log('ERR', String(e).slice(0, 400)); process.exit(1); });
await p.goto(`http://localhost:${port}/lab.html`);
const r = await p.evaluate(async (id, from, to) => {
  const [{ GameAudio }, { fresh }, { decodeRide, sample, stances }] = await Promise.all([import('/src/sound/engine.js'), import('/src/sound/scenes.js'), import('/src/replay/format.js')]);
  const ride = decodeRide(await (await fetch(`/films/own/${id}.firn`)).arrayBuffer()), T = ride.tracks, rate = 48000, lead = 3, secs = to - from, real = new OfflineAudioContext(2, rate * (secs + lead), rate); let now = 0;
  const ctx = new Proxy(real, { get(o, k) { if (k === 'currentTime') return now; if (k === 'resume') return async () => {}; const v = o[k]; return typeof v === 'function' ? v.bind(o) : v; } }), a = new GameAudio({ context: ctx });
  let seed = 4242; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647; a.setVolume('music', 0); await a.start(); a.diary = []; await a.bank.load(Object.keys(a.bank.takes));
  const film = !!ride.film && ride.events.some(e => e.type === 'rustle');
  const settle = async () => { await a.dry?.ready; for (const e of [...Object.values(a.bank.textures), ...Object.values(a.bank.takes)]) if (e.loading) await e.loading; };
  for (let i = 0; i < (secs + lead) * 60; i++) {
    now = i / 60; const t = Math.max(from - lead + now - ride.source.from_, 0), s = fresh(), g = (k, d = 0) => (T[k] ? sample(T, k, t) : d), st = stances[g('stance', 1)];
    Object.assign(s, { hour: g('hour', 14), altitude: sample(T, 'position', t)[1], groomed: 1, open: 0.6, gust: 0.3, hard: 0.35, trees: 0 }); s.film = film;
    s.snowStance = st;
    if (T.headOrientation) {
      const [x,y,z,w] = sample(T, 'headOrientation', t);
      s.fwd = {x:-2*(x*z+w*y),y:2*(w*x-y*z),z:2*(x*x+y*y)-1};
      s.side = {x:Math.cos(g('heading')),z:Math.sin(g('heading'))};
    }
    s.snowBands = st !== 'lift' && T.snowBands ? sample(T, 'snowBands', t) : null;
    for (const key of ['windBands', 'edgeBands']) s[key] = T[key] ? sample(T, key, t) : null;
    s.speed = s.wind = st === 'lift' ? 0 : g('speed'); s.edge = g('edge'); s.load = g('load', 1); s.skid = g('skid'); s.crash = g('crash'); s.rough = Math.sin(t * 9.7) * 0.4 + Math.sin(t * 23.1) * 0.3; s.grounded = st !== 'lift';
    for (const e of ride.events) if (e.time > t - 1 / 60 && e.time <= t) s.events.push(e.type === 'hit' ? { ...e, x: 0.1, y: -0.9, z: -0.4 } : e); a.update(1 / 60, s); if (i % 3 === 0) await settle();
  }
  const o = await real.startRendering(), l = o.getChannelData(0), q = o.getChannelData(1), n = l.length - lead * rate, x = new Int16Array(n * 2); for (let i = 0; i < n; i++) { x[i * 2] = Math.max(-1, Math.min(1, l[i + lead * rate])) * 32767; x[i * 2 + 1] = Math.max(-1, Math.min(1, q[i + lead * rate])) * 32767; }
  const u = new Uint8Array(x.buffer); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return { pcm: btoa(t), diary: a.diary.map(([w, f]) => [+(w - lead + from).toFixed(1), f]).filter(e => e[0] >= from && !/^(step|jacket|bump)/.test(e[1])) };
}, id, +from, +to);
console.log(out, r.diary.map(e => e.join(' ')).join(', ')); const pcm = Buffer.from(r.pcm, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
writeFileSync(out, Buffer.concat([h, pcm])); await b.close(); process.exit(0);
