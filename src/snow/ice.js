import * as THREE from 'three/webgpu';
import { If, dot, float, max, min, mix, normalize, pow, reflect, smoothstep, storage, struct, vec2, vec3, vec4, wgslFn } from 'three/tsl';
import { uniform } from '../shared.js';
import { dull } from './asphalt.js';
// The kinds of snow in the picture: where skis have scraped a steep run down to the ice, where sun and frost have glazed a slope, where wheels have polished a street.
// What lies where is worked out elsewhere, square by square of 8 m (`field` in src/snow/state.js); here is only how it looks. Nothing is kept
// and nothing is painted ahead: how early a spot is scraped bare lies in the noise, so ice grows out of its first patches and new snow closes it from the edges.
const ACROSS = 128, SQUARE = 8, THICK = 0.64; // as in state.js
/** One look for all of it. on: how much of this spot is bare ice. dust: a veil of powder on it (streets). crumbs: broken snow against its rim and in the heaps on it. lean: how all of it leans (rise per metre): rim, scratches, pits. pale: 0 clear and dark, 1 a white cloud of air in it. line: a scratch of an edge, white with powder. */
const Scraped = struct({ on: 'float', dust: 'float', lean: 'vec2', pale: 'float', line: 'float', crumbs: 'float' }, 'Scraped');
const scrapedFn = wgslFn(`fn scraped(p: vec2f, dx: vec2f, dy: vec2f, px: f32, slope: vec2f, want: f32, road: f32, high: f32, inside: vec2f, nt: texture_3d<f32>, ns: sampler) -> Scraped {
  let wide = textureSampleLevel(nt, ns, vec3f(p.x, 31.0, p.y) / 260.0, 0.0); let mid = textureSampleLevel(nt, ns, vec3f(p.x, 19.0, p.y) / 96.0, 0.0); let far = textureSampleLevel(nt, ns, vec3f(p.x, 47.0, p.y) / 1100.0, 0.0);
  // Skis and boards scrape along their way: lanes of a metre, smears of a hand, scratches of a few centimetres, all of them long. The noise is drawn out in six fixed directions, and
  // the one next to the way they come down here is taken (never turned smoothly: a pattern is drawn out for kilometres). Where two meet, along a torn line, neither has scraped all the way down and loose snow is left (gap): one over the other they were a tartan, and bare ice without any scratch looked out of focus.
  let near = textureSampleLevel(nt, ns, vec3f(p.x, 3.0, p.y) / 27.0, 0.0).x - 0.5; let way = (atan2(slope.y, slope.x) + (far.x - 0.5) * 1.9) / 0.5235988 + 12.0 + near * 0.7; let k0 = floor(way); let share = smoothstep(vec2f(0.468), vec2f(0.58), vec2f(1.0 - way + k0, way - k0)); let gap = 0.35 * (1.0 - min(1.0, share.x + share.y));
  // One dot of the picture on the ground: seen flat it is long and narrow, and what lies along it stays sharp far longer than what lies across. So every scratch is measured across itself.
  let pm = sqrt(max(length(dx) * length(dy), 1e-9)); let seeN = smoothstep(0.13, 0.06, pm); let seeM = smoothstep(0.034, 0.015, pm); let seeP = smoothstep(0.0075, 0.0035, pm);
  let sway = (wide.x - 0.5) * 2.2 + (mid.x - 0.5) * 0.28 + near * 0.10; // nobody rides along a ruler, but nobody wriggles either: bent over a few metres it looked like marble
  let dir0 = vec2f(cos(k0 * 0.5235988), sin(k0 * 0.5235988)); let dir1 = dir0 * 0.8660254 + vec2f(-dir0.y, dir0.x) * 0.5; // thirty degrees on
  var lane = 0.0; var smear = 0.0; var gl = vec2f(0.0); var gs = vec2f(0.0); var gc = vec2f(0.0); var line = 0.0;
  for (var i = 0; i < 2; i++) {
    let w = share[i]; if (w < 0.004) { continue; } let k = k0 + f32(i); let dir = select(dir0, dir1, i == 1); let off = vec2f(-dir.y, dir.x); let l = dot(p, dir); let c = dot(p, off) + sway; let h = 5.0 + 3.7 * (k % 6.0);
    let A = textureSampleLevel(nt, ns, vec3f(c / 0.95, h, l / 5.5) / 24.0, 0.0); lane += (A.x - 0.5) * w; gl += (off * ((A.y - 0.5) / 0.95) + dir * ((A.w - 0.5) / 5.5)) * w;
  }
  // Where not even the best of its fine smears could bring the ice up, it is not here: most of a run in the afternoon. Nothing finer is asked there, and after every finer look the question is put again:
  // at night a thin skin of ice lies on half the village, and nine tenths of all this was worked out where in the end there was none.
  let t = 1.0 - want; let soft = mix(0.19, 0.10, smoothstep(0.5, 0.7, mid.x)) + 0.2 * smoothstep(0.2, 2.5, px) + 0.45 * road; let hard = 0.5 + lane * 0.85 + (wide.z - 0.5) * 0.8 + (mid.y - 0.5) * 0.3 + near * 0.22 - high - gap; let polished = 0.5 + (mid.x - 0.5) * 0.7 + near * 0.35;
  // Wheels and boots polish a street, softly: only the edges of skis leave rims, heaps, crumbs and scratches (skis).
  let skis = 1.0 - smoothstep(0.15, 0.45, road); let rest = 0.10 + 0.06 * smoothstep(0.3, 0.1, pm); var cut = skis > 0.0 && hard + 0.13 * seeN + 0.075 * seeM + rest > t; let trod = road > 0.0 && polished + 0.05 > t - soft;
  var out: Scraped; if (!cut && !trod) { return out; }
  // Lumps of a hand and of a finger tear its outline, and crumbs right before his eyes.
  var N = vec4f(0.0); var M = vec4f(0.0); var P = vec4f(0.0);
  if (cut && seeN > 0.0) { N = (textureSampleLevel(nt, ns, vec3f(p.x, 8.0, p.y) / 6.2, 0.0) - 0.5) * seeN; cut = hard + 0.30 * N.x + 0.075 * seeM + rest > t; }
  if ((cut || trod) && seeM > 0.0) { M = (textureSampleLevel(nt, ns, vec3f(p.x, 5.0, p.y) / 1.5, 0.0) - 0.5) * seeM; cut = cut && hard + 0.30 * N.x + 0.16 * M.x + rest > t; }
  if (!cut && !trod) { return out; } if (seeP > 0.0) { P = (textureSampleLevel(nt, ns, vec3f(p.x, 11.0, p.y) / 0.36, 0.0) - 0.5) * seeP; }
  var Bs = array<vec4f, 2>(vec4f(0.5), vec4f(0.5));
  for (var i = 0; i < 2 && cut; i++) {
    let w = share[i]; if (w < 0.004) { continue; } let k = k0 + f32(i); let dir = select(dir0, dir1, i == 1); let off = vec2f(-dir.y, dir.x); let l = dot(p, dir); let c = dot(p, off) + sway; let h = 5.0 + 3.7 * (k % 6.0);
    let fw = 0.7 * (abs(dot(dx, off)) + abs(dot(dy, off))); let seeB = smoothstep(0.10, 0.045, fw) * w;
    if (seeB > 0.0) { let B = textureSampleLevel(nt, ns, vec3f(c / 0.17, h + 9.0, l / 1.1) / 24.0, 0.0); Bs[i] = B; smear += (B.x - 0.5) * seeB; gs += (off * ((B.y - 0.5) / 0.17) + dir * ((B.w - 0.5) / 1.1)) * seeB; }
  }
  // How far it is to the rim: by how fast the number grows there. So the rim is as thin as a dot of the picture everywhere, and never a fog.
  let fine = N.x * 0.30 + M.x * 0.16 + P.x * 0.05; let v = clamp(hard + smear * 0.20 + fine, 0.0, 1.0); let g = 4.05 * (gl * 0.85 + gs * 0.20 + N.yw * (0.30 * 3.87) + M.yw * (0.16 * 16.0) + P.yw * (0.05 * 66.7));
  // What the edges scraped off lies on it again in small torn heaps, more of them towards the rim: real snow with its own grain, not a veil.
  let r = 0.60 * near + 0.60 * N.x + 0.42 * M.x + 0.12 * P.x + 0.80 * smear + 0.14 * smoothstep(0.16, 0.0, v - t) - 0.17 - 0.16 * (1.0 - seeN); let gr = 4.05 * (N.yw * (0.60 * 3.87) + M.yw * (0.42 * 16.0) + P.yw * (0.12 * 66.7) + gs * 0.80);
  let grow = max(length(g), 0.5); let growR = max(length(gr), 1.0); let toRim = (v - t) / grow; let toHeap = -r / growR; let on1 = toRim < toHeap; let d = select(toHeap, toRim, on1); let up = select(gr / growR, -g / grow, on1);
  let dot1 = (0.6 + 0.5 * smoothstep(0.02, 0.08, pm) + 0.9 * smoothstep(0.08, 0.25, pm)) * (abs(dot(dx, up)) + abs(dot(dy, up))); let least = 0.0016; let u = smoothstep(-1.0, 1.0, d / min(dot1 + least, soft / select(growR, grow, on1)));
  let there = smoothstep(0.0, 0.06, want); let bite = select(min(1.0, length(gr) / 3.0), min(1.0, length(g) / 1.4), on1) * (0.3 + 0.7 * smoothstep(-0.12, 0.10, N.y + 0.4 * M.w)) * smoothstep(-0.02, 0.06, hard - t); let street = clamp((polished + 0.2 * fine - t) / soft * 0.5 + 0.5, 0.0, 1.0); out.on = mix(street * street * (3.0 - 2.0 * street), select(0.0, u, cut), skis) * there;
  // The hard snow ends in a step of a few millimetres, here sharp and there worn down (bite: everywhere the same it was a drawn outline), with crumbs against it.
  let step1 = max(0.012, 1.3 * dot1); let x = clamp(-d / step1, 0.0, 1.0); let firm = select(0.0, there * skis, cut); out.lean = up * (3.6 * x * (1.0 - x) * min(1.0, 0.0156 / step1) * bite * firm); out.crumbs = smoothstep(-0.16, -0.02, d) * smoothstep(-0.10, -0.04, v - t) * smoothstep(-0.06, 0.10, N.z + 0.5 * M.z) * firm * seeM;
  if (out.on <= 0.0) { return out; }
  // A scratch is where the noise crosses its middle. It ends before that line turns back on itself (where it grows more along the way than across): else every scratch was a hairpin. Asked only now, where there is ice: most of the thin skin of a night ends before.
  for (var i = 0; i < 2 && cut; i++) {
    let w = share[i]; if (w < 0.004) { continue; } let k = k0 + f32(i); let dir = select(dir0, dir1, i == 1); let off = vec2f(-dir.y, dir.x); let l = dot(p, dir); let c = dot(p, off) + sway; let h = 5.0 + 3.7 * (k % 6.0);
    let fw = 0.7 * (abs(dot(dx, off)) + abs(dot(dy, off))); let seeB = smoothstep(0.10, 0.045, fw) * w; let seeC = smoothstep(0.018, 0.007, fw) * w;
    if (seeB > 0.0) { let B = Bs[i]; line = max(line, 0.4 * (1.0 - smoothstep(0.0012, 0.0022 + 0.8 * fw, abs(B.x - 0.5) / (abs(B.y - 0.5) * 23.8 + 0.8))) * min(1.0, 0.010 / max(fw, 0.010)) * seeB * smoothstep(0.50, 0.70, B.z) * smoothstep(0.3, 0.9, abs(B.y - 0.5) / (abs(B.w - 0.5) + 0.01))); }
    if (seeC > 0.0) { let C = textureSampleLevel(nt, ns, vec3f(c / 0.031, h + 14.0, l / 0.9) / 24.0, 0.0); gc += off * ((C.y - 0.5) * seeC); line = max(line, (1.0 - smoothstep(0.0007, 0.0013 + 0.7 * fw, abs(C.x - 0.5) / (abs(C.y - 0.5) * 131.0 + 4.0))) * seeC * smoothstep(0.38, 0.68, C.w) * smoothstep(0.3, 0.9, abs(C.y - 0.5) / (abs(C.w - 0.5) + 0.01))); }
  }
  // What lies in the ice lies a finger deep: seen through it, it moves against the scratches on top. Clouds of air, and between them clear dark ice; whiter islands of old snow frozen in.
  let a = textureSampleLevel(nt, ns, vec3f(p.x + inside.x, 71.0, p.y + inside.y) / 38.0, 0.0); let b = textureSampleLevel(nt, ns, vec3f(p.x + inside.x, 83.0, p.y + inside.y) / 9.0, 0.0);
  let cloud = clamp(smoothstep(0.36, 0.64, 0.62 * a.x + 0.38 * mix(b.x, 0.5, smoothstep(0.05, 0.2, pm))) * 0.85 + 0.25 * (wide.w - 0.4), 0.0, 1.0); let isle = smoothstep(0.13, 0.18 + 1.2 * pm, 0.8 * N.z + 0.3 * M.z + 0.15 * P.z + 0.5 * smear + 0.35 * (cloud - 0.5));
  out.pale = mix(max(clamp(0.42 * cloud + 1.6 * smear + 0.45 * M.x + 0.3 * P.x, 0.0, 1.0), 0.45 * isle + 0.25 * cloud), 0.7, road); out.dust = 0.3 * road; out.line = max(line * skis, 0.3 * smoothstep(0.20, 0.30, P.x) * (1.0 - road));
  out.lean += (gc * 0.22 + gs * (0.17 * 0.18) + M.yw * 0.10 + P.yw * 0.16 + (mid.yw - 0.5) * 0.10 + (a.yw - 0.5) * 0.07) * (1.0 - 0.8 * road) * out.on;
  return out;
}`, [Scraped]);
// Four squares, softly mixed. A list and not a picture: the ground has no picture to spare (40 at most). which: 0 loose, ice, wet, ribs; 1 what lies on roads, the way downhill, frost on them; 2 how much is ridden there, nothing, how glazed its crust is.
export const softly = wgslFn(`fn iceField(p: vec2f, which: i32, list: ptr<storage, array<u32>, read>) -> vec4f {
  let u = p / ${SQUARE}.0 - 0.5; let i = vec2i(floor(u)); let f = u - floor(u); let a = i & vec2i(${ACROSS - 1}); let b = (i + 1) & vec2i(${ACROSS - 1}); let o = which * ${ACROSS * ACROSS};
  return mix(mix(unpack4x8unorm(list[o + a.y * ${ACROSS} + a.x]), unpack4x8unorm(list[o + a.y * ${ACROSS} + b.x]), f.x), mix(unpack4x8unorm(list[o + b.y * ${ACROSS} + a.x]), unpack4x8unorm(list[o + b.y * ${ACROSS} + b.x]), f.x), f.y);
}`);

export class Ice {
  /** Three words for each of the squares round him (`field`, `more` and `kinds` in state.js); it wraps round, so moving on writes only the new edge. */
  words = new Uint32Array(3 * ACROSS * ACROSS);
  list = storage(new THREE.StorageBufferAttribute(this.words, 1), 'uint', 3 * ACROSS * ACROSS).toReadOnly();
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
    this.words.set(new Uint32Array(state.kinds.data.buffer), 2 * ACROSS * ACROSS);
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
  /** where: how much of a run or a street this is, street: how much of a pressed street, 0..1. dx, dy: one dot of the picture on the ground, across and down.
   * high: metres the mounds of the run stand here (skis scrape the lanes between them), V: the way to the eye.
   * left(): how much of the ice his own edges have not scratched (src/wobble/scratch.js), asked only where there is ice. Such a scratch is one more of those in it: white with powder, and what loose snow lay there is brushed away. */
  at({ p, px, dx, dy, where, street, high, V, left }) {
    const today = this.here(p).toVar(), asked = today.y.mul(where).mul(0.85).toVar(), want = asked.mul(mix(1, smoothstep(0.26, 0.40, asked), today.w)).toVar() /* the groomer has milled a thin skin of ice to grains: only where it goes deep does it come up between standing ribs */, on = float(0).toVar(), dust = float(0).toVar(), pale = float(0).toVar(), line = float(0).toVar(), crumbs = float(0).toVar(), lean = vec2(0).toVar();
    If(want.greaterThan(0.01), () => {
      const slope = softly({ p, which: 1, list: this.list }).yz.sub(0.5), d = p.sub(this.t.near.xz), known = smoothstep(58, 46, max(d.x.abs(), d.y.abs())), s = scrapedFn({ p, dx, dy, px, slope, want, road: street, high: smoothstep(0.02, 0.13, high).sub(0.24).mul(0.5).mul(known).mul(street.oneMinus()), inside: V.xz.div(V.y.max(0.15)).mul(-0.03), nt: this.noise, ns: this.ns }).toVar();
      on.assign(s.get('on')); dust.assign(s.get('dust')); pale.assign(s.get('pale')); line.assign(s.get('line')); crumbs.assign(s.get('crumbs').mul(today.w.oneMinus())) /* none on a run the machine has just been over */; lean.assign(s.get('lean'));
      if (left) If(on.greaterThan(0.003), () => { const whole = left().toVar(); line.assign(max(line, whole.oneMinus())); dust.mulAssign(whole); });
    });
    return { today, on, dust, pale, line, crumbs, lean };
  }
  /** The skin of the snow, for src/wobble/look.js. x: glazed by yesterday's sun and the night, only on open snow and gone under new snow; z: soaked. open: how much of open snow this is, where: how much of a run or street. */
  skin(p, today, open, where) {
    const bare = this.cover(today).oneMinus().toVar(), k = float(0).toVar(), much = open.mul(bare).toVar();
    If(much.greaterThan(0.02), () => { k.assign(softly({ p, which: 2, list: this.list }).z.mul(this.known(p)).mul(this.on)); });
    return vec4(smoothstep(0.05, 0.75, k).mul(much), 0, today.z.mul(max(where, open.mul(0.7))).mul(bare).min(1), 0);
  }
  /** How far new snow has hidden what lay here, 0..1. */
  cover = today => today.x.sub(0.002).max(0).div(-0.034).exp().oneMinus();
  /** The snow of src/wobble/ already knows what light it sends back: here it takes the colour of ice. */
  tint({ ice: { on, dust, pale, line } }) {
    const slick = on.mul(dust.mul(0.85).oneMinus()), ice = mix(mix(vec3(0.33, 0.415, 0.465), vec3(0.72, 0.785, 0.815), pale), vec3(0.98, 0.98, 0.97), line.mul(0.8)) /* strong, because light on snow is squeezed hard on its way into the picture */;
    return mix(vec3(1), ice, slick.mul(0.95));
  }
  /** The sun and the sky in it. */
  shine({ ice: { on, dust, line }, N, V, L, sun, lit }) {
    const out = vec3(0).toVar();
    If(on.greaterThan(0.003), () => {
      const nv = max(dot(N, V), 0.02), top = this.t.skyLight(vec3(0, 1, 0)).toVar(), ray = reflect(V.negate(), N).toVar(), film = pow(nv.oneMinus(), 5).mul(0.94).add(0.06).mul(line.mul(-0.6).add(1));
      // On a slope nothing stands before the sky but snow that is bright itself.
      // It keeps the brightness of the sky there and most of the colour of the light round it: with the warm edge of the sky in it, ice in the shade had brown stains.
      const there = this.t.skyAt(normalize(vec3(ray.x, max(ray.y, 0.10), ray.z))), light = c => dot(c, vec3(0.3, 0.55, 0.15)), much = light(there).div(light(top).max(1e-6)).min(2.2);
      out.assign(dull(top, 0.45).mul(much).mul(smoothstep(-0.05, 0.22, ray.y).mul(0.35).add(0.65)).mul(film));
      const h = normalize(L.add(V)), nh = max(dot(N, h), 0), nl = max(dot(N, L), 0), f = pow(max(dot(V, h), 0).oneMinus(), 5).mul(0.98).add(0.02), lobe = a2 => { const d = nh.mul(nh).mul(a2 - 1).add(1); return float(a2).div(d.mul(d)); };
      // Two shines: the hard one of the bare ice, and a wide dull one of all the scratches in it.
      const glare = lobe(0.006).mul(0.45).add(lobe(0.07).mul(0.75)).mul(float(0.5).div(mix(nl.mul(nv).mul(2), nl.add(nv), 0.11).max(0.004))).mul(f).mul(nl);
      out.addAssign(sun.mul(lit).mul(glare.mul(2.4).div(glare.mul(0.6).add(1))));
      out.mulAssign(on.mul(dust.mul(0.8).oneMinus()));
    });
    return out;
  }
}
