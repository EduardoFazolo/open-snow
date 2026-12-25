// The snow beside the runs, where hardly anybody rides: broad pillows with soft creases, small dents, and lines where clumps came loose and rolled down.
// All of it is slope of the surface, never colour, so sun brings it out and mist hides it. Goes into surfaceFn (src/terrain-view.js), which is painted once
// per spot (src/snow-paint.js), and every size fades by itself where a pixel gets too wide for it, so there is no line where detail stops.
export const slopes = /* wgsl */ `
// x, z: extra slope of the snow. y: how hollow it is, 1 = open.
fn slopes(w: vec3<f32>, g: vec2<f32>, px: f32, open: f32, dpx: vec2<f32>, dpy: vec2<f32>, nt: texture_3d<f32>, ns: sampler, crumbT: texture_2d<f32>, ss: sampler) -> vec3<f32> {
  let p = w.xz; var s = vec2<f32>(0.0); var hollow = 1.0; let tilt = length(g);
  let where1 = nz(nt, ns, w / 61.0 + 4.0).x; let where2 = nz(nt, ns, w / 29.0 + 11.0).x;
  // Pillows: round on top, soft in the crease. Whole stretches stay smooth.
  let pillow = smoothstep(0.40, 0.62, where1); var size = 8.5;
  for (var i = 0; i < 2; i++) { let see = 1.0 - smoothstep(0.12, 0.40, px / size); if (see <= 0.0 || pillow <= 0.0) { break; }
    let t = nz(nt, ns, w / size + f32(i) * 5.0 + 1.0); let u = t.x * 2.0 - 1.0; s += t.yw * (u / sqrt(u * u + 0.03)) * see * pillow * (0.24 - 0.06 * f32(i)); size *= 0.41; }
  // Dents: where something fell, or a lump melted in.
  if (px < 0.35) { let c = floor(p / 2.3); let r1 = hash(c + 3.0); let many = 0.03 + 0.17 * smoothstep(0.50, 0.68, where2);
    if (r1 < many) { let r2 = hash(c + 41.0); let r3 = hash(c + 87.0); let r = 0.16 + 0.30 * r2 * r2; let bend = nz(nt, ns, w / 0.75).yw * 0.42; // never round, or it looks like a crater
      let d = (p - (c + 0.35 + 0.30 * vec2<f32>(r3, fract(r3 * 17.0))) * 2.3) / r + bend; s += d * exp(-dot(d, d)) * (0.12 + 0.16 * r3) * (1.0 - smoothstep(0.10, 0.35, px)); } }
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
      s += ac * steep * part * (a.y * wide * 0.24 * (1.0 - smoothstep(0.25, 0.9, px)) - b.y * thin * 0.22 * (1.0 - smoothstep(0.06, 0.22, px)));
      loose += part * (wide + 0.35 * thin); }
    loose *= steep; if (loose > 0.01) { let big = scan(crumbT, ss, p / 3.1, dpx / 3.1, dpy / 3.1); let small = scan(crumbT, ss, p / 1.13 + 0.37, dpx / 1.13, dpy / 1.13);
      s += (big.xy * 0.12 + small.xy * 0.045) * loose; hollow = mix(1.0, clamp(big.z, 0.75, 1.05), loose * 0.15); } }
  return vec3<f32>(s.x * open, mix(1.0, hollow, open), s.y * open);
}`;
