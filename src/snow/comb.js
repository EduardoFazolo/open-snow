import { wgslFn } from 'three/tsl';
import { softly } from './ice.js';
// The work of the snow groomer as one sees it on a run nobody has ridden yet: the machine goes up and down in passes, each a flat sheet, a little higher in its middle, with ribs along its way; where two passes meet a low seam of crumbs is left.
// Drawn dot by dot from numbers: no map is fine enough to keep ribs sharp from right before his eyes to a hundred metres off. Where skis have been they are gone (the pictures of earlier riders say so, src/replay/snow-history.js).
/** Metres: from rib to rib, and how wide one pass is. */
export const RIB = 0.045, PASS = 5.2;
/** Where the machine went at p. x: metres across its way, yz: which way that counts, w: 1 where that is sure, 0 where he turned the machine and on level ground, where it goes all ways. The numbers of the runs (`lanes`) give it; where two runs meet or a run bends too sharply for them the machine goes straight down the hill
 * (list: which way that is, over forty metres, src/snow/ice.js), in one of twelve ways: never turned smoothly, or the ribs would be drawn out for kilometres. */
export const combFn = wgslFn(`fn combOf(p: vec2<f32>, tex: texture_2d<f32>, area: vec4<f32>, box: vec3<i32>, list: ptr<storage, array<u32>, read>) -> vec4<f32> {
  let u = (p - area.xy) / 8.0 - 0.5; let lo = vec2<i32>(0, box.z); let hi = vec2<i32>(textureDimensions(tex)) - 1; let to = lo - box.xy; let ce = floor(u + 0.5); let q = u - ce;
  let wx = vec3<f32>(0.5 * (0.5 - q.x) * (0.5 - q.x), 0.75 - q.x * q.x, 0.5 * (0.5 + q.x) * (0.5 + q.x)); let wy = vec3<f32>(0.5 * (0.5 - q.y) * (0.5 - q.y), 0.75 - q.y * q.y, 0.5 * (0.5 + q.y) * (0.5 + q.y)); let ex = vec3<f32>(q.x - 0.5, -2.0 * q.x, q.x + 0.5); let ey = vec3<f32>(q.y - 0.5, -2.0 * q.y, q.y + 0.5);
  var x = 0.0; var g = vec2<f32>(0.0); var xx = 0.0;
  for (var r = 0; r < 3; r++) { for (var k = 0; k < 3; k++) { let t = textureLoad(tex, clamp(vec2<i32>(ce) + vec2<i32>(k - 1, r - 1) + to, lo, hi), 0).r; let w = wx[k] * wy[r]; x += t * w; xx += t * t * w; g += t * vec2<f32>(ex[k] * wy[r], wx[k] * ey[r]); } }
  // Sure is it where the number grows by a metre a metre, and the nine places lie in one plane (what is left over is 0 there): both change softly, so the machine never stops along the edge of a square.
  let l = length(g) * 0.125; let sure = min(min(l - 0.76, 1.28 - l) * 12.0, min((60.0 - abs(x)) * 0.3, 2.0 - (xx - x * x - 0.25 * dot(g, g)))); if (sure > 0.0) { return vec4<f32>(x, g / (l * 8.0), smoothstep(0.0, 1.0, sure)); }
  let down = iceField(p, 1, list).yz - 0.5; let turn = atan2(down.y, down.x) / 0.5235988 + 0.5; let way = floor(turn) * 0.5235988; let apart = min(fract(turn), 1.0 - fract(turn)); let across = vec2<f32>(-sin(way), cos(way)); return vec4<f32>(dot(p, across), across, smoothstep(0.0, 1.0, -sure) * smoothstep(0.015, 0.13, apart) * smoothstep(0.012, 0.035, length(down))); }`, [softly]);
/** For the look of the snow (src/wobble/look.js). comb: as above, w: how much of the ribs still stands. dx, dy: one dot of the picture on the ground. xy: how the snow leans, z: how much less of the sky it sees, w: how much broken snow lies there. */
export const COMBED = `fn wbCombed(comb: vec4<f32>, dx: vec2<f32>, dy: vec2<f32>, world: vec2<f32>) -> vec4<f32> {
  let across = comb.yz; let along = vec2<f32>(-across.y, across.x); let dot1 = abs(dot(dx, across)) + abs(dot(dy, across)); let y = dot(world, along);
  // No two places are alike (hand). Where the ribs are too fine to be seen it only says how much sky they take, by less than a hundredth: a little further on it is not asked any more.
  let asks = smoothstep(${(RIB * 0.9).toFixed(4)}, ${(RIB * 0.45).toFixed(4)}, dot1); var hand = 0.0; if (asks > 0.0) { hand = asks * wbLayered(world * 0.55 + 3.0, 2); }
  let n = floor(comb.x / ${PASS}); let within = comb.x - (n + 0.5) * ${PASS}; let edge = ${PASS / 2} - abs(within); let up = 1.0 - 2.0 * fract(n * 0.5) * 2.0; // up the hill, down the hill, by turns
  // Ribs: round on top, narrow below. Where a dot of the picture is half as wide as one they are gone (later they ran together into waves nobody drove), and what is left of them is that they face a little less of the sky.
  let sees = smoothstep(${(RIB * 0.42).toFixed(4)}, ${(RIB * 0.18).toFixed(4)}, dot1); let stands = comb.w * (0.86 + 0.28 * hand) * smoothstep(0.02, 0.14, edge);
  var lean = vec2<f32>(0.0); var less = stands * 0.055; if (sees > 0.0) { let turn = 6.2831853 * (comb.x / ${RIB} + 0.37 * n) + 0.5 * hand; let si = sin(turn); let co = cos(turn); lean = across * (-0.52 * (si + 0.60 * si * co) * sees * stands); less += stands * sees * 0.11 * (-co - 0.2); }
  // The bars of the tiller lean the ribs its way: passes driven up the hill and down the hill lie side by side as light and dark bands, as on a mown lawn.
  let far = smoothstep(${PASS}, ${(PASS * 0.3).toFixed(2)}, dot1); lean += along * (0.045 * up * comb.w * far * smoothstep(0.0, 0.06 + dot1, edge)) - across * (0.010 * within / ${PASS / 2} * comb.w * far);
  // The seam: what the tiller let fall at its side, a finger high, torn, here and there gone.
  let wide = max(0.045, 0.6 * dot1); let e = edge / wide; if (e > 2.6 || dot1 > 1.2) { return vec4<f32>(lean, less, 0.0); }
  let here = smoothstep(-0.25, 0.25, wbLayered(vec2<f32>(y * 0.9, n * 7.0), 2)) * comb.w * smoothstep(1.2, 0.3, dot1); let ridge = exp(-e * e) * here * 0.045 / wide;
  lean += across * (0.9 * e * ridge * sign(within)); return vec4<f32>(lean, less, 0.55 * ridge * smoothstep(0.10, 0.03, dot1)); }`;
