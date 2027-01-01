// What lies in the pictures on the graphics chip, and who reads them? Everything is asked of the chip itself, nothing stands in a list.
//   bash tools/turn.sh node tools/check/textures.mjs <port>             under a minute: every picture with its size, format, origin, readers, and what its channels hold; shots/textures.json has all of it
//   bash tools/turn.sh node tools/check/textures.mjs <port> reads       how often the ground's program reads at one point, map by map, at four places (the program counts for itself), and which reads ask at the same place
//   LEVEL=low, QUERY='&slim=0', MORE=200 (lines)
// "rests": the same before and after a ride, so it could be packed. "r=g": two channels hold the same. "r 0.5": the same number everywhere. "flat 88 %": squares of 64 x 64 dots that are all one value.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { counting, watch, weigh } from './textures.page.js';
import { riding } from './way.mjs';
const [, , port, what] = process.argv, { env } = process, reads = what === 'reads';
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync'], defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 } });
const mb = v => (v / 1e6).toFixed(1).padStart(6), num = v => (Math.abs(v) >= 1000 || (v && Math.abs(v) < 0.001) ? v.toExponential(1) : `${+v.toFixed(3)}`);
const each = f => {
  if (/^(bc|astc|etc|eac)/.test(f)) return /^(bc1|bc4|etc2-rgb8|eac-r11)/.test(f) ? 0.5 : 1;
  const n = +/^(?:r|rg|rgba|bgra)(\d+)/.exec(f)?.[1];
  if (/^(rgb10|rgb9|rg11)/.test(f)) return 4;
  return n ? ((/^rgba|^bgra/.test(f) ? 4 : /^rg/.test(f) ? 2 : 1) * n) / 8 : ({ stencil8: 1, depth16unorm: 2, 'depth32float-stencil8': 8 }[f] ?? 4);
};
const size = t => { let s = 0; for (let m = 0; m < t.mips; m++) s += Math.max(t.w >> m, 1) * Math.max(t.h >> m, 1) * (t.dims === '3d' ? Math.max(t.deep >> m, 1) : t.deep) * each(t.format); return s * t.samples; };
/** What is odd about its channels. */
function odd(t) {
  if (!t.lo) return t.err ? `not looked into: ${t.err}` : '';
  const c = [...'rgba'].slice(0, t.n), out = c.filter((_, i) => t.lo[i] === t.hi[i]).map(n => `${n} ${num(t.lo[c.indexOf(n)])}`), pairs = ['rg', 'rb', 'ra', 'gb', 'ga', 'ba'];
  pairs.forEach((p, i) => { if (t.gap[i] === 0 && c.includes(p[0]) && c.includes(p[1]) && t.lo[c.indexOf(p[0])] !== t.hi[c.indexOf(p[0])]) out.push(`${p[0]}=${p[1]}`); });
  if (t.one > 0.3) out.push(`flat ${(t.one * 100).toFixed(0)} %`);
  return out.join(', ');
}
/** Reads in the text of a program that ask at the same place: by function, place, slopes or level. */
function together(code, name) {
  const seen = new Map(); let where = '';
  for (const line of code.split('\n')) {
    where = /\bfn (\w+)/.exec(line)?.[1] ?? where;
    for (const m of line.matchAll(/\b(textureSample\w*|textureLoad|textureGather\w*)\s*\(/g)) {
      const a = ['']; for (let i = m.index + m[0].length, deep = 0; i < line.length; i++) { const c = line[i]; if (c === '(' || c === '[') deep++; if (c === ')' || c === ']') if (!deep--) break; if (c === ',' && !deep) a.push(''); else a[a.length - 1] += c; }
      const g = /Gather/.test(m[1]) && /^\s*\d/.test(a[0]) ? 1 : 0, tex = a[g].trim(), rest = a.slice(g + (m[1] === 'textureLoad' ? 1 : 2)).map(v => v.trim().replace(/\s+/g, ' ')), key = `${where}|${m[1]}|${rest.join(' ; ')}`;
      (seen.get(key) ?? seen.set(key, []).get(key)).push(name(tex));
    }
  }
  return [...seen].filter(([, l]) => l.length > 1).map(([k, l]) => `  ${l.join(' + ')}\n      ${k.split('|').slice(0, 2).join(': ')} ${k.split('|')[2].slice(0, 150)}`);
}
const declared = (code, group, binding) => { for (const m of code.matchAll(/@(binding|group)\(\s*(\d+)\s*\)\s*@(?:binding|group)\(\s*(\d+)\s*\)\s*var(?:<[^>]*>)?\s+(\w+)\s*:/g)) { const [g, i] = m[1] === 'group' ? [m[2], m[3]] : [m[3], m[2]]; if (+g === group && +i === binding) return m[4]; } };
try {
  const p = await b.newPage(), ride = async (ways, n) => { for (const w of ways) await p.evaluate(async (w, n) => { const q = WAY(w), g = game; g.play.start(...q[0], Math.atan2(q[1][0] - q[0][0], q[0][1] - q[1][1]), 20); RIDE(w, 60, 600); for (let i = 0; i < n; i++) { await new Promise(requestAnimationFrame); g.sim(1 / 60); g.frame(); if (i % 3 === 0) await g.renderer.backend.device.queue.onSubmittedWorkDone(); } }, w, n); };
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
  p.on('console', m => /Uncaptured|Device Lost|invalid|error/i.test(m.text()) && console.log('said:', m.text().slice(0, 400)));
  await p.evaluateOnNewDocument(watch, reads ? `(${counting})` : null);
  await p.goto(`http://localhost:${port}/?test&level=${env.LEVEL ?? 'ultra'}&scale=0.56&hour=13&day=clear${env.QUERY ?? ''}`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000, polling: 100 });
  await p.evaluate(riding);
  await p.evaluate(() => (game.ui.show('ride'), WAYS(1000), pics.reads.clear()));
  mkdirSync('shots', { recursive: true });
  const before = reads ? null : (await ride(['forest'], 12), await p.evaluate(weigh));
  await ride(['forest', 'slope', 'village'], reads ? 30 : 50);
  const r = await p.evaluate(weigh, !reads), T = new Map(r.rows.map(t => [t.id, t])), of = new Map(), by = new Map();
  for (const t of r.rows) t.bytes = size(t);
  for (const [k, list] of r.reads) { const [c, g, at] = k.split(':').map(Number), n = declared(r.programs[c].code, g, at); if (!n) continue; for (const id of list) { (of.get(id) ?? of.set(id, new Set()).get(id)).add(c); } (by.get(c) ?? by.set(c, new Map()).get(c)).set(n, T.get(list.at(-1))); }
  const called = t => `${(t?.file ?? t?.label) || ''} ${t?.from ?? '?'} ${t?.format} ${t?.w}x${t?.h}`.trim(), ground = [...by].filter(([c]) => /fn surface \(/.test(r.programs[c].code) && /@fragment/.test(r.programs[c].code)).sort((a, b) => b[1].size - a[1].size)[0];
  if (reads) {
    const code = r.programs[ground[0]].code, name = n => (ground[1].has(n) ? `${n}=${ground[1].get(n).from.replace('src/', '')}` : n);
    console.log(`the ground's program: ${ground[1].size} pictures, ${(code.match(/\b(textureSample\w*|textureLoad|textureGather\w*)\s*\(/g) ?? []).length} reads in its text\n\nread at the same place in the same way:\n${together(code, name).join('\n')}\n`);
    const names = await p.evaluate('rdNames'), rows = new Map(names.map(n => [n, []])), all = [];
    for (const w of ['slope', 'forest', 'village', 'rock']) {
      await p.evaluate(async w => {
        const g = game, P = g.play, wait = () => new Promise(requestAnimationFrame);
        if (w === 'rock') { let best = null; for (let x = -4000; x < 4000; x += 130) for (let z = -3000; z < 3000; z += 130) { const d = g.ground.dry?.(x, z), s = g.ground.sample(x, z), m = Math.hypot(s.gx, s.gz); if (m < 1.1 && (!best || (d?.rock ?? 0) > best[2])) best = [x, z, d?.rock ?? 0]; } P.start(best[0], best[1], 1, 0); } else { const q = WAY(w); P.start(...q[20], Math.atan2(q[21][0] - q[20][0], q[20][1] - q[21][1]), 10); }
        P.manual = true; for (let i = 0; i < 30; i++) { await wait(); g.sim(1 / 200); g.frame(); }
      }, w);
      const v = await p.evaluate(async count => {
        const d = game.renderer.backend.device, t = [...pics.all.values()].filter(o => o.label === 'output' && o.t.sampleCount === 1 && o.t.format === 'rgba16float').map(o => o.t), sum = new Float64Array(count), n = new Float64Array(count); let all = 0, dots = 0;
        for (const s of t) { const per = Math.ceil((s.width * 8) / 256) * 256, buf = d.createBuffer({ size: per * s.height, usage: 9 }), e = d.createCommandEncoder(); e.copyTextureToBuffer({ texture: s }, { buffer: buf, bytesPerRow: per }, [s.width, s.height]); d.queue.submit([e.finish()]); await buf.mapAsync(1); const u = new Uint16Array(buf.getMappedRange()), f = h => { const x = (h >> 10) & 31, m = h & 1023; return x ? 2 ** (x - 15) * (1 + m / 1024) : m * 2 ** -24; };
          for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) { const k = (y * per) / 2 + x * 4, a = f(u[k]), b = f(u[k + 1]), c = f(u[k + 2]); if (c !== (x + y * 7) % count || a % 1 || a < 5) continue; sum[c] += b; n[c]++; all += a; dots++; } buf.destroy(); }
        return { all: all / dots, dots, each: [...sum].map((v, i) => v / n[i]) };
      }, names.length);
      all.push(`${w} ${v.all.toFixed(1)} (${v.dots} dots)`); v.each.forEach((x, i) => rows.get(names[i]).push(x));
    }
    console.log(`reads a point: ${all.join(', ')}\n  slope forest village rock`);
    for (const [n, v] of [...rows].sort((a, b) => Math.max(...b[1]) - Math.max(...a[1]))) console.log(`${v.map(x => x.toFixed(2).padStart(6)).join(' ')}  ${n} ${called(ground[1].get(n))}`);
  } else {
    const then = new Map(before.rows.map(t => [t.id, JSON.stringify([t.lo, t.hi, t.mean, t.gap])]));
    for (const t of r.rows) t.rests = !!t.lo && then.get(t.id) === JSON.stringify([t.lo, t.hi, t.mean, t.gap]), (t.readers = of.get(t.id)?.size ?? 0), (t.ground = [...(ground?.[1].values() ?? [])].includes(t));
    writeFileSync('shots/textures.json', JSON.stringify(r));
    const all = r.rows.reduce((n, t) => n + t.bytes, 0), plain = r.rows.filter(t => t.rests && !/^(bc|astc|depth)|float|uint/.test(t.format));
    console.log(`${r.rows.length} pictures, ${mb(all)} MB. Resting, 8 bits a channel, not packed: ${plain.length}, ${mb(plain.reduce((n, t) => n + t.bytes, 0))} MB. The ground's program reads ${ground?.[1].size}.\n    MB      format        size        readers (g: the ground)   channels from .. to (mean)`);
    for (const t of r.rows.sort((a, b) => b.bytes - a.bytes).slice(0, +(env.MORE ?? 70)))
      console.log(`${mb(t.bytes)} ${t.rests ? 'rests' : '     '} ${t.format} ${t.w}x${t.h}${t.deep > 1 ? 'x' + t.deep : ''}${t.samples > 1 ? ' 4 looks' : ''} ${t.mips} sizes, ${t.readers}${t.ground ? 'g' : ''}  ${(t.file ?? t.label) || ''} ${t.from}  ${t.lo ? [...'rgba'].slice(0, t.n).map((c, i) => `${c} ${num(t.lo[i])}..${num(t.hi[i])} (${num(t.mean[i])})`).join(' ') : ''}  ${odd(t)}`);
  }
} finally {
  await Promise.race([b.close(), new Promise(d => setTimeout(d, 4000))]);
}
process.exit();
