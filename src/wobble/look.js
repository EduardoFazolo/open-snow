import { maps } from '../graphics.js'; // Low and Medium keep the near map in cells of 16 mm instead of 8, as wobble-fx does on a phone
import * as THREE from 'three/webgpu';
import { wgslFn, sampler, vec2, vec4 } from 'three/tsl';
import { uniform } from '../shared.js';
import { NOISE } from './noise.js';
import { PLACES } from './sky.js';
import { TILE, FACES } from './tiles.js';
import { OPEN } from './field.wgsl.js';
import { COMBED } from '../snow/comb.js';
import { LOW, closeSpan, midSpan, wideSpan } from '../replay/snow-history.js';
// How the snow looks at one point of the picture: the port of ground.mjs of wobble-fx (MIT, see LICENSE). Its colours are those of light.js there; `scale` brings them to the brightness of this game.
const LARGE = TILE * 2.7, NONE = vec4(0), OPENLY = vec2(1);
export const NEAR = { size: 16, n: maps < 2 ? 1024 : 2048, sure: [5.4, 6.0] }, WIDE = { size: 128, n: maps < 2 ? 1024 : 2048, sure: [30, 45] }, VAST = { size: 512, n: maps < 2 ? 2048 : 4096, sure: [130, 236] }; // VAST: only the shape of the drifts, on beyond the maps that have light and tracks
// Between the near and the wide one: every track in it throws its true shade, from where the near map ends to more than twice as far. Low and Medium do without. Its light lies in the same pictures as that of the near map, one layer further: the ground may read 48 pictures.
export const MID = maps < 2 ? null : { size: 32, n: 1024, sure: [9.6, 12.6] };
const LAYERS = `texture_2d${MID ? '_array' : ''}<f32>`, lay = at => (MID ? `, ${at}` : '');
// Broken snow on a ridden run (tools/bake_crumble.py: every lump laid down for itself): metres one square of the picture covers close by, and after how many metres all its sizes begin again together.
const CRUMBS = 2, ROUND = CRUMBS * 128;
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
// wbShines: is there any sun or moon at all? Between the two nothing lies in the sun, wherever their shadows would fall: the valley floor there turned pink and dark from one picture to the next.
export const PALE = [1.95, 1.12, 0.5];
const GLOSS = `fn wbPale(much: f32) -> vec3<f32> { return vec3<f32>(1.0) + much * vec3<f32>(${PALE.map(v => v.toFixed(2))}); }
fn wbShines(sunColor: vec3<f32>) -> f32 { return smoothstep(0.0, 0.12, dot(sunColor, vec3<f32>(0.3, 0.6, 0.1))); }
fn wbGloss(n: vec3<f32>, v: vec3<f32>, l: vec3<f32>, a2: f32) -> f32 { let h = normalize(v + l + vec3<f32>(0.0, 1e-5, 0.0)); let nh = max(0.0, dot(n, h)); let nl = max(0.0, dot(n, l)); let nv = max(0.05, dot(n, v)); let b = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (b * b) * (0.02 + 0.98 * pow(1.0 - clamp(dot(v, h), 0.0, 1.0), 5.0)) * 0.5 * nl / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2) + 1e-4); }`;
// near: the place counted from the camera. slope: how the mountain leans there. lit: how much sun reaches it past mountains, trees and him.
// own: snow that hands have shaped (src/handsnow/) brings its own direction and, in given, how much sun and sky it sees; w: 1 there. Elsewhere given.y is the sky it leaves to the ground beside it. ball: one he rolls, from the camera, with its radius. ice: how scraped ice and its rim lean, z: crumbs against the rim, w: how much of it is bare (src/snow/ice.js). comb: the groomer's ribs (src/snow/comb.js), w: how much of them the hour has left.
const look = wgslFn(`fn wbLook(near: vec3<f32>, far: f32, dx: vec3<f32>, dy: vec3<f32>, slope: vec2<f32>, lit0: f32, sun: vec3<f32>, sunColor: vec3<f32>, mids: vec4<f32>, rings: vec4<f32>, middle: vec4<f32>, vast: vec4<f32>, a11: vec3<f32>, a30: vec3<f32>, t1: vec4<f32>, t2: vec4<f32>, t3: vec4<f32>, world: vec2<f32>, grain: f32, probe: f32, shadeAt: vec4<f32>, own: vec4<f32>, given: vec2<f32>, ball: vec4<f32>, ice: vec4<f32>, comb: vec4<f32>, skin: vec4<f32>, off1: vec4<f32>, off2: vec4<f32>, velvet: vec4<f32>, wet: f32, run: f32, used: f32, crumbsAt: vec2<f32>, s: sampler,
  crystals: texture_2d<f32>, clods: texture_2d_array<f32>, nd: texture_2d<f32>, nl: ${LAYERS}, ng: ${LAYERS}, ${MID ? 'md: texture_2d<f32>, ' : ''}wd: texture_2d<f32>, wl: texture_2d<f32>, wg: texture_2d<f32>, sky: texture_2d<f32>, cast1: texture_2d<f32>, fd: texture_2d<f32>, o1: texture_2d<f32>, o2: texture_2d<f32>, o3: texture_2d<f32>, heap: texture_2d<f32>) -> vec4<f32> {
  let p = near.xz; let bare = 1.0 - ice.w; var lit = lit0; if (shadeAt.w > 0.0) { let c = (p - shadeAt.xy) * shadeAt.z; if (all(c > vec2<f32>(0.0)) && all(c < vec2<f32>(1.0))) { lit *= mix(1.0, textureSampleLevel(cast1, s, c, 0.0).r, shadeAt.w); } } // the cloud he throws up darkens the snow under it
  let en = max(abs(p.x - mids.x), abs(p.y - mids.y)); let ew = max(abs(p.x - mids.z), abs(p.y - mids.w));
  var kn = 1.0 - smoothstep(${NEAR.sure[0] - 2.4}, ${NEAR.sure[1].toFixed(1)}, en); let kw = 1.0 - smoothstep(${WIDE.sure[0]}.0, ${WIDE.sure[1]}.0, ew); var km = ${MID ? `1.0 - smoothstep(${MID.sure[0].toFixed(1)}, ${MID.sure[1].toFixed(1)}, max(abs(p.x - middle.x), abs(p.y - middle.y)))` : '0.0'};
  let kn0 = kn; let fine0 = smoothstep(0.0, 0.25, bare); kn *= fine0; km *= fine0; // on ice stand no tracks, crumbs or lumps, only the mounds it lies between: those the wide map knows, and the fine ones need not be asked. Both are asked only along the innermost quarter of its rim
  // The mountain itself with its drifts, where no map of light lies: open to the sun, and to as much sky as its own slope leaves.
  var lean = slope; let kf = 1.0 - smoothstep(${VAST.sure[0]}.0, ${VAST.sure[1]}.0, max(abs(p.x - vast.x), abs(p.y - vast.y))); if (kw < 1.0) { if (kf > 0.0) { lean += kf * textureSampleGrad(fd, s, p / ${VAST.size}.0 + vast.zw, dx.xz / ${VAST.size}.0, dy.xz / ${VAST.size}.0).yz; } }
  // Beyond the near map the ground is drawn level where hundreds have ridden, and the pictures of earlier riders know how high every piece and every rim stands: from there on the eye's way goes down into them, so they hide each other and throw shade as close by.
  var q = p; var shade2 = 0.0; let seen2 = smoothstep(5.4, 6.6, en) * (1.0 - smoothstep(26.0, 38.0, en)) * run * off2.z * (1.0 - own.w) * bare; if (seen2 > 0.02) { let m = wbMeets(p, near / far, lean, sun, en, seen2, min(length(dx), length(dy)), off1, s, o1, o2); q = m.xy; shade2 = m.z * (1.0 - kn); }
  // Whoever rode here before him: beyond the near map their tracks, heaps and lumps come from pictures of their own, each coarser and wider.
  var ribs = 1.0; var was = vec4<f32>(0.0); if (kn0 < 1.0 && bare > 0.02 && en < 250.0 && off2.z > 0.0) { was = wbBefore(q, en, clamp(sqrt(max(length(dx.xz) * length(dy.xz), 1e-8)), 0.0001, 0.0045 * far + 0.003), off1, off2, s, o1, o2, o3, km < 1.0, &ribs) * bare * (1.0 - kn0) / max(1.0 - kn, 1e-4); }
  let mountain = lean; lean += was.xy;
  let steep = atan(length(mountain)) / 3.14159; var detail = vec4<f32>(lean, 0.0, was.z); let up0 = normalize(vec3<f32>(-lean.x, 1.0, -lean.y)); var light = vec4<f32>(1.0, 0.0, 0.0, 0.972 * (1.0 - steep)); var glow = vec4<f32>(wbSoaks(dot(up0, sun)), 1.0 - steep);
  if (kw > 0.0 && max(kn, km) < 1.0) { let uv = p / ${WIDE.size}.0 + rings.zw; let gx = dx.xz / ${WIDE.size}.0; let gy = dy.xz / ${WIDE.size}.0; var d = textureSampleGrad(wd, s, uv, gx, gy); let free = 1.0 - smoothstep(0.0, 0.3, -d.w); d = vec4<f32>(d.xy + was.xy * free, d.z, max(max(d.w, 0.0), was.z * free)); was.w *= mix(1.0, free, kw); ribs *= mix(1.0, free, kw * (1.0 - km)); if (ice.w > 0.01) { d = mix(textureSampleLevel(wd, s, uv, 1.6), d, bare); } detail = mix(detail, d, kw); let at = q / ${WIDE.size}.0 + rings.zw; var l = textureSampleLevel(wl, s, at, 0.0); l.r = wbOpen(l.r); light = mix(light, l, kw); glow = mix(glow, textureSampleLevel(wg, s, at, 0.0), kw); }${MID ? `
  if (km > 0.0 && kn < 1.0) { let uv = p / ${MID.size}.0 + middle.zw; var d = textureSampleGrad(md, s, uv, dx.xz / ${MID.size}.0, dy.xz / ${MID.size}.0); let free = 1.0 - smoothstep(0.0, 0.3, -d.w); d = vec4<f32>(d.xy + was.xy * free, d.z, max(max(d.w, 0.0), was.z * free)); if (ice.w > 0.01) { d = mix(textureSampleLevel(md, s, uv, 2.6), d, bare); } detail = mix(detail, d, km);
    let at = q / ${MID.size}.0 + middle.zw; var l = textureSampleLevel(nl, s, at, 1, 0.0); l.r = wbOpen(l.r); light = mix(light, l, km); glow = mix(glow, textureSampleLevel(ng, s, at, 1, 0.0), km); was.w *= 1.0 - km; ribs *= mix(1.0, free, km); }` : ''}
  if (kn > 0.0) { let uv = p / ${NEAR.size}.0 + rings.xy; let gx = dx.xz / ${NEAR.size}.0; let gy = dy.xz / ${NEAR.size}.0; var d = textureSampleGrad(nd, s, uv, gx, gy); ribs = mix(ribs, clamp(1.0 + min(4.0 * d.w, 0.0) - 8.0 * max(d.w, 0.0), 0.0, 1.0), kn); d.w = clamp(d.w, 0.0, 1.0); if (ice.w > 0.01) { d = mix(textureSampleLevel(nd, s, uv, 5.6), d, bare); d.w = clamp(d.w, 0.0, 1.0); } detail = mix(detail, d, kn); var l = textureSampleLevel(nl, s, uv${lay(0)}, 0.0); l.r = wbOpen(l.r); light = mix(light, l, kn); glow = mix(glow, textureSampleLevel(ng, s, uv${lay(0)}, 0.0), kn); }
  // The smallest waves of the wind (drift, 13.0) are too fine for the wide map: where the near one ends they are worked out for each point, as long as one can see them.
  let sees = (1.0 - kn) * bare * (1.0 - comb.w) * smoothstep(0.036, 0.016, sqrt(length(dx.xz) * length(dy.xz)));
  if (sees > 0.01) { detail = vec4<f32>(detail.xy + sees * 0.0020 * 13.0 * wbRipples(world * 13.0), detail.zw); }
  detail = vec4<f32>(detail.xy + ice.xy, detail.z, detail.w * bare); light.a *= 1.0 - 0.6 * min(1.0, length(ice.xy)); // skis have scraped it down to the ice: what stood on it is gone but for a breath, the mounds stay; and at the foot of its rim there is less sky, or in the shade that was a white line all round
  var flanks = vec2<f32>(0.0); ribs *= 1.0 - kn0 + kn; var seam = 0.0; var pressed = 0.0; if (comb.w * ribs * (1.0 - own.w) > 0.01) { let c = wbCombed(vec4<f32>(comb.xyz, comb.w * ribs * bare), dx.xz, dy.xz, world); detail = vec4<f32>(detail.xy + c.xy, detail.zw); light.a *= 1.0 - c.z; seam = c.w; flanks = c.xy; pressed = comb.w * ribs * smoothstep(0.004, 0.010, sqrt(length(dx.xz) * length(dy.xz))); } // pressed: the tiller has crushed the tufts, a few steps off nothing of them is left between the ribs
  // A ridden run is broken snow, swept aside by every track (src/replay/snow-history.js says how much lies where; beyond its maps the run as a whole does). Crumbs are shape and nothing else: they lean, and between them there is less sky.
  let broken = run * bare * (1.0 - 0.7 * skin.z) * mix(max(max(clamp(detail.w, 0.0, 1.0), seam), 0.6 * ice.z), 0.5 * used, smoothstep(120.0, 240.0, en)) * (1.0 - own.w); var crumbs = 0.0; var hidden = 0.0; var small = vec2<f32>(0.0);
  if (broken > 0.02) {
    var c = vec4<f32>(0.0); var h1 = 0.0; let real = 1.0 - smoothstep(18.0, 38.0, en); if (real < 1.0) { c = wbCrumbs(near / far, mountain, p, world, dx, dy, broken, crumbsAt, sun, 1.0, &h1, heap, s); }
    if (real > 0.0) { var h2 = 0.0; let c2 = wbPieces(q + crumbsAt, dx, dy, broken, kn, sun, &h2, heap, s); c = mix(c, c2, real); h1 = mix(h1, h2, real); }
    hidden = h1; crumbs = c.w; small = c.xy; detail = vec4<f32>(detail.xy + c.xy, detail.z, detail.w * (1.0 - 0.85 * run)); light.a *= max(0.5, 1.0 + mix(1.3, 0.8, lit) * c.w * (c.z - 0.6)); }
  if (own.w > 0.5) { let away1 = wbSoft(dot(own.xyz, sun)); detail = vec4<f32>(0.0, 0.0, 0.0, 0.42); light = vec4<f32>(given.x, 0.0, 0.0, 0.972 * pow(clamp(given.y, 0.0, 1.0), 1.7)); glow = vec4<f32>(vec3<f32>(away1 * given.x) + (1.0 - given.x) * vec3<f32>(0.012, 0.03, 0.06), given.y); } else { light.a *= given.y; }
  // Between the pieces of a ridden run less light soaks in than into an even slope. The maps round him know that from their own small shade; what lies further out, where most of that shade is finer than any map, loses the same share as a whole: snow gets finer as he comes nearer, never darker.
  light.r *= 1.0 - 0.95 * shade2; glow = vec4<f32>(glow.rgb * (1.0 - 0.72 * shade2) * (1.0 - run * (1.0 - own.w) * (1.0 - max(kn, km)) * 0.12), glow.a);
  if (ball.w > 0.0) { let to = ball.xyz - near; let apart = max(length(to), ball.w); light.a *= 1.0 - 0.92 * (ball.w / apart) * (ball.w / apart) * clamp(to.y / apart * 0.7 + 0.5, 0.0, 1.0); }
  if (probe > 0.5) { let g = 0.35 * sunColor; if (probe < 1.5) { return vec4<f32>(g * light.r, 0.0); } if (probe < 2.5) { return vec4<f32>(g * lit, 0.0); } if (probe < 3.5) { return vec4<f32>(g * glow.rgb, 0.0); } if (probe < 4.5) { return vec4<f32>(g * light.a, 0.0); } return vec4<f32>(g * (0.5 + detail.z * 2.0), 0.0); }
  let view = -near / far; let up = select(normalize(vec3<f32>(-detail.x, 1.0, -detail.y)), own.xyz, own.w > 0.5);
  // The crust from above, and from the side where the snow is steep, so it never stretches. A side that counts for less than a tenth is left out, and the others fade in from there: two crusts laid over each other are softer than one, and on every slope of 35 degrees each point was worked out twice. The groomer's ribs are not asked (flanks): a finger wide, and on every one of them the crust was worked out twice as well.
  var sides = pow(abs(select(vec3<f32>(flanks.x - detail.x, 1.0, flanks.y - detail.y), own.xyz, own.w > 0.5)), vec3<f32>(5.0)) * vec3<f32>(1.0, 1.6, 1.0); sides /= sides.x + sides.y + sides.z; sides = max(sides - 0.10, vec3<f32>(0.0)); sides /= sides.x + sides.y + sides.z; var tip = vec3<f32>(0.0); var pits = 0.0; let rough = detail.w;
  // Packed snow is planed smooth, and a crumb is small already: the tufts of calm snow lay over both like hair. Glaze and water take them away. Where next to nothing of them is left they are not worked out.
  let hard = min(1.0, 1.5 * max(skin.x, 0.8 * skin.z)); let tufts = (1.0 - 0.62 * run) * (1.0 - 0.92 * crumbs) * (1.0 - 0.92 * hard) * (1.0 - 0.9 * pressed); let least = select(9.0, 0.0, tufts * grain > 0.12);
  if (sides.y > least) { let c = wbCrust(near.xz, dx.xz, dy.xz, rough, a11.xz, a30.xz, t1.xy, t1.zw, velvet.xy, crystals, clods, s); tip += sides.y * vec3<f32>(c.x, 0.0, c.y); pits += sides.y * c.z; }
  if (sides.x > least) { let c = wbCrust(near.zy, dx.zy, dy.zy, rough, a11.zy, a30.zy, t2.xy, t2.zw, velvet.xy, crystals, clods, s); tip += sides.x * vec3<f32>(0.0, c.y, c.x); pits += sides.x * c.z; }
  if (sides.z > least) { let c = wbCrust(near.xy, dx.xy, dy.xy, rough, a11.xy, a30.xy, t3.xy, t3.zw, velvet.xy, crystals, clods, s); tip += sides.z * vec3<f32>(c.x, c.y, 0.0); pits += sides.z * c.z; }
  // Where its skin is thicker and where the wind has packed it: two slow patterns, read from the map of the drifts as far as it reaches, sixteen corners of noise a dot beyond it. Cells of half a metre (Low and Medium) are too coarse for the first.
  var slow = vec2<f32>(0.0); if (kf > 0.0) { slow = textureSampleLevel(fd, s, p / ${VAST.size}.0 + vast.zw, 0.0).xw; } else if (far < 700.0) { slow.y = wbLayered(world * 0.13 + 5.0, 2); } ${maps < 2 ? '' : 'if (kf <= 0.0) '}{ slow.x = wbLayered(world * 0.9 + 11.0, 2); }
  let patchy = 0.62 + 0.55 * smoothstep(-0.5, 0.6, slow.x); let close = smoothstep(0.95, 0.35, far);
  tip *= tufts; pits = mix(pits, 0.5, max(max(0.55 * run, 0.9 * crumbs), 0.9 * max(hard, pressed)));
  let fine = normalize(up - tip * grain * patchy * (1.0 + 0.35 * close));
  pits = mix(1.0, mix(0.50 + 0.84 * pits, 0.40 + 1.02 * pits, close), grain * 0.85 * patchy);
  let open1 = light.r * lit * smoothstep(0.10, 0.30, light.a); let faces = dot(fine, sun); let meets = dot(up, sun); let whole = mix(wbSoft(meets), max(0.0, meets), max(kn, kw));
  // Light runs a centimetre through loose snow before it comes out again: the tufts of calm snow never fall apart into lit and unlit spots, as hard crumbs do.
  let tuft = whole * (1.0 + tanh(0.8 * (faces - meets) / (whole + 0.16))); let level = max(sun.y, 0.08);
  // Light goes round inside a crumb: it has half tones, not one white and one black side. Level it is as bright as the floor beside it.
  let round2 = level * pow(clamp((faces + 0.42) / (level + 0.42), 0.0, 3.0), 1.7) * (1.0 - 0.72 * hidden); let lands = mix(mix(tuft, mix(wbSoft(faces), max(0.0, faces), max(kn, kw)), smoothstep(0.15, 0.6, rough)), round2, crumbs) * open1;
  let soaked = glow.rgb * mix(vec3<f32>(0.60, 0.78, 1.38), vec3<f32>(1.0), min(1.0, open1 * 2.0) * (1.0 - crumbs * 0.5 * smoothstep(0.22, 0.0, lands))); // what soaks through to the shaded side has lost its red on the way
  var arrives = mix(vec3<f32>(lands), soaked * lit, vec3<f32>(0.50, 0.56, 0.64) * (1.0 - 0.65 * crumbs)); arrives *= 0.90 - 0.14 * pow(max(0.0, dot(-view, sun)), 4.0); // towards the sun it is the shine below that brightens it, not a wash over everything
  light.a *= clamp(1.0 + was.w * (1.0 - kn), 0.55, 1.2);
  let bounces = vec3<f32>(light.a) / (1.0 - vec3<f32>(0.68, 0.80, 0.91) * (1.0 - light.a)); // between snow walls light goes round many times, and each time a little red is lost first
  let turns = (1.0 - 0.5 * crumbs) * smoothstep(0.15, 0.85, light.a) * select(mix(0.5, 1.0, lit * smoothstep(0.02, 0.35, whole)), 0.45, own.w > 0.5); // the picture of the sky has sunlit ground below: turned all the way to it, the sides of a heap or of a footprint in the shade were brown, and so was the wall of a trail that looks away from the sun
  let fromSky = wbSkylight(normalize(mix(vec3<f32>(0.0, 1.0, 0.0), fine, turns)), sun, sky, s) * bounces;
  // Beside what hands have shaped lies snow in the same shade, no sunlit plain: a side sees half the sky and is darker than the top, one that hangs over darker still. Level it is 1, so there is no edge to the ground.
  let form = select(1.0, 0.34 + 0.66 * pow(max(up.y, 0.0), 1.5) + 0.12 * min(up.y, 0.0), own.w > 0.5);
  // The sky is brighter towards the sun and the sunlit mountains there, darker behind: mounds in the shade keep a light and a dark side. Only what stands out of the mountain counts, or whole slopes would turn dark.
  let bare1 = vec3<f32>(-slope.x, 1.0, -slope.y) / sqrt(1.0 + dot(slope, slope)); let from1 = sun.xz / max(length(sun.xz), 1e-4); let calm = detail.xy - 0.55 * small; let tilt = dot(-calm / sqrt(1.0 + dot(calm, calm)) - bare1.xz, from1);
  // A crumb is small and sees nearly all the sky, whichever way it leans: it takes less than half of that, and nothing is cut off at a brightest and a darkest value. With the full share and a hard end every crumb in the shade was one of two flat colours, like camouflage, and harder than in the sun.
  let side1 = select(exp(0.5 * tanh(2.0 * off2.w * tilt)) * exp(clamp(velvet.z * dot(fine - up, vec3<f32>(0.51 * from1.x, 0.86, 0.51 * from1.y)), -0.7, 0.5)), 1.0, own.w > 0.5); // and so does every tuft of the skin by its own tilt: in the shade too no spot is smooth
  // The wet shine: every crystal is ice, and seen flat towards a low sun ice mirrors. One wide soft band that follows the forms, and close by the crystals break it into points. Where the wind has packed the snow it shines more, broken snow hardly.
  // A crust that sun and frost have glazed and snow full of water shine far more, in patches of a metre.
  let shines = wet + 2.6 * skin.x * smoothstep(0.66, 0.96, patchy) + 1.6 * skin.z;
  var gloss = 0.0; if (shines * open1 > 0.0) { var packed = 1.0; if (far < 700.0) { packed = mix(1.0, 0.55 + 0.9 * smoothstep(-0.35, 0.5, slow.y), smoothstep(700.0, 300.0, far)); } packed *= 1.0 - 0.75 * rough; let point = sqrt(length(dx) * length(dy)); let single = smoothstep(0.006, 0.0015, point);
    gloss = shines * open1 * packed * (wbGloss(normalize(mix(up, fine, 0.25)), view, sun, 0.15 + 0.05 * smoothstep(40.0, 600.0, far)) * (1.0 - 0.35 * single) + 0.55 * single * wbGloss(fine, view, sun, 0.035)); }
  let pale1 = mix(wbPale(velvet.w), vec3<f32>(1.0), smoothstep(0.0, 0.22, wbSoft(dot(up, sun)) * open1) * wbShines(sunColor));
  // Packed by hundreds of skis its grains are large and it is a step darker than snow nobody touched: what stands up into the sun has room to shine. Between crumbs shade is grey rather than blue: sunlit snow lies all round it.
  let trodden = mix(vec3<f32>(1.0), vec3<f32>(0.76, 0.735, 0.765), run * used * lit * (1.0 - own.w) * (1.0 - 0.7 * crumbs)); let around = mix(fromSky * form * side1 * pale1, dot(fromSky, vec3<f32>(0.25, 0.6, 0.15)) * vec3<f32>(0.97, 0.955, 1.08) * form * side1, 0.45 * lit * max(crumbs, run * used * 0.6));
  let old = mix(mix(vec3<f32>(1.0), vec3<f32>(0.90, 0.935, 0.96), skin.x), vec3<f32>(0.52, 0.60, 0.69), min(1.0, 1.5 * skin.z)); // glazed snow is old and dense, soaked snow lets the light through
  return vec4<f32>((arrives * trodden * sunColor + around) * old * pits * vec3<f32>(0.91, 0.94, 0.97) + gloss * sunColor, open1);
}
${GLOSS}
${OPEN}
${COMBED}
// How steep wbWave is, straight from its four corners. Asked at three places a step apart, as it was, the same slopes took three times the work.
fn wbCornerWay(c: vec2<i32>) -> vec2<f32> { var s = wbSeed(c); let a = 6.2831853 * wbRandom(&s); return vec2<f32>(cos(a), sin(a)); }
fn wbLeans(p: vec2<f32>) -> vec2<f32> {
  let c = vec2<i32>(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); let du = 30.0 * f * f * (f - 1.0) * (f - 1.0); let g0 = wbCornerWay(c); let g1 = wbCornerWay(c + vec2<i32>(1, 0)); let g2 = wbCornerWay(c + vec2<i32>(0, 1)); let g3 = wbCornerWay(c + vec2<i32>(1, 1));
  let h = vec4<f32>(dot(g0, f), dot(g1, f - vec2<f32>(1.0, 0.0)), dot(g2, f - vec2<f32>(0.0, 1.0)), dot(g3, f - 1.0)); return 1.5 * (mix(mix(g0, g1, u.x), mix(g2, g3, u.x), u.y) + du * vec2<f32>(mix(h.y - h.x, h.w - h.z, u.y), mix(h.z - h.x, h.w - h.y, u.x)));
}
// The slope of wbLayered with three. The near map measures it over a step of one and a half centimetres, which takes a little off the smaller two: so here too.
fn wbRipples(q: vec2<f32>) -> vec2<f32> {
  let b = vec2<f32>(1.62 * q.x - 1.18 * q.y, 1.18 * q.x + 1.62 * q.y) + 17.3; let c = vec2<f32>(1.62 * b.x - 1.18 * b.y, 1.18 * b.x + 1.62 * b.y) + 17.3; let w = 0.096 * wbLeans(c); let v = 0.230 * wbLeans(b) + vec2<f32>(1.62 * w.x + 1.18 * w.y, -1.18 * w.x + 1.62 * w.y);
  return 0.485 * wbLeans(q) + vec2<f32>(1.62 * v.x + 1.18 * v.y, -1.18 * v.x + 1.62 * v.y);
}
// x, y: slope of their snow. z: how much broken snow lies there. w: how much more or less of the sky it sees than the snow round it. Where many grooves share one point of the picture, each counts for more, or a run looked untouched from thirty metres on.
fn wbBefore(p: vec2<f32>, e: f32, pm: f32, off1: vec4<f32>, off2: vec4<f32>, s: sampler, o1: texture_2d<f32>, o2: texture_2d<f32>, o3: texture_2d<f32>, sky: bool, ribs: ptr<function, f32>) -> vec4<f32> {
  let mid = smoothstep(11.5, 15.3, e); let far = smoothstep(23.0, 54.0, e); var o = vec4<f32>(0.0); var left1 = 0.0;
  if (mid < 1.0) { let u = p / ${closeSpan}.0 + off1.xy; let l = clamp(log2(pm * f32(textureDimensions(o1).x) / ${closeSpan}.0), 0.0, 4.0); let h = textureSampleLevel(o1, s, u, l); var r = h; if (sky) { r = textureSampleLevel(o1, s, u, min(4.0, l + 2.0)); } o += wbTold(h, r, 1.0 + 0.35 * l, 1.0) * (1.0 - mid); left1 += wbLeft(h.w) * (1.0 - mid); }
  if (mid > 0.0 && far < 1.0) { let u = p / ${midSpan}.0 + off1.zw; let l = clamp(log2(pm * f32(textureDimensions(o2).x) / ${midSpan}.0), 0.0, 4.0); let h = textureSampleLevel(o2, s, u, l); var r = h; if (sky) { r = textureSampleLevel(o2, s, u, min(4.0, l + 2.0)); } o += wbTold(h, r, 1.6 + 0.5 * l, 1.6) * mid * (1.0 - far); left1 += wbLeft(h.w) * mid * (1.0 - far); }
  if (far > 0.0) { let u = p / ${wideSpan}.0 + off2.xy; let l = clamp(log2(pm * f32(textureDimensions(o3).x) / ${wideSpan}.0), 0.0, 4.0); let h = textureSampleLevel(o3, s, u, l); let r = textureSampleLevel(o3, s, u, min(4.0, l + 2.0)); o += wbTold(h, r, 3.6 + 1.0 * l, 2.4) * far; left1 += wbLeft(h.w) * far; }
  *ribs = mix(left1, 1.0, smoothstep(132.0, 247.0, e)); return o * off2.z * (1.0 - smoothstep(132.0, 247.0, e));
}
// How high earlier riders and their broken snow stand at q, metres.
fn wbStands(q: vec2<f32>, far: f32, wide: f32, off1: vec4<f32>, s: sampler, o1: texture_2d<f32>, o2: texture_2d<f32>) -> f32 {
  var h = 0.0; if (far < 1.0) { h = (1.0 - far) * textureSampleLevel(o1, s, q / ${closeSpan}.0 + off1.xy, max(0.0, log2(wide * f32(textureDimensions(o1).x) / ${closeSpan}.0))).z; }
  if (far > 0.0) { h += far * textureSampleLevel(o2, s, q / ${midSpan}.0 + off1.zw, max(0.0, log2(wide * f32(textureDimensions(o2).x) / ${midSpan}.0))).z; } return h * 0.4 - ${LOW};
}
// x, y: where the way of the eye meets their snow. z: how far that place lies in the shade of what stands towards the sun, by one rule at every distance; the coarser heights (far) have lost half their steepness, so the sun counts as half as high for them.
fn wbMeets(p: vec2<f32>, view: vec3<f32>, lean: vec2<f32>, sun: vec3<f32>, e: f32, much: f32, pm: f32, off1: vec4<f32>, s: sampler, o1: texture_2d<f32>, o2: texture_2d<f32>) -> vec3<f32> {
  let flat1 = max(length(view.xz), 1e-3); let d = view.xz / flat1; let fall = max(0.03, dot(lean, d) - view.y / flat1); let far = smoothstep(12.0, 15.2, e); let high = 0.07; let step1 = min(0.11 / fall, 1.6) / 16.0; var t = -high / fall; var last = 0.0; var h = 0.0;
  for (var i = 0; i < 17; i++) { h = much * wbStands(p + d * t, far, step1 * 0.3, off1, s, o1, o2); let over = -t * fall - h; if (over <= 0.0) { if (i > 0) { t -= step1 * over / min(-1e-5, over - last); } break; } last = over; t += step1; }
  let q = p + d * t; let here = -t * fall; let flat2 = max(length(sun.xz), 1e-3); let way = sun.xz / flat2; let climb = sun.y / flat2 - dot(lean, way); var shade = 0.0; var far2 = max(0.022, 1.5 * pm);
  for (var i = 0; i < 3; i++) { let over = much * wbStands(q + way * far2, far, far2 * 0.35, off1, s, o1, o2) - here - far2 * climb * (1.0 - 0.5 * far); shade = max(shade, smoothstep(0.0, 0.002 + 0.03 * far2, over)); far2 *= 1.9; }
  return vec3<f32>(q, shade * much);
}
// How much of the groomer's ribs is left (told1 in src/replay/snow-history.js): a hair below the middle; far below it a cut.
fn wbLeft(w: f32) -> f32 { let d = 0.5 - w; return clamp(d / 0.055, 0.0, 1.0) * (1.0 - smoothstep(0.08, 0.16, d)); }
fn wbTold(h: vec4<f32>, round1: vec4<f32>, tall: f32, deep: f32) -> vec4<f32> { return vec4<f32>((h.xy - 0.502) * tall, clamp(2.2 * (h.w - 0.5), 0.0, 1.0), clamp(deep * (2.0 * (h.z - round1.z) + 0.9 * (h.w - round1.w)), -0.4, 0.25)); }
// x, y: how the crumbs lean (rise per metre), z: how high this spot lies among them (0 to 1), w: how much of it is broken snow. Two layings of one picture: crumbs of half a centimetre to three, and where much lies pieces of two to nine.
// Crumbs stand up: from the side one still sees them round, where a flat picture of them would shrink to streaks. So the further they lie, the larger they are laid (always as fine as one still sees) and the longer the way they are seen shortened, in steps, in sixteen directions fixed to the ground: nothing swims as he rides.
fn wbCrumbs(view: vec3<f32>, lean: vec2<f32>, p: vec2<f32>, world: vec2<f32>, dx: vec3<f32>, dy: vec3<f32>, much: f32, at: vec2<f32>, sun: vec3<f32>, off: f32, hidden: ptr<function, f32>, t: texture_2d<f32>, s: sampler) -> vec4<f32> {
  // How a round dot of the screen lies on the slope, long and short way: from the way the eye turns from dot to dot and the slope itself, so no edge of a triangle shows.
  let n = normalize(vec3<f32>(-lean.x, 1.0, -lean.y)); let square = min(dot(view, n), -0.03); let rx = dx - view * dot(view, dx); let ry = dy - view * dot(view, dy); let gx = (rx - view * (dot(n, rx) / square)).xz; let gy = (ry - view * (dot(n, ry) / square)).xz;
  let q = vec3<f32>(gx.x * gx.x + gy.x * gy.x, gx.x * gx.y + gy.x * gy.y, gx.y * gx.y + gy.y * gy.y); let half1 = 0.5 * (q.x + q.z); let apart = sqrt(0.25 * (q.x - q.z) * (q.x - q.z) + q.y * q.y); let long1 = sqrt(half1 + apart); let short1 = sqrt(max(half1 - apart, 1e-10));
  var turn1 = 0.5 * atan2(2.0 * q.y, q.x - q.z); if (cos(turn1) * p.x + sin(turn1) * p.y < 0.0) { turn1 += 3.14159265; }
  let e1 = clamp(log2(long1 / short1 * 0.55), 0.0, 3.4) * smoothstep(0.0, 0.6, off); let e0 = floor(e1); let pm = sqrt(short1 * max(short1, long1 * exp2(-e1))); let k = clamp(log2(pm / 0.0045), 0.0, 6.0); let k0 = floor(k);
  let big = textureSampleLevel(t, s, (p + at) / 8.0, max(0.0, log2(pm * 192.0))).xyz; let a1 = turn1 / 0.3926991 + 32.0; let a0 = floor(a1);
  // Where one step passes into the next, heap after heap goes over, each as a whole and the highest last: two layings faded into each other are soft, and cost twice.
  let next = step(vec3<f32>(0.1 + 0.8 * smoothstep(0.06, 0.36, big.z)), vec3<f32>(smoothstep(0.35, 0.65, e1 - e0), select(smoothstep(0.35, 0.65, a1 - a0), 0.0, e1 < 0.5), smoothstep(0.35, 0.65, k - k0)));
  let m = e0 + next.x; var c = vec2<f32>(1.0, 0.0); var u = p + at; if (m > 0.5) { let r = (a0 + next.y) * 0.3926991; c = vec2<f32>(cos(r), sin(r)); u = vec2<f32>(c.x * world.x + c.y * world.y, c.x * world.y - c.y * world.x); }
  let size = 1.0 / (${CRUMBS} * exp2(k0 + next.z)); let h = textureSampleLevel(t, s, u * vec2<f32>(exp2(-m), 1.0) * size, max(0.0, log2(1536.0 * pm * size))).xyz;
  // Where little lies the whole field is sunk into the ground: the highest crumbs still look out, each with its own outline.
  // Far off they run together into one even white: the slopes behind are calm.
  let calm = 1.0 - 0.72 * smoothstep(1.5, 4.5, k); let some = clamp(much * (1.15 + 1.1 * big.z), 0.0, 1.0); let low = 0.5 * (1.0 - some) * (1.0 - some); let lies = smoothstep(low - 0.02, low + 0.05, h.z); let a = (h.xy - 0.502) * mix(5.0, 10.5, off) * lies * calm;
  let far1 = u * vec2<f32>(exp2(-m), 1.0) / 8.0; let block = textureSampleLevel(t, s, far1, max(0.0, log2(pm * 192.0))).xyz; let b2 = (block.xy - 0.502) * 5.0 * off * calm;
  let large = smoothstep(0.24, 0.40, block.z + 0.12 * much) * smoothstep(0.1, 0.5, much) * (1.0 - 0.85 * smoothstep(1.2, 2.6, e1));
  // Every lump throws its shadow: does the snow a little way towards the sun stand higher than the light passes there? One look for the small ones, one for the large.
  let flat1 = max(length(sun.xz), 0.001); let way = sun.xz / flat1; let climbs = sun.y / flat1; let turned = vec2<f32>(c.x * way.x + c.y * way.y, c.x * way.y - c.y * way.x);
  let step1 = 0.009 * exp2(k0 + next.z); let there = textureSampleLevel(t, s, (u * vec2<f32>(exp2(-m), 1.0) + turned * step1) * size, max(0.0, log2(1536.0 * pm * size))).z; let there2 = textureSampleLevel(t, s, far1 + turned * 0.0056, max(0.0, log2(pm * 192.0))).z;
  *hidden = lies * calm * max(smoothstep(0.0, 0.5, (there - h.z) * mix(3.3, 6.0, off) - climbs), 0.45 * off * large * smoothstep(0.0, 0.5, (there2 - block.z) * 2.6 - climbs));
  let sum = a + b2 * (0.45 + 0.55 * large) * lies; return vec4<f32>(c.x * sum.x - c.y * sum.y, c.y * sum.x + c.x * sum.y, clamp(h.z * 1.6 + 0.5 * large, 0.0, 1.0), lies * min(1.0, 2.5 * some));
}
// Close by the pieces are real shapes (pieces in src/replay/snow-history.js), but in cells of 8 mm: alone they are soft as plaster. Here the same lumps at the same place, as sharp as they were made. What the map already shows of the lump that stands highest is taken off again,
// so nothing counts twice (known: 1 in the near map, 0 beyond it); each lump throws its small shadow. q: place in the world, counted on from every ${ROUND} m.
fn wbPieces(q: vec2<f32>, dx: vec3<f32>, dy: vec3<f32>, much: f32, known: f32, sun: vec3<f32>, hidden: ptr<function, f32>, t: texture_2d<f32>, s: sampler) -> vec4<f32> {
  let long1 = max(length(dx), length(dy)); let short1 = min(length(dx), length(dy));
  // Pieces stand up: seen flat from far they are as high as they are wide, so what counts is the short way across a dot of the screen far more than the long one along the ground.
  let pm = clamp(pow(short1, 0.75) * pow(long1, 0.25), 0.0003, 0.08); let some = clamp(much * (1.05 + 1.9 * textureSampleLevel(t, s, q / 64.0, 5.0).z), 0.0, 1.0); let rest = 1.0 - some; let few = 1.0 - smoothstep(0.02, 0.30, much);
  let heaps = smoothstep(0.19, 0.28, textureSampleLevel(t, s, q / 25.6 + 0.4, 5.0).z + 0.10 * (much - 0.6)); let u1 = q / 4.0; let u2 = q.yx / 8.0 + 0.13; let u3 = q.yx * 0.4375 + 0.57; let l1 = log2(pm * 384.0); let l2 = log2(pm * 192.0); let l3 = log2(pm * 672.0);
  let h1 = textureSampleLevel(t, s, u1, max(0.0, l1)).xyz; let h2 = textureSampleLevel(t, s, u2, max(0.0, l2)).xyz; let h3 = textureSampleLevel(t, s, u3, max(0.0, l3)).xyz;
  let a1 = (h1.z - 0.05 - 0.62 * rest * sqrt(rest)) * 0.058; let a2 = (h2.z - 0.08 - 0.40 * (1.0 - some * heaps)) * 0.092; let a3 = (h3.z - 0.09 - 0.27 * few) * 0.040; let high = max(a1, max(a2, a3)); if (high <= -0.002) { return vec4<f32>(0.0); }
  // which of the three layings stands highest here: only its lumps are seen
  var u = u1; var h = h1; var tall = 0.058; var per = 8.91; var soft = ${(Math.log2(1536 / NEAR.n) + 2.7).toFixed(2)}; var l = l1; var turned = false; var tile = 0.25;
  if (a2 >= a1 && a2 >= a3) { u = u2; h = h2; tall = 0.092; per = 7.07; soft -= 1.0; l = l2; turned = true; tile = 0.125; } else if (a3 > a1) { u = u3; h = h3; tall = 0.040; per = 10.8; soft += 0.8; l = l3; turned = true; tile = 0.4375; }
  let coarse = textureSampleLevel(t, s, u, max(max(0.0, l), soft)).xyz; var lean = (h.xy - 0.502 - (coarse.xy - 0.502) * known) * per; if (turned) { lean = lean.yx; }
  // A torn block is rough itself: right before his eyes the picture of the large ones is too soft to say so.
  let rough1 = known * smoothstep(0.0030, 0.0012, pm); if (rough1 > 0.0) { let r = textureSampleLevel(t, s, q * 1.25 + 0.29, max(0.0, log2(pm * 1920.0))).xy - 0.502; lean += rough1 * r * select(1.6, 3.4, tall > 0.06); }
  let flat1 = max(length(sun.xz), 0.001); var way = sun.xz / flat1; if (turned) { way = way.yx; } let step1 = max(0.008, 1.5 * pm); let there = textureSampleLevel(t, s, u + way * step1 * tile, max(0.0, l)).z;
  let on = smoothstep(-0.0005, 0.0015, high); *hidden = 0.85 * smoothstep(0.0, 0.35, (there - h.z) * tall / step1 - sun.y / flat1);
  return vec4<f32>(lean * on, clamp(0.35 + 0.5 * (h.z - coarse.z) * tall / 0.006 + 0.25, 0.0, 1.0), on);
}
fn wbTurn(p: vec2<f32>) -> vec2<f32> { return vec2<f32>(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y); }
fn wbCrust(p: vec2<f32>, dx: vec2<f32>, dy: vec2<f32>, rough: f32, a: vec2<f32>, b: vec2<f32>, c: vec2<f32>, d: vec2<f32>, velvet: vec2<f32>, crystals: texture_2d<f32>, clods: texture_2d_array<f32>, s: sampler) -> vec3<f32> {
  let q = wbTurn(p); let qx = wbTurn(dx); let qy = wbTurn(dy);
  // Where one point of the picture covers a whole tile, all that is left of it is its middle: no need to look.
  let short1 = min(length(dx), length(dy)); let mean = vec4<f32>(0.0, 0.0, ${MIDDLE}, 0.0); var lumps = vec2<f32>(0.0); var ice = mean; var more = mean;
  if (short1 < 1.1) { var t = vec2<f32>(0.0); if (rough > 0.0) { t = textureSampleGrad(clods, s, p / 1.1 + a, 0, dx / 1.1, dy / 1.1).xy * 0.47 * rough; } lumps = (t + textureSampleGrad(clods, s, p / 1.1 + a, 1, dx / 1.1, dy / 1.1).xy * velvet.x * (1.0 - 0.6 * rough)) * smoothstep(1.1, 0.7, short1); }
  if (short1 < 0.41) { var t = vec2<f32>(0.0); if (rough > 0.0) { t = textureSampleGrad(clods, s, q / 0.41 + c, 0, qx / 0.41, qy / 0.41).xy * 0.31 * rough; } lumps += (t + textureSampleGrad(clods, s, q / 0.41 + c, 1, qx / 0.41, qy / 0.41).xy * velvet.y * (1.0 - 0.6 * rough)) * smoothstep(0.41, 0.26, short1); }
  if (short1 < ${TILE}) { ice = mix(mean, textureSampleGrad(crystals, s, p / ${TILE} + b, dx / ${TILE}, dy / ${TILE}) ${FACES}, smoothstep(${TILE}, ${TILE * 0.6}, short1)); }
  if (short1 < ${LARGE.toFixed(3)}) { more = mix(mean, textureSampleGrad(crystals, s, q / ${LARGE.toFixed(3)} + d, qx / ${LARGE.toFixed(3)}, qy / ${LARGE.toFixed(3)}) ${FACES}, smoothstep(${LARGE.toFixed(3)}, ${(LARGE * 0.6).toFixed(3)}, short1)); }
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
  return (arrives * sunColor + fromSky * mix(wbPale(pale), vec3<f32>(1.0), smoothstep(0.0, 0.22, falls * open1) * wbShines(sunColor))) * mix(1.0, 0.50 + 0.84 * ${MIDDLE}, grain * 0.85 * 0.85) * vec3<f32>(0.91, 0.94, 0.97) + wet * open1 * wbGloss(up, -near / far, sun, 0.20) * sunColor; }
${GLOSS}
${skylight}`);
const rise = wgslFn(`fn wbRise(p: vec2<f32>, gap: f32, mids: vec4<f32>, s: sampler, nd: texture_2d<f32>, wd: texture_2d<f32>) -> f32 {
  let en = max(abs(p.x - mids.x), abs(p.y - mids.y)); let ew = max(abs(p.x - mids.z), abs(p.y - mids.w)); let kn = 1.0 - smoothstep(${NEAR.sure[0]}, ${NEAR.sure[1].toFixed(1)}, en); let kw = 1.0 - smoothstep(${WIDE.sure[0]}.0, ${WIDE.sure[1]}.0, ew); var h = 0.0;
  if (kw > 0.0 && kn < 1.0) { h = kw * textureSampleLevel(wd, s, p / ${WIDE.size}.0, max(0.0, log2(gap * ${WIDE.n / WIDE.size}.0))).z; }
  if (kn > 0.0) { h = mix(h, textureSampleLevel(nd, s, p / ${NEAR.size}.0, max(0.0, log2(gap * NCELL))).z, kn); }
  return h; }`.replace('NCELL', (NEAR.n / NEAR.size).toFixed(1)));
// The mesh of the ground is far coarser than a cut edge: drawn alone it gave a steep wall teeth. From where it was hit the ray of the eye goes on, forwards or backwards, to where the snow really begins.
// q: that place from the camera, m: how high the mesh lies off the mountain there, d: way of the ray, slope: of the mountain. Gives the metres to go along the ray.
const hit = wgslFn(`fn wbHit(q: vec3<f32>, m: f32, d: vec3<f32>, slope: vec2<f32>, mids: vec4<f32>, rings: vec4<f32>, middle: vec4<f32>, s: sampler, nd: texture_2d<f32>${MID ? ', md: texture_2d<f32>' : ''}) -> f32 {
  let en = max(abs(q.x - mids.x), abs(q.z - mids.y));${MID ? `
  if (en > ${NEAR.sure[0]}) { let em = max(abs(q.x - middle.x), abs(q.z - middle.y)); if (em > ${MID.sure[0]}) { return 0.0; } // his own trail stays, and is seen from there too
    return wbFind(q, m, d, slope, q.xz / ${MID.size}.0 + middle.zw, ${MID.size}.0, ${(MID.n / MID.size).toFixed(1)}, 0.0011, s, md) * (1.0 - smoothstep(${MID.sure[0] - 1.5}, ${MID.sure[0]}, em)); }` : ''}
  if (en > ${NEAR.sure[0]}) { return 0.0; }
  return wbFind(q, m, d, slope, q.xz / ${NEAR.size}.0 + rings.xy, ${NEAR.size}.0, ${(NEAR.n / NEAR.size).toFixed(1)}, 0.0006, s, nd)${MID ? '' : ` * (1.0 - smoothstep(${NEAR.sure[0] - 0.6}, ${NEAR.sure[0]}, en))`}; }
// base: the place in the map, size: its metres, cells: how many to a metre, near1: how far off the mesh may be for every metre from the eye before anybody sees it
fn wbFind(q: vec3<f32>, m: f32, d: vec3<f32>, slope: vec2<f32>, base: vec2<f32>, size: f32, cells: f32, near1: f32, s: sampler, map1: texture_2d<f32>) -> f32 {
  let way = d.xz / size; let level = clamp(log2(length(q) * 0.0011 * cells), 0.0, 4.0); let here = textureSampleLevel(map1, s, base, level); let e = here.xy - slope;
  if (abs(here.z - m) < max(0.002, near1 * length(q)) && dot(e, e) < 0.12) { return 0.0; }
  let v = min(d.y - dot(slope, d.xz), -0.05); let flat1 = max(length(d.xz), 0.02); var b = -min(0.10 / -v, 0.22 / flat1); let fine = 0.8 / cells * exp2(level);
  for (var k = 0; k < 3; k++) { if (m + v * b > textureSampleLevel(map1, s, base + way * b, level).z) { break; } b *= 2.0; } // in a deep trail the mesh lies further under the snow than that: begun inside it the ray found nothing, and the wall kept the teeth of the mesh
  var a = b; var on = false;
  for (var k = 0; k < 36; k++) { let gap = m + v * b - textureSampleLevel(map1, s, base + way * b, level).z; if (gap <= 0.0) { on = true; break; } a = b; b += (fine + 0.35 * gap) / max(flat1, -v); }
  if (!on || a == b) { return 0.0; }
  for (var k = 0; k < 6; k++) { let c = 0.5 * (a + b); if (m + v * c > textureSampleLevel(map1, s, base + way * c, level).z) { a = c; } else { b = c; } }
  return b; }`);
const fract = v => v - Math.floor(v);
/** All numbers the look needs that change with the camera: where it stands in every tile, worked out exactly, because the mountain is kilometres wide. */
export class Look {
  mids = uniform(new THREE.Vector4()); // middles of both maps, counted from the camera
  world = uniform(new THREE.Vector4()); // the same in the world, for the shape
  rings = uniform(new THREE.Vector4());
  middle = uniform(new THREE.Vector4()); // the same for the map between them: where its middle lies from the camera, and where the camera stands in it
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
  off1 = uniform(new THREE.Vector4()); off2 = uniform(new THREE.Vector4(0, 0, 1, 2)); // where the camera stands in the pictures of earlier riders; z: how much of them is seen; w: how much brighter the side of the sun is for whatever lies in the shade
  used = uniform(0); crumbsAt = uniform(new THREE.Vector2()); // how broken the runs are at this hour, and where the camera stands in the picture of the crumbs
  constructor(maps) { this.maps = maps; } // { crystals, clods, nd, nl, ng, md, wd, wl, wg, sky, cast1, fd }: textures as nodes
  follow(cam, near, mid, wide, vast) {
    const { x, y, z } = cam;
    this.mids.value.set(near.x - x, near.y - z, wide.x - x, wide.y - z);
    this.world.value.set(near.x, near.y, wide.x, wide.y);
    this.rings.value.set(fract(x / NEAR.size), fract(z / NEAR.size), fract(x / WIDE.size), fract(z / WIDE.size));
    const at = span => [fract(x / span), fract(z / span)]; this.off1.value.set(...at(closeSpan), ...at(midSpan)); this.off2.value.set(...at(wideSpan), this.off2.value.z, this.off2.value.w);
    if (mid) this.middle.value.set(mid.x - x, mid.y - z, fract(x / MID.size), fract(z / MID.size));
    this.vast.value.set(vast.x - x, vast.y - z, fract(x / VAST.size), fract(z / VAST.size));
    this.a11.value.set(fract(x / 1.1), fract(y / 1.1), fract(z / 1.1));
    this.a30.value.set(fract(x / TILE), fract(y / TILE), fract(z / TILE));
    this.crumbsAt.value.set(x - Math.floor(x / ROUND) * ROUND, z - Math.floor(z / ROUND) * ROUND);
    [[x, z], [z, y], [x, y]].forEach(([a, b], i) => { const u = 0.8 * a - 0.6 * b, v = 0.6 * a + 0.8 * b; this.turned[i].value.set(fract(u / 0.41), fract(v / 0.41), fract(u / LARGE), fract(v / LARGE)); });
  }
  /** For the shape of the ground: how far the snow stands off the mountain at p. */
  rise(p, gap, by) { return rise({ p, gap, mids: this.world, s: sampler(by), nd: this.maps.nd, wd: this.maps.wd }); }
  /** How far the eye's ray goes on from the mesh to the snow. */
  hit(near, m, way, slope, by) { return hit({ q: near, m, d: way, slope, mids: this.mids, rings: this.rings, middle: this.middle, s: sampler(by), nd: this.maps.nd, ...(MID && { md: this.maps.md }) }); }
  /** For its colour. near3: the place from the camera; dx, dy: one point of the picture across and down; opens: a number that is told how much sun the snow itself lets through there. */
  color({ near3, away: outside, far, dx, dy, slope, lit, world, own = NONE, given = OPENLY, ice = NONE, comb = NONE, skin = NONE, opens, run = 0, grain = this.grain, by }) {
    const { maps, turned } = this;
    if (outside) return away({ near: near3, far, slope, lit, sun: this.sun, sunColor: this.sunHere, grain: this.grain, wet: this.wet, pale: this.velvet.w, s: sampler(by), sky: maps.sky }).mul(this.level);
    const all = look({ near: near3, far, dx, dy, slope, lit0: lit, sun: this.sun, sunColor: this.sunHere, mids: this.mids, rings: this.rings, middle: this.middle, vast: this.vast, a11: this.a11, a30: this.a30, t1: turned[0], t2: turned[1], t3: turned[2], world, grain, probe: this.probe, shadeAt: this.shadeAt, own, given, ice, comb, skin, ball: this.ball, off1: this.off1, off2: this.off2, velvet: this.velvet, wet: this.wet, run, used: this.used, crumbsAt: this.crumbsAt, s: sampler(by), ...maps }).toVar();
    opens?.assign(all.w);
    return all.xyz.mul(this.level);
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
