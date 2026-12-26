// What is drawn on a car's skin and behind its panes: lamps that reach round the corners, grille, plates, gaps round the doors, seats and who drives. All of it distances worked out point by point, so it stays crisp from any distance
// and takes no corner of the body. The numbers of a kind come in four fours (`marks` in carlook.js): c0 front, rear, height of the bonnet's edge and of the tail; c1 half width, sill, height of the rear lamps, where they begin;
// c2 front edge of the doors, post, rear edge, black plastic round the wheels or not; c3 half the way between the axles, wheel arch, axle's height, split rear door or not. Metres; at: x right, y up, z backwards.
import { wgslFn } from 'three/tsl';

const ink = wgslFn(`fn carInk(d: f32, px: f32) -> f32 { return clamp(.5 - d / px, 0., 1.); }`);
const line = wgslFn(`fn carLine(d: f32, w: f32, px: f32) -> f32 { let h = max(w, px * .5); return clamp(.5 - (abs(d) - h) / px, 0., 1.) * w / h; }`);
const plank = wgslFn(`fn carBox(p: vec2<f32>, h: vec2<f32>, r: f32) -> f32 { let q = abs(p) - h + r; return length(max(q, vec2<f32>(0.))) + min(max(q.x, q.y), 0.) - r; }`);
/** Distance to the front lamp and the rear lamp, and how far along each (metres from its inner end, round the corner). */
export const lampShape = wgslFn(`fn carLampShape(at: vec3<f32>, crown: f32, c0: vec4<f32>, c1: vec4<f32>) -> vec4<f32> {
  let u = -at.z; let ax = abs(at.x);
  let a0 = c1.x * .46; let a1 = c1.x + .34; let s = ax + max(c0.x - u, 0.); let q = clamp((s - a0) / (a1 - a0), 0., 1.);
  let y = at.y - (mix(crown, c0.z, .45) - .125 + .02 * q);
  let f = select(max(abs(y) - mix(.06, .024, q * q), max(a0 + y * .6 - s, s - a1)), 1., u < c0.x - .9);
  let b0 = c1.w; let b1 = c1.x + .22; let r = ax + max(u - c0.y, 0.); let p = clamp((r - b0) / (b1 - b0), 0., 1.);
  let w = at.y - (mix(crown, c0.w, .5) - .035 - c1.z * .5);
  let g = select(max(abs(w) - c1.z * .5 * mix(.66, 1., p), max(b0 - w * .4 - r, r - b1)), 1., u > c0.y + .7);
  return vec4<f32>(f, g, s - a0, r - b0);
}`);
/** Colour of the skin and how much it shines (1: lacquer). */
export const carSkin = wgslFn(`fn carSkin(at: vec3<f32>, coat: vec3<f32>, crown: f32, px: f32, l: vec4<f32>, c0: vec4<f32>, c1: vec4<f32>, c2: vec4<f32>, c3: vec4<f32>) -> vec4<f32> {
  var c = vec4<f32>(coat, 1.);
  let u = -at.z; let ax = abs(at.x); let y = at.y - c1.y; let black = vec4<f32>(.017, .018, .02, .1); let gap = vec4<f32>(.012, .012, .013, .0);
  let wheels = min(length(vec2<f32>(u - c3.x, at.y - c3.z)), length(vec2<f32>(u + c3.x, at.y - c3.z))) - c3.y;
  c = mix(c, vec4<f32>(.026, .027, .03, .12), carInk(min(y - mix(.05, .15, c2.w), mix(1., wheels - .055, c2.w)), px));
  if (u > c0.x - .3) {
    let top = c0.z - .165; let mouth = carBox(vec2<f32>(at.x, y - .115), vec2<f32>(c1.x * .56, .05), .035);
    c = mix(c, black, carInk(min(mouth, carBox(vec2<f32>(ax - c1.x * .73, y - .17), vec2<f32>(.075, .06), .03)), px));
    let grille = carBox(vec2<f32>(at.x, at.y - top), vec2<f32>(c1.x * .46 - .035, .05), .03);
    c = mix(c, vec4<f32>(.2, .21, .22, .7), carInk(grille - .008, px));
    c = mix(c, mix(black, vec4<f32>(.045, .047, .05, .5), carLine(fract(at.y * 38.) - .5, .16, px * 38.)), carInk(grille, px));
    let badge = length(vec2<f32>(at.x, at.y - top)) - .042;
    c = mix(c, vec4<f32>(.42, .43, .45, 1.2), carInk(badge, px));
    c = mix(c, black, carInk(abs(badge + .016) - .005, px));
  }
  if (u < c0.y + .3) {
    c = mix(c, black, carInk(carBox(vec2<f32>(at.x, y - .06), vec2<f32>(c1.x * .66, .075), .04), px));
    let lid = select(max(ax - c1.w - .02, .31 - y), min(abs(at.x), abs(ax - c1.x * .8)), c3.w > .5);
    c = mix(c, gap, max(carLine(lid, .0025, px) * step(.3, y), carLine(y - .305, .0025, px) * step(ax, c1.x * .93)));
  }
  // plates, with letters nobody can read
  let ahead = u > 0.; let rear = select((c0.w - .035 - c1.z + c1.y + .3) * .5, c1.y + .43, c3.w > .5);
  let p = vec2<f32>(at.x * select(-1., 1., ahead), at.y - select(rear, (c0.z - .165 + c1.y + .115) * .5, ahead)); let plate = carBox(p, vec2<f32>(.26, .055), .008);
  if (plate < px && (u > c0.x - .1 || u < c0.y + .1)) {
    let g = (p.x + .2) / .4 * 9.; let n = floor(g); let f = vec2<f32>(fract(g) - .5, p.y / .0445); let seed = fract(sin(vec4<f32>(1., 2., 3., 4.) * (n + 3.1) * 12.9898 + dot(coat, vec3<f32>(311.7, 74.7, 191.3))) * 43758.547);
    var ink = min(min(carBox(f - vec2<f32>(-.28, -.33 + .66 * step(.5, seed.x)), vec2<f32>(.07, .33 + .4 * step(.3, seed.y)), .01), carBox(f - vec2<f32>(.28, .33 - .66 * step(.5, seed.z)), vec2<f32>(.07, .36), .01)), min(carBox(f - vec2<f32>(0., .66 * sign(seed.y - .5)), vec2<f32>(.33, .09), .01), carBox(f, vec2<f32>(.3, .08), .01)));
    if (n == 2. || n == 6.) { ink = carBox(f, vec2<f32>(.2, .08), .01); }
    var q = mix(vec3<f32>(.6, .6, .58), vec3<f32>(.02), carInk(ink, px * 22.) * step(abs(p.x), .2) * .9);
    q = mix(q, vec3<f32>(.015, .05, .3), step(.222, abs(p.x)));
    c = mix(c, vec4<f32>(q, .25), carInk(plate, px));
  }
  // doors: their edge follows the wheel arch
  if (u < c0.x - .3 && u > c0.y + .2) {
    let door = max(max(u - c2.x, c2.z - u), max(.1 + .06 * c2.w - y, .05 - wheels));
    c = mix(c, gap, max(carLine(door, .0024, px), carLine(u - c2.y, .0024, px) * step(door, 0.)));
    c = mix(c, gap, carLine(at.y - crown + .05, .002, px) * step(c2.x + .25, u) * .9);
  }
  // lamps
  let glass = carInk(l.x, px);
  if (glass > 0.) {
    let y2 = at.y - (mix(crown, c0.z, .45) - .125); var k = vec4<f32>(.03, .032, .037, 1.5); let d = min(length(vec2<f32>(l.z - .1, y2)), length(vec2<f32>(l.z - .215, y2 - .004)));
    k = mix(k, vec4<f32>(.5, .52, .55, 1.5), carInk(d - .037, px)); k = mix(k, vec4<f32>(.07, .075, .085, 1.6), carInk(d - .027, px));
    k = mix(k, vec4<f32>(.7, .72, .75, 1.2), carLine(l.x + .011, .005, px) * step(y2, .01));
    c = mix(c, k, glass);
  }
  let red = carInk(l.y, px);
  if (red > 0.) {
    let e = at.y - (mix(crown, c0.w, .5) - .035 - c1.z * .5) + c1.z * .2;
    var k = mix(vec4<f32>(.13, .004, .005, 1.1), vec4<f32>(.34, .012, .012, 1.1), carLine(l.y + .022, .008, px));
    k = mix(k, vec4<f32>(.3, .3, .3, 1.1), carInk(carBox(vec2<f32>(l.w - .1, e), vec2<f32>(.05, .014), .006), px));
    c = mix(c, k, red);
  }
  return c;
}`, [ink, line, plank]);
/** What shines of it: headlamps, rear lamps, brake lamps, winkers. */
export const carShine = wgslFn(`fn carShine(at: vec3<f32>, crown: f32, px: f32, l: vec4<f32>, c0: vec4<f32>, c1: vec4<f32>) -> vec4<f32> {
  let y = at.y - (mix(crown, c0.z, .45) - .125); let d = min(length(vec2<f32>(l.z - .1, y)), length(vec2<f32>(l.z - .215, y - .004)));
  let a = carInk(l.x, px); let b = carInk(l.y, px); let strip = carLine(l.x + .011, .005, px) * step(y, .01);
  return vec4<f32>(a * max(carInk(d - .03, px), strip * .3), a * strip, b * max(carLine(l.y + .022, .009, px), .12), a * carLine(l.x + .011, .006, px) * step(.3, l.z) + b * carInk(abs(at.y - (mix(crown, c0.w, .5) - .035 - c1.z * .5) - c1.z * .18) - .017, px) * step(.05, l.w));
}`, [ink, line]);
/** Through a pane into the car: rgb what stands inside, a: how much of the outside one sees through the panes on the other side. c: seats, foot of the panes, roof, rear; who: jacket 0..1, below 0 nobody. */
export const inside = wgslFn(`fn carInside(o: vec3<f32>, v: vec3<f32>, c: vec4<f32>, post: f32, half: f32, who: f32) -> vec4<f32> {
  let e = vec3<f32>(select(-1., 1., v.x > 0.), 1., select(-1., 1., v.z > 0.)); let w = e * max(abs(v), vec3<f32>(1e-4));
  let tx = (e.x * half - o.x) / w.x; let tz = (select(-c.x - .95, -c.w, v.z > 0.) - o.z) / w.z; let t = max(min(tx, tz), 0.); let out = o + v * t;
  let edge = select(half - abs(out.x), abs(-out.z - post) - .05, tx < tz);
  var see = smoothstep(c.y + .015, c.y + .03, out.y) * smoothstep(c.z - .085, c.z - .1, out.y) * smoothstep(0., .02, edge) * select(1., 0., c.w > c.x - 1. && v.z > 0. && tz < tx);
  var col = vec3<f32>(.02, .021, .023) * (1. + smoothstep(c.z - .1, c.z, out.y) * 2.); var near = 1e3;
  for (var i = 0; i < 9; i++) {
    let left = select(1., -1., i % 2 == 0); var m = vec3<f32>(.36 * left, c.y + .13, -c.x + .1); var r = vec3<f32>(.135, .1, .05); var k = vec3<f32>(.03, .031, .034);
    if (i > 1) { m = vec3<f32>(.36 * left, c.y - .16, -c.x + .08); r = vec3<f32>(.25, .3, .09); }
    if (i > 3) { m = vec3<f32>(.36 * left, c.y + .03, -c.x + .98); r = vec3<f32>(.13, .09, .05); }
    if (i == 6) { m = vec3<f32>(-.36, c.y + .17, -c.x - .1); r = vec3<f32>(.078, .115, .098); k = vec3<f32>(.34, .2, .145); }
    if (i == 7) { m = vec3<f32>(-.36, c.y - .13, -c.x - .06); r = vec3<f32>(.23, .2, .13); k = mix(vec3<f32>(.05, .07, .14), vec3<f32>(.3, .05, .035), who); }
    if (i == 8) { m = vec3<f32>(-.36, c.y + .225, -c.x - .085); r = vec3<f32>(.084, .075, .104); k = mix(vec3<f32>(.03, .025, .02), vec3<f32>(.16, .17, .2), step(.5, fract(who * 7.))); }
    if (i > 5 && who < 0.) { break; }
    if (i > 3 && i < 6 && c.w > c.x - 1.) { continue; }
    let a = (o - m) / r; let d = v / r; let dd = dot(d, d); let b = dot(a, d); let h = b * b - dd * (dot(a, a) - 1.);
    if (h <= 0.) { continue; }
    let q = (-b - sqrt(h)) / dd;
    if (q > 0. && q < near && q < t + .05) { near = q; see = 0.; let n = normalize((a + d * q) / r); col = k * (.55 + .45 * n.y); }
  }
  return vec4<f32>(col, see);
}`);
