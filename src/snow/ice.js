import * as THREE from 'three/webgpu';
import { If, dot, float, max, mix, normalize, pow, reflect, smoothstep, storage, struct, vec2, vec3, vec4, wgslFn } from 'three/tsl';
import { uniform } from '../shared.js';
// The kinds of snow in the picture: where skis have scraped a steep run down to the ice, where sun and frost have glazed a slope, where wheels have polished a street.
// What lies where is worked out elsewhere, square by square of 8 m (`field` in src/snow/state.js); here is only how it looks. Nothing is kept
// and nothing is painted ahead: how early a spot is scraped bare lies in the noise, so ice grows out of its first patches and new snow closes it from the edges.
const ACROSS = 128, SQUARE = 8, THICK = 0.64; // as in state.js
/** One look for all of it. on: how much of this spot is ice. dust: how much of that lies under a breath of loose snow. edge: which way the rim leans (per metre of height). streak: how the ice leans itself. deep: how blue. */
const Scraped = struct({ on: 'float', dust: 'float', edge: 'vec2', streak: 'vec2', deep: 'float' }, 'Scraped');
const scrapedFn = wgslFn(`fn scraped(p: vec2f, px: f32, slope: vec2f, want: f32, road: f32, nt: texture_3d<f32>, ns: sampler) -> Scraped {
  let wide = textureSampleLevel(nt, ns, vec3f(p.x, 31.0, p.y) / 260.0, 0.0); let mid = textureSampleLevel(nt, ns, vec3f(p.x, 19.0, p.y) / 96.0, 0.0); let far = textureSampleLevel(nt, ns, vec3f(p.x, 47.0, p.y) / 1100.0, 0.0);
  // Skis and boards scrape along their way: lanes of a metre, smears of a hand, scratches of a few centimetres, all of them long. The noise is drawn out in six fixed directions and
  // only their share changes with the way they come down here (never the directions themselves: turned smoothly, a pattern is drawn out for kilometres).
  let way = (atan2(slope.y, slope.x) + (far.x - 0.5) * 1.9) / 0.5235988 + 12.0; let k0 = floor(way); let f = smoothstep(0.15, 0.85, way - k0); let even = 1.0 / sqrt(f * f + (1.0 - f) * (1.0 - f));
  let seeB = smoothstep(0.10, 0.04, px); let seeC = smoothstep(0.022, 0.007, px);
  let near = textureSampleLevel(nt, ns, vec3f(p.x, 3.0, p.y) / 27.0, 0.0).x - 0.5; let sway = (wide.x - 0.5) * 2.2 + (mid.x - 0.5) * 0.28 + near * 0.10; // nobody rides along a ruler, but nobody wriggles either: bent over a few metres it looked like marble
  var torn = near * 0.22 * smoothstep(0.5, 0.12, px); if (px < 0.05) { torn += ((textureSampleLevel(nt, ns, vec3f(p.x, 8.0, p.y) / 6.2, 0.0).x - 0.5) * 0.22 + (textureSampleLevel(nt, ns, vec3f(p.x, 5.0, p.y) / 1.5, 0.0).x - 0.5) * 0.16 * smoothstep(0.03, 0.012, px)) * smoothstep(0.05, 0.02, px); } // loose snow lies in grains and small heaps, it has no clean outline
  var lane = 0.0; var smear = 0.0; var scratch = 0.0; var gl = vec2f(0.0); var gs = vec2f(0.0); var gc = vec2f(0.0);
  for (var i = 0; i < 2; i++) {
    let k = k0 + f32(i); let a = k * 0.5235988; let dir = vec2f(cos(a), sin(a)); let off = vec2f(-dir.y, dir.x); let l = dot(p, dir); let c = dot(p, off) + sway; let w = select(1.0 - f, f, i == 1) * even; let h = 5.0 + 3.7 * (k % 6.0);
    let A = textureSampleLevel(nt, ns, vec3f(c / 0.95, h, l / 7.5) / 24.0, 0.0); lane += (A.x - 0.5) * w; gl += off * ((A.y - 0.5) * w);
    if (seeB > 0.0) { let B = textureSampleLevel(nt, ns, vec3f(c / 0.17, h + 9.0, l / 2.4) / 24.0, 0.0); smear += (B.x - 0.5) * w; gs += off * ((B.y - 0.5) * w); }
    if (seeC > 0.0) { let C = textureSampleLevel(nt, ns, vec3f(c / 0.031, h + 14.0, l / 0.9) / 24.0, 0.0); scratch += (C.x - 0.5) * w; gc += off * ((C.y - 0.5) * w); }
  }
  smear *= seeB; scratch *= seeC;
  let v = clamp(0.5 + lane * 0.85 + (wide.z - 0.5) * 0.8 + (mid.y - 0.5) * 0.3 + smear * 0.42 + scratch * 0.12 + torn, 0.0, 1.0) * (1.0 - road) + road * (0.5 + (mid.x - 0.5) * 0.7 + near * 0.35 + torn * 0.2); // wheels and boots polish a street, softly, without a rim
  let g = gl * (0.85 * 4.05 / 0.95) + gs * (seeB * 0.42 * 4.05 / 0.17);
  // Mostly the loose snow just thins out; here and there an edge has broken it off.
  let there = smoothstep(0.0, 0.06, want); let t = 1.0 - want; let soft = mix(0.15, 0.05, smoothstep(0.5, 0.7, mid.x)) + 0.2 * smoothstep(0.2, 2.5, px) + 0.45 * road; let u = clamp((v - t) / soft * 0.5 + 0.5, 0.0, 1.0);
  var out: Scraped; out.on = u * u * (3.0 - 2.0 * u) * there; out.edge = -g * 3.0 * u * (1.0 - u) / soft * there * (1.0 - road);
  out.dust = clamp(smoothstep(0.06, 0.24, smear + (1.0 - u) * 0.12) * 0.8 + smoothstep(0.10, 0.26, scratch) * 0.7, 0.0, 1.0);
  out.streak = (gc * seeC * 0.35 + gs * seeB * 0.25) * (1.0 - 0.8 * road); out.deep = wide.w * (1.0 - road); out.dust = mix(out.dust, 0.3, road);
  return out;
}`, [Scraped]);
// Four squares, softly mixed. A list and not a picture: the ground has no picture to spare (40 at most). which: 0 loose, ice, wet, ribs; 1 what lies on roads, the way downhill, frost on them.
const softly = wgslFn(`fn iceField(p: vec2f, which: i32, list: ptr<storage, array<u32>, read>) -> vec4f {
  let u = p / ${SQUARE}.0 - 0.5; let i = vec2i(floor(u)); let f = u - floor(u); let a = i & vec2i(${ACROSS - 1}); let b = (i + 1) & vec2i(${ACROSS - 1}); let o = which * ${ACROSS * ACROSS};
  return mix(mix(unpack4x8unorm(list[o + a.y * ${ACROSS} + a.x]), unpack4x8unorm(list[o + a.y * ${ACROSS} + b.x]), f.x), mix(unpack4x8unorm(list[o + b.y * ${ACROSS} + a.x]), unpack4x8unorm(list[o + b.y * ${ACROSS} + b.x]), f.x), f.y);
}`);

export class Ice {
  /** Two words for each of the squares round him (`field` and `more` in state.js); it wraps round, so moving on writes only the new edge. */
  words = new Uint32Array(2 * ACROSS * ACROSS);
  list = storage(new THREE.StorageBufferAttribute(this.words, 1), 'uint', 2 * ACROSS * ACROSS).toReadOnly();
  on = uniform(0); // 0 in films: they know their own snow
  wide = uniform(new THREE.Vector2()); // new snow beyond the squares: on slopes, on roads (as in the field, the root over its full depth)
  constructor(terrain, noise, ns) {
    Object.assign(this, { t: terrain, noise, ns });
  }
  /** Once a picture. state: src/snow/state.js, or null in a film. */
  follow(state) {
    this.on.value = state ? 1 : 0;
    if (!state) return;
    const { field } = state;
    this.wide.value.set(Math.sqrt(Math.min(state.onSlopes / field.thick, 1)), Math.sqrt(Math.min(state.onRoads / field.thick, 1)));
    if (this.version === field.version) return;
    this.version = field.version;
    this.words.set(new Uint32Array(field.data.buffer));
    this.words.set(new Uint32Array(field.more.buffer), ACROSS * ACROSS);
    this.list.value.needsUpdate = true;
  }
  /** How much a place belongs to the squares kept round him, 0..1. */
  known(p) {
    const d = p.sub(this.t.near.xz);
    return smoothstep(ACROSS * SQUARE * 0.47, ACROSS * SQUARE * 0.38, max(d.x.abs(), d.y.abs()));
  }
  /** What lies here: metres of new snow, ice, wet, ribs, soft from square to square. */
  here(p) {
    const v = mix(vec4(this.wide.x, 0, 0, 0), softly({ p, which: 0, list: this.list }), this.known(p)).mul(this.on);
    return vec4(v.x.mul(v.x).mul(THICK), v.yzw);
  }
  /** Metres of new snow on a road here. */
  onRoad(p) {
    const v = mix(this.wide.y, softly({ p, which: 1, list: this.list }).x, this.known(p)).mul(this.on);
    return v.mul(v).mul(THICK);
  }
  /** How far water on a bare road has frozen, 0..1 (src/snow/asphalt.js draws it). */
  frost(p) {
    return softly({ p, which: 1, list: this.list }).w.mul(this.known(p)).mul(this.on);
  }
  /** where: how much of a run or a street this is, street: how much of a pressed street, 0..1. */
  at({ p, px, where, street }) {
    const today = this.here(p).toVar(), want = today.y.mul(where).mul(0.85).toVar(), on = float(0).toVar(), dust = float(0).toVar(), deep = float(0).toVar(), edge = vec2(0).toVar(), streak = vec2(0).toVar();
    If(want.greaterThan(0.01), () => {
      const slope = softly({ p, which: 1, list: this.list }).yz.sub(0.5), s = scrapedFn({ p, px, slope, want, road: street, nt: this.noise, ns: this.ns }).toVar();
      on.assign(s.get('on')); dust.assign(s.get('dust')); deep.assign(s.get('deep')); edge.assign(s.get('edge')); streak.assign(s.get('streak'));
    });
    return { today, on, dust, deep, edge, streak };
  }
  /** Ice is smooth: neither ribs (but for what froze as the groomer left it) nor lumps nor grain, only soft waves and a breath of loose snow in the scrapes; the snow beside it stands a few centimetres higher. */
  smooth({ ice: { today, on, dust, deep, edge, streak }, p, px, N, flatN, base, surface, rough }) {
    If(on.greaterThan(0.003), () => {
      const wave = this.noise.sample(vec3(p.x, 11, p.y).div(24 * 1.3)).level(0).yw.sub(0.5).mul(0.05).add(streak), slick = on.mul(dust.mul(0.65).oneMinus()).toVar();
      N.assign(normalize(mix(N, normalize(flatN.sub(vec3(wave.x, 0, wave.y))), on.mul(today.w.mul(-0.5).add(0.88))).sub(vec3(edge.x, 0, edge.y).mul(0.035))));
      base.assign(mix(base, mix(vec3(0.66, 0.725, 0.785), vec3(0.50, 0.605, 0.70), smoothstep(0.35, 0.75, deep)), slick.mul(0.9)));
      rough.assign(mix(rough, 0.3, slick));
      surface.x.mulAssign(slick.oneMinus()); // it does not sparkle, it shines
      surface.y.mulAssign(on.mul(0.8).oneMinus());
      const { tone, lumps } = this.t.snowDay; // everyday snow is a good deal greyer than white
      surface.z.assign(mix(surface.z, tone.mul(mix(0.72, 0.8, dust)), on.mul(0.9)));
      lumps.w.assign(mix(lumps.w, 1, on.mul(0.9))); lumps.z.assign(mix(lumps.z, 1, on.mul(0.9)));
    });
  }
  /** How far new snow has hidden what lay here, 0..1. */
  cover = today => today.x.sub(0.002).max(0).div(-0.034).exp().oneMinus();
  /** New snow fills ribs, tracks and boot prints bit by bit and lies over them softly; the forms of open snow stay. Slush is a little grey and dull. */
  bury({ ice: { today }, p, px, N, flatN, base, surface, rough, firm }) {
    If(today.w.add(today.x).add(today.z).greaterThan(0.002), () => {
      const cover = this.cover(today).toVar(), worked = surface.y.max(firm).clamp(0, 1), nz = (s, y) => this.noise.sample(vec3(p.x, y, p.y).div(24 * s)).level(0).yw.sub(0.5),
        wave = nz(2.6, 23).mul(0.30).add(nz(0.8, 41).mul(0.24)).add(nz(0.27, 5).mul(0.12).mul(smoothstep(0.16, 0.05, px))).toVar(), slush = today.z.mul(surface.y).mul(cover.oneMinus()).toVar();
      N.assign(normalize(mix(N, normalize(flatN.sub(vec3(wave.x, 0, wave.y))), cover.mul(worked).mul(0.8))));
      base.assign(mix(mix(base, vec3(0.77, 0.805, 0.835), slush.mul(0.8).min(1)), vec3(0.94, 0.95, 0.965), cover));
      surface.x.assign(mix(surface.x.mul(slush.mul(0.8).oneMinus()), 1, cover)); // it glitters
      surface.y.mulAssign(cover.oneMinus());
      surface.z.mulAssign(slush.mul(-0.2).add(1)); // full of water: greyer, and it shines
      rough.assign(mix(mix(rough, 0.42, slush.mul(1.4).min(1)), 0.72, cover));
      firm.mulAssign(cover.oneMinus());
    });
  }
  /** The same on the snow of src/wobble/, which already knows what light it sends back: here it takes the colour of ice or slush. where: how much of a run or street this is. */
  tint({ ice: { today, on, dust, deep }, where }) {
    const slick = on.mul(dust.mul(0.65).oneMinus()), ice = mix(vec3(0.56, 0.68, 0.82), vec3(0.42, 0.56, 0.74), smoothstep(0.35, 0.75, deep)) /* strong, because light on snow is squeezed hard on its way into the picture */, slush = today.z.mul(where).mul(this.cover(today).oneMinus()).min(1);
    return mix(vec3(1), ice, slick.mul(0.92)).mul(vec3(0.40, 0.33, 0.25).mul(slush).oneMinus());
  }
  /** The sun and the sky in it. */
  shine({ ice: { on, dust }, N, V, L, sun, lit }) {
    const out = vec3(0).toVar();
    If(on.greaterThan(0.003), () => {
      const nv = max(dot(N, V), 0.02), top = this.t.skyLight(vec3(0, 1, 0)).toVar(), ray = reflect(V.negate(), N).toVar(), film = pow(nv.oneMinus(), 5).mul(0.98).add(0.02).mul(0.6);
      out.assign(this.t.asphalt.mirrored(ray, top).mul(film));
      const h = normalize(L.add(V)), nh = max(dot(N, h), 0), nl = max(dot(N, L), 0), a2 = float(0.02), f = pow(max(dot(V, h), 0).oneMinus(), 5).mul(0.98).add(0.02), d = nh.mul(nh).mul(a2.sub(1)).add(1);
      const glare = a2.div(d.mul(d)).mul(float(0.5).div(mix(nl.mul(nv).mul(2), nl.add(nv), 0.11).max(0.004))).mul(f).mul(nl);
      out.addAssign(sun.mul(lit).mul(glare.mul(1.6).div(glare.mul(0.7).add(1))));
      out.mulAssign(on.mul(dust.mul(0.8).oneMinus()));
    });
    return out;
  }
}
