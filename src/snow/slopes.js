// The snow beside the runs, where hardly anybody rides: broad pillows with soft creases, small dents, and lines where clumps came loose and rolled down.
// All of it is slope of the surface, never colour, so sun brings it out and mist hides it. Goes into surfaceFn (src/terrain-view.js), which is painted once
// per spot (src/snow-paint.js), and every size fades by itself where a pixel gets too wide for it, so there is no line where detail stops.
export const slopes = /* wgsl */ `
// x, z: extra slope of the snow. y: how hollow it is, 1 = open.
fn slopes(w: vec3<f32>, g: vec2<f32>, px: f32, open: f32, dpx: vec2<f32>, dpy: vec2<f32>, nt: texture_3d<f32>, ns: sampler, crumbT: texture_2d<f32>, ss: sampler, isle: f32) -> vec3<f32> {
  let p = w.xz; var s = vec2<f32>(0.0); var hollow = 1.0; let tilt = length(g);
  let where1 = nz(nt, ns, w / 61.0 + 4.0).x; let where2 = nz(nt, ns, w / 29.0 + 11.0).x;
  // Pillows: round on top, soft in the crease. Whole stretches stay smooth.
  let blown = drifts(w, px, isle, nt, ns); s += blown + oldTracks(w, px, isle, tilt, nt, ns);
  let pillow = smoothstep(0.40, 0.62, where1); var size = 8.5;
  for (var i = 0; i < 2; i++) { let see = 1.0 - smoothstep(0.12, 0.40, px / size); if (see <= 0.0 || pillow <= 0.0) { break; }
    let t = nz(nt, ns, w / size + f32(i) * 5.0 + 1.0); let u = t.x * 2.0 - 1.0; s += t.yw * (u / sqrt(u * u + 0.03)) * see * pillow * (0.24 - 0.06 * f32(i)); size *= 0.41; }
  // The skin of untouched snow is matt, never satin: a faint uneven crust, a little stronger in some stretches than in others.
  if (px < 0.25) { let crust = scan(crumbT, ss, p / 2.7, dpx / 2.7, dpy / 2.7); let skin = nz(nt, ns, w / 0.52 + 7.0); let here = 0.45 + 0.9 * smoothstep(0.40, 0.62, where2);
    s += (crust.xy * 0.011 + skin.yw * 0.030) * here * (1.0 - smoothstep(0.08, 0.25, px)); }
  // Dents: where something fell, or a lump melted in.
  if (px < 0.35) { let c = floor(p / 2.3); let r1 = hash(c + 3.0); let many = 0.02 + max(0.40, 0.55 * isle) * smoothstep(0.54 - 0.06 * isle, 0.70 - 0.08 * isle, where2);
    if (r1 < many) { let r2 = hash(c + 41.0); let r3 = hash(c + 87.0); let r = 0.16 + 0.30 * r2 * r2; let bend = nz(nt, ns, w / 0.75).yw * 0.42; // never round, or it looks like a crater
      let d = (p - (c + 0.35 + 0.30 * vec2<f32>(r3, fract(r3 * 17.0))) * 2.3) / r + bend; s += d * exp(-dot(d, d)) * (0.28 + 0.30 * r3) * (1.0 + 0.7 * isle) * (1.0 - smoothstep(0.10, 0.35, px)); } }
  // Where lift people work or somebody sank in, holes knee deep lie close together in one spot, blue inside.
  if (isle > 0.05 && px < 0.2) { let spot = smoothstep(0.55, 0.62, nz(nt, ns, w / 5.2 + 31.0).x) * isle; if (spot > 0.0) { let c0 = floor(p / 0.74); let bend = nz(nt, ns, w / 0.42 + 3.0).yw * 0.30;
    for (var k = 0; k < 4; k++) { let c = c0 + vec2<f32>(f32(k & 1), f32(k >> 1)) - step(fract(p / 0.74), vec2<f32>(0.5)); let r1 = hash(c + 19.0); if (r1 > 0.66) { continue; } let r2 = hash(c + 67.0); let r3 = fract(r1 * 41.0);
      let d = (p - (c + 0.3 + 0.4 * vec2<f32>(r2, r3)) * 0.74) / (vec2<f32>(0.17, 0.23) * (0.8 + 0.5 * r3)) + bend; let q = dot(d, d); let hole = exp(-q * q * 0.7) * spot * (0.45 + 0.75 * r2) * (1.0 - smoothstep(0.07, 0.2, px));
      s += d * q * hole * 1.25; hollow = min(hollow, 1.0 - 0.16 * hole); } } }
  // Somebody walked here: a few winding lines of sunken steps, one foot beside the other, filled in again by the wind until only soft holes are left.
  if (px < 0.14 && tilt < 0.7) { let al = vec2<f32>(0.829, 0.559); let v = dot(p, al); let u = dot(p, vec2<f32>(-al.y, al.x)); let row = floor(u / 23.0); let part = floor(v / 57.0); let r1 = hash(vec2<f32>(row, part) + 7.0);
    if (r1 < 0.16 + 0.44 * isle) { let r2 = hash(vec2<f32>(row, part) + 31.0); let k = floor(v / 0.66); let foot = select(-1.0, 1.0, fract(k * 0.5) > 0.25); let r3 = hash(vec2<f32>(k, row)); let r4 = fract(r3 * 13.0); let y = (k + 0.5) * 0.66;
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
      s += ac * steep * part * (a.y * wide * 0.10 * (1.0 - smoothstep(0.25, 0.9, px)) - b.y * thin * 0.04 * (1.0 - smoothstep(0.06, 0.22, px)));
      loose += part * (wide + 0.35 * thin); }
    loose *= steep; if (loose > 0.01) { let big = scan(crumbT, ss, p / 3.1, dpx / 3.1, dpy / 3.1); let small = scan(crumbT, ss, p / 1.13 + 0.37, dpx / 1.13, dpy / 1.13);
      s += (big.xy * 0.030 + small.xy * 0.006) * loose; hollow *= mix(1.0, clamp(big.z, 0.75, 1.05), loose * 0.15); } }
  return vec3<f32>(s.x * open, mix(1.0, hollow, open), s.y * open);
}
// Old ski tracks with new snow and wind over them: pairs of long, gently bent grooves with soft shoulders, a few in one place, clean snow between them,
// and each one fades out where it has filled up. Two families cross at a shallow angle. Directions are fixed, for the same reason as above.
fn oldTracks(w: vec3<f32>, px: f32, isle: f32, tilt: f32, nt: texture_3d<f32>, ns: sampler) -> vec2<f32> {
  let see = (1.0 - smoothstep(0.05, 0.17, px)) * (1.0 - smoothstep(mix(0.34, 0.75, isle), mix(0.55, 1.0, isle), tilt)); if (see <= 0.0) { return vec2<f32>(0.0); }
  let much = max(isle, 0.55 * smoothstep(0.52, 0.61, nz(nt, ns, w / 97.0 + 21.0).x)) * see; if (much <= 0.0) { return vec2<f32>(0.0); }
  let veer = smoothstep(0.46, 0.54, nz(nt, ns, w / 131.0 + 17.0).x); var s = vec2<f32>(0.0);
  for (var j = 0; j < 4; j++) { let part = select(veer, 1.0 - veer, j > 1); if (part <= 0.0) { continue; }
    let al = array<vec2<f32>, 4>(vec2<f32>(-0.888, 0.459), vec2<f32>(-0.968, 0.247), vec2<f32>(0.350, 0.937), vec2<f32>(0.609, 0.793))[j]; let ac = vec2<f32>(-al.y, al.x); let fj = f32(j); let L = select(2.1, 3.4, (j & 1) == 1);
    let v = dot(w.xz, al); let a1 = v / 19.0 + fj; let a2 = v / 7.3 + fj * 2.0; let u = dot(w.xz, ac) - 1.7 * sin(a1) - 0.35 * sin(a2); let row = floor(u / L); let id = vec2<f32>(row, fj * 11.0);
    let r1 = hash(id + 5.0); if (r1 > 0.78) { continue; } let r2 = hash(id + 23.0); let r3 = hash(id + 61.0); let a3 = v / 5.1 + r2 * 40.0;
    let d = u - (row + 0.5) * L - (r3 - 0.5) * 0.22 * L - 0.10 * sin(a3); let bend = 0.0895 * cos(a1) + 0.0479 * cos(a2) + 0.0196 * cos(a3);
    let left = smoothstep(0.38, 0.54, nz(nt, ns, vec3<f32>(v / 11.0, row * 3.7, fj * 5.0 + 1.0)).x); let gap = 0.10 + 0.26 * r2; let wide = 0.085 + 0.075 * r3; var h = 0.0;
    for (var i = 0; i < 2; i++) { let q = (d + select(-gap, gap, i == 1)) / wide; let one = select(1.0, 0.45 + 0.5 * r1, i == 1); h += one * q * (exp(-q * q) - 0.10 * exp(-q * q / 5.0)); }
    s += (ac - al * bend) * h * (0.52 + 0.36 * r1) * left * part * much * smoothstep(0.0, 0.3, 0.5 * L - abs(u - (row + 0.5) * L)); }
  return s;
}
// Drifts the wind has laid, each one a form of its own: 1 to 6 m long, bent, gentle towards the wind and steep behind it, highest in the middle and
// running out at both ends. They lie in groups, and where two meet they fork; between the groups the snow is smooth. Noise pulled long never looks like
// this, it looks combed. Every drift has its own angle round the wind of the region; it is measured from its own middle, so nothing tears.
fn drifts(w: vec3<f32>, px: f32, isle: f32, nt: texture_3d<f32>, ns: sampler) -> vec2<f32> {
  if (px > 0.5) { return vec2<f32>(0.0); }
  let much = max(smoothstep(0.47, 0.60, nz(nt, ns, w / 33.0 + 15.0).x), 0.65 * isle); if (much <= 0.0) { return vec2<f32>(0.0); } var s = vec2<f32>(0.0);
  for (var i = 0; i < 2; i++) { let L = select(3.4, 1.5, i == 1); let see = 1.0 - smoothstep(0.03, 0.12, px / L); if (see <= 0.0) { continue; } let c0 = floor(w.xz / L);
    for (var k = 0; k < 9; k++) { let c = c0 + vec2<f32>(f32(k % 3) - 1.0, f32(k / 3) - 1.0); let r1 = hash(c + 13.0 + f32(i) * 71.0); if (r1 > 0.62) { continue; }
      let r2 = hash(c + 57.0); let r3 = hash(c + 91.0); let r4 = fract(r1 * 37.0); let r5 = fract(r2 * 53.0); let at = (c + 0.2 + 0.6 * vec2<f32>(r2, r3)) * L;
      let turn = 0.75 + 0.7 * sin(at.x / 170.0) * cos(at.y / 230.0) + (r4 - 0.5) * 0.95; let al = vec2<f32>(cos(turn), sin(turn)); let ac = vec2<f32>(-al.y, al.x); let half = L * (0.32 + 0.48 * r5);
      let d = w.xz - at; let v = dot(d, al); let e = 1.0 - v * v / (half * half); if (e <= 0.0) { continue; } let bow = (r3 - 0.5) * 0.9 / half; let u = dot(d, ac) - bow * v * v + 0.10 * half * sin(v * 2.6 / half + r4 * 6.0);
      let wide = L * (0.060 + 0.050 * r2) * (0.55 + 0.45 * e); let q = u / select(wide * 0.62, wide * 1.7, u > 0.0); if (abs(q) > 2.6) { continue; } let f = exp(-q * q); let high = L * (0.013 + 0.020 * r5 * r4) * see;
      let hu = -2.0 * q / select(wide * 0.62, wide * 1.7, u > 0.0) * f * e * e * high; let hv = -4.0 * v / (half * half) * e * f * high - (2.0 * bow * v - 0.26 * cos(v * 2.6 / half + r4 * 6.0)) * hu; s += ac * hu + al * hv; } }
  return s * much;
}
// A ridden run is never flat: soft hollows and swells of one to three metres, where many people turned and the machine left a little more or less.
fn swells(w: vec3<f32>, px: f32, nt: texture_3d<f32>, ns: sampler) -> vec2<f32> {
  if (px > 0.9) { return vec2<f32>(0.0); }
  let a = nz(nt, ns, w / 2.9 + 27.0); let b = nz(nt, ns, w / 1.25 + 39.0); let here = 0.35 + 0.65 * smoothstep(0.40, 0.60, nz(nt, ns, w / 19.0 + 8.0).x);
  return (a.yw * 0.085 * (1.0 - smoothstep(0.35, 0.9, px)) + b.yw * 0.050 * (1.0 - smoothstep(0.15, 0.45, px))) * here;
}`;
