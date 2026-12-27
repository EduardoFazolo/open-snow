import { lightNew } from '../snowlight/on.js';
// The snow beside the runs, where hardly anybody rides: broad pillows with soft creases, small dents, and lines where clumps came loose and rolled down.
// All of it is slope of the surface, never colour, so sun brings it out and mist hides it. Goes into surfaceFn (src/terrain-view.js), which is painted once
// per spot (src/snow-paint.js), and every size fades by itself where a pixel gets too wide for it, so there is no line where detail stops.
export const slopes = /* wgsl */ `
// x, z: extra slope of the snow. y: how hollow it is, 1 = open.
fn slopes(w: vec3<f32>, g: vec2<f32>, px: f32, open: f32, dpx: vec2<f32>, dpy: vec2<f32>, nt: texture_3d<f32>, ns: sampler, crumbT: texture_2d<f32>, ss: sampler, isle: f32) -> vec3<f32> {
  let p = w.xz; var s = vec2<f32>(0.0); var hollow = 1.0; let tilt = length(g);
  let where1 = nz(nt, ns, w / 61.0 + 4.0).x; let where2 = nz(nt, ns, w / 29.0 + 11.0).x;
  // Pillows: round on top, soft in the crease. Whole stretches stay smooth. Far away only the gathered ones remain, or a far slope looks mottled.
  s += drifts(w, px, isle, tilt, g, nt, ns);
  let pillow = mix(mix(0.35, 0.05, smoothstep(0.3, 1.2, px)), 1.0, smoothstep(0.38, 0.56, where1)); var size = 8.5;
  for (var i = 0; i < 4; i++) { let see = 1.0 - smoothstep(0.12, 0.40, px / size); if (see <= 0.0) { break; } // 8.5, 3.5, 1.4 and 0.6 m
    let t = nz(nt, ns, w / size + f32(i) * 5.0 + 1.0); let u = t.x * 2.0 - 1.0; s += t.yw * (u / sqrt(u * u + 0.03)) * see * select(pillow, 0.25 + 0.75 * smoothstep(0.42, 0.60, where2), i > 1) * (0.34 - 0.08 * f32(i)) * select(1.0, 1.0 - 0.8 * smoothstep(0.50, 0.75, tilt), i > 1); size *= 0.41; }
  // Slopes that face south, or half way to it, stand square to the sun, where the same form changes the light less than half as much as on the flat. So their soft forms are deeper; lines
  // are not, they would look combed. It goes by the way the slope faces (g.y < 0: down to the south; the low winter sun reaches east and west faces too), never by the sun itself, because
  // this is painted once.
  s *= 1.0 + 0.9 * smoothstep(0.12, 0.45, 0.65 * abs(g.x) - g.y) * (1.0 - smoothstep(0.50, 0.75, tilt)); // not on the steepest: seen along the face, depth there turns into stripes
  s += oldTracks(w, px, isle, tilt, nt, ns);
  if (isle > 0.3 && tilt < 0.6) { let step = trodden(w, px, smoothstep(0.45, 0.85, isle) * (1.0 - smoothstep(0.35, 0.6, tilt)), nt, ns); s += step.xz; hollow = min(hollow, step.y); }
  // The skin of untouched snow is matt, never satin: a faint uneven crust, a little stronger in some stretches than in others.
  if (px < 0.25) { let crust = scan(crumbT, ss, p / 2.7, dpx / 2.7, dpy / 2.7); let skin = nz(nt, ns, w / 0.52 + 7.0); let here = 0.45 + 0.9 * smoothstep(0.40, 0.62, where2);
    s += (crust.xy * ${lightNew ? '0.005' : '0.011'} + skin.yw * ${lightNew ? '0.036' : '0.030'}) * here * (1.0 - smoothstep(0.08, 0.25, px)); }
  // No single dents and no trodden trail here: round ones look stamped, joined ones look like a crack in ice (blind rounds 88 and 89).
  // Somebody walked here (round pylons only: a lone step on an open slope is just an odd hole): a few winding lines of sunken steps, one foot beside the other, filled in again by the wind until only soft holes are left.
  if (px < 0.14 && tilt < 0.7) { let al = vec2<f32>(0.829, 0.559); let v = dot(p, al); let u = dot(p, vec2<f32>(-al.y, al.x)); let row = floor(u / 23.0); let part = floor(v / 57.0); let r1 = hash(vec2<f32>(row, part) + 7.0);
    if (r1 < 0.60 * isle) { let r2 = hash(vec2<f32>(row, part) + 31.0); let k = floor(v / 0.66); let foot = select(-1.0, 1.0, fract(k * 0.5) > 0.25); let r3 = hash(vec2<f32>(k, row)); let r4 = fract(r3 * 13.0); let y = (k + 0.5) * 0.66;
      let way = (r2 - 0.5) * 9.0 + 1.7 * sin(y / 6.1 + r1 * 40.0) + 0.3 * sin(y / 2.3 + r2 * 20.0); let ends = smoothstep(0.0, 1.0, v - part * 57.0) * smoothstep(0.0, 1.0, (part + 0.35 + 0.6 * r2) * 57.0 - v) * step(0.14, r4) * (0.30 + 0.90 * fract(r3 * 47.0)) * smoothstep(0.36, 0.52, nz(nt, ns, w / 4.1 + 13.0).x);
      let d = vec2<f32>(u - (row + 0.5) * 23.0 - way - foot * 0.17 - (r3 - 0.5) * 0.10, v - y - (r4 - 0.5) * 0.12) / (vec2<f32>(0.115, 0.165) * (0.85 + 0.45 * fract(r3 * 29.0))) + nz(nt, ns, w / 0.36).yw * 0.34; let q = dot(d, d);
      let hole = exp(-q * q * 0.8) * ends * (1.0 - smoothstep(0.05, 0.14, px)); s += (vec2<f32>(-al.y, al.x) * d.x + al * d.y) * q * hole * 1.05; hollow = min(hollow, 1.0 - 0.10 * hole); } }
  // Lines down the slope. The way down is rounded to one of sixteen fixed directions and two neighbours blend: turning coordinates kilometres from the
  // origin by a value that varies would tear the snow into blocks.
  let steep = smoothstep(0.24, 0.50, tilt) * (1.0 - smoothstep(1.4, 1.9, tilt));
  if (steep > 0.0 && px < 1.2) { let turn = atan2(-g.y, -g.x) * 2.546479; let k0 = floor(turn); let f = smoothstep(0.30, 0.70, turn - k0); var loose = 0.0;
    let some = smoothstep(0.46, 0.60, where2 * 0.6 + where1 * 0.4);
    for (var j = 0; j < 2; j++) { let part = select(1.0 - f, f, j == 1); if (part <= 0.0) { continue; }
      let k = k0 + f32(j); let al = vec2<f32>(cos(k * 0.3926991), sin(k * 0.3926991)); let ac = vec2<f32>(-al.y, al.x); let u = dot(p, ac); let v = dot(p, al); let id = (k - 16.0 * floor(k / 16.0)) * 1.37;
      let drift = (nz(nt, ns, vec3<f32>(v / 6.0, u / 14.0, id)).x - 0.5) * 1.3;
      let a = nz(nt, ns, vec3<f32>((u + drift) / 1.25, v / 3.2, id + 3.0)); let b = nz(nt, ns, vec3<f32>((u + drift * 0.7) / 0.34, v / 1.9, id + 9.0));
      let wide = smoothstep(0.55, 0.72, a.x) * some; let thin = smoothstep(0.62, 0.74, b.x) * some;
      s += ac * steep * part * (a.y * wide * 0.05 * (1.0 - smoothstep(0.25, 0.9, px)) - b.y * thin * 0.04 * (1.0 - smoothstep(0.06, 0.22, px)));
      loose += part * (wide + 0.35 * thin); }
    loose *= steep; if (loose > 0.01) { let big = scan(crumbT, ss, p / 3.1, dpx / 3.1, dpy / 3.1); let small = scan(crumbT, ss, p / 1.13 + 0.37, dpx / 1.13, dpy / 1.13);
      s += (big.xy * 0.030 + small.xy * 0.006) * loose; hollow *= mix(1.0, clamp(big.z, 0.75, 1.05), loose * 0.15); } }
  return vec3<f32>(s.x * open, mix(1.0, hollow, open), s.y * open);
}
// Where people stood and climbed round a pylon: chains of deep steps in soft snow, half filled again by the wind. Wide dents with a flat floor that run into one
// another, each of another size, never a row of equal round ones. A chain stays inside its own square of ground, so nothing has to look at the squares around it.
fn trodden(w: vec3<f32>, px: f32, isle: f32, nt: texture_3d<f32>, ns: sampler) -> vec3<f32> {
  let see = 1.0 - smoothstep(0.06, 0.20, px); let C = 5.5; let c = floor(w.xz / C); let r1 = hash(c + 3.0); if (see * isle <= 0.0 || r1 > 0.74) { return vec3<f32>(0.0, 1.0, 0.0); }
  let r2 = hash(c + 19.0); let r3 = hash(c + 47.0); let way = 0.9 + 1.3 * r2 + select(0.0, 1.9, r3 > 0.6); let al = vec2<f32>(cos(way), sin(way)); let ac = vec2<f32>(-al.y, al.x);
  let o = w.xz - (c + 0.5 + (vec2<f32>(r3, fract(r2 * 17.0)) - 0.5) * 0.12) * C; if (abs(dot(o, ac)) > 1.5) { return vec3<f32>(0.0, 1.0, 0.0); }
  let bend = nz(nt, ns, w / 0.95 + 33.0).yw * 0.16 + nz(nt, ns, w / 0.31 + 5.0).yw * 0.035; let q0 = o + bend; let n = 4 + i32(5.0 * fract(r1 * 91.0)); var most = 0.0; var s = vec2<f32>(0.0);
  for (var i = 0; i < n; i++) { let f = f32(i); let a = hash(c + 71.0 + f * 7.0); let b = fract(a * 57.0); let e = fract(a * 311.0); if (e > 0.86) { continue; }
    let side = select(-1.0, 1.0, (i & 1) == 1) * 0.17; let along = (f - 0.5 * f32(n - 1)) * 0.52 + (b - 0.5) * 0.22; let at = al * along + ac * (side + 0.45 * sin(along * 0.9 + r1 * 30.0) + (e - 0.5) * 0.2);
    let rad = mix(0.17, 0.34, a * a) * select(1.0, 1.45, i == 0); let d = q0 - at; let x = vec2<f32>(dot(d, al) / (rad * 1.25), dot(d, ac) / rad); let q = dot(x, x); if (q > 5.0) { continue; }
    let deep = rad * (0.17 + 0.20 * b); let hole = deep * exp(-0.5 * q * sqrt(q)); if (hole > most) { most = hole; s = (al * x.x / (rad * 1.25) + ac * x.y / rad) * 1.5 * sqrt(q) * hole; } }
  return vec3<f32>(s.x * see * isle, 1.0 - 0.5 * most * see * isle, s.y * see * isle);
}
// Old ski tracks with new snow and wind over them: pairs of long, gently bent grooves with soft shoulders, a few in one place, clean snow between them,
// and each one fades out where it has filled up. Two families cross at a shallow angle. Directions are fixed, for the same reason as above.
fn oldTracks(w: vec3<f32>, px: f32, isle: f32, tilt: f32, nt: texture_3d<f32>, ns: sampler) -> vec2<f32> {
  let own = (nz(nt, ns, w / 9.0 + 45.0).xx - 0.5) * 2.2; let see = (1.0 - smoothstep(0.05, 0.17, px)) * (1.0 - smoothstep(mix(0.34, 0.75, isle), mix(0.55, 1.0, isle), tilt)); if (see <= 0.0) { return vec2<f32>(0.0); }
  let much = max(isle, 0.80 * smoothstep(0.43, 0.56, nz(nt, ns, w / 97.0 + 21.0).x)) * see; if (much <= 0.0) { return vec2<f32>(0.0); }
  let veer = smoothstep(0.46, 0.54, nz(nt, ns, w / 131.0 + 17.0).x); var s = vec2<f32>(0.0);
  let ripe = mix(1.0, 0.45 + 1.1 * smoothstep(0.34, 0.62, nz(nt, ns, w / 2.3 + 29.0).x), isle);
  // Round a pylon most of them sweep across the slope at slightly different angles, as in the reference film: two more families there, and few that run the other way.
  for (var j = 0; j < select(4, 6, isle > 0.02); j++) { var part = isle; if (j < 4) { part = mix(select(veer, 1.0 - veer, j > 1), select(1.0, 0.10, j > 1), isle); } if (part <= 0.0) { continue; }
    let al = array<vec2<f32>, 6>(vec2<f32>(-0.888, 0.459), vec2<f32>(-0.968, 0.247), vec2<f32>(0.350, 0.937), vec2<f32>(0.609, 0.793), vec2<f32>(-0.788, 0.616), vec2<f32>(-0.998, 0.063))[j]; let ac = vec2<f32>(-al.y, al.x); let fj = f32(j); let L = select(1.75, 2.9, (j & 1) == 1);
    let v = dot(w.xz, al); let a1 = v / 19.0 + fj; let a2 = v / 7.3 + fj * 2.0; let u = dot(w.xz, ac) - 1.7 * sin(a1) - 0.35 * sin(a2) - own.x * isle; let row = floor(u / L); let id = vec2<f32>(row, fj * 11.0);
    let r1 = hash(id + 5.0); let there = smoothstep(0.0, 0.16, mix(0.35, 0.95, isle) - r1); /* fades: a bare threshold cuts a track straight off where the island ends */ if (there <= 0.0) { continue; } let r2 = hash(id + 23.0); let r3 = hash(id + 61.0); let a3 = v / 5.1 + r2 * 40.0;
    let d = u - (row + 0.5) * L - (r3 - 0.5) * 0.22 * L - 0.10 * sin(a3); let bend = 0.0895 * cos(a1) + 0.0479 * cos(a2) + 0.0196 * cos(a3);
    let left = smoothstep(0.38 - 0.10 * isle, 0.54 - 0.08 * isle, nz(nt, ns, vec3<f32>(v / 11.0, row * 3.7, fj * 5.0 + 1.0)).x); let gap = 0.10 + 0.26 * r2; let wide = (0.085 + 0.075 * r3) * (1.0 - 0.10 * isle); var h = 0.0;
    for (var i = 0; i < 2; i++) { let q = (d + select(-gap, gap, i == 1)) / wide; let one = select(1.0, 0.45 + 0.5 * r1, i == 1); h += one * q * (exp(-q * q) - 0.10 * exp(-q * q / 5.0)); }
    let here = there * left * part * much; // the later track runs over the earlier one: added up, two that cross make a black star
    s = s * (1.0 - 0.85 * min(here, 1.0) * exp(-pow(d * d / ((gap + 1.6 * wide) * (gap + 1.6 * wide)), 2.0))) + (ac - al * bend) * h * mix(0.52 + 0.36 * r1, 0.42 + 0.60 * fract(r2 * 31.0), isle) * here * ripe * smoothstep(0.0, 0.3, 0.5 * L - abs(u - (row + 0.5) * L)); }
  return s;
}
// Drifts the wind has laid, each one a form of its own: 2 to 7 m long, a little bent, as soft across as a pillow and running out at both ends. They lie in
// groups and lean into each other; between the groups the snow is smooth. Noise pulled long never looks like this, it looks combed. A narrow or one-sided
// back reads as a crease or a sickle (a blind judge saw both), so the flanks are wide. Each is measured from its own middle, so nothing tears.
// They lie across the midday sun (heading 250 degrees), as in the reference film: along the light they would show neither a bright nor a shaded side.
fn drifts(w: vec3<f32>, px: f32, isle: f32, tilt: f32, g: vec2<f32>, nt: texture_3d<f32>, ns: sampler) -> vec2<f32> {
  if (px > 0.5) { return vec2<f32>(0.0); }
  let much = max(0.42 + 0.58 * smoothstep(0.44, 0.60, nz(nt, ns, w / 33.0 + 15.0).x), 0.62 * isle); /* never quite none: an empty slope looks like plaster */ if (much <= 0.0) { return vec2<f32>(0.0); } var s = vec2<f32>(0.0);
  for (var i = 0; i < 2; i++) { let L = select(4.2, 1.9, i == 1); let see = (1.0 - smoothstep(0.03, 0.12, px / L)) * mix(1.0 - select(smoothstep(0.65, 1.0, tilt), smoothstep(0.40, 0.65, tilt), i == 1), 1.0, isle); if (see <= 0.0) { continue; } let c0 = floor(w.xz / L);
    for (var k = 0; k < 9; k++) { let c = c0 + vec2<f32>(f32(k % 3) - 1.0, f32(k / 3) - 1.0); let r1 = hash(c + 13.0 + f32(i) * 71.0); let there = smoothstep(0.0, 0.10, select(0.75, 0.50, i == 1) + 0.22 * isle - r1); if (there <= 0.0) { continue; }
      let r2 = hash(c + 57.0); let r3 = hash(c + 91.0); let r4 = fract(r1 * 37.0); let r5 = fract(r2 * 53.0); let at = (c + 0.2 + 0.6 * vec2<f32>(r2, r3)) * L;
      let turn = 2.75 + 0.45 * sin(at.x / 170.0) * cos(at.y / 230.0) + (r4 - 0.5) * 0.9; let al = vec2<f32>(cos(turn), sin(turn)); let ac = vec2<f32>(-al.y, al.x); let half = L * (0.55 + 0.50 * r5);
      let d = w.xz - at; let v = dot(d, al); let e = 1.0 - v * v / (half * half); if (e <= 0.0) { continue; } let bow = (r3 - 0.5) * 0.45 / half; let u = dot(d, ac) - bow * v * v;
      ${lightNew ? 'let down = abs(dot(al, g)) / max(tilt, 0.01); let hang = 1.0 - 0.9 * smoothstep(0.28, 0.46, tilt) * smoothstep(0.35, 0.80, down); /* on a bank none lies straight up and down: seen along the slope those run together into long stripes */' : ''}
      let wide = L * (0.15 + 0.09 * r2) * select(0.85, 1.25, u > 0.0); let q = u / wide; if (abs(q) > 2.4) { continue; } let f = exp(-q * q) * e * e * L * (0.030 + 0.045 * r4) * see * there${lightNew ? ' * hang' : ''};
      let hu = -2.0 * q / wide * f; s += ac * hu + al * (-4.0 * v / (half * half * max(e, 0.05)) * f - 2.0 * bow * v * hu); } }
  return s * much;
}
// A ridden run is never flat: soft hollows and swells of one to six metres, where many people turned and the machine left a little more or less.
fn swells(w: vec3<f32>, px: f32, nt: texture_3d<f32>, ns: sampler) -> vec2<f32> {
  if (px > 0.9) { return vec2<f32>(0.0); }
  // Contrast rises with size: the widest ones are the strongest.
  let a = nz(nt, ns, w / 6.5 + 27.0); let b = nz(nt, ns, w / 2.5 + 39.0); let c = nz(nt, ns, w / 1.1 + 51.0); let here = 0.45 + 0.55 * smoothstep(0.40, 0.58, nz(nt, ns, w / 19.0 + 8.0).x);
  return (a.yw * 0.230 + b.yw * 0.150 * (1.0 - smoothstep(0.35, 0.9, px)) + c.yw * 0.045 * (1.0 - smoothstep(0.12, 0.40, px))) * here * (1.0 - smoothstep(0.6, 0.9, px));
}`;
