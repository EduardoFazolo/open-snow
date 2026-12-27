// What makes somebody out of a rider: his jacket cut for walking about (`tailor`), and for those without a helmet a head, hats, hoods, hair and scarves (`heads`).
// All of it is worked out from numbers here, none of it is a download of its own. Frames: x ahead, y up, z to his right. The head's own middle lies in the middle of the helmet,
// which the rider wears a little to one side; a bare head stands over the neck (MID).
import { PIECE } from '../../src/people/wear.js';
const { sin, cos, PI, abs, max, min, exp, sqrt, hypot } = Math;
const soft = (x, a, b) => ((x = min(1, max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x)), mix = (a, b, t) => a + (b - a) * t;
/** A smooth curve through [place, value] points. */
const curve = list => x => {
  if (x <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) if (x <= list[i][0]) {
    const at = k => list[min(list.length - 1, max(0, k))], slope = k => (at(k + 1)[1] - at(k - 1)[1]) / (at(k + 1)[0] - at(k - 1)[0]), [a, u] = list[i - 1], [b, v] = list[i], w = b - a, t = (x - a) / w;
    return u * (1 + 2 * t) * (1 - t) ** 2 + slope(i - 1) * w * t * (1 - t) ** 2 + v * t * t * (3 - 2 * t) + slope(i) * w * t * t * (t - 1); // a flat place at each point would lie as a ring round the head
  }
  return list.at(-1)[1];
};
export const MID = -0.029; // z of the neck, seen from the head

// ---- the jacket
const LEG_X = curve([[0, 0.92], [0.1, 0.88], [0.22, 0.84], [0.36, 0.83], [0.5, 0.86], [0.62, 0.93], [0.74, 1]]), LEG_Z = curve([[0, 0.84], [0.1, 0.82], [0.22, 0.8], [0.36, 0.8], [0.5, 0.84], [0.62, 0.92], [0.74, 1]]);
/** The coat was cut for riding: wide pipes for sleeves, shoulders like a board, a collar one could put a foot in. Changes the corners of the model in the frames of their bones, before anything is baked, so near and far wear the same. Gives back where the corners lie for the fine body: it rounds its shoulders by itself (people_near.mjs) and starts from sleeves that are not pressed together. */
export function tailor({ position: P, skinIndex: SI, color: SH, weave: WV }) {
  const shade = (i, k) => SH.setXYZ(i, SH.getX(i) * k, SH.getY(i) * k, SH.getZ(i) * k);
  const fine = new Float32Array(3 * P.count);
  for (let i = 0; i < P.count; i++) {
    const bone = SI.getX(i), part = Math.floor(WV.getZ(i) + 0.01);
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i), high = null;
    if (bone >= 7 && bone <= 10) {
      const s = bone < 9 ? 1 : -1, slim = mix(0.93, 0.8, soft(y, 0.05, 0.4)), top = soft(y, 0.3, 0.57), inner = (s * z) / (hypot(x, z) + 1e-4), open = soft(y, 0.44, 0.54);
      high = y > 0.5 ? 0.5 + (y - 0.5) * 0.62 : y;
      if (y > 0.5) y = 0.5 + (y - 0.5) * 0.4;
      (x *= slim), (z = z * slim + s * 0.022 * top);
      y -= 0.8 * max(0, 0.055 - s * z) * soft(y, 0.33, 0.6); // the shoulder falls off to the outside; level, it stood up over the arm like an epaulette
      shade(i, 1 - 0.5 * soft(inner, 0, 0.9) * soft(y, 0.05, 0.22) * (1 - open)); // between arm and trunk it is dark
      const lit = max(SH.getX(i), 0.85 * open); // the round end of the sleeve lay inside the rider's coat, black
      SH.setXYZ(i, lit, lit, lit);
    } else if (part === 1 && (bone === 13 || bone === 14 || bone === 16 || bone === 17 || bone === 28)) {
      const flank = soft(abs(z) / (hypot(x * 1.3, z) + 1e-4), 0.75, 0.97) * soft(y, -0.05, 0.12) * (1 - soft(y, 0.36, 0.45));
      shade(i, 1 - 0.42 * flank);
      z *= mix(0.92, 0.88, soft(y, -0.1, 0.3)), (x *= 0.96);
      if (y > 0.4 && bone !== 17) {
        const k = mix(1, 0.7, soft(y, 0.42, 0.5) * (1 - soft(hypot(x, z), 0.15, 0.2))); // the collar closes round the neck
        (x = 0.014 + (x - 0.014) * (k + (x > 0.014 ? 0.07 * (1 - k) / 0.3 : 0))), (z *= k), (y -= 0.045 * soft(x, 0.02, 0.1) * soft(y, 0.48, 0.56)); // and lets the chin out
      }
      y -= 0.4 * max(0, abs(z) - 0.075) * soft(y, 0.34, 0.5);
      if (y > 0.47) y = 0.47 + (y - 0.47) * 0.6;
      if (y < 0) (y *= 0.66), (x = x * 1.03 + 0.005); // short enough and wide enough that a knee coming up does not come through
    } else if (part === 5) { // the mask of a rider ends inside the closer collar
      const low = soft(-y, 0.075, 0.14);
      (x = (x + 0.02) * (1 - 0.3 * low) - 0.02), (z *= 1 - 0.3 * low);
    } else if (part === 2 && bone !== 13) {
      // The rider's trousers are pipes of 25 cm. These end over the boot, not on the ground, and lie closer round shin and knee; their creases are half as deep.
      const r = hypot(x, z) + 1e-4, even = min(r, 0.12 - 0.014 * soft(y, 0.04, 0.16) + 0.01 * soft(y, 0.3, 0.5)), calm = mix(r, even, 0.55 + 0.4 * (1 - soft(y, 0.3, 0.46))) / r;
      (x *= calm * LEG_X(y)), (z *= calm * LEG_Z(y)), (y += 0.015 * (1 - soft(y, 0, 0.24)));
      const top = soft(y, 0.6, 0.74); // thighs, where the coat lies over them
      (x = x * (1 - 0.2 * top) - 0.008 * top), (z *= 1 - 0.08 * top);
    }
    P.setXYZ(i, x, y, z), fine.set([x, high ?? y, z], 3 * i);
  }
  return fine;
}

// ---- the head
const F = curve([[-0.125, 0.074], [-0.112, 0.092], [-0.1, 0.0965], [-0.086, 0.0925], [-0.068, 0.0965], [-0.045, 0.0955], [-0.02, 0.095], [0.006, 0.0935], [0.026, 0.1], [0.05, 0.0985], [0.08, 0.082], [0.1, 0.058], [0.118, 0.004]]), // how far it reaches ahead
  B = curve([[-0.125, 0.05], [-0.09, 0.062], [-0.04, 0.086], [0.02, 0.099], [0.06, 0.095], [0.09, 0.07], [0.118, 0.004]]), // behind
  W = curve([[-0.125, 0.03], [-0.108, 0.041], [-0.085, 0.054], [-0.05, 0.0645], [-0.02, 0.0705], [0.01, 0.0725], [0.04, 0.0755], [0.07, 0.068], [0.1, 0.044], [0.118, 0.004]]); // to the side
const hill = (y, z, y0, z0, a, b) => exp(-(((y - y0) / a) ** 2) - ((z - z0) / b) ** 2), CX = -0.012, EYE = [0.0615, 0.004, 0.0305], BALL = 0.0132;
/** The bare skull and face at the turn a (0: ahead) and the height y; out: so much further out. */
function skin(a, y, out = 0) {
  const c = cos(a), s = sin(a), front = max(0, c), w = W(y) + out;
  let x = (c > 0 ? (F(y) + out) * c ** 0.86 : -(B(y) + out) * (-c) ** 0.92), z = w * Math.sign(s) * abs(s) ** (c > 0 ? 0.94 : 0.9);
  if (front > 0.05 && !out) {
    const q = abs(z), wide = 0.0062 + 0.0042 * soft(-y, 0.0, 0.03), ridge = 0.003 + 0.0195 * soft(0.016 - y, 0, 0.046), under = y < -0.033 ? exp(-(((y + 0.033) / 0.0062) ** 2)) : 1;
    x += ridge * under * soft(0.03 - y, 0, 0.016) * exp(-((abs(z) / wide) ** 2.3)); // the nose
    x += front * (0.0105 * hill(y, q, -0.0335, 0.0125, 0.0058, 0.0052) // its wings
      - 0.0125 * hill(y, q, 0.004, 0.0285, 0.0135, 0.0165) + 0.005 * hill(y, q, 0.0245, 0.027, 0.0075, 0.02) // the hollows of the eyes, the brows over them
      + 0.0048 * hill(y, q, -0.021, 0.046, 0.014, 0.017) - 0.0035 * hill(y, q, -0.058, 0.043, 0.017, 0.012) // cheekbones, and hollow below
      - 0.0018 * hill(y, q, -0.05, 0, 0.007, 0.0035) + 0.0052 * hill(y, q, -0.0615, 0, 0.0046, 0.019) + 0.0062 * hill(y, q, -0.0735, 0, 0.0052, 0.0155) - 0.0042 * hill(y, q, -0.0672, 0, 0.0018, 0.021) // lips
      + 0.0045 * hill(y, q, -0.103, 0, 0.0095, 0.014));
    // Lids lie over the ball of the eye, and between them it looks out.
    const dy = y - EYE[1], dz = q - EYE[2], e = (dy / (dy > 0 ? 0.004 : 0.0038)) ** 2 + (dz / 0.0138) ** 2, r2 = (BALL + 0.0018) ** 2 - dy * dy - dz * dz;
    if (r2 > 0) { const lid = EYE[0] - CX + sqrt(r2), on = 1 - soft(e, 2.4, 7); x = mix(x, max(x, lid), on); }
    x -= 0.0065 * (1 - soft(e, 0.8, 1.15));
  }
  return [CX + x, y, z];
}
const eyeAt = (y, z) => (( y - EYE[1]) / (y > EYE[1] ? 0.004 : 0.0038)) ** 2 + ((abs(z) - EYE[2]) / 0.0138) ** 2;
/** What lies on the skin: 2 lips, 3 the dark of the eye, 4 its white; 16 to 116: how much the cold reddens it; 128 to 228: how much hair there is, brows and lashes. */
const paint = (a, [, y, z]) => {
  if (abs(a) > 1.4) return 16;
  const q = abs(z), e = eyeAt(y, z), brow = soft(1.35 - hypot((y - (0.0212 - 6 * (q - 0.03) ** 2)) / 0.0034, (q - 0.0315) / 0.0165), 0, 0.6) * 0.8, lash = y > EYE[1] ? soft(1.55 - abs(e - 1.25), 0.9, 1.5) * 0.85 : 0;
  if (max(brow, lash) > 0.12) return 128 + Math.round(100 * max(brow, lash));
  if (((y + 0.0672) / 0.0092) ** 2 + (z / 0.0235) ** 2 < 1) return 2;
  return 16 + Math.round(100 * min(1, 0.85 * exp(-(((y + 0.031) / 0.012) ** 2) - (z / 0.013) ** 2) + 0.7 * exp(-(((y + 0.03) / 0.02) ** 2) - ((q - 0.045) / 0.019) ** 2)));
};
const RIM = a => mix(0.036, -0.022, (1 - cos(a)) / 2), CROWN = 0.142; // the edge of a hat: over the brows, over the ears, low in the neck

/** add({ p, h, d, from, d0, b, w, kind, shade, paint, head, piece }): one corner, gives its number back. index: gets the triangles. KIND: people.mjs. */
export function heads({ add, index, KIND }) {
  const HIDE = [-0.03, 0, MID];
  /** A sheet of nu by nv corners. at(u, v), both 0..1; o: kind, piece, shade(p, u, v), paint(p, u, v), round (closed in u), bone, far(p): its place on the coarse body, mid: what it goes round. */
  const sheet = (nu, nv, at, o) => {
    const first = [], made = [], N = o.round ? nu : nu - 1, p = (i, j) => at(o.us?.[i] ?? i / N, o.vs?.[j] ?? j / (nv - 1)), sub = (a, b) => a.map((v, k) => v - b[k]), cz = o.bone === 14 ? 0 : MID;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const u = o.us?.[i] ?? i / N, v = o.vs?.[j] ?? j / (nv - 1), e = 0.0025, q = at(u, v), U = sub(at(o.round ? u + e : min(1, u + e), v), at(o.round ? u - e : max(0, u - e), v)), Vv = sub(at(u, min(1, v + e)), at(u, max(0, v - e)));
      let d = [U[1] * Vv[2] - U[2] * Vv[1], U[2] * Vv[0] - U[0] * Vv[2], U[0] * Vv[1] - U[1] * Vv[0]], l = hypot(...d);
      const c = o.mid ? o.mid(q, u, v) : [CX, 0.02, 0], away = sub(q, c);
      if (l < 1e-12) (d = away), (l = hypot(...d) || 1);
      const out = (d[0] * away[0] + d[1] * away[1] + d[2] * away[2]) / l;
      d = d.map(v => v / l);
      const h = [q[0], q[1], q[2] + cz], far = o.far?.(q);
      made.push([d, out]);
      first.push(add({ p: o.bone === 14 ? [0, 0.3, 0] : HIDE, h, d, from: far ? [far[0] - q[0], far[1] - q[1], far[2] - q[2]] : [0, 0, 0], d0: d, b: [o.bone ?? 15, 0, 0, 0], w: [1, 0, 0, 0], kind: o.kind, shade: o.shade?.(q, u, v) ?? 1, paint: o.paint?.(q, u, v) ?? 16, head: 1, piece: o.piece }));
    }
    // Which side is out is asked once for all of it: between lips and under the nose a single corner may well look back at the middle.
    if (made.reduce((q, [, out]) => q + out, 0) < 0) for (const [d] of made) for (let k = 0; k < 3; k++) d[k] *= -1;
    for (let j = 1; j < nv; j++) for (let i = o.round ? 0 : 1; i < nu; i++) { const a = first[j * nu + i], b = first[j * nu + ((i + nu - 1) % nu)], c = first[(j - 1) * nu + ((i + nu - 1) % nu)], d = first[(j - 1) * nu + i]; index.push(a, b, c, a, c, d); }
  };
  /** Places between 0 and 1, close together where `much` is large. */
  const spread = (n, much) => { const S = 2000, sum = [0]; for (let i = 0; i < S; i++) sum.push(sum[i] + much((i + 0.5) / S)); const out = []; for (let k = 0, i = 0; k < n; k++) { const w = (k / (n - 1)) * sum[S]; while (i < S - 1 && sum[i + 1] < w) i++; out.push((i + (w - sum[i]) / (sum[i + 1] - sum[i])) / S); } (out[0] = 0), (out[n - 1] = 1); return out; };

  // the face and all of the head's skin; under a hat nobody looks
  const turn = u => (2 * u - 1) * PI, high = v => mix(0.09, -0.122, v);
  sheet(75, 60, (u, v) => skin(turn(u), high(v)), {
    kind: KIND.skin, piece: PIECE.head, us: spread(75, u => { const a = abs(turn(u)); return a < 0.62 ? 5 : a < 1.2 ? 2.2 : 0.55; }), vs: spread(60, v => { const y = high(v); return abs(y - 0.006) < 0.017 ? 2.2 : abs(y + 0.033) < 0.012 || abs(y + 0.067) < 0.013 ? 1.8 : y > 0.045 ? 0.35 : 0.8; }), far: p => mask(p),
    shade: ([, y, z], u) => { const q = abs(z), a = abs(turn(u)); if (a > 1.6) return 0.6; return max(0.12, 1 - 0.5 * hill(y, q, 0.0095, 0.021, 0.0065, 0.012) - 0.75 * hill(y, q, -0.0395, 0.0062, 0.0026, 0.0034) - 0.3 * hill(y, q, -0.043, 0, 0.005, 0.014) - 0.55 * hill(y, q, -0.0672, 0, 0.0016, 0.019) - 0.28 * hill(y, q, -0.083, 0, 0.0045, 0.016) - 0.22 * hill(y, q, -0.035, 0.024, 0.02, 0.004) - 0.5 * soft(-y, 0.104, 0.122) - 0.16 * soft(y, 0.022, 0.044)); },
    paint: (p, u) => paint(turn(u), p),
  });
  // eyes: a ball each, dark in the middle
  for (const s of [-1, 1]) sheet(15, 11, (u, v) => { const a = (2 * u - 1) * 1.15, b = (1 - 2 * v) * 0.75; return [EYE[0] + BALL * cos(a) * cos(b), EYE[1] + BALL * sin(b), s * EYE[2] + BALL * sin(a) * cos(b)]; }, {
    kind: KIND.skin, piece: PIECE.head, mid: () => [EYE[0], EYE[1], s * EYE[2]], far: p => mask([p[0], p[1], p[2]], 0.006), shade: ([, y]) => 1 - 0.55 * soft(y, EYE[1] + 0.0005, EYE[1] + 0.006), paint: ([, y, z]) => (hypot(y - EYE[1], z - s * (EYE[2] - 0.0006)) < 0.0053 ? 3 : 4),
  });
  // neck, down into the collar
  sheet(24, 5, (u, v) => { const a = turn(u); return [mix(-0.012, -0.03, v) + (0.056 + 0.012 * v) * cos(a), mix(-0.085, -0.2, v), (0.052 + 0.014 * v) * sin(a)]; }, { round: 1, kind: KIND.skin, piece: PIECE.head, mid: p => [-0.02, p[1], 0], shade: () => 0.5 });
  // ears, their lower half under the edge of a hat
  for (const s of [-1, 1]) sheet(9, 9, (u, v) => { const a = (2 * u - 1) * 1.5, r = 1.02 - abs(2 * v - 1) ** 2.6, out = 0.004 + 0.012 * r * (0.55 + 0.45 * sin(a * -0.9)) - 0.007 * hill(u, v, 0.45, 0.45, 0.2, 0.26); return [-0.02 - 0.0165 * sin(a) * sqrt(max(0, r)), 0.026 - 0.062 * v, s * (0.0695 + out)]; }, {
    kind: KIND.skin, piece: PIECE.head, mid: p => [-0.02, p[1], 0], far: p => mask(p), paint: () => 86, shade: (p, u, v) => 0.95 - 0.5 * hill(u, v, 0.45, 0.45, 0.16, 0.24) });

  // hair: low round ears and neck, whatever is on top; over all of the head for those without a hat; long, down on the back
  const lock = (a, y) => 0.0016 * sin(a * 31 + 40 * y) + 0.0022 * sin(a * 13 - 21 * y), streak = (p, u, v) => 0.74 + 0.26 * sin(turn(u) * 47 + 5 * sin(v * 9 + u * 30));
  sheet(46, 9, (u, v) => { const a = mix(1.32, 2 * PI - 1.32, u), side = min(1, min(u, 1 - u) * 6), y = mix(0.01, mix(-0.014, -0.078, side), v); return skin(a, y, 0.0045 * sqrt(max(0, 1 - v ** 3)) + lock(a, y) * 0.6 - 0.002 * v); }, { kind: KIND.hair, piece: PIECE.low, shade: streak, far: p => dome(p, 0) });
  sheet(64, 22, (u, v) => {
    const a = turn(u), back = soft(abs(a), 0.7, 1.35), edge = mix(0.071 + 0.006 * sin(a * 7), 0.045, soft(abs(a), 0.55, 0.8)) * (1 - back) + back * mix(0.022, -0.02, soft(abs(a), 1.5, 2)), t = v, y = mix(edge, 0.1355, 1 - (1 - t) ** 1.7), out = 0.004 + 0.0125 * soft(t, 0, 0.35), over = max(0, y - 0.117);
    const q = skin(a, min(y, 0.112), out), k = sqrt(max(0, 1 - (max(0, y - 0.06) / 0.0765) ** 2)), r = skin(a, min(y, 0.06), out);
    return y > 0.06 ? [CX + (r[0] - CX) * k + 0.006 * sin(a * 9 + 3) * k * t, y + lock(a, y), r[2] * k] : [q[0], y - over, q[2]];
  }, { round: 1, kind: KIND.hair, piece: PIECE.top, shade: streak, far: p => dome(p, 1) });
  sheet(40, 12, (u, v) => { const a = mix(1.5, 2 * PI - 1.5, u), y = mix(0.02, -0.2 - 0.016 * sin(u * 23), v), q = skin(a, max(y, -0.055), 0.013 + 0.006 * sin(a * 11 + y * 14)), k = soft(-y, 0.03, 0.2); return [q[0] - 0.052 * k - 0.004 * sin(a * 17), y, q[2] * (1 + 0.45 * k)]; }, { kind: KIND.hair, piece: PIECE.long, shade: (p, u, v) => streak(p, u, v) * mix(1, 0.75, v) });

  // a woollen hat with a rolled edge
  const wool = (a, t, out = 0) => { const y0 = RIM(a), y = mix(y0, CROWN + out, 1 - (1 - t) ** 1.55), k = (1 - ((y - y0) / (CROWN + out - y0)) ** 2.5) ** 0.44, slack = 0.0035 * t * (1 - t) * 4 * sin(a * 2 + 1) + 0.0022 * sin(a * 5 + 9 * t) * t; return [CX - 0.004 + (cos(a) > 0 ? 0.111 : 0.113) * k * cos(a) - 0.014 * t * t + slack, y, 0.0885 * k * sin(a) * (1 + 0.6 * slack)]; };
  sheet(44, 16, (u, v) => wool(turn(u), min(v, 0.99999)), { round: 1, kind: KIND.helmet, piece: PIECE.wool, far: p => dome(p, 1), shade: (p, u, v) => 0.8 + 0.2 * soft(v, 0.24, 0.34) });
  const roll = [[-0.004, 0.004], [0.001, -0.004], [0.0075, -0.0035], [0.011, 0.003], [0.0118, 0.016], [0.0116, 0.034], [0.0085, 0.0435], [0.003, 0.0445], [-0.002, 0.04]];
  sheet(52, roll.length, (u, v) => { const a = turn(u), k = v * (roll.length - 1), i = min(roll.length - 2, Math.floor(k)), [o, up] = [0, 1].map(q => mix(roll[i][q], roll[i + 1][q], k - i)), y = RIM(a) + up * (1 + 0.06 * sin(a * 3)), r = 1 - 0.1 * max(0, up / 0.045) ** 2; return [CX - 0.004 + ((cos(a) > 0 ? 0.111 : 0.113) * r + o) * cos(a), y, (0.0885 * r + o) * sin(a)]; }, {
    round: 1, kind: KIND.helmet, piece: PIECE.wool, mid: p => [CX + 0.86 * (p[0] - CX), p[1], 0.86 * p[2]], far: p => dome(p, 1), shade: (p, u, v) => (v > 0.85 || v < 0.1 ? 0.62 : 1) });
  sheet(16, 9, (u, v) => { const a = turn(u), b = PI * v, r = 0.033 + 0.0035 * sin(a * 5 + b * 4) + 0.002 * sin(a * 9 - 7 * b); return [CX - 0.02 + r * sin(b) * cos(a), 0.166 + r * cos(b), r * sin(b) * sin(a)]; }, { round: 1, kind: KIND.helmet, piece: PIECE.bobble, mid: () => [CX - 0.02, 0.166, 0], shade: (p, u, v) => 0.75 + 0.25 * sin(u * 60 + v * 31) });
  // goggles pushed up on it
  sheet(40, 5, (u, v) => { const a = turn(u), o = 0.0145 + 0.002 * sin(PI * v); return [CX - 0.004 + (0.111 + o) * cos(a), RIM(a) + mix(0.012, 0.043, v) + 0.014 * max(0, cos(a)), (0.0885 + o) * sin(a)]; }, { round: 1, kind: KIND.gloves, piece: PIECE.goggles, mid: p => [CX, p[1], 0] });
  sheet(23, 9, (u, v) => { const a = (2 * u - 1) * 0.92, up = 2 * v - 1, edge = (1 - abs(2 * u - 1) ** 5) * (1 - abs(up) ** 5), nose = 0.012 * exp(-((a / 0.16) ** 2)) * max(0, -up), o = 0.004 + 0.026 * edge ** 0.4; return [CX - 0.008 + (0.112 + o) * cos(a) - 0.016 * v, 0.043 + nose + 0.074 * v - 0.006 * a * a, (0.094 + o) * sin(a)]; }, {
    kind: KIND.glass, piece: PIECE.goggles, mid: p => [CX, p[1], 0], shade: (p, u, v) => (abs(2 * u - 1) > 0.88 || abs(2 * v - 1) > 0.76 ? 0.25 : 1) });

  // the hood, put up: from its edge round the face back over the crown, and down into the collar
  // One closed bag: the further from the face, the more of the way round it goes, or a hole stays open at the back of the neck.
  sheet(39, 17, (u, v) => {
    const way = max(0, (v - 0.12) / 0.88), t = way < 0.3 ? way / 0.75 : 0.4 + 0.6 * sin(((way - 0.3) / 0.7) * PI * 0.5), lip = v < 0.12 ? 1 - v / 0.12 : 0, b = (2 * u - 1) * mix(2.62, PI, soft(t, 0.05, 0.4)), low = soft(abs(b), 1.5, 2.6), s = sqrt(max(0, 1 - max(0, (t - 0.4) / 0.6) ** 2.9)), wide = mix(0.099, 0.112, soft(t, 0, 0.35)) * mix(1, 0.9, low), tall = mix(0.138, 0.166, soft(t, 0, 0.45)), down = mix(0.16, 0.215, soft(t, 0, 0.5));
    const y0 = 0.005 - 0.02 * soft(t, 0.5, 1), fold = (0.004 * sin(b * 3 + 5 * t) * t + 0.0025 * sin(b * 7 - 9 * t) * t) * s * (1 - low);
    return [mix(0.074 + 0.02 * cos(b) - 0.035 * low, -0.158, t) - 0.006 * lip, y0 + (cos(b) > 0 ? tall : down) * cos(b) * s * (1 - 0.1 * lip) + fold, (wide - 0.012 * lip + fold) * Math.sign(b) * abs(sin(b)) ** 0.8 * s];
  }, { kind: KIND.hood, piece: PIECE.hood, mid: () => [-0.03, 0, 0], far: p => dome(p, 1), shade: (p, u, v) => (v < 0.06 ? 0.45 : 1 - 0.3 * soft(abs(2 * u - 1), 0.75, 1)) });
  // what one sees inside it is dark
  sheet(25, 3, (u, v) => { const b = (2 * u - 1) * 2.55; return [mix(0.062 + 0.02 * cos(b) - 0.035 * soft(abs(b), 1.5, 2.6), 0.0, v), 0.005 + (cos(b) > 0 ? 0.124 : 0.145) * cos(b), 0.088 * Math.sign(b) * abs(sin(b)) ** 0.8]; }, { kind: KIND.hood, piece: PIECE.inside, mid: (p, u, v) => p.map((q, k) => q * (k ? 2 : 1)), shade: (p, u, v) => mix(0.3, 0.1, v) });

  // a scarf, twice round the neck over the collar, one end hanging down before the chest
  const coil = (lift, wide, lean, seed) => sheet(44, 11, (u, v) => {
    const a = turn(u), b = 2 * PI * v, fat = 0.021 + 0.004 * sin(a * 2 + seed) + 0.0022 * sin(b * 4 + a * 3 + seed), r = 1 + 0.03 * sin(a * 3 + seed), x = wide * r * cos(a), z = wide * 0.93 * r * sin(a);
    return [0.014 + x + fat * 0.85 * cos(b) * cos(a), lift - lean * cos(a) + fat * 1.25 * sin(b), z + fat * 0.85 * cos(b) * sin(a)];
  }, { round: 1, kind: KIND.scarf, piece: PIECE.scarf, bone: 14, mid: (p, u) => { const a = turn(u); return [0.014 + wide * cos(a), lift - lean * cos(a), wide * 0.93 * sin(a)]; }, shade: (p, u, v) => 0.72 + 0.28 * cos(4 * 2 * PI * v + turn(u) * 3 + seed) });
  coil(0.507, 0.104, 0.017, 0), coil(0.532, 0.094, 0.012, 2.2);
  sheet(9, 13, (u, v) => { const w = 0.042 - 0.006 * sin(v * 4), s = 2 * u - 1; return [0.128 + 0.012 * v + 0.014 * (1 - s * s) + 0.022 * sin(PI * min(1, v * 1.4)) + 0.003 * sin(s * 6 + v * 7), 0.505 - 0.25 * v, 0.036 + 0.012 * v + w * s]; }, { kind: KIND.scarf, piece: PIECE.scarf, bone: 14, mid: p => [p[0] - 0.1, p[1], p[2]], shade: (p, u, v) => 0.8 + 0.2 * sin(u * 14) });
}
/** The coarse body's hat: from the helmet's corner to where wool lies. */
export function dome([x, y, z], hat) {
  const q = [x + 0.012, y - 0.02, z], l = hypot(...q) || 1, e = q.map(v => v / l), k = 1 / hypot(e[0] / 0.118, e[1] / (e[1] > 0 ? 0.124 : 0.085), e[2] / 0.094);
  return [-0.012 + e[0] * k, 0.02 + e[1] * k, e[2] * k];
}
/** Its face: one round shape. */
export function mask([x, y, z], out = 0) {
  const q = [x + 0.012, y, z], k = 1 / hypot(q[0] / (0.1 + out), y / 0.135, z / (0.076 + out));
  return [-0.012 + q[0] * k, y * k, z * k];
}
