// The snow beside the runs, where hardly anybody rides: broad pillows with soft creases, small dents, and lines where clumps came loose and rolled down.
// All of it is slope of the surface, never colour, so sun brings it out and mist hides it. Goes into surfaceFn (src/terrain-view.js), which is painted once
// per spot (src/snow-paint.js), and every size fades by itself where a pixel gets too wide for it, so there is no line where detail stops.
export const slopes = /* wgsl */ `
// x, z: extra slope of the snow. y: how hollow it is, 1 = open.
fn slopes(w: vec3<f32>, g: vec2<f32>, px: f32, open: f32, dpx: vec2<f32>, dpy: vec2<f32>, nt: texture_3d<f32>, ns: sampler, crumbT: texture_2d<f32>, ss: sampler) -> vec3<f32> {
  let p = w.xz; var s = vec2<f32>(0.0); var hollow = 1.0; let tilt = length(g);
  let where1 = nz(nt, ns, w / 61.0 + 4.0).x; let where2 = nz(nt, ns, w / 29.0 + 11.0).x;
  // Pillows: round on top, soft in the crease. Whole stretches stay smooth.
  let blown = drifts(w, px, nt, ns); s += blown;
  let pillow = smoothstep(0.40, 0.62, where1); var size = 8.5;
  for (var i = 0; i < 2; i++) { let see = 1.0 - smoothstep(0.12, 0.40, px / size); if (see <= 0.0 || pillow <= 0.0) { break; }
    let t = nz(nt, ns, w / size + f32(i) * 5.0 + 1.0); let u = t.x * 2.0 - 1.0; s += t.yw * (u / sqrt(u * u + 0.03)) * see * pillow * (0.24 - 0.06 * f32(i)); size *= 0.41; }
  // Dents: where something fell, or a lump melted in.
  if (px < 0.35) { let c = floor(p / 2.3); let r1 = hash(c + 3.0); let many = 0.02 + 0.40 * smoothstep(0.54, 0.70, where2);
    if (r1 < many) { let r2 = hash(c + 41.0); let r3 = hash(c + 87.0); let r = 0.16 + 0.30 * r2 * r2; let bend = nz(nt, ns, w / 0.75).yw * 0.42; // never round, or it looks like a crater
      let d = (p - (c + 0.35 + 0.30 * vec2<f32>(r3, fract(r3 * 17.0))) * 2.3) / r + bend; s += d * exp(-dot(d, d)) * (0.28 + 0.30 * r3) * (1.0 - smoothstep(0.10, 0.35, px)); } }
  // Somebody walked here: a few winding lines of sunken steps, one foot beside the other, filled in again by the wind until only soft holes are left.
  if (px < 0.14 && tilt < 0.7) { let al = vec2<f32>(0.829, 0.559); let v = dot(p, al); let u = dot(p, vec2<f32>(-al.y, al.x)); let row = floor(u / 23.0); let part = floor(v / 57.0); let r1 = hash(vec2<f32>(row, part) + 7.0);
    if (r1 < 0.30) { let r2 = hash(vec2<f32>(row, part) + 31.0); let k = floor(v / 0.43); let foot = select(-1.0, 1.0, fract(k * 0.5) > 0.25); let r3 = hash(vec2<f32>(k, row)); let y = (k + 0.5) * 0.43;
      let way = (r2 - 0.5) * 9.0 + 1.7 * sin(y / 6.1 + r1 * 40.0) + 0.6 * sin(y / 2.3 + r2 * 20.0); let ends = smoothstep(0.0, 1.0, v - part * 57.0) * smoothstep(0.0, 1.0, (part + 0.35 + 0.6 * r2) * 57.0 - v);
      let d = vec2<f32>(u - (row + 0.5) * 23.0 - way - foot * 0.13 - (r3 - 0.5) * 0.07, v - y - (fract(r3 * 13.0) - 0.5) * 0.08) / vec2<f32>(0.105, 0.155) + nz(nt, ns, w / 0.5).yw * 0.22; let q = dot(d, d);
      let hole = exp(-q * q * 0.8) * ends * (1.0 - smoothstep(0.05, 0.14, px)); s += (vec2<f32>(-al.y, al.x) * d.x + al * d.y) * q * hole * 0.85; hollow = min(hollow, 1.0 - 0.10 * hole); } }
  // Lines down the slope. The way down is rounded to one of sixteen fixed directions and two neighbours blend: turning coordinates kilometres from the
  // origin by a value that varies would tear the snow into blocks.
  let steep = smoothstep(0.24, 0.50, tilt) * (1.0 - smoothstep(1.4, 1.9, tilt));
  if (steep > 0.0 && px < 1.2) { let turn = atan2(-g.y, -g.x) * 2.546479; let k0 = floor(turn); let f = smoothstep(0.30, 0.70, turn - k0); var loose = 0.0;
    let some = smoothstep(0.30, 0.56, where2 * 0.6 + where1 * 0.4);
    for (var j = 0; j < 2; j++) { let part = select(1.0 - f, f, j == 1); if (part <= 0.0) { continue; }
      let k = k0 + f32(j); let al = vec2<f32>(cos(k * 0.3926991), sin(k * 0.3926991)); let ac = vec2<f32>(-al.y, al.x); let u = dot(p, ac); let v = dot(p, al); let id = (k - 16.0 * floor(k / 16.0)) * 1.37;
      let drift = (nz(nt, ns, vec3<f32>(v / 6.0, u / 14.0, id)).x - 0.5) * 1.3;
      let a = nz(nt, ns, vec3<f32>((u + drift) / 1.25, v / 13.0, id + 3.0)); let b = nz(nt, ns, vec3<f32>((u + drift * 0.7) / 0.34, v / 8.0, id + 9.0));
      let wide = smoothstep(0.55, 0.72, a.x) * some; let thin = smoothstep(0.62, 0.74, b.x) * some;
      s += ac * steep * part * (a.y * wide * 0.18 * (1.0 - smoothstep(0.25, 0.9, px)) - b.y * thin * 0.09 * (1.0 - smoothstep(0.06, 0.22, px)));
      loose += part * (wide + 0.35 * thin); }
    loose *= steep; if (loose > 0.01) { let big = scan(crumbT, ss, p / 3.1, dpx / 3.1, dpy / 3.1); let small = scan(crumbT, ss, p / 1.13 + 0.37, dpx / 1.13, dpy / 1.13);
      s += (big.xy * 0.030 + small.xy * 0.006) * loose; hollow *= mix(1.0, clamp(big.z, 0.75, 1.05), loose * 0.15); } }
  return vec3<f32>(s.x * open, mix(1.0, hollow, open), s.y * open);
}
// Long low drifts the wind has laid: round on top, a gentle side towards the wind and a steeper one behind, running for many metres, joining and
// ending. Two fixed winds blend over the mountain (an axis that varied would tear the snow into blocks). Some stretches stay smooth.
fn drifts(w: vec3<f32>, px: f32, nt: texture_3d<f32>, ns: sampler) -> vec2<f32> {
  if (px > 1.6) { return vec2<f32>(0.0); }
  let veer = smoothstep(0.42, 0.58, nz(nt, ns, w / 83.0 + 6.0).x); let much = 0.40 + 0.60 * smoothstep(0.36, 0.60, nz(nt, ns, w / 37.0 + 15.0).x); var s = vec2<f32>(0.0);
  for (var j = 0; j < 2; j++) { let part = select(1.0 - veer, veer, j == 1); if (part <= 0.0) { continue; }
    let ax = select(vec2<f32>(0.921, 0.390), vec2<f32>(0.540, 0.842), j == 1); let cr = vec2<f32>(-ax.y, ax.x); let v = dot(w.xz, ax); let u = dot(w.xz, cr);
    for (var i = 0; i < 3; i++) { let l = array<f32, 3>(1.7, 0.68, 0.27)[i]; let see = 1.0 - smoothstep(0.16, 0.50, px / l); if (see <= 0.0) { break; }
      let id = f32(i) * 5.3 + f32(j) * 9.1; let b = nz(nt, ns, vec3<f32>(u / (l * 3.4), id + 2.0, v / (l * 5.0))); let q = vec3<f32>(u / l + (b.x - 0.5) * 3.2, id, v / (l * 2.9));
      let lean = nz(nt, ns, q); let t = nz(nt, ns, q + vec3<f32>((lean.x - 0.5) * 1.7, 0.0, 0.0)); // pushed along by its own height: that makes one side steep
      let rise = t.y * (1.0 + 1.7 * lean.y); let some = smoothstep(0.34, 0.62, nz(nt, ns, w / (l * 9.0) + id).x);
      s += (cr * rise * (1.0 + 0.9 * b.y) + ax * t.w / 2.9) * array<f32, 3>(0.42, 0.66, 0.30)[i] * see * part * much * mix(0.35, 1.0, some); } }
  return s;
}`;
