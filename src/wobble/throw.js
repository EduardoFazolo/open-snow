import { carries, front, leaves as leavesAt, tongueAt } from './slide.js';
// What throws snow: the edge of his board, a landing, a fall, a boot. How much flies follows from how much loose snow is shoved aside (litres), how far and how high from how fast it is shoved.
// Snow breaks loose in groups: neighbours leave together, with gaps between them (`tongue`). All numbers are of single things: metres, seconds, litres.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rnd = Math.random, some = n => Math.floor(n) + (rnd() < n % 1 ? 1 : 0), mix = (a, b, k) => a + (b - a) * k, soften = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const HALF = 0.72, EDGE = 0.125, PIECES = 8, // of the board, metres; and in how many pieces its edge is looked at
  BOARD = { half: HALF, edge: EDGE, pieces: PIECES, share: 1, i: 0 }, NOTHING = { ice: 0, wet: 0 };
const LITRES = 0.2, MOST = 3600; // loose snow in a handful; handfuls a second at the most, then each holds more
const chance = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Soft chance over a plane, 0..1: how much breaks loose here. */
export function tongue(x, y) { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return mix(mix(chance(i, j), chance(i + 1, j), a), mix(chance(i, j + 1), chance(i + 1, j + 1), a), b); }
/** How much he rides in the snow and not on it, 0..1: there a board that leans ploughs also where it does not slide. */
export const sunk = (depth, soft) => soft * soften(0.08, 0.28, depth);
/** How fast the edge shoves the snow aside: as fast as it slides; the higher it stands the more it peels off besides, and where he leans in deep snow it ploughs. */
export const shove = (slip, along, tilt, depth, soft) => { const s = sunk(depth, soft); return Math.max(0, slip) + along * tilt * (0.04 + 0.34 * tilt * (1 - 0.6 * s) + 0.35 * s); };
/** What the edge does to the snow at each of its pieces: litres a second. depths, slips: at the pieces, metres and m/s; along: how fast he glides, tilt: how far the board stands on its edge (0..1), soft: how loose the snow is (0..1). */
export function shoved(depths, slips, along, tilt, soft, out = [], { half, share } = BOARD) {
  const long = (2 * half * share) / depths.length; let all = 0;
  for (let i = 0; i < depths.length; i++) { const d = clamp(depths[i], 0, 0.35), l = 1000 * soft * d * long * shove(slips[i], along, tilt, d, soft); all += l; out[i] = l; }
  out.length = depths.length; out.all = all; return out;
}
/** How fast it leaves the edge, upwards and to the side (m/s). A clean cut throws ankle high, a hard stop over his head, and a turn deep in loose snow (deep: 0..1, `sunk`) a wall as tall as he is: nothing holds that snow back. */
export const leaves = (pushed, along, tilt, soft, deep = 0) => ({ up: Math.min(5.4 + 2.2 * deep, (0.45 + 0.6 * pushed + 0.15 * along * tilt) * (0.72 + 0.28 * soft) * (1 + 0.45 * deep)), out: Math.min(5, 0.35 + 0.42 * pushed + 0.06 * along * tilt) * (1 + 0.15 * deep) });
export class Throw {
  grains = 1; // how much of everything
  dust = 1; // how much of it is dust
  high = 1; // how much higher it flies: through his own eyes the low part of it lies under the picture
  went = 0; // metres of edge that have gone by: the groups are bound to them
  /** powder: what carries it. height(x, z): the snow, metres above the sea. */
  constructor(powder, height) { Object.assign(this, { powder, height }); powder.height = height; }
  soft = 1; // the snow he rides on: 0 a groomed run, 1 deep
  ground = { ...NOTHING }; // how much of what lies there is ice (fine shavings fly, low, and nothing holds together) and how much is slush (heavy wet clods), 0..1 (src/surface/)
  /** One handful of one kind. kind: 0 crumbs as big as a thumb, 1 grit, 2 dust. big: how much more than usual it holds. */
  #handful(kind, x, y, z, vx, vy, vz, big, late, coarse = 1, lee = 1, loose = 1) { // lee: how much longer it keeps its speed, because he shields it from the wind. loose: how fast it falls apart
    const r = rnd(), p = this.powder, grit = Math.min(1, 2.2 * (1 - this.soft)), { ice, wet } = this.ground; big *= 1 + 0.7 * grit; loose *= 1 + 1.6 * grit; // packed snow breaks into loose grit, only soft snow holds together
    if (ice || wet) { if (kind !== 1 && rnd() < ice) kind = 1; else if (kind && rnd() < 0.8 * wet) kind = 0; coarse *= (1 - 0.45 * ice) * (1 + 0.5 * wet); loose *= (1 + 0.8 * ice) * (1 - 0.6 * wet); lee *= 1 + 0.6 * wet; }
    if (kind === 0) p.handful(x, y, z, vx, vy, vz, (0.05 + 0.05 * r) * big, (0.35 + 1.0 * rnd()) * loose, (0.007 + 0.013 * rnd() ** 2) * coarse, 0.12 * this.dust, (0.8 + 1.4 * rnd()) * lee, late);
    else if (kind === 1) p.handful(x, y, z, vx, vy, vz, (0.07 + 0.07 * r) * big, (0.7 + 1.1 * rnd()) * loose, (0.0035 + 0.004 * rnd()) * coarse, 0.2 * this.dust, (0.32 + 0.35 * rnd()) * lee, late);
    else p.handful(x, y, z, vx, vy, vz, (0.09 + 0.09 * r) * big, 1.1 + 1.3 * rnd(), 0, 0.36 * this.dust, 0.09 + 0.12 * rnd(), late);
  }
  #kind(soft) { const r = rnd(); return r < mix(0.38, 0.44, soft) ? 0 : r < mix(0.92, 0.88, soft) ? 1 : this.dust > 0 ? 2 : 1; }
  #size(soft) { return mix(0.003 + 0.016 * rnd() ** 4, 0.004 + 0.026 * rnd() ** 4, soft) * (1 + 0.45 * this.ground.wet) * (1 - 0.5 * this.ground.ice); } // of a clot: many small, a few like a fist
  /** One picture's worth of the way of the board, a ski or whatever else he stands on. was, now: { at, T, S, N } as vectors, V: his speed, G: straight away from the mountain, soft: how much loose snow lies there (0..1), bank: how high the snow stands that he shoves before him.
   *  by: its half length and half width in metres, in how many pieces it is looked at, share: how much of the work it does, i: which of them it is (0 comes first). */
  board(was, now, V, G, dt, soft, bank = 0, by = BOARD) {
    const { half: HALF, edge: EDGE, pieces: PIECES } = by;
    this.soft = Math.max(0, Math.min(1, soft)); const fast = V.length(); if (!(dt > 0) || fast < 0.4) return;
    const { N, S, T } = now, flat = S.clone().addScaledVector(G, -S.dot(G)).normalize(), lean = -N.dot(flat), tilt = Math.min(1, Math.abs(lean)), glide = V.dot(T), along = Math.abs(glide), o = flat.multiplyScalar(Math.sign(tilt > 0.03 ? lean : V.dot(S)) || 1); // only how far it leans to a side: a nose that dips over a bump is no edge, and once threw as much as a hard stop
    // The loaded edge is the low one. It throws to the side its base faces: outwards in a turn, down the hill in a stop.
    const side = -Math.sign(o.dot(S)) || 1, low = side * EDGE, { at: P0, T: T0, S: S0 } = was, P1 = now.at, edge = (u, k) => { const x = P0.x + T0.x * u + S0.x * low, y = P0.y + T0.y * u + S0.y * low, z = P0.z + T0.z * u + S0.z * low; return P1.clone().set(x + (P1.x + T.x * u + S.x * low - x) * k, y + (P1.y + T.y * u + S.y * low - y) * k, z + (P1.z + T.z * u + S.z * low - z) * k); }; // k: from the last picture to this one
    const depths = (this.depths ??= []), slips = (this.slips ??= []); depths.length = slips.length = PIECES;
    for (let i = 0; i < PIECES; i++) { const u = ((i + 0.5) / PIECES) * 2 * HALF - HALF, a = edge(u, 0), b = edge(u, 1); depths[i] = this.height(b.x, b.z) - b.y; slips[i] = b.sub(a).dot(o) / dt; } // with his turning: the end that swings shoves more
    if (!by.i) this.went += (along + 0.6 * Math.abs(V.dot(o))) * dt;
    const apart = 23 * by.i; // the groups of one ski are not those of the other
    if (bank > 0.05) this.#tumbles(edge, o, V, G, dt, bank, soft);
    const litres = shoved(depths, slips, along, tilt, soft, (this.litres ??= []), by), each = mix(0.045, LITRES, Math.min(1, litres.all / 400)), rate = litres.all / each, thin = Math.min(1, MOST / Math.max(rate, 1)), big = Math.min(1.7, thin ** (-1 / 3)) * (this.grains < 1 ? this.grains ** -0.4 : 1), load = Math.min(1, litres.all / 500);
    this.now = { litres: litres.all + (by.i ? this.now?.litres ?? 0 : 0), load, tilt, along, soft, depths: [...depths], slips: [...slips] };
    this.#spills(edge, low, now, G, dt, soft, tilt, glide, depths, by);
    this.#bow(edge, low, now, o, G, dt, soft, tilt, glide, depths, by);
    if (litres.all < 1.5) return;
    const { ice, wet } = this.ground, low1 = (1 - 0.35 * ice) * (1 - 0.3 * wet), gate = 0.52 - 0.38 * Math.sqrt(load), skid = Math.min(1, Math.max(0, V.dot(o)) / Math.max(fast, 1));
    for (let i = 0; i < PIECES; i++) {
      const slip = Math.max(0, slips[i]), deep = sunk(depths[i], soft), wall = deep * (1 - soften(0.35, 0.7, skid)), { up, out } = leaves(shove(slip, along, tilt, depths[i], soft), along, tilt, soft, wall), // a stop throws high enough as it is: higher still it only tore to shreds
        per = (litres[i] / each) * thin * dt * this.grains;
      const one = (n, put) => {
        for (let j = some(n); j > 0; j--) {
          const k = rnd(), u = ((i + rnd()) / PIECES) * 2 * HALF - HALF, w = this.went - along * dt * (1 - k), here = tongue(u * 4.2 + 40 + apart, w * 2.1), goes = soften(gate, gate + 0.4, here); if (rnd() > goes) continue;
          // most of it leaves as one skin: neighbours go the same way, higher here and lower there, and it tears where little comes. The rest fills its foot
          const crest = soften(0.2, 0.8, tongue(u * 2.3 + 90 + apart, w * 0.8)), finger = tongue(u * 7 + 9 + apart, w * 3.1 + 70), sheet = rnd() < 0.72, r = sheet ? 0.86 + 0.14 * rnd() : rnd(), lob = (0.4 + 0.2 * wall + (0.45 + 0.35 * skid) * crest) * (0.65 + 0.7 * finger), p = edge(u, k).addScaledVector(o, 0.02 + 0.1 * rnd()), high = up * lob * (0.2 + 0.95 * r) * this.high * low1, far = out * lob * (sheet ? 0.72 + 0.16 * rnd() : 0.4 + 0.8 * rnd()) + slip * mix(0.5, 1, skid), stray = (tongue(u * 3 + 5, w * 1.7 + 33) - 0.5) * 1.5 * (0.4 + out * 0.35) + (rnd() - 0.5) * 0.4;
          p.y = Math.max(p.y, this.height(p.x, p.z)) + 0.035 * rnd(); // a board that lies deep throws over the edge of its own groove
          const g = glide * (0.05 + 0.13 * rnd() + 0.44 * rnd() ** 2 * deep * (0.5 + (0.5 * u * Math.sign(glide)) / HALF)) + stray + (u / HALF) * out * (0.25 + 0.5 * rnd()) * skid; // deep snow goes along with him for a while, from his nose the most; a board that slides sideways throws a fan
          put(p.x, p.y, p.z, T.x * g + o.x * far + G.x * high, T.y * g + o.y * far + G.y * high, T.z * g + o.z * far + G.z * high, (k - 1) * dt + dt, sheet);
        }
      };
      one(per, (x, y, z, a, b, c, late, sheet) => this.#handful(sheet && rnd() < 0.75 ? (rnd() < 0.45 ? 0 : 1) : this.#kind(soft), x, y, z, a, b, c, big * (0.75 + 0.45 * load), late, mix(0.9, 1, soft), 1, sheet ? 0.45 : 1));
      one(Math.min(0.05 * per + 14 * dt * by.share * Math.min(1, litres[i] / 6), 45 * dt) * 1.3 * (1 - 0.94 * ice) * (1 + 1.6 * wet), (x, y, z, a, b, c, late) => this.powder.clot(x, y, z, a, b, c, this.#size(soft), late));
    }
  }
  /** Where his nose dives deep into loose snow a wave breaks over it now and then and goes along with him: through his own eyes that is what one sees of a turn in deep snow. */
  #bow(edge, low, { S, T }, o, G, dt, soft, tilt, glide, depths, { half: HALF, edge: EDGE, pieces: PIECES, share, i }) {
    const nose = Math.sign(glide) || 1, along = Math.abs(glide), much = soften(0.09, 0.22, depths.reduce((a, b) => a + b) / PIECES) * soft * soften(0.12, 0.5, tilt) * Math.min(1, along / 9), bursts = soften(0.3, 0.62, tongue(this.went * 0.45 + 7, 3.5 + 5 * i)) * much * share; if (bursts < 0.02) return;
    for (const [n, clot] of [[800, false], [90, true]]) for (let i = some(n * bursts * dt * this.grains); i > 0; i--) {
      const k = rnd(), w = 2 * rnd() - 1, s = tongue(w * 2.2 + 31, this.went * 1.3), p = edge(nose * HALF * (1 - 0.4 * rnd()), k).addScaledVector(S, -low + w * 1.28 * EDGE), on = glide * (1 + 0.4 * rnd()), up = (1.2 + 0.17 * along) * (0.3 + 1.3 * s * rnd() ** 0.8) * this.high, out = 0.8 * w + (1.4 + 0.2 * along) * tilt * rnd(); p.y = Math.max(p.y, this.height(p.x, p.z)) + 0.03 * rnd();
      const v = [T.x * on + o.x * out + G.x * up, T.y * on + o.y * out + G.y * up, T.z * on + o.z * out + G.z * up]; if (clot) this.powder.clot(p.x, p.y, p.z, ...v, this.#size(soft) * 0.6, k * dt); else this.#handful(rnd() < 0.6 ? 0 : 1, p.x, p.y, p.z, ...v, 0.9, k * dt, 1, 1.6);
    }
  }
  /** In loose snow a board that glides flat spills a little over both sides, from the shoulders of its nose: low, and never a trail in the air. */
  #spills(edge, low, { S, T }, G, dt, soft, tilt, glide, depths, { half: HALF, edge: EDGE, pieces: PIECES, share }) {
    const deep = (depths[0] + depths[PIECES - 1]) / 2, nose = Math.sign(glide) || 1, much = soft * soften(0.05, 0.16, deep) * (1 - soften(0.12, 0.4, tilt)); if (much < 0.02) return;
    for (let i = some(Math.abs(glide) * 3.4 * much * share * dt * this.grains); i > 0; i--) {
      const s = rnd() < 0.5 ? -1 : 1, k = rnd(), p = edge(nose * HALF * (0.95 - 0.7 * rnd() ** 2), k), out = 0.15 + 0.7 * rnd(), up = (0.25 + 0.75 * rnd()) * this.high, g = glide * (0.04 + 0.1 * rnd()); 
      p.addScaledVector(S, s * 1.28 * EDGE - low); p.y = Math.max(p.y, this.height(p.x, p.z)) + 0.01; const v = [T, S, G], n = [g, s * out, up]; this.#handful(rnd() < 0.4 ? 0 : 1, p.x, p.y, p.z, v[0].x * n[0] + v[1].x * n[1] + v[2].x * n[2], v[0].y * n[0] + v[1].y * n[1] + v[2].y * n[2], v[0].z * n[0] + v[1].z * n[1] + v[2].z * n[2], 0.6, k * dt, 0.9);
    }
  }
  /** The bank he shoves runs over: pieces break off its top and roll and fly on ahead of him, the more the faster he slides. */
  #tumbles(edge, o, V, G, dt, bank, soft) {
    const fast = Math.max(0, V.dot(o)), much = (bank / 0.35) * Math.min(1.5, fast / 7); if (much < 0.03) return;
    for (const [n, clot] of [[70, true], [150, false]]) for (let i = some(n * much * dt * this.grains); i > 0; i--) {
      const k = rnd(), p = edge(-HALF * 1.1 + 2.2 * HALF * rnd(), k).addScaledVector(o, 0.16 + bank * (0.3 + 0.8 * rnd())), on = fast * (0.86 + 0.14 * rnd()) + (0.4 + 0.16 * fast) * rnd() ** 1.5, up = (0.5 + 0.2 * fast) * (0.15 + rnd() ** 1.4) * this.high; p.y = this.height(p.x, p.z) + bank * (0.55 + 0.4 * rnd());
      const v = [o.x * on + G.x * up + (rnd() - 0.5) * 0.9, o.y * on + G.y * up, o.z * on + G.z * up + (rnd() - 0.5) * 0.9]; if (clot) this.powder.clot(p.x, p.y, p.z, ...v, this.#size(Math.max(0.5, soft)) * 1.15, k * dt); else this.#handful(rnd() < 0.7 ? 0 : 1, p.x, p.y, p.z, ...v, 1, k * dt, 1.2);
    }
  }
  heads = null; // which way he was going last
  loose = 0; // how much hangs on the hill and is about to run
  slide = null; // the last that broke away (slide.js)
  /** On a steep hill loose snow does not stay where he shoves it: it runs on ahead of him while he brakes, and as he comes to rest it breaks away under him, a small slide of some metres that goes on by itself. now: how the board lies, bank: how high the snow stands before it. Gives a slide that has just broken away. */
  slides(now, V, G, dt, soft, bank = 0) {
    if (!(dt > 0)) return; const tilt = Math.hypot(G.x, G.z), steep = soften(0.17, 0.6, tilt / G.y), fast = V.length(), dx = G.x / (tilt || 1), dz = G.z / (tilt || 1), { litres = 0 } = this.now ?? {}; let broke;
    if (fast > 0.4) this.loose = Math.min(1.2, this.loose + steep * soft * dt * ((bank / 0.25) * Math.min(1.4, 0.35 + fast / 7) + Math.min(0.35, litres / 4000))); if (!(bank > 0.04)) this.loose *= Math.exp(-dt / 0.8);
    this.quiet = (this.quiet ?? 9) + dt; if (fast > 1) this.heads = [V.x / Math.hypot(V.x, V.z), V.z / Math.hypot(V.x, V.z)];
    // It goes off with the board, not after it: from the first moment he brakes one after the other leaves ahead of him, faster than he is, and when he stands still they have all but come to rest.
    if (fast > 1.8 && fast < 18 && bank > 0.04 && this.loose > (this.quiet > 1 ? 0.03 : 0.1) && this.quiet > 0.26) {
      const much = Math.min(1, 0.25 + this.loose), [gx, gz] = this.heads, falls = gx * dx + gz * dz, on = falls > -0.3 ? 0.9 * Math.min(1, fast / 5) : 0, wx = dx + gx * on, wz = dz + gz * on, w = Math.hypot(wx, wz), ux = wx / w, uz = wz / w, half = 0.9 + 0.6 * much + 0.25 * rnd(); // shoved his way, and the hill bends it down
      const ahead = 1 + 0.1 * fast, x = now.at.x + ux * ahead, z = now.at.z + uz * ahead, reach = carries(this.height, x, z, ux, uz, fast * (0.65 + 0.3 * rnd()) + steep * (1.5 + 5 * much) * (0.7 + 0.5 * rnd()) * Math.min(1, fast / 5)); // it begins before the board, which cuts its own way through it
      if (reach > 1.2) { this.slide = broke = { x, z, dx: ux, dz: uz, half, reach, thick: 0.05 + 0.08 * much, seed: rnd() * 60, fast: leavesAt(reach, fast) }; this.quiet = 0; this.much = much; this.loose *= 0.6; }
    }
    const S = this.slide, more = S && this.quiet < 0.2 ? (dt / 0.2) * this.much : 0;
    if (more) for (const [n, clot] of [[260, false], [130, true]]) for (let i = some(n * more * this.grains); i > 0; i--) { // its pieces leave with it, each as fast as it has far to go
      const w = (2 * rnd() - 1) * S.half * 0.95, far = tongueAt(S, w) * (0.2 + 0.8 * rnd() ** 0.55), y = front(S.reach, this.quiet, S.fast) * rnd(), k = S.fast * Math.sqrt(far / S.reach), x = S.x + S.dx * y - S.dz * w, z = S.z + S.dz * y + S.dx * w, h = this.height(x, z), falls = h - this.height(x + S.dx, z + S.dz), v = [S.dx * k, 0.2 + 0.7 * rnd() - falls * k, S.dz * k];
      if (clot) this.powder.clot(x, h + 0.02 + 0.14 * rnd(), z, ...v, this.#size(1) * 1.35, rnd() * dt); else this.powder.handful(x, h + 0.02 + 0.14 * rnd(), z, ...v, 0.18 + 0.18 * rnd(), 0.3, 0.006 + 0.012 * rnd() ** 2, -(0.3 + 0.85 * far), 0.9, rnd() * dt);
    }
    for (let i = some(Math.min(1, this.loose) * steep * Math.min(1, fast / 5) * (bank > 0.04 ? 110 : 25) * dt * this.grains); i > 0; i--) { // and while he still slides some of it runs along beside him
      const u = (2 * rnd() - 1) * HALF * 1.3, far = 0.15 + (0.35 + 1.2 * bank) * rnd(), x = now.at.x + now.T.x * u + dx * far, z = now.at.z + now.T.z * u + dz * far, k = 0.4 + 0.5 * rnd();
      this.#handful(rnd() < 0.6 ? 0 : 1, x, this.height(x, z) + 0.02 + bank * rnd(), z, V.x * k + dx * 0.5, V.y * k + 0.4, V.z * k + dz * 0.5, 0.8, rnd() * dt);
    }
    return broke;
  }
  /** Something heavy lands: snow is pressed out to the sides, torn into tongues. strong: how fast it comes down (0..1.5), across: which way the long sides of his board face; then it is two low wings, one larger than the other, and not a crown. */
  splash(at, radius, strong, amount, V, sun, G, across = null) {
    const phase = rnd() * 60, gx = -G.x / G.y, gz = -G.z / G.y, hill = (x, z) => gx * x + gz * z, to = across ? Math.atan2(across.z, across.x) + (rnd() < 0.5 ? Math.PI : 0) : 0, much = Math.min(1, amount * 4) * (0.35 + 0.65 * Math.min(1, strong)) * this.grains;
    for (const [count, clot] of [[1000, false], [130, true]]) for (let i = some(count * much); i > 0; i--) {
      let a = rnd() * 6.283; if (across) { const s = rnd() < 0.63 ? 0 : Math.PI; a = to + s + (rnd() + rnd() + rnd() - 1.5) * 0.95; }
      const t = tongue(Math.cos(a) * 3.1 + phase, Math.sin(a) * 3.1 + phase), lob = soften(0.22, 0.7, t); if (rnd() > lob) continue; const c = Math.cos(a), s = Math.sin(a), r = rnd(), rise = across ? 0.35 + 0.6 * r : 0.5 + 0.65 * r, fast = strong * (1.3 + 3.6 * rnd() ** 1.2) * (0.55 + 0.7 * lob), h = fast * Math.cos(rise), up = fast * Math.sin(rise) * this.high;
      const w = radius * (0.8 + 0.4 * rnd()), l = across ? (rnd() - 0.5) * 1.3 : 0, lx = across ? -across.z * l : 0, lz = across ? across.x * l : 0, x = at.x + c * w * (across ? 0.6 : 1) + lx, z = at.z + s * w * (across ? 0.6 : 1) + lz, y = at.y + hill(x - at.x, z - at.z) + 0.03 * rnd(), late = 0.05 * rnd(), v = [V.x * 0.7 + c * h, V.y * 0.7 + up + hill(c * h, s * h), V.z * 0.7 + s * h];
      if (clot) this.powder.clot(x, y, z, ...v, this.#size(0.7), late); else this.#handful(this.#kind(0.6), x, y, z, ...v, 1 + 0.35 * strong, late, 1.1);
    }
  }
  /** A body strikes the snow while it flies along: a wave of it goes ahead with him and comes down over him. hit: how hard (0..1.5). */
  wave(at, V, hit, soft, G) {
    const fast = V.length(), much = hit * (0.6 + 0.4 * soft) * this.grains, phase = rnd() * 60;
    for (const [n, clot] of [[70, true], [620, false]]) for (let i = some(n * much); i > 0; i--) {
      const a = rnd() * 6.283, b = rnd() * 6.283, c = Math.cos(b), s = Math.sin(b), lob = soften(0.2, 0.75, tongue(c * 2.6 + phase, s * 2.6 + phase)); if (rnd() > 0.15 + lob) continue;
      const r = 0.55 * Math.sqrt(rnd()), x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r, keep = 0.45 + 0.6 * rnd(), out = (0.4 + 0.11 * Math.min(fast, 16)) * (0.25 + rnd()), up = (0.5 + 0.15 * Math.min(fast, 16)) * (0.1 + 1.1 * rnd() ** 1.5) * (0.4 + 0.75 * lob), v = [V.x * keep + c * out + G.x * up, V.y * keep + G.y * up, V.z * keep + s * out + G.z * up], y = this.height(x, z) + 0.05;
      if (clot) this.powder.clot(x, y, z, ...v, this.#size(soft) * 1.2, 0.03 * rnd()); else this.#handful(this.#kind(soft), x, y, z, ...v, 1.5, 0.07 * rnd(), 1.2);
    }
  }
  /** Something round goes through: a fallen body, a ball, a hand. lumps: how many clots fly; a ball pushed slowly breaks hardly any loose. */
  plough(at, V, radius, dt, G, lumps = 1) {
    const fast = Math.hypot(V.x, V.z), deep = this.height(at.x, at.z) - (at.y - radius), small = Math.min(1, (radius / 0.3) ** 2 * 3); if (fast < 0.15 || deep <= 0.004) return; this.rolled = (this.rolled ?? 0) + fast * dt;
    const nx = V.x / fast, nz = V.z / fast, much = Math.min(1.6, (deep / radius) * 1.8) * small * Math.min(3.2, fast) * dt * this.grains, hill = (x, z) => -(G.x * x + G.z * z) / G.y, y = this.height(at.x, at.z), quick = Math.min(fast, 9);
    for (const [rate, clot] of [[620, false], [60 * lumps, true]]) for (let i = some(rate * much); i > 0; i--) {
      const a = (rnd() - 0.5) * 2.7, c = Math.cos(a), s = Math.sin(a), ox = nx * c - nz * s, oz = nz * c + nx * s, lob = soften(0.2, 0.7, tongue(a * 2.2 + 20, this.rolled * 2.3)); if (rnd() > 0.1 + lob) continue;
      const out = quick * (0.2 + 0.5 * rnd() ** 1.6), up = quick * 0.62 * rnd() * (0.5 + 0.7 * lob), w = radius * (0.72 + 0.3 * rnd()), vx = V.x * 0.42 + ox * out, vz = V.z * 0.42 + oz * out, x = at.x + ox * w, z = at.z + oz * w, py = y + hill(ox * w, oz * w) + 0.03 * rnd(), vy = 0.25 * small + up + hill(vx, vz), big = clamp(radius / 0.3, 0.35, 1.2);
      if (clot) this.powder.clot(x, py, z, vx, vy, vz, this.#size(0.6) * big, rnd() * dt); else this.#handful(this.#kind(0.6), x, py, z, vx, vy, vz, big, rnd() * dt, 0.6 + 0.5 * big);
    }
  }
  /** Shaped snow breaks: a snowball on a wall, a heap he rides through. normal: away from what it struck, size: its radius in metres. */
  burst(at, normal, speed, size) {
    const hit = Math.min(speed / 12, 1.4), wide = Math.min(size / 0.07, 2);
    for (const [count, clot] of [[70, false], [18, true]]) for (let i = some(count * wide * (0.3 + hit) * this.grains); i > 0; i--) {
      const a = rnd() * 6.283, u = 2 * rnd() - 1, s = Math.sqrt(1 - u * u), d = [s * Math.cos(a), u, s * Math.sin(a)], into = Math.min(0, d[0] * normal.x + d[1] * normal.y + d[2] * normal.z) * 1.7, fast = (0.5 + 2.6 * hit) * (0.2 + rnd() ** 1.5); // along the wall most of all, and back from it
      const [x, y, z] = ['x', 'y', 'z'].map((k, j) => d[j] - into * normal[k]), p = [at.x + x * size * 0.7, at.y + y * size * 0.7, at.z + z * size * 0.7], v = [x * fast, y * fast + 0.5 * hit * this.high, z * fast];
      if (clot) this.powder.clot(...p, ...v, this.#size(0.6) * Math.min(1, 0.5 + 4 * size)); else this.#handful(this.#kind(0.6), ...p, ...v, 0.5 + 0.35 * wide, 0.02 * rnd(), 0.8);
    }
  }
  /** Somebody flies close over the snow: the air that carries him goes down behind him, two whirls that roll outwards, and takes the loose snow along. That happens air / sinks later, ten metres behind him at 150 km/h and never before his own eyes;
   *  but below some three metres he pushes and drags air along too, and the snow under and right before him runs with him for a moment, as before a gust. air: m over the snow, soft: how much loose snow lies there. Returns how much it lifts, 0..1.5. */
  wake(at, V, air, dt, G, soft) {
    const fast = Math.hypot(V.x, V.z); if (fast < 8 || air > 9) return 0;
    const sinks = 15 * Math.min(1.3, 34 / fast), wide = 1.5 + 0.35 * air, blows = sinks * (1.5 / (1.5 + 0.25 * air)) ** 2, much = 1.5 * soften(2.6, 9, blows) * soft; if (much < 0.01) return 0;
    const nx = V.x / fast, nz = V.z / fast, back = (air / sinks) * fast + 0.4, hill = (x, z) => -(G.x * x + G.z * z) / G.y, close = soften(4.2, 1.2, air); this.flew = (this.flew ?? 0) + fast * dt; this.soft = soft;
    for (const [each, clot, near] of [[17, false, 0], [1.6, true, 0], [34 * close, false, 1], [4 * close, true, 1]]) for (let i = some(each * much * fast * dt * this.grains); i > 0; i--) {
      const k = rnd() < 0.5 ? -1 : 1, behind = near ? 0.9 - 2.6 * rnd() : back + rnd() * fast * dt, lob = soften(0.24, 0.72, tongue((this.flew - behind) * (near ? 0.5 : 0.9), 7 * k)); if (rnd() > 0.06 + lob) continue; // it does not tear loose everywhere
      const off = k * wide * (near ? (rnd() < 0.75 ? 0.42 + 0.24 * rnd() : 0.8 * rnd()) : 0.14 + 0.46 * rnd()), x = at.x - nx * behind - nz * off, z = at.z - nz * behind + nx * off, out = k * (0.12 + 0.3 * rnd()) * blows * (0.5 + 0.7 * lob), up = (near ? 0.8 + (1.2 + 2.8 * close) * rnd() ** 1.3 : blows * (0.05 + 0.24 * rnd() ** 1.6)) * (0.4 + 0.8 * lob), on = fast * (near ? 0.66 + 0.3 * rnd() : 0.05 + 0.16 * rnd());
      const vx = nx * on - nz * out, vz = nz * on + nx * out, vy = up + hill(vx, vz), y = this.height(x, z) + 0.02 + 0.05 * rnd();
      if (clot) this.powder.clot(x, y, z, vx, vy * (near ? 1 : 0.8), vz, this.#size(0.5) * 0.7, rnd() * dt); else this.#handful(this.#kind(0.75), x, y, z, vx, vy, vz, 1.15 + 0.5 * much + near * 1.1 * close, rnd() * dt, 0.8, near ? 1.8 : 1.2);
    }
    return much;
  }
  /** A boot comes down and scuffs a little snow forward. */
  kick(x, y, z, heading) {
    const hx = Math.sin(heading), hz = -Math.cos(heading);
    for (let i = some(16 * this.grains); i > 0; i--) {
      const a = rnd() * 6.283, out = 0.1 + 0.05 * rnd(), fast = 0.25 + 0.75 * rnd() ** 2, c = Math.cos(a), s = Math.sin(a) * 1.6, v = [c * fast + hx * 0.35, 0.35 + rnd(), s * fast + hz * 0.35];
      if (i % 3) this.powder.handful(x + c * out, y + 0.01, z + s * out, ...v, 0.03 + 0.02 * rnd(), 0.25, 0.002 + 0.003 * rnd(), 0.15, 0.5); else this.powder.clot(x + c * out, y + 0.01, z + s * out, ...v, 0.002 + 0.007 * rnd() ** 2);
    }
  }
}
