// Streets measured one by one, because the road map knows them only as a thin line: how wide the lanes really are, where cars park beside them, where one walks and crosses. Used by ways.mjs, drive.mjs and things.mjs.
// Every street of every village is read by `readstreets.py` out of the road map, the national aerial photo and the open map: streets.json, entries in the same terms as below, with gaps where the photo shows nothing clearly.
// There the general rule of ways.mjs stands. `bare`: 1 the plough and salt keep it black, 0 pressed snow. The one entry here was read by eye: the measure for the reader, and in use for that street (`walk`: also its shops and lamps).
// By eye: `strip.py` rolls the street out straight from the national aerial photo (20 cm a point, the same open service as the heights) with a ruler beside it; what is painted and paved is read off there and
// held against the reference walk (docs/VILLAGE.md). s: metres along the street from its beginning, o: metres to the right of its line in the road map, below 0 to the left.
import fs from 'node:fs';
const { hypot, max, min, abs, floor, round, sign, ceil } = Math;
const dice = n => { const v = Math.sin(n * 91.7 + 47.3) * 24634.6345; return v - floor(v); };

const BY_EYE = [
  {
    walk: true, bare: 1,
    name: 'Rue des Vikings', // from Sport 2000 past the Hôtel Les Mélèzes and the roundabout to the avenue: the street of the reference walk
    line: [[-5945.7,171],[-5934,163.3],[-5926.2,157.1],[-5914.5,140.9],[-5909.5,127.8],[-5908.9,125.9],[-5906.2,108.1],[-5903.9,82.2],[-5904.5,68.2],[-5904.7,66.2],[-5909.7,51],[-5910.4,49.2],[-5913.8,41.9],[-5914.8,40.2],[-5919.5,33.7],[-5925.8,26],[-5927.2,24.5],[-5934.8,18],[-5952,7.9],[-5975.6,-3],[-5997.8,-12.3],[-5999.5,-13.3],[-6004.4,-16.7],[-6011.3,-23.9],[-6013.1,-24.6],[-6014.9,-25.5],[-6016.5,-26.7],[-6017.7,-28.3],[-6018.7,-30.1],[-6019.7,-33.9],[-6018.7,-37.7],[-6016.7,-41.1],[-6029.4,-56.5],[-6042.9,-73.9],[-6057.4,-90.5],[-6072.5,-106.4],[-6074,-107.8],[-6078.6,-111.6]], // prettier-ignore
    // The driven lanes: from where to where, between which edges. In `open` two one-way arms run over one large area.
    lanes: [[0, 60, -3.9, 2.6], [60, 226, -3.1, 3.1], [286, 312, -4.2, 4.2], [312, 384, -4.9, 1.9]],
    middle: [[0, 0], [10, -0.65], [52, -0.65], [66, 0], [306, 0], [322, -1.5], [370, -1.5], [382, 0]],
    open: [222, 266],
    ring: { x: -6011, z: -34, was: 10, island: 5, outer: 12 },
    // Asphalt beside the lanes, out to there (a fourth number: and at its end out to there).
    yards: [[0, 63, -9.6], [62, 77, -8], [76, 227, -8.7], [226, 247, -8.5], [246, 264, -8.5, -6.4], [262, 290, -6.4, -4.4], [317, 373, -7.4], [0, 84, 5.9], [83, 227, 8.3], [226, 263, 8.6, 13.6], [311, 369, 4.3]],
    // Parking bays: from, to, their inner and outer end, how wide one is along the street, how far it leans along it for each metre outwards. The last number: they stand along the street.
    bays: [[3.6, 19.5, -4, -9.4, 2.55, -0.5], [31, 62.5, -4, -9.4, 2.55, -0.5], [76.1, 180, -3.2, -8.6, 3.25, -0.4], [180, 226, -3.4, -8.6, 2.5, 0], [84, 115, 3.3, 8.2, 2.6, 0.45], [148, 180, 3.3, 8.2, 2.6, 0.45], [199, 224, 3.3, 8.2, 2.6, 0.45], [24, 62, 3.4, 5.8, 5.5, 0, 1], [319, 372, -5.1, -7.4, 5.5, 0, 1], [313, 367, 2.1, 4.3, 5.5, 0, 1]],
    crosses: [[63, 76, -3.4, -7.9], [181.5, 197.5, 3.4, 8.2]], // boxes with a cross: keep clear
    zigzag: [[132, 146, 3.6, 6.6, 2]], // the bus stop
    // Other white lines, and broad stripes of a hatched area: s, o, s, o, how broad.
    lines: [[235, 1.8, 238.6, 4.6, 0.4], [239, 2.2, 246.6, 7.4, 0.4], [243, 3.2, 251, 8.6, 0.4], [247.5, 5.2, 253, 9, 0.4], [254.2, 3.6, 260, 3.2, 0.12], [260, 3.2, 260, 8.4, 0.12], [260, 8.4, 254.2, 3.6, 0.12], [256, 4, 260, 6.4, 0.4], [257.6, 4, 260, 5, 0.4]],
    zebra: [[125.5, -3.1, 125.5, 8.6], [229, -5, 229, 9], [231.5, -5.4, 249.5, -7], [298, -6, 298, 7.2]],
    // Where one walks: 'tar' an old asphalt path, 'stone' setts. s, o of its middle.
    paths: [
      ['tar', [[82, 10.35], [226, 10.35], [231, 11.4]]], ['tar', [[125.5, 8.4], [125.5, 10.4]]], ['tar', [[229, 8.8], [229, 11]]],
      ['stone', [[231, 11.4], [241, 13.4], [251, 15.4], [262, 17.6]]],
      ['stone', [[296, 8], [310, 7.4], [320, 6.9], [340, 5.85], [350, 5.75], [360, 5.85], [370, 6.6], [379, 8.8]]],
      ['tar', [[319, -9.3], [371, -9.3]]],
    ],
    posts: [[86, 122, 8.55], [129, 178, 8.55], [198, 224, 8.55]], // wooden posts with a rope, at the outer end of the bays
    taken: 0.3, // so many of the bays have a car in them
  },
];

function ready(m) {
  // Every half metre: the line drawn soft over 6 m, and what is right of it, exactly as in strip.py.
  const P = m.line, S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const L = (m.long = S.at(-1)), raw = t => { t = min(max(t, 0), L); let i = 1; while (i < P.length - 1 && S[i] < t) i++; const k = (t - S[i - 1]) / (S[i] - S[i - 1] || 1); return [0, 1].map(a => P[i - 1][a] + k * (P[i][a] - P[i - 1][a])); };
  m.pts = Array.from({ length: floor(L * 2) + 1 }, (_, i) => {
    const c = [0, 0]; for (let k = -6; k <= 6; k++) { const q = raw(i / 2 + k / 2); (c[0] += q[0] / 13), (c[1] += q[1] / 13); }
    const a = raw(i / 2 - 3), b = raw(i / 2 + 3), d = hypot(b[0] - a[0], b[1] - a[1]) || 1; return [...c, (b[0] - a[0]) / d, (b[1] - a[1]) / d];
  });
  m.at = (s, o) => { const t = min(max(s * 2, 0), m.pts.length - 1.001), i = floor(t), k = t - i, p = m.pts[i], q = m.pts[i + 1], over = s < 0 ? s : max(s - L, 0), dx = p[2] + k * (q[2] - p[2]), dz = p[3] + k * (q[3] - p[3]); return [p[0] + k * (q[0] - p[0]) - dz * o + dx * over, p[1] + k * (q[1] - p[1]) + dx * o + dz * over]; };
  m.on = (x, z) => { let best = null; m.pts.forEach((p, i) => { const d = hypot(x - p[0], z - p[1]); if (!best || d < best.d) best = { d, i }; }); const p = m.pts[best.i], dx = x - p[0], dz = z - p[1]; return { s: best.i / 2 + dx * p[2] + dz * p[3], o: dz * p[2] - dx * p[3], d: best.d, dx: p[2], dz: p[3] }; };
  const [bx, bz] = [0, 1].map(a => [min(...P.map(p => p[a])) - 24, max(...P.map(p => p[a])) + 24]); m.near = (x, z) => x > bx[0] && x < bx[1] && z > bz[0] && z < bz[1];
  m.mid = s => { const c = m.middle, i = c.findIndex(q => q[0] >= s); if (i <= 0) return (i ? c.at(-1) : c[0])[1]; const [a, u] = c[i - 1], [b, v] = c[i], t = (s - a) / (b - a); return u + (v - u) * t * t * (3 - 2 * t); };
  m.lane = s => m.lanes.find(l => s >= l[0] && s < l[1]) ?? null;
  /** Metres from the line to where the asphalt ends on one side (1 right, -1 left). */
  m.known = s => !!m.lane(s) || m.yards.some(y => s >= y[0] && s <= y[1]);
  m.edge = (s, side) => [...m.lanes.map(l => [l[0], l[1], l[side > 0 ? 3 : 2]]), ...m.yards].reduce((a, [s0, s1, o, to = o]) => { const v = o + ((to - o) * (s - s0)) / (s1 - s0); return s >= s0 && s <= s1 && v * side > a * side ? v : a; }, side * 2);
  return m;
}
const NONE = { lanes: [], yards: [], bays: [], crosses: [], zigzag: [], lines: [], zebra: [], paths: [], posts: [], taken: 0.3 }, list = new URL('./streets.json', import.meta.url);
/** The middle of the lanes along a street that was read: straight from one stretch to the next, and at its ends where the road map has it, with the other roads there. */
const middle = (lanes, L) => [[0, 0], ...lanes.flatMap(([a, b, l, r]) => { const k = min(6, (b - a) / 2); return [[a + k, (l + r) / 2], [b - k, (l + r) / 2]]; }).filter(q => q[0] > 8 && q[0] < L - 8), [L, 0]];
BY_EYE.forEach(ready);
/** What lies along a street read by eye is left to that entry. */
const free = m => {
  const other = (s, o) => { const [x, z] = m.at(s, o); return BY_EYE.some(e => { if (!e.near(x, z)) return false; const q = e.on(x, z); return abs(q.o) < 14 && q.d < 14 && q.s > -2 && q.s < e.long + 2; }); };
  const cut = l => l.flatMap(q => { const o = (q[2] + (q[3] ?? q[2])) / 2, out = []; let a = null; for (let s = q[0]; s <= q[1]; s += q[4] ?? 1) { const taken = other(s, o); if (!taken && a === null) a = s; if (taken && a !== null) out.push([a, s, ...q.slice(2)]), (a = null); } if (a !== null) out.push([a, q[1], ...q.slice(2)]); return out.filter(p => p[1] - p[0] > 4); });
  m.lanes = cut(m.lanes); m.yards = cut(m.yards); m.bays = cut(m.bays); m.zebra = m.zebra.filter(z => !other((z[0] + z[2]) / 2, (z[1] + z[3]) / 2)); m.paths = m.paths.filter(([, l]) => !l.some(p => other(...p))); return m;
};
/** Read a hand askew it lies square over the street in truth. */
const square = (a, u, b, v) => (abs(b - a) < 0.25 * (v - u) ? [(a + b) / 2, u, (a + b) / 2, v] : [a, u, b, v]);
/** It ends with the asphalt; ways.mjs leads it on to the pavement, where there is one. (Its ends are round: 0.6 m short of the edge they reach a little over it.) */
const within = (m, [a, u, b, v]) => { const l = m.lane((a + b) / 2), edge = k => max(k * l[k < 0 ? 2 : 3], ...m.yards.filter(([p, q, o]) => a > p && a < q && o * k > 0).map(y => y[2] * k)) - 0.6; return l ? [a, max(u, -edge(-1)), b, min(v, edge(1))] : [a, u, b, v]; };
const READ = (fs.existsSync(list) ? JSON.parse(fs.readFileSync(list, 'utf8')) : []).map(e => { const lanes = (e.lanes ?? []).map((l, i, all) => (l.length > 3 ? l : [all[i - 1].at(-3), ...l])), m = ready({ ...NONE, ...e, lanes, middle: [[0, 0]] }); // three numbers: it goes on where the last one ended
   m.middle = middle(m.lanes, m.long); m.zebra = m.zebra.map(z => within(m, square(...z))); return free(m); });
export const STREETS = [...BY_EYE, ...READ];

/** The measured street x, z lies in or beside: { m, s, o, ... }, else null. */
export function measured(x, z, reach = 14) {
  let best = null;
  for (const m of STREETS) { if (!m.near(x, z)) continue; const q = m.on(x, z); if (abs(q.o) < reach && q.d < reach && q.s > -1 && q.s < m.long + 1) { if (m.walk) return { m, ...q }; if (m.known(q.s) && (!best || abs(q.o) < abs(best.o))) best = { m, ...q }; } }
  return best;
}
const warp = ([x, z]) => {
  for (const m of STREETS) {
    if (!m.near(x, z)) continue;
    const r = m.ring, d = r ? hypot(x - r.x, z - r.z) : 99; if (abs(d - r?.was) < 1.6) { const k = (r.island + r.outer) / 2 / d; return [r.x + (x - r.x) * k, r.z + (z - r.z) * k]; }
    const q = m.on(x, z); if (abs(q.o) < 0.6 && q.d < 0.7) return m.at(q.s, q.o + m.mid(q.s));
  }
  return [x, z];
};
/** Widths that come out as the same road in ways.bin (KINDS in src/snow/ways.js): a street is cut only where one sees it. */
const drawn = w => [4.75, 5, 6, 6.25, 7, 8].filter(b => w >= b).length;
/** One line of the road map as it really lies: moved onto the middle of its lanes, and cut where these change. Every end stays with the ends of the other roads there. Comes back as [{ pts, wide, m, ring, arm }];
 *  wide is undefined where nobody measured. whole: in one piece. arm: one of the ways over an open area. */
export function fitted(pts, whole = false) {
  const dense = pts.flatMap((p, i) => { if (!i) return [p]; const q = pts[i - 1], n = ceil(hypot(p[0] - q[0], p[1] - q[1]) / 2); return Array.from({ length: n }, (_, k) => [q[0] + ((p[0] - q[0]) * (k + 1)) / n, q[1] + ((p[1] - q[1]) * (k + 1)) / n]); });
  const share = f => dense.filter(f).length / dense.length, ends = [warp(pts[0]), warp(pts.at(-1))];
  for (const m of STREETS) {
    if (!dense.some(p => m.near(...p))) continue;
    const r = m.ring; if (r && share(p => abs(hypot(p[0] - r.x, p[1] - r.z) - r.was) < 1.6) > 0.95) return [{ pts: dense.map(warp), wide: r.outer - r.island, m, ring: r }];
    if (m.open && share(p => { const q = m.on(...p); return q.s > m.open[0] && q.s < m.open[1] && abs(q.o) < 14; }) > 0.9) return [{ pts: dense.map(warp), wide: 4, m, arm: share(p => abs(m.on(...p).o) < 1) < 0.9 }];
    if (share(p => m.on(...p).d < 0.7) < 0.7) continue;
    if (whole) { const l = m.lane(m.on(...dense[dense.length >> 1]).s) ?? (m.walk ? m.lanes[0] : null); return [l ? { pts: dense.map(warp), wide: l[3] - l[2], m } : { pts: dense.map(warp) }]; }
    const parts = []; for (const p of dense) { const l = m.lane(m.on(...p).s) ?? (m.walk ? m.lanes[0] : null), k = l && !m.walk ? drawn(l[3] - l[2]) : l, q = warp(p), was = parts.at(-1); if (was?.k === k) was.pts.push(q), was.w.push(l ? l[3] - l[2] : 0); else { was?.pts.push(q); parts.push({ k, l, pts: [q], w: [l ? l[3] - l[2] : 0] }); } }
    return parts.filter(p => p.pts.length > 1).map(({ l, pts, w }) => (l ? { pts, wide: w.reduce((a, b) => a + b) / w.length, m } : { pts }));
  }
  return [{ pts: [ends[0], ...pts.slice(1, -1), ends[1]] }];
}
/** How far the asphalt reaches from the middle of a road (one of `fitted`) towards nx, nz: half its width, or as far as yards lie beside it. */
export function reach({ m, ring, wide }, x, z, nx, nz) {
  if (!m) return wide / 2;
  if (ring) return wide / 2;
  const { s, o, dx, dz } = m.on(x, z), k = -dz * nx + dx * nz; // 1: to the right of the street's line
  return abs(k) < 0.7 ? wide / 2 : max(wide / 2, abs(m.edge(s, sign(k)) - o));
}
/** The lamps of the survey bake stood at the edge of the map's thin line, that is in the parking bays: out behind them, and behind the path. lamps: [x, y, z, ...], changed in place. */
export function lampsOut(lamps) {
  for (let i = 0; i < lamps.length; i += 3) {
    const q = measured(lamps[i], lamps[i + 2], 8); if (!q) continue;
    const { m, s, o } = q, side = sign(o) || 1, g = m.ring, far = g ? hypot(lamps[i] - g.x, lamps[i + 2] - g.z) : 1e9;
    if (far < (g?.outer ?? 0) + 0.9) { const to = far < (g.island + g.outer) / 2 ? min(far, g.island - 0.7) : g.outer + 0.9; (lamps[i] = g.x + ((lamps[i] - g.x) * to) / (far || 1)), (lamps[i + 2] = g.z + ((lamps[i + 2] - g.z) * to) / (far || 1)); continue; } // round the island, or on it
    let at = abs(m.edge(s, side)) + 0.9;
    for (const [, line] of m.paths) for (let k = 1; k < line.length; k++) { const [[a, u], [b, v]] = [line[k - 1], line[k]]; if (s < min(a, b) - 0.5 || s > max(a, b) + 0.5 || a === b) continue; const mid = u + ((v - u) * (s - a)) / (b - a); if (mid * side > 0) at = max(at, abs(mid) + 1.25 + 0.55); }
    let t = s; for (const [a, u, b, v] of m.zebra) if (abs(a - b) < 1 && abs(t - a) < 2.6 && min(u * side, v * side) < at && max(u * side, v * side) > 0) t = a + (t < a ? -2.6 : 2.6);
    [lamps[i], lamps[i + 2]] = m.at(t, at * side);
  }
  return lamps;
}
/** Everything painted and paved, as pieces for ways.bin: put(points, pairs, width, what keeps it). */
export function lay(m, put) {
  if (!m.bare) return; // pressed snow lies over all of it
  const along = (s0, s1, o, to) => { const n = max(1, ceil((s1 - s0) / 3)); return Array.from({ length: n + 1 }, (_, i) => m.at(s0 + ((s1 - s0) * i) / n, o + ((to - o) * i) / n)); };
  for (const [s0, s1, out, to = out] of m.yards) { // rows of 5.5 m, from the outer edge in, until they lie a metre under the lane
    const side = sign(out), inner = Math.min(...[s0 + 0.5, (s0 + s1) / 2, s1 - 0.5].map(s => { const l = m.lane(s); return l ? l[side > 0 ? 3 : 2] * side : m.walk ? -1 : 3; })) - 1, far = max(abs(out), abs(to));
    const n = max(1, ceil((far - inner - 5.5) / 4.5) + 1); for (let i = 0; i < n; i++) { const back = 2.75 + (n > 1 ? (i * max(far - inner - 5.5, 0)) / (n - 1) : 0); put(along(s0, s1, out - side * back, to - side * back), 0, 5.5, 2); }
  }
  const line = (a, u, b, v, wide = 0.12) => { const p = m.at(a, u), q = m.at(b, v), L = hypot(q[0] - p[0], q[1] - p[1]) || 1, n = max(1, round(wide / 0.13)); for (let i = 0; i < n; i++) { const k = (i - (n - 1) / 2) * 0.13, e = [(-(q[1] - p[1]) / L) * k, ((q[0] - p[0]) / L) * k]; put([[p[0] + e[0], p[1] + e[1]], [q[0] + e[0], q[1] + e[1]]], 0, 0.12, 4); } };
  for (const [s0, s1, a, b, step, lean] of m.bays) for (let s = s0; s < s1 + 0.1; s += step) line(s, a, s + lean * abs(b - a), b);
  for (const [s0, s1, a, b] of m.crosses) line(s0, a, s1, b), line(s0, b, s1, a), line(s0, a, s0, b), line(s1, a, s1, b);
  for (const [s0, s1, a, b, step] of m.zigzag) for (let s = s0, k = 0; s < s1 - 0.1; s += step, k ^= 1) line(s, k ? b : a, min(s + step, s1), k ? a : b);
  for (const l of m.lines) line(...l);
  for (const [a, u, b, v] of m.zebra) put([m.at(a, u), m.at(b, v)], 0, 2.5, 1);
}
/** The bays with a car in them: x, z, the way it looks. The same every time. */
export function parkedIn(m) {
  const out = [];
  for (const [s0, s1, a, b, step, lean, along] of m.bays) for (let s = s0; s + step < s1 + 0.2; s += step) {
    if (dice(s * 7.3 + a) > m.taken) continue;
    const o = (a + b) / 2, t = s + step / 2 + (lean * abs(b - a)) / 2, p = m.at(t, o); if (m.zebra.some(z => abs(z[0] - z[2]) < 1 && abs(t - z[0]) < (along ? 4.4 : 3) && min(z[1], z[3]) < o + 2 && max(z[1], z[3]) > o - 2)) continue;
    const u = along ? m.at(t + 1, o) : m.at(t + lean * 0.5, o + sign(b) * 0.5), d = hypot(u[0] - p[0], u[1] - p[1]) || 1, back = along ? (a > 0 ? 1 : -1) : dice(s * 3.1 + b) < 0.25 ? -1 : 1; // most drive in forwards
    out.push([p[0], p[1], (back * (u[0] - p[0])) / d, (back * (u[1] - p[1])) / d, dice(s + 5 * a) < 0.5 ? 1 : 7]);
  }
  return out;
}
