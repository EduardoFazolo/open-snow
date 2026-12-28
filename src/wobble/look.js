import { maps } from '../graphics.js'; // Low and Medium keep the near map in cells of 16 mm instead of 8, as wobble-fx does on a phone
import * as THREE from 'three/webgpu';
import { wgslFn, sampler, vec2, vec4 } from 'three/tsl';
import { uniform } from '../shared.js';
import { NOISE } from './noise.js';
import { PLACES } from './sky.js';
import { TILE } from './tiles.js';
import { OPEN } from './field.wgsl.js';
import { closeSpan, midSpan, wideSpan } from '../replay/snow-history.js';
// How the snow looks at one point of the picture: the port of ground.mjs of wobble-fx (MIT, see LICENSE). Its colours are those of light.js there; `scale` brings them to the brightness of this game.
const LARGE = TILE * 2.7, NONE = vec4(0), OPENLY = vec2(1);
export const NEAR = { size: 16, n: maps < 2 ? 1024 : 2048, sure: [5.4, 6.0] }, WIDE = { size: 128, n: maps < 2 ? 1024 : 2048, sure: [30, 50] }, VAST = { size: 512, n: maps < 2 ? 2048 : 4096, sure: [130, 236] }; // VAST: only the shape of the drifts, on beyond the maps that have light and tracks
// Broken snow on a ridden run (tools/bake_crumble.py: every lump laid down for itself): metres one square of the picture covers close by, and after how many metres all its sizes begin again together.
const CRUMBS = 2.25, ROUND = CRUMBS * 128, turnedOn = [0.28, 0.96];
const MIDDLE = 0.3702; // how high crystals lie on average, in their tile
const skylight = `
fn wbSkylight(facing: vec3<f32>, sun: vec3<f32>, t: texture_2d<f32>, s: sampler) -> vec3<f32> { return textureSampleLevel(t, s, wbSkyPlace(facing, sun), 0.0).rgb; }
${PLACES}
// How bright the snow glows on average where the sun meets the mountain this squarely. Small crumbs stand in a low sun, and light soaks through them: at 10 degrees twice as much comes back as from an even floor. Measured in the maps (tools/wobble/mean.mjs);
// without it the snow beyond them was a dark lilac band with a sharp border.
fn wbSoft(falls: f32) -> f32 { return 0.5 * (falls + sqrt(falls * falls + 0.0009)); }
fn wbSoaks(falls: f32) -> vec3<f32> { let x = wbSoft(falls); let more = 0.4655 * (1.0 - exp(-pow(x / 0.1613, 1.5))) * exp(-max(0.0, x - 0.2823) / 0.2374); return vec3<f32>(x) + more * (1.0 + vec3<f32>(-0.19, 0.0, 0.20) * exp(-x / 0.15)); }`;
// How much of the sun rough ice mirrors into the eye (GGX), in the measure of the light that falls on it. n: where the snow faces, v: to the eye, l: to the sun, a2: how rough.
// Shade beside sunny snow is pale and full of light: what the sun sends into the snow comes out again next to it, and the slopes round about shine into it. much: 0 where the whole picture lies in the shade and the camera has opened already.
const GLOSS = `fn wbPale(much: f32) -> vec3<f32> { return vec3<f32>(1.0) + much * vec3<f32>(1.95, 1.12, 0.50); }
fn wbGloss(n: vec3<f32>, v: vec3<f32>, l: vec3<f32>, a2: f32) -> f32 { let h = normalize(v + l + vec3<f32>(0.0, 1e-5, 0.0)); let nh = max(0.0, dot(n, h)); let nl = max(0.0, dot(n, l)); let nv = max(0.05, dot(n, v)); let b = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (b * b) * (0.02 + 0.98 * pow(1.0 - clamp(dot(v, h), 0.0, 1.0), 5.0)) * 0.5 * nl / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2) + 1e-4); }`;
// near: the place counted from the camera. slope: how the mountain leans there. lit: how much sun reaches it past mountains, trees and him.
// own: snow that hands have shaped (src/handsnow/) brings its own direction and, in given, how much sun and sky it sees; w: 1 there. Elsewhere given.y is the sky it leaves to the ground beside it. ball: one he rolls, from the camera, with its radius. ice: how scraped ice leans, w: how much of it is bare (src/snow/ice.js).
const look = wgslFn(`fn wbLook(near: vec3<f32>, far: f32, dx: vec3<f32>, dy: vec3<f32>, slope: vec2<f32>, lit0: f32, sun: vec3<f32>, sunColor: vec3<f32>, mids: vec4<f32>, rings: vec4<f32>, vast: vec4<f32>, a11: vec3<f32>, a30: vec3<f32>, t1: vec4<f32>, t2: vec4<f32>, t3: vec4<f32>, world: vec2<f32>, grain: f32, probe: f32, shadeAt: vec4<f32>, own: vec4<f32>, given: vec2<f32>, ball: vec4<f32>, ice: vec4<f32>, off1: vec4<f32>, off2: vec4<f32>, velvet: vec4<f32>, wet: f32, run: f32, used: f32, crumbsAt: vec4<f32>, s: sampler,
  crystals: texture_2d<f32>, clods: texture_2d<f32>, nd: texture_2d<f32>, nl: texture_2d<f32>, ng: texture_2d<f32>, wd: texture_2d<f32>, wl: texture_2d<f32>, wg: texture_2d<f32>, sky: texture_2d<f32>, cast1: texture_2d<f32>, fd: texture_2d<f32>, o1: texture_2d<f32>, o2: texture_2d<f32>, o3: texture_2d<f32>, heap: texture_2d<f32>) -> vec3<f32> {
  let p = near.xz; let bare = 1.0 - 0.75 * ice.w; var lit = lit0; if (shadeAt.w > 0.0) { let c = (p - shadeAt.xy) * shadeAt.z; if (all(c > vec2<f32>(0.0)) && all(c < vec2<f32>(1.0))) { lit *= mix(1.0, textureSampleLevel(cast1, s, c, 0.0).r, shadeAt.w); } } // the cloud he throws up darkens the snow under it
  let en = max(abs(p.x - mids.x), abs(p.y - mids.y)); let ew = max(abs(p.x - mids.z), abs(p.y - mids.w));
  let kn = 1.0 - smoothstep(${NEAR.sure[0] - 2.4}, ${NEAR.sure[1].toFixed(1)}, en); let kw = 1.0 - smoothstep(${WIDE.sure[0]}.0, ${WIDE.sure[1]}.0, ew);
  // The mountain itself with its drifts, where no map of light lies: open to the sun, and to as much sky as its own slope leaves.
  var lean = slope; if (kw < 1.0) { let kf = 1.0 - smoothstep(${VAST.sure[0]}.0, ${VAST.sure[1]}.0, max(abs(p.x - vast.x), abs(p.y - vast.y))); if (kf > 0.0) { lean += kf * textureSampleGrad(fd, s, p / ${VAST.size}.0 + vast.zw, dx.xz / ${VAST.size}.0, dy.xz / ${VAST.size}.0).yz; } }
  // Whoever rode here before him: beyond the near map their tracks, heaps and lumps come from pictures of their own, each coarser and wider.
  var was = vec4<f32>(0.0); if (kn < 1.0 && en < 250.0 && off2.z > 0.0) { was = wbBefore(p, en, clamp(sqrt(max(length(dx.xz) * length(dy.xz), 1e-8)), 0.0001, 0.0045 * far + 0.003), off1, off2, s, o1, o2, o3) * bare; }
  let mountain = lean; lean += was.xy;
  let steep = atan(length(mountain)) / 3.14159; var detail = vec4<f32>(lean, 0.0, was.z); let up0 = normalize(vec3<f32>(-lean.x, 1.0, -lean.y)); var light = vec4<f32>(1.0, 0.0, 0.0, 0.972 * (1.0 - steep)); var glow = vec4<f32>(wbSoaks(dot(up0, sun)), 1.0 - steep);
  if (kw > 0.0 && kn < 1.0) { let uv = p / ${WIDE.size}.0 + rings.zw; let gx = dx.xz / ${WIDE.size}.0; let gy = dy.xz / ${WIDE.size}.0; var d = textureSampleGrad(wd, s, uv, gx, gy); let free = 1.0 - smoothstep(0.0, 0.3, -d.w); d = vec4<f32>(d.xy + was.xy * free, d.z, max(max(d.w, 0.0), was.z * free)); was.w *= mix(1.0, free, kw); if (ice.w > 0.01) { d = mix(textureSampleLevel(wd, s, uv, 1.6), d, bare); } detail = mix(detail, d, kw); var l = textureSampleLevel(wl, s, uv, 0.0); l.r = wbOpen(l.r); light = mix(light, l, kw); glow = mix(glow, textureSampleLevel(wg, s, uv, 0.0), kw); }
  if (kn > 0.0) { let uv = p / ${NEAR.size}.0 + rings.xy; let gx = dx.xz / ${NEAR.size}.0; let gy = dy.xz / ${NEAR.size}.0; var d = textureSampleGrad(nd, s, uv, gx, gy); if (ice.w > 0.01) { d = mix(textureSampleLevel(nd, s, uv, 5.6), d, bare); } detail = mix(detail, d, kn); var l = textureSampleLevel(nl, s, uv, 0.0); l.r = wbOpen(l.r); light = mix(light, l, kn); glow = mix(glow, textureSampleLevel(ng, s, uv, 0.0), kn); }
  // The smallest waves of the wind (drift, 13.0) are too fine for the wide map: where the near one ends they are worked out for each point, as long as one can see them.
  let sees = (1.0 - kn) * smoothstep(0.036, 0.016, sqrt(length(dx.xz) * length(dy.xz)));
  if (sees > 0.01) { let q = world * 13.0; let n0 = wbLayered(q, 3); detail = vec4<f32>(detail.xy + sees * 0.0020 / 0.012 * vec2<f32>(wbLayered(q + vec2<f32>(0.156, 0.0), 3) - n0, wbLayered(q + vec2<f32>(0.0, 0.156), 3) - n0), detail.zw); }
  detail = vec4<f32>(detail.xy + ice.xy, detail.z, detail.w * bare); // skis have scraped it down to the ice: what stood on it is gone but for a breath, the mounds stay
  let worn1 = run * used * (1.0 - own.w); // packed and swept: no standing crumbs for a low sun to soak through
  // A ridden run is broken snow, swept aside by every track (src/replay/snow-history.js says how much lies where; beyond its maps the run as a whole does). Crumbs are shape: they lean, hide the sun from each other and from the floor beside them.
  var hides = 0.0; var heaped1 = 0.0; var under = detail.xy; let broken = run * mix(clamp(detail.w, 0.0, 1.0), 0.5 * used, smoothstep(120.0, 240.0, en)) * (1.0 - own.w);
  if (broken > 0.02 || (run > 0.02 && detail.w > 0.01)) { // what throws its shade here lies a hand towards the sun: on a swept floor that is the torn edge beside it
    var beside = broken; if (kn > 0.5) { beside = max(broken, run * clamp(textureSampleLevel(nd, s, (p + sun.xz / max(length(sun.xz), 1e-3) * 0.035) / ${NEAR.size}.0 + rings.xy, 1.0).w, 0.0, 1.0)); }
    let c = wbCrumbs(p, world, dx.xz, dy.xz, broken, beside, slope, sun, crumbsAt, heap, s); detail = vec4<f32>(detail.xy + c.xy, detail.z, detail.w * (1.0 - 0.85 * run)); hides = c.z; heaped1 = min(c.w, 1.0); light.a *= mix(1.0, 0.62 + 0.62 * smoothstep(0.96, 1.42, c.w), heaped1) * (1.0 - 0.10 * c.z); }
  if (own.w > 0.5) { let away1 = wbSoft(dot(own.xyz, sun)); detail = vec4<f32>(0.0, 0.0, 0.0, 0.42); light = vec4<f32>(given.x, 0.0, 0.0, 0.972 * pow(clamp(given.y, 0.0, 1.0), 1.7)); glow = vec4<f32>(vec3<f32>(away1 * given.x) + (1.0 - given.x) * vec3<f32>(0.012, 0.03, 0.06), given.y); } else { light.a *= given.y; }
  if (ball.w > 0.0) { let to = ball.xyz - near; let apart = max(length(to), ball.w); light.a *= 1.0 - 0.92 * (ball.w / apart) * (ball.w / apart) * clamp(to.y / apart * 0.7 + 0.5, 0.0, 1.0); }
  if (probe > 0.5) { let g = 0.35 * sunColor; if (probe < 1.5) { return g * light.r; } if (probe < 2.5) { return g * lit; } if (probe < 3.5) { return g * glow.rgb; } if (probe < 4.5) { return g * light.a; } return g * (0.5 + detail.z * 2.0); }
  let view = -near / far; let up = select(normalize(vec3<f32>(-detail.x, 1.0, -detail.y)), own.xyz, own.w > 0.5);
  // The crust from above, and from the side where the snow is steep, so it never stretches. Crumbs carry the crust of the ground they lie on: laid from every side of every crumb it cost more than they do.
  let plain = select(up, normalize(vec3<f32>(-under.x, 1.0, -under.y)), hides + heaped1 > 0.0); let clods1 = worn1 * lit < 0.5; let grainy = 1.0 - smoothstep(0.35, 0.6, worn1) * smoothstep(4.0, 7.0, far); /* packed by hundreds of skis a run has no crystals to be seen from further off */ var sides = pow(abs(plain), vec3<f32>(5.0)) * vec3<f32>(1.0, 1.6, 1.0); sides /= sides.x + sides.y + sides.z; var tip = vec3<f32>(0.0); var pits = select(0.0, ${MIDDLE}, grainy < 0.02); let rough = detail.w;
  if (sides.y > 0.03 && grainy > 0.02) { let c = wbCrust(near.xz, dx.xz, dy.xz, rough, clods1, a11.xz, a30.xz, t1.xy, t1.zw, velvet.xy, crystals, clods, s); tip += sides.y * vec3<f32>(c.x, 0.0, c.y); pits += sides.y * c.z; }
  if (sides.x > 0.03 && grainy > 0.02) { let c = wbCrust(near.zy, dx.zy, dy.zy, rough, clods1, a11.zy, a30.zy, t2.xy, t2.zw, velvet.xy, crystals, clods, s); tip += sides.x * vec3<f32>(0.0, c.y, c.x); pits += sides.x * c.z; }
  if (sides.z > 0.03 && grainy > 0.02) { let c = wbCrust(near.xy, dx.xy, dy.xy, rough, clods1, a11.xy, a30.xy, t3.xy, t3.zw, velvet.xy, crystals, clods, s); tip += sides.z * vec3<f32>(c.x, c.y, 0.0); pits += sides.z * c.z; }
  tip *= grainy; let patchy = 0.62 + 0.55 * smoothstep(-0.5, 0.6, wbLayered(world * 0.9 + 11.0, 2)); let close = smoothstep(0.95, 0.35, far); let fine = normalize(up - tip * grain * patchy * (1.0 + 0.35 * close) * (1.0 - 0.45 * worn1));
  pits = mix(1.0, mix(0.50 + 0.84 * pits, 0.40 + 1.02 * pits, close), grain * 0.85 * patchy);
  let open1 = light.r * lit * smoothstep(0.10, 0.30, light.a) * (1.0 - 0.82 * hides) * (1.0 + 0.4 * heaped1); /* as much light meets broken snow as the floor beside it: what the shaded sides lack, the sunny ones have more */ let faces = dot(fine, sun); let meets = dot(up, sun); let whole = mix(wbSoft(meets), max(0.0, meets), max(kn, kw));
  // Light runs a centimetre through loose snow before it comes out again: the tufts of calm snow never fall apart into lit and unlit spots, as hard crumbs do.
  let tuft = whole * (1.0 + tanh(0.8 * (faces - meets) / (whole + 0.16))); let hard1 = mix(tuft, mix(wbSoft(faces), max(0.0, faces), max(kn, kw)), smoothstep(0.15, 0.6, rough)); let level = max(sun.y, 0.06); let soft1 = level * 4.1 * pow(smoothstep(-2.4, 4.2, faces / level), 2.15); /* light goes round inside a crumb: it has half tones, not one white and one black side */ let lands = mix(hard1, soft1, heaped1 * lit) * open1;
  // A swept floor is packed and even: it throws the low sun on, away from it, and seen with the sun behind him it is greyer than the crumbs.
  let flat2 = 1.0 - 0.52 * worn1 * (1.0 - heaped1) * smoothstep(0.8, -0.2, dot(-view, sun));
  let soaked = glow.rgb * mix(vec3<f32>(1.0), vec3<f32>(0.42, 0.40, 0.52) * (1.0 + 0.5 * clamp(faces / level, -1.6, 1.0)), heaped1 * worn1) * (1.0 - 0.3 * worn1) * flat2 * (1.0 - 0.7 * hides) * mix(vec3<f32>(0.60, 0.78, 1.38), vec3<f32>(1.0), min(1.0, open1 * 2.0)); // what soaks through to the shaded side has lost its red on the way
  var arrives = mix(vec3<f32>(lands * flat2), soaked * lit, vec3<f32>(0.50, 0.56, 0.64) * (1.0 - 0.5 * worn1)); arrives *= 0.90 - 0.14 * pow(max(0.0, dot(-view, sun)), 4.0); // towards the sun it is the shine below that brightens it, not a wash over everything
  light.a *= clamp(1.0 + was.w * (1.0 - kn), 0.55, 1.2);
  let bounces = vec3<f32>(light.a) / (1.0 - vec3<f32>(0.68, 0.80, 0.91) * (1.0 - light.a)); // between snow walls light goes round many times, and each time a little red is lost first
  let turns = smoothstep(0.15, 0.85, light.a) * select(mix(0.5, 1.0, lit), 0.45, own.w > 0.5); // the picture of the sky has sunlit ground below: turned all the way to it, the sides of a heap or of a footprint in the shade were brown
  let fromSky = wbSkylight(normalize(mix(vec3<f32>(0.0, 1.0, 0.0), fine, turns)), sun, sky, s) * bounces;
  // Between crumbs and in a swept track shade is grey, not blue: sunlit snow lies all round it.
  let near1 = worn1 * lit; let grey1 = dot(fromSky, vec3<f32>(0.25, 0.6, 0.15)); let filled1 = mix(fromSky, mix(vec3<f32>(1.05, 0.955, 0.93), vec3<f32>(0.94, 0.985, 1.11), max(heaped1, hides)) * grey1, near1 * (0.46 + 0.3 * (1.0 - smoothstep(0.0, 0.22, lands))));
  // Beside what hands have shaped lies snow in the same shade, no sunlit plain: a side sees half the sky and is darker than the top, one that hangs over darker still. Level it is 1, so there is no edge to the ground.
  let form = select(1.0, 0.34 + 0.66 * pow(max(up.y, 0.0), 1.5) + 0.12 * min(up.y, 0.0), own.w > 0.5);
  // The sky is brighter towards the sun and the sunlit mountains there, darker behind: mounds in the shade keep a light and a dark side. Only what stands out of the mountain counts, or whole slopes would turn dark.
  let bare1 = vec3<f32>(-slope.x, 1.0, -slope.y) / sqrt(1.0 + dot(slope, slope)); let from1 = sun.xz / max(length(sun.xz), 1e-4); let side1 = select(clamp(1.0 + off2.w * dot(up.xz - bare1.xz, from1), 0.45, 1.7) * exp(clamp(velvet.z * dot(fine - up, vec3<f32>(0.51 * from1.x, 0.86, 0.51 * from1.y)), -0.7, 0.5)), 1.0, own.w > 0.5); // and so does every tuft of the skin by its own tilt: in the shade too no spot is smooth
  // The wet shine: every crystal is ice, and seen flat towards a low sun ice mirrors. One wide soft band that follows the forms, and close by the crystals break it into points. Where the wind has packed the snow it shines more, broken snow hardly.
  let packed = mix(1.0, 0.55 + 0.9 * smoothstep(-0.35, 0.5, wbLayered(world * 0.13 + 5.0, 2)), smoothstep(700.0, 300.0, far)) * (1.0 - 0.75 * rough); let point = sqrt(length(dx) * length(dy)); let single = smoothstep(0.006, 0.0015, point);
  let gloss = wet * open1 * packed * (wbGloss(normalize(mix(up, fine, 0.25)), view, sun, 0.15 + 0.05 * smoothstep(40.0, 600.0, far)) * (1.0 - 0.35 * single) + 0.55 * single * wbGloss(fine, view, sun, 0.035));
  let pale1 = mix(wbPale(velvet.w), vec3<f32>(1.0), smoothstep(0.0, 0.22, wbSoft(dot(up, sun)) * open1));
  return (arrives * sunColor + filled1 * form * side1 * mix(pale1, vec3<f32>(1.0), near1)) * pits * mix(vec3<f32>(0.91, 0.94, 0.97), vec3<f32>(0.935, 0.932, 0.955), near1) + gloss * sunColor;
}
${GLOSS}
${OPEN}
// x, y: slope of their snow. z: how much broken snow lies there. w: how much more or less of the sky it sees than the snow round it. Where many grooves share one point of the picture, each counts for more, or a run looked untouched from thirty metres on.
fn wbBefore(p: vec2<f32>, e: f32, pm: f32, off1: vec4<f32>, off2: vec4<f32>, s: sampler, o1: texture_2d<f32>, o2: texture_2d<f32>, o3: texture_2d<f32>) -> vec4<f32> {
  let mid = smoothstep(7.5, 15.5, e); let far = smoothstep(23.0, 54.0, e); var o = vec4<f32>(0.0);
  if (mid < 1.0) { let u = p / ${closeSpan}.0 + off1.xy; let l = clamp(log2(pm * f32(textureDimensions(o1).x) / ${closeSpan}.0), 0.0, 4.0); let h = textureSampleLevel(o1, s, u, l); let r = textureSampleLevel(o1, s, u, min(4.0, l + 2.0)); o += wbTold(h, r, 1.0 + 0.35 * l, 1.0) * (1.0 - mid); }
  if (mid > 0.0 && far < 1.0) { let u = p / ${midSpan}.0 + off1.zw; let l = clamp(log2(pm * f32(textureDimensions(o2).x) / ${midSpan}.0), 0.0, 4.0); let h = textureSampleLevel(o2, s, u, l); let r = textureSampleLevel(o2, s, u, min(4.0, l + 2.0)); o += wbTold(h, r, 1.6 + 0.5 * l, 1.6) * mid * (1.0 - far); }
  if (far > 0.0) { let u = p / ${wideSpan}.0 + off2.xy; let l = clamp(log2(pm * f32(textureDimensions(o3).x) / ${wideSpan}.0), 0.0, 4.0); let h = textureSampleLevel(o3, s, u, l); let r = textureSampleLevel(o3, s, u, min(4.0, l + 2.0)); o += wbTold(h, r, 3.6 + 1.0 * l, 2.4) * far; }
  return o * off2.z * (1.0 - smoothstep(132.0, 247.0, e));
}
fn wbTold(h: vec4<f32>, round1: vec4<f32>, tall: f32, deep: f32) -> vec4<f32> { return vec4<f32>((h.xy - 0.502) * tall, clamp(2.2 * (h.w - 0.5), 0.0, 1.0), clamp(deep * (2.0 * (h.z - round1.z) + 0.9 * (h.w - round1.w)), -0.4, 0.25)); }
// x, y: how the crumbs lean (rise per metre), z: how much of the sun they hide here, w: how much of this spot is crumb, and above 1 how high it stands: deep between them little sky is left. From further off their forms are the same picture laid larger, always as fine as one still sees: clumps of clumps, so the run stays grainy and comes apart into crumbs without a jump.
fn wbCrumbs(p: vec2<f32>, world: vec2<f32>, dx: vec2<f32>, dy: vec2<f32>, much: f32, beside: f32, slope: vec2<f32>, sun: vec3<f32>, at: vec4<f32>, t: texture_2d<f32>, s: sampler) -> vec4<f32> {
  let long1 = max(length(dx), length(dy)); let short1 = max(min(length(dx), length(dy)), 1e-5); let turned = wbWave(world * 0.31) > 0.0;
  /* Crumbs stand up: from the side one still sees them round, where a flat picture of them would shrink to streaks. So the further they lie, the longer they are laid along his line of sight, in steps that fade into each other and in directions fixed to the ground: nothing swims as he rides. */
  let e1 = clamp(log2(long1 / short1 * 0.9), 0.0, 3.6); let e0 = floor(e1); let ef = smoothstep(0.35, 0.65, e1 - e0); let pm = sqrt(short1 * max(short1, long1 * exp2(-e1)));
  let clump = textureSampleLevel(t, s, (p.yx + at.yx) / 19.2 + 0.13, max(4.3, log2(pm * 80.0))).z; // it lies in heaps a hand or two wide, and here and there in larger pieces
  let k = clamp(log2(pm / 0.0056), 0.0, 6.0) + 2.3 * smoothstep(0.27, 0.45, clump + 0.10 * smoothstep(0.62, 0.9, much)); let some = clamp(vec2<f32>(much, beside) * (0.92 + 1.4 * clump), vec2<f32>(0.0), vec2<f32>(1.0)); let k0 = floor(k); let f = smoothstep(0.35, 0.65, k - k0);
  let flat1 = max(length(sun.xz), 1e-3); let way0 = sun.xz / flat1; let rise = max(0.05, sun.y / flat1 - dot(slope, way0));
  let a1 = atan2(p.y, p.x) / 0.3926991 + 32.0; let a0 = floor(a1); let af = smoothstep(0.35, 0.65, a1 - a0); var o = vec4<f32>(0.0);
  // Where one step passes into the next, heap after heap goes over, each as a whole and the highest last: two layings faded into each other are soft, and cost twice.
  let hq = (p + at.xy) / 7.2 + 0.27; let heap1 = textureSampleLevel(t, s, hq, max(1.0, log2(pm * 213.0))).xyz; let next = step(vec3<f32>(0.1 + 0.8 * smoothstep(0.06, 0.36, heap1.z)), vec3<f32>(ef, select(af, 0.0, e1 < 0.5), f));
  let shrink = 1536.0 * pm; let lows = 0.55 * pow(1.0 - some, vec2<f32>(1.7));
  let m = e0 + next.x; var c = vec2<f32>(1.0, 0.0); var u = p + at.xy;
  if (m > 0.5) { let r = (a0 + next.y) * 0.3926991; c = vec2<f32>(cos(r), sin(r)); u = wbInto(world, c); } else if (turned) { c = vec2<f32>(${turnedOn[0]}, -${turnedOn[1]}); u = wbInto(p, c) + at.zw; }
  let size = 1.0 / (${CRUMBS} * exp2(k0 + next.z)); u *= vec2<f32>(exp2(-m), 1.0) * size; let way = wbInto(way0, c); let lod = max(0.0, log2(shrink * size));
  let h = textureSampleLevel(t, s, u, lod).xyz; let here = max(h.z - lows.x, 0.0);
  /* two looks towards the sun: does something stand in its way? */
  let d0 = max(0.0016, pm * 0.8 * size); let d3 = d0 * vec2<f32>(1.5, 5.0);
  let up3 = vec2<f32>(textureSampleLevel(t, s, u + way * d3.x, lod).z, textureSampleLevel(t, s, u + way * d3.y, lod + 0.8).z) - lows.y - here - rise / 0.0156 * d3;
  let lies = smoothstep(-0.01, 0.04, h.z - lows.x); let lean1 = (h.xy - 0.502) * 8.4 * lies * exp2(-0.05 * (k0 + next.z));
  o = vec4<f32>(c.x * lean1.x - c.y * lean1.y, c.y * lean1.x + c.x * lean1.y, smoothstep(-0.03, 0.16, max(up3.x, up3.y)), lies * (1.0 + here));
  /* and they lie in heaps a hand wide, with a sunny and a shaded side of their own */
  let round1 = 1.0 - 0.85 * smoothstep(1.2, 2.6, e1); let there = smoothstep(0.15, 0.7, some.x) * min(o.w, 1.0) * round1;
  o = vec4<f32>(o.xy + (heap1.xy - 0.502) * 8.0 * 0.8 * there, o.z, o.w + 0.5 * there * (heap1.z - 0.19));
  return o;
}
fn wbInto(p: vec2<f32>, c: vec2<f32>) -> vec2<f32> { return vec2<f32>(c.x * p.x + c.y * p.y, c.x * p.y - c.y * p.x); }
fn wbTurn(p: vec2<f32>) -> vec2<f32> { return vec2<f32>(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y); }
fn wbCrust(p: vec2<f32>, dx: vec2<f32>, dy: vec2<f32>, rough: f32, lumpy: bool, a: vec2<f32>, b: vec2<f32>, c: vec2<f32>, d: vec2<f32>, velvet: vec2<f32>, crystals: texture_2d<f32>, clods: texture_2d<f32>, s: sampler) -> vec3<f32> {
  let q = wbTurn(p); let qx = wbTurn(dx); let qy = wbTurn(dy);
  // Where one point of the picture covers a whole tile, all that is left of it is its middle: no need to look.
  let short1 = min(length(dx), length(dy)); let mean = vec4<f32>(0.0, 0.0, ${MIDDLE}, 0.0); var lumps = vec2<f32>(0.0); var ice = mean; var more = mean;
  if (short1 < 1.1 && lumpy) { let t = textureSampleGrad(clods, s, p / 1.1 + a, dx / 1.1, dy / 1.1); lumps = (t.xy * 0.47 * rough + t.zw * velvet.x * (1.0 - 0.6 * rough)) * smoothstep(1.1, 0.7, short1); }
  if (short1 < 0.41 && lumpy) { let t = textureSampleGrad(clods, s, q / 0.41 + c, qx / 0.41, qy / 0.41); lumps += (t.xy * 0.31 * rough + t.zw * velvet.y * (1.0 - 0.6 * rough)) * smoothstep(0.41, 0.26, short1); }
  if (short1 < ${TILE}) { ice = mix(mean, textureSampleGrad(crystals, s, p / ${TILE} + b, dx / ${TILE}, dy / ${TILE}), smoothstep(${TILE}, ${TILE * 0.6}, short1)); }
  if (short1 < ${LARGE.toFixed(3)}) { more = mix(mean, textureSampleGrad(crystals, s, q / ${LARGE.toFixed(3)} + d, qx / ${LARGE.toFixed(3)}, qy / ${LARGE.toFixed(3)}), smoothstep(${LARGE.toFixed(3)}, ${(LARGE * 0.6).toFixed(3)}, short1)); }
  let keep = clamp(sqrt(max(length(dx), length(dy)) / ${TILE} * 1024.0), 1.0, 2.6); // seen from further off crystals blur into an even surface; real snow stays grainy, so the smaller they get the more each one counts
  return vec3<f32>(lumps - ice.xy * 0.46 * keep - more.xy * (0.10 + 0.30 * rough) * keep, mix(ice.z, more.z, 0.15 + 0.3 * rough));
}
${skylight}
${NOISE}`);
/** The same beyond every map and every crystal one could still see (from 900 m on): only slope, sun and sky. */
const away = wgslFn(`fn wbAway(near: vec3<f32>, far: f32, slope: vec2<f32>, lit: f32, sun: vec3<f32>, sunColor: vec3<f32>, grain: f32, wet: f32, pale: f32, s: sampler, sky: texture_2d<f32>) -> vec3<f32> {
  let steep = atan(length(slope)) / 3.14159; let up = normalize(vec3<f32>(-slope.x, 1.0, -slope.y)); let seen = 0.972 * (1.0 - steep); let square = dot(up, sun); let falls = wbSoft(square); let open1 = lit * smoothstep(0.10, 0.30, seen);
  let soaked = wbSoaks(square) * mix(vec3<f32>(0.60, 0.78, 1.38), vec3<f32>(1.0), min(1.0, open1 * 2.0)); var arrives = mix(vec3<f32>(falls * open1), soaked * lit, vec3<f32>(0.50, 0.56, 0.64)); arrives *= 0.90 - 0.14 * pow(max(0.0, dot(near / far, sun)), 4.0);
  let bounces = vec3<f32>(seen) / (1.0 - vec3<f32>(0.68, 0.80, 0.91) * (1.0 - seen)); let fromSky = wbSkylight(normalize(mix(vec3<f32>(0.0, 1.0, 0.0), up, smoothstep(0.15, 0.85, seen))), sun, sky, s) * bounces;
  return (arrives * sunColor + fromSky * mix(wbPale(pale), vec3<f32>(1.0), smoothstep(0.0, 0.22, falls * open1))) * mix(1.0, 0.50 + 0.84 * ${MIDDLE}, grain * 0.85 * 0.85) * vec3<f32>(0.91, 0.94, 0.97) + wet * open1 * wbGloss(up, -near / far, sun, 0.20) * sunColor; }
${GLOSS}
${skylight}`);
const rise = wgslFn(`fn wbRise(p: vec2<f32>, gap: f32, mids: vec4<f32>, s: sampler, nd: texture_2d<f32>, wd: texture_2d<f32>) -> f32 {
  let en = max(abs(p.x - mids.x), abs(p.y - mids.y)); let ew = max(abs(p.x - mids.z), abs(p.y - mids.w)); let kn = 1.0 - smoothstep(${NEAR.sure[0]}, ${NEAR.sure[1].toFixed(1)}, en); let kw = 1.0 - smoothstep(${WIDE.sure[0]}.0, ${WIDE.sure[1]}.0, ew); var h = 0.0;
  if (kw > 0.0 && kn < 1.0) { h = kw * textureSampleLevel(wd, s, p / ${WIDE.size}.0, max(0.0, log2(gap * ${WIDE.n / WIDE.size}.0))).z; }
  if (kn > 0.0) { h = mix(h, textureSampleLevel(nd, s, p / ${NEAR.size}.0, max(0.0, log2(gap * NCELL))).z, kn); }
  return h; }`.replace('NCELL', (NEAR.n / NEAR.size).toFixed(1)));
// The mesh of the ground is far coarser than a cut edge: drawn alone it gave a steep wall teeth. From where it was hit the ray of the eye goes on, forwards or backwards, to where the snow really begins.
// q: that place from the camera, m: how high the mesh lies off the mountain there, d: way of the ray, slope: of the mountain. Gives the metres to go along the ray.
const hit = wgslFn(`fn wbHit(q: vec3<f32>, m: f32, d: vec3<f32>, slope: vec2<f32>, mids: vec4<f32>, rings: vec4<f32>, s: sampler, nd: texture_2d<f32>) -> f32 {
  let en = max(abs(q.x - mids.x), abs(q.z - mids.y)); if (en > ${NEAR.sure[0]}) { return 0.0; }
  let base = q.xz / ${NEAR.size}.0 + rings.xy; let way = d.xz / ${NEAR.size}.0; let level = clamp(log2(length(q) * 0.0011 * NCELL), 0.0, 4.0); let here = textureSampleLevel(nd, s, base, level); let e = here.xy - slope;
  if (abs(here.z - m) < max(0.002, 0.0006 * length(q)) && dot(e, e) < 0.12) { return 0.0; }
  let v = min(d.y - dot(slope, d.xz), -0.05); let flat1 = max(length(d.xz), 0.02); var b = -min(0.10 / -v, 0.22 / flat1); var a = b; var on = false; let fine = 0.8 / NCELL * exp2(level);
  for (var k = 0; k < 36; k++) { let gap = m + v * b - textureSampleLevel(nd, s, base + way * b, level).z; if (gap <= 0.0) { on = true; break; } a = b; b += (fine + 0.35 * gap) / max(flat1, -v); }
  if (!on || a == b) { return 0.0; }
  for (var k = 0; k < 6; k++) { let c = 0.5 * (a + b); if (m + v * c > textureSampleLevel(nd, s, base + way * c, level).z) { a = c; } else { b = c; } }
  return b * (1.0 - smoothstep(${NEAR.sure[0] - 0.6}, ${NEAR.sure[0]}, en)); }`.replaceAll('NCELL', (NEAR.n / NEAR.size).toFixed(1)));
const fract = v => v - Math.floor(v);
/** All numbers the look needs that change with the camera: where it stands in every tile, worked out exactly, because the mountain is kilometres wide. */
export class Look {
  mids = uniform(new THREE.Vector4()); // middles of both maps, counted from the camera
  world = uniform(new THREE.Vector4()); // the same in the world, for the shape
  rings = uniform(new THREE.Vector4());
  vast = uniform(new THREE.Vector4()); // the same for the drifts further off
  a11 = uniform(new THREE.Vector3());
  a30 = uniform(new THREE.Vector3());
  turned = [0, 1, 2].map(() => uniform(new THREE.Vector4()));
  sun = uniform(new THREE.Vector3(0, 1, 0));
  sunColor = uniform(new THREE.Vector3(1, 1, 1));
  scale = uniform(1); // from its brightness to the game's
  // Snow in shade is filled up: where the camera closes for slopes that face the sun, shade would sink to navy (55 77 122), and in wobble-fx it stays at 85 114 165. Snow takes these two instead of sunColor and scale: together they leave the sun as it is and give more of the sky.
  sunHere = uniform(new THREE.Vector3(1, 1, 1));
  filled = uniform(1);
  tinted = uniform(new THREE.Vector3(1, 1, 1)); // in a film: from the light of this sky to that of the film's
  level = this.filled.mul(this.tinted);
  fill(much, [r, g, b] = [1, 1, 1]) { this.tinted.value.set(r, g, b); const { x, y, z } = this.sunColor.value; this.sunHere.value.set(x / r, y / g, z / b).divideScalar(much); this.filled.value = this.scale.value * much; this.velvet.value.w = this.pale * Math.min(1, Math.max(0, (3 - much) / 1.4)); }
  grain = uniform(1);
  velvet = uniform(new THREE.Vector4(0.3, 0.2, 0.65, 0)); // the skin of calm snow: its tufts, large and small; how much each answers to the sky by its tilt; w: how pale the shade is, from `fill`
  pale = 1.1;
  wet = uniform(1.3); // how strongly snow shines towards a low sun
  probe = uniform(0); // to look for faults: 1 sun past the snow, 2 past everything else, 3 what soaks through, 4 sky seen, 5 height
  shadeAt = uniform(new THREE.Vector4()); // corner of the cloud's shade from the camera, 1 / its size, how strong
  ball = uniform(new THREE.Vector4()); // the ball he rolls, from the camera, and its radius (0: none): it hides sky from the snow round it
  used = uniform(0); crumbsAt = uniform(new THREE.Vector4()); // how broken the runs are at this hour, and where the camera stands in the picture of the crumbs, straight and turned
  off1 = uniform(new THREE.Vector4()); off2 = uniform(new THREE.Vector4(0, 0, 1, 2)); // where the camera stands in the pictures of earlier riders; z: how much of them is seen; w: how much brighter the side of the sun is for whatever lies in the shade
  constructor(maps) { this.maps = maps; } // { crystals, clods, nd, nl, ng, wd, wl, wg, sky, cast1, fd }: textures as nodes
  follow(cam, near, wide, vast) {
    const { x, y, z } = cam;
    this.mids.value.set(near.x - x, near.y - z, wide.x - x, wide.y - z);
    this.world.value.set(near.x, near.y, wide.x, wide.y);
    this.rings.value.set(fract(x / NEAR.size), fract(z / NEAR.size), fract(x / WIDE.size), fract(z / WIDE.size));
    const at = span => [fract(x / span), fract(z / span)]; this.off1.value.set(...at(closeSpan), ...at(midSpan)); this.off2.value.set(...at(wideSpan), this.off2.value.z, this.off2.value.w);
    this.vast.value.set(vast.x - x, vast.y - z, fract(x / VAST.size), fract(z / VAST.size));
    const round = v => v - Math.floor(v / ROUND) * ROUND, [c, d] = turnedOn; this.crumbsAt.value.set(round(x), round(z), round(c * x - d * z), round(d * x + c * z));
    this.a11.value.set(fract(x / 1.1), fract(y / 1.1), fract(z / 1.1));
    this.a30.value.set(fract(x / TILE), fract(y / TILE), fract(z / TILE));
    [[x, z], [z, y], [x, y]].forEach(([a, b], i) => { const u = 0.8 * a - 0.6 * b, v = 0.6 * a + 0.8 * b; this.turned[i].value.set(fract(u / 0.41), fract(v / 0.41), fract(u / LARGE), fract(v / LARGE)); });
  }
  /** For the shape of the ground: how far the snow stands off the mountain at p. */
  rise(p, gap, by) { return rise({ p, gap, mids: this.world, s: sampler(by), nd: this.maps.nd, wd: this.maps.wd }); }
  /** How far the eye's ray goes on from the mesh to the snow. */
  hit(near, m, way, slope, by) { return hit({ q: near, m, d: way, slope, mids: this.mids, rings: this.rings, s: sampler(by), nd: this.maps.nd }); }
  /** For its colour. near3: the place from the camera; dx, dy: one point of the picture across and down. */
  color({ near3, away: outside, far, dx, dy, slope, lit, world, own = NONE, given = OPENLY, ice = NONE, run = 0, grain = this.grain, by }) {
    const { maps, turned } = this;
    if (outside) return away({ near: near3, far, slope, lit, sun: this.sun, sunColor: this.sunHere, grain: this.grain, wet: this.wet, pale: this.velvet.w, s: sampler(by), sky: maps.sky }).mul(this.level);
    return look({ near: near3, far, dx, dy, slope, lit0: lit, sun: this.sun, sunColor: this.sunHere, mids: this.mids, rings: this.rings, vast: this.vast, a11: this.a11, a30: this.a30, t1: turned[0], t2: turned[1], t3: turned[2], world, grain, probe: this.probe, shadeAt: this.shadeAt, own, given, ice, ball: this.ball, off1: this.off1, off2: this.off2, velvet: this.velvet, wet: this.wet, run, used: this.used, crumbsAt: this.crumbsAt, s: sampler(by), ...maps }).mul(this.level);
  }
}
export const squeeze = wgslFn(`fn wbSqueeze(c: vec3<f32>, by: vec4<f32>) -> vec3<f32> { let x = pow(max(c, vec3<f32>(0.0)), vec3<f32>(by.x)); let y = min(vec3<f32>(1.0), by.z * x / (x + by.y)); return mix(12.92 * y, 1.055 * pow(y, vec3<f32>(1.0 / 2.4)) - 0.055, step(vec3<f32>(0.0031308), y)); }`);
const RICH = 0.55; // how much more colour the sky of a clear day has, for the eye only (what it throws on the snow stays): a camera and an eye see it so, and worked out from air alone it was grey beside the films, and with the colour alone violet: a little green (measured on his film: green 0.4 to 0.5 of blue). By day the far edge of it is pale, not peach
/** The picture of the sky, mixed by hand from its four nearest points: the ground has no sampler to spare. */
export const skyColor = wgslFn(`fn wbSkyColor(way: vec3<f32>, sun: vec3<f32>, t: texture_2d<f32>) -> vec3<f32> {
  let q = wbSkyPlace2(way, sun) * 256.0 - 0.5; let f = fract(q); let a = vec2<i32>(floor(q));
  let c = mix(mix(textureLoad(t, a, 0), textureLoad(t, a + vec2<i32>(1, 0), 0), f.x), mix(textureLoad(t, a + vec2<i32>(0, 1), 0), textureLoad(t, a + vec2<i32>(1, 1), 0), f.x), f.y);
  let grey = vec3<f32>(dot(c.rgb, vec3<f32>(0.2126, 0.7152, 0.0722))); let blue = smoothstep(0.02, 0.5, 1.0 - c.r / max(c.b, 1e-9));
  return max(c.rgb * 0.2, mix(grey, c.rgb, mix(1.0, mix(0.35, ${1 + RICH}, blue), c.a))) * mix(vec3<f32>(1.0), mix(vec3<f32>(0.90, 1.0, 1.10), vec3<f32>(1.05, 1.16, 0.98), blue), c.a); }
${PLACES.replace('wbSkyPlace', 'wbSkyPlace2')}`);
/** Thin cloud far up, combed into streaks by the wind; it glows with the light that passes through it (sky.mjs there). color: the sky behind it; much: 0 none. */
export const streaks = wgslFn(`fn wbStreaks(color: vec3<f32>, way: vec3<f32>, sun: vec3<f32>, sunColor: vec3<f32>, much: f32, clock: f32) -> vec3<f32> {
  if (much <= 0.0 || way.y < 0.02) { return color; }
  let q = way.xz / (way.y + 0.10); let p = vec2<f32>(0.86 * q.x - 0.51 * q.y + clock * 0.002, 0.51 * q.x + 0.86 * q.y);
  let bend = wbLayered(p * 0.55 + 3.0, 3); let bands = wbLayered(vec2<f32>(p.x * 0.42 + bend * 0.8, p.y * 1.9 + bend * 1.3), 5); let fine = wbLayered(vec2<f32>(p.x * 1.6 + bend * 2.0, p.y * 9.0), 4);
  let cloud = smoothstep(0.02, 0.62, bands + 0.34 * fine) * smoothstep(0.02, 0.16, way.y) * much; let toward = max(0.0, dot(way, sun));
  return mix(color, color * 0.82 + sunColor * (0.042 + 0.085 * pow(toward, 3.0) + 0.5 * pow(toward, 60.0) + 0.09 * smoothstep(0.09, 0.03, sun.y)), cloud * 0.75); }
${NOISE}`);
/** Ice in the air round the sun: a faint pillar over it and a soft glow. His ring at 22 degrees and its two bright spots are left out. */
export const haze = wgslFn(`fn wbHaze(way: vec3<f32>, sun: vec3<f32>, sunColor: vec3<f32>, night: f32) -> vec3<f32> {
  let apart = degrees(acos(clamp(dot(way, sun), -1.0, 1.0))); if (apart > 60.0) { return vec3<f32>(0.0); }
  let here = normalize(way.xz + 1e-5); let there = normalize(sun.xz + 1e-5); let height = degrees(asin(clamp(way.y, -1.0, 1.0)) - asin(clamp(sun.y, -1.0, 1.0))); let around = degrees(acos(clamp(dot(here, there), -1.0, 1.0)));
  let pillar = exp(-(around / 0.6) * (around / 0.6)) * exp(-abs(height) * 0.30) * smoothstep(-1.5, 1.0, height);
  return (pillar * 0.10 + 0.018 * exp(-apart * 0.035) * smoothstep(60.0, 34.0, apart)) * mix(1.0, 0.18, night) * sunColor; }`);
