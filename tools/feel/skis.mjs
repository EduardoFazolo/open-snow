// The skis in numbers, no browser, a second: node tools/feel/skis.mjs [what]. What a real skier does stands beside it.
import { Rider } from '../../src/rider.js';
import { skis } from '../../src/crafts/skis.js';
import { plane } from './plane.mjs';
const DT = 1 / 120, CALM = { loose: 0.02, new: 0, fresh: 0, soft: 0, hard: 0.6, ice: 0, wet: 0, ribs: 1, bare: 0, worn: 0 };
export const slope = (deg, state = {}, groomed = 1) => Object.assign(plane(deg, groomed), { snow: { at: () => ({ ...CALM, ...(groomed ? {} : { soft: 1, loose: 0.16, hard: 0.15 }), ...state }) } });
export const skier = (g, v = 0, heading = 0) => { const r = new Rider(g); r.mount(skis); r.place(0, 0, heading, v); return r; };
export const go = (r, s, each) => { for (let i = 0; i < s / DT; i++) { if (each?.(r, i * DT) === false) return i * DT; r.step(DT); } return s; };
const deg = a => ((a * 180) / Math.PI).toFixed(0), row = (...x) => console.log(x.map((v, i) => String(v).padEnd(i ? 9 : 34)).join(' '));
if (process.argv[1]?.endsWith('skis.mjs')) {
  row('a held turn, 1.2 s after it began', 'km/h', 'radius m', 'lean', 'edge', 'smear', 'g', 'km/h then');
  for (const [name, g] of [['groomed 15°', slope(15)], ['ice 15°', slope(15, { ice: 1, hard: 1 })], ['deep snow 20°', slope(20, {}, 0)]]) for (const v of [4, 8, 12, 16, 22, 28]) for (const w of [0, 1]) {
    const r = skier(g, v); r.input.steer = 1; r.input.tuck = w; go(r, 1.2); const h = r.heading, at = r.vel.length(); r.step(DT);
    row(`${name}${w ? ' W' : ''}`, (v * 3.6).toFixed(0), (at / ((r.heading - h) / DT)).toFixed(1), deg(r.incline), deg(r.edge), deg(r.smear), r.g.toFixed(2), (at * 3.6).toFixed(0));
  }
  row('\nlinked turns, 20 s', 'from', 'to km/h', 'most edge', 'most g', 'skid', 'flow', 'plants');
  for (const [name, d, v, beat, s, w] of [['long 15°', 15, 14, 3.2, 1, 0], ['long 15° W', 15, 14, 3.2, 1, 1], ['short 20°', 20, 9, 1.3, 1, 0], ['short 30°', 30, 9, 1.3, 1, 0], ['easy 8°', 8, 6, 4, 0.5, 0]]) {
    const r = skier(slope(d), v); r.input.tuck = w; let e = 0, g = 0, sk = 0, n = 0, pl = 0, on = 0;
    go(r, 20, (q, t) => { q.input.steer = s * Math.sign(Math.sin((2 * Math.PI * t) / beat)); e = Math.max(e, Math.abs(q.edge)); g = Math.max(g, q.g); sk += q.skid; n++; const p = Math.max(q.poles[0].plant, q.poles[1].plant); if (p > on + 0.5) pl++; on = p; });
    row(name, (v * 3.6).toFixed(0), (r.vel.length() * 3.6).toFixed(0), deg(e), g.toFixed(2), (sk / n).toFixed(2), r.flow.toFixed(2), pl);
  }
  row('\nedge to edge', 'km/h', 's');
  for (const v of [6, 12, 20, 28]) { const r = skier(slope(12), v); r.input.steer = 1; go(r, 1.4); const e = r.incline; r.input.steer = -1; row('', (v * 3.6).toFixed(0), go(r, 3, q => q.incline > -0.85 * e).toFixed(2)); }
  row('\nstops', 'from', 's', 'm');
  for (const [name, g, v] of [['groomed 14°', slope(14), 20], ['groomed 18°', slope(18), 32], ['steep 34°', slope(34), 12], ['deep 14°', slope(14, {}, 0), 20], ['ice 14°', slope(14, { ice: 1, hard: 1 }), 20], ['plough 8°', slope(8), 4], ['plough 16°', slope(16), 4]]) { const r = skier(g, v); r.input.brake = 1; const p = r.pos.clone(), t = go(r, 20, q => q.vel.length() > 0.4); row(name, (v * 3.6).toFixed(0), t.toFixed(1), r.pos.distanceTo(p).toFixed(0)); }
  row('\npushing with W', 'after 2 s', '5 s', '10 s', 'km/h');
  for (const d of [0, 2, -4, -9, 8]) { const r = skier(slope(d)); r.input.tuck = 1; const o = []; for (const s of [2, 3, 5]) { go(r, s); o.push((r.vel.dot(r.forward(r.vel.clone())) * 3.6).toFixed(1)); } row(`${d}°`, ...o); }
  row('\nstraight down, 40 s', 'stands', 'tucked km/h');
  for (const d of [5, 10, 20, 30]) { const o = [0, 1].map(w => { const r = skier(slope(d), 5); r.input.tuck = w; go(r, 40); return (r.vel.length() * 3.6).toFixed(0); }); row(`${d}°`, ...o); }
  { const r = skier(slope(18), 6, 1.3); const o = [0, 1, 2, 3, 4].map(() => { const h = deg(r.heading); go(r, 1); return h; }); row('\nlet go across the hill, heading each second', ...o); }
  { const r = skier(slope(18), 8); r.input.steer = 1; go(r, 6); row('\na turn held for 6 s: heading, km/h', deg(r.heading), (r.vel.length() * 3.6).toFixed(0)); }
}
