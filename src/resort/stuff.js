// What everything people built is made of: eight surfaces, shared by houses, lifts, rails, street things and furniture (docs/HOUSES.md, "What they are made of"; the pictures: tools/resort/stuff.py).
// All of them lie as layers in two pictures, so a thing of six materials binds as much as a thing of one. How light falls on them is one rule for all: `matter` in src/terrain-view.js.
import * as THREE from 'three/webgpu';
import { Fn, If, abs, cameraPosition, dot, exp, float, floor, fract, fwidth, length, max, min, mix, normalGeometry, normalLocal, normalize, positionGeometry, positionWorld, sampler, sin, smoothstep, step, texture, varying, vec2, vec3, wgslFn } from 'three/tsl';
import { bringPicture } from '../bring.js';
import { maps, smaller } from '../graphics.js';

/** size: metres a tile. rough: what it has far away, where nobody can see more of it. metal: how much of it is bare metal and not rust, dirt or paint. */
export const STUFF = {
  boards: { size: 2, rough: 0.7, metal: 0 }, // cladding, the grain runs along u
  plaster: { size: 1.8, rough: 0.89, metal: 0 },
  concrete: { size: 2.7, rough: 0.76, metal: 0 },
  stone: { size: 1.52, rough: 0.78, metal: 0 },
  timber: { size: 1, rough: 0.6, metal: 0 }, // beams, rails, posts: one piece without joints, the grain runs up and down
  paint: { size: 1, rough: 0.4, metal: 0 }, // painted steel
  zinc: { size: 0.5, rough: 0.54, metal: 0.8 }, // hot-dipped steel, flake beside flake
  rubber: { size: 0.4, rough: 0.78, metal: 0 }, // tyres, cushions, plastic
};
const NAMES = Object.keys(STUFF);
export const LAYER = Object.fromEntries(NAMES.map((name, i) => [name, i]));

/** One picture of many layers. The page unpacks them beside the game and lets go of its copy when the chip has it. */
function layers(tail, full) {
  const size = maps === 2 ? full : full / 2,
    map = new THREE.DataArrayTexture(null, size, size, NAMES.length);
  Object.assign(map, { isArrayTexture: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, colorSpace: THREE.NoColorSpace });
  if (!globalThis.createImageBitmap) return map; // tests without a browser
  const data = new Uint8Array(size * size * 4 * NAMES.length),
    plain = new THREE.ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  Promise.all(
    NAMES.map(async (name, i) => {
      const image = await smaller(await bringPicture(`/resort/stuff/${name}${tail}.webp`, at => plain.loadAsync(at)), size / full),
        k = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true });
      k.drawImage(image, 0, 0);
      image.close();
      data.set(k.getImageData(0, 0, size, size).data, size * size * 4 * i);
    }),
  ).then(() => Object.assign(map, { image: { data, width: size, height: size, depth: NAMES.length }, needsUpdate: true }));
  map.onUpdate = () => {
    if (map.image.data) map.image = { width: size, height: size, depth: NAMES.length, complete: false };
  };
  return map;
}
const pictures = [layers('', 1024), layers('_hue', 512)];
/** The two pictures as nodes: `full` (lean, light, rough) and `hue` (colour, how open, how high), and the sampler both are read with. */
export const stuff = () => {
  const [full, hue] = pictures.map(map => texture(map));
  return { full, hue, ss: sampler(full) };
};

/** A place on a surface: first column the slope right and up, how rough, how high; second its colour against the mean (1 is the mean) and how much sky it sees.
 *  uv counts tiles. near: 0 where hue and dimples are too small to be seen, then they are not read. Needs no derivatives, so it may stand behind a condition. */
export const stuffWgsl = `
fn stuffAt(full: texture_2d_array<f32>, hue: texture_2d_array<f32>, ss: sampler, uv: vec2<f32>, dx: vec2<f32>, dy: vec2<f32>, layer: i32, near: f32) -> mat4x4<f32> {
  let way = vec2<f32>(1.0, -1.0);
  let wide = smoothstep(0.035, 0.06, max(length(dx), length(dy))); // so far off a tile is one even tone: nothing is read at all
  if (wide >= 1.0 && near <= 0.0) { return mat4x4<f32>(vec4<f32>(0.0, 0.0, 0.7, 0.5), vec4<f32>(1.0), vec4<f32>(0.0), vec4<f32>(0.0)); }
  let a = textureSampleGrad(full, ss, uv * way, layer, dx * way, dy * way);
  var skin = mat4x4<f32>(vec4<f32>((a.xy - 0.502) * 2.0 * near, (a.w - 0.4) / 0.6, 0.5), vec4<f32>(vec3<f32>(mix(a.z * 2.0, 1.0, wide)), 1.0), vec4<f32>(0.0), vec4<f32>(0.0));
  if (near > 0.0) {
    let b = textureSampleGrad(hue, ss, uv * way, layer, dx * way, dy * way);
    let red = exp((b.x - 0.502) * 2.0); let blue = exp((b.z - 0.502) * 2.0);
    skin[0].w = (b.w - 0.4) / 0.6;
    skin[1] = vec4<f32>(skin[1].xyz * mix(vec3<f32>(1.0), vec3<f32>(red, max((1.0 - 0.2126 * red - 0.0722 * blue) / 0.7152, 0.0), blue), near), mix(1.0, b.y, near));
  }
  return skin;
}`;
const stuffAt = wgslFn(stuffWgsl);

/** What a thing is made of says its colour, so nobody has to write it down twice: brown is timber, a strong colour is paint, a neutral grey is zinc, a warm one concrete, nearly black is rubber, nearly white is snow. `cast`: 0 where nothing is made of concrete (lifts): then warm greys are paint.
 *  Written for the colours the parts of this folder have (tests/stuff.test.js holds them against it). Gives shares of 0 or 1. */
export function kindOf(rgb, cast = 1) {
  const hi = max(rgb.r, max(rgb.g, rgb.b)), lo = min(rgb.r, min(rgb.g, rgb.b)), light = dot(rgb, vec3(0.3, 0.6, 0.1)),
    strong = step(0.42, hi.sub(lo).div(hi.max(1e-4))),
    snow = step(0.72, lo),
    timber = step(rgb.b.mul(1.5), rgb.r).mul(step(rgb.r.mul(0.42), rgb.g)).mul(step(rgb.b, rgb.g)).mul(step(hi, 0.7)),
    bright = strong.mul(timber.oneMinus()),
    plain = timber.oneMinus().mul(bright.oneMinus()).mul(snow.oneMinus()).toVar(),
    rubber = step(light, 0.036).mul(plain),
    concrete = step(0.15, light).mul(step(rgb.b.mul(1.045), rgb.r)).mul(plain).mul(cast),
    zinc = step(0.12, light).mul(step(light, 0.45)).mul(step(rgb.r, rgb.b.mul(1.045))).mul(plain),
    paint = plain.mul(rubber.add(concrete).add(zinc).oneMinus()).add(bright);
  return { snow, timber, rubber, concrete, zinc, paint };
}
/** The same for plain numbers: the name of what it is made of. */
export function named([r, g, b]) {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), light = 0.3 * r + 0.6 * g + 0.1 * b;
  if (r >= 1.5 * b && g >= 0.42 * r && g >= b && hi <= 0.7) return 'timber';
  if ((hi - lo) / Math.max(hi, 1e-4) >= 0.42) return 'paint';
  if (lo >= 0.72) return 'snow';
  if (light <= 0.036) return 'rubber';
  if (light >= 0.15 && r >= 1.045 * b) return 'concrete';
  return light >= 0.12 && light <= 0.45 ? 'zinc' : 'paint';
}

/** How long the normals of a box are (`formed`) says what its wood is: 1 one piece that lies, 2 one that stands (the grain runs up and down), 3 a broad face of lying boards, 4 of upright ones, 5 sheet metal in panels (`panels`).
 *  The part behind the point says how low a place is on its piece: 0 at the top edge, LOW at the bottom, where wood goes grey and dirt gathers. */
export const UPRIGHT = 2, BOARDED = 3, STANDING = 4, PANELS = 5;
const LOW = 0.4;
/** Breadth of a board, metres: fifteen in a tile of `boards` (tools/resort/stuff.py lays them evenly). */
export const BOARD = STUFF.boards.size / 15;
/** Writes that into the normals of a box of this size, before anything turns it. */
export function formed(geo, w, h, d, what) {
  const [thin, broad] = [w, h, d].sort((a, c) => a - c), stands = h > w && h > d, { normal: { array }, position } = geo.attributes;
  const long = what ?? (broad > 0.45 || (broad > 0.2 && thin < 0.1) ? (stands ? STANDING : BOARDED) : stands ? UPRIGHT : 1);
  geo.computeBoundingBox();
  const { min: a, max: b } = geo.boundingBox;
  for (let i = 0; i < array.length; i++) array[i] *= long + (LOW * (b.y - position.getY((i / 3) | 0))) / Math.max(b.y - a.y, 1e-6);
  return geo;
}

/** Painted sheet in panels, a seam every 1.1 m: how light it is and how rough. along: metres across the seams; up: metres up; px: a dot in metres; wall: 1 on upright faces. Even in colour: dirt lies in the seams and runs down beside them in thin threads. */
export function panels(t, along, up, px, wall) {
  const a = along.div(1.1).toVar(), d = abs(fract(a).sub(0.5)).sub(0.5).abs().mul(1.1).toVar(), w = max(px, 0.014).toVar(),
    seam = smoothstep(w, 0, d).mul(float(0.014).div(w)), lip = smoothstep(w, 0, abs(d.sub(0.026))).mul(float(0.014).div(w)),
    thread = smoothstep(0.52, 0.72, t.noiseAt(vec3(along.mul(9), up.mul(0.5), 3.7))).mul(exp(d.mul(-7)).mul(0.8).add(0.12)).mul(smoothstep(0.12, 0.03, px)).mul(wall),
    each = fract(sin(floor(a).mul(12.9898)).mul(43758.55)).sub(0.5);
  return { tone: seam.mul(-0.62).add(1).mul(lip.mul(0.07).add(1)).mul(thread.mul(-0.3).add(1)).mul(each.mul(0.05).add(1)), rough: each.mul(0.08).add(0.36).add(thread.mul(0.3)) };
}

/** Everything that is not a wall, in its own light. rgb: its colour; n: its normal in the world; at: the place on it in metres, in axes that go with it (a thing that moves brings its own, or the grain swims);
 *  side: the normal in the same axes; turn: brings a direction from those axes into the world; kind: the colour that says what it is made of, if rgb is already stained; own: [share, way] where somebody has worked out the surface himself, a window for instance; extra: light of its own. upright: 1 where the grain runs up and down.
 *  Only what stands near enough to see it reads the pictures (6 to 14 mm a dot, some 9 m and more); further off it has the mean of its stuff, and the change goes over metres. */
export function built(t, maps, { rgb, n = normalize(varying(normalLocal)), at = positionWorld, side = n, extra = vec3(0), upright = null, turn = v => v, kind = rgb, own = null, cast = 1, boarded = null, sheets = false }) {
  const body = Fn(() => {
    const long = upright ? null : varying(length(normalGeometry)).toVar(), sort = long && floor(long.add(0.05)).toVar(), is1 = k => step(abs(sort.sub(k)), 0.5), broad = (boarded ? float(boarded) : step(2.5, sort)).toVar(), stands = (upright ? float(upright) : is1(UPRIGHT).add(is1(STANDING))).toVar(),
      low = long ? long.sub(sort).div(LOW).clamp(0, 1).toVar() : float(0), fall = long ? fwidth(varying(length(normalGeometry))).div(LOW).max(1e-5).toVar() : float(1);
    const c = vec3(rgb).toVar(), is = kindOf(vec3(kind), cast), sheet = is.zinc.mul(cast ? 0 : 1).mul(broad).toVar(), timber = is.timber.toVar(), zinc = is.zinc.sub(sheet).toVar(), concrete = is.concrete.toVar(), rubber = is.rubber.toVar(), snow = is.snow.toVar(), paint = is.paint.add(sheet).toVar(), // on lifts only tubes are bare zinc, what is broad there is painted sheet
      N = vec3(n).toVar(), S = vec3(side).toVar(), P = vec3(at).toVar(), away = positionWorld.sub(cameraPosition).toVar(), far = length(away).toVar(),
      of = key => timber.mul(STUFF.timber[key]).add(zinc.mul(STUFF.zinc[key])).add(concrete.mul(STUFF.concrete[key])).add(rubber.mul(STUFF.rubber[key])).add(paint.mul(STUFF.paint[key])),
      way = vec3(of('rough').add(snow), zinc.mul(STUFF.zinc.metal), 1).toVar(),
      // how wide a dot of the picture is on it, in metres
      px = far.mul(length(t.pixR)).div(max(abs(dot(N, away)).div(far.max(0.01)), 0.18)).toVar(),
      planks = timber.mul(broad).toVar(), reach = planks.mul(2).add(1).toVar(), near = smoothstep(reach.mul(0.014), reach.mul(0.006), px).mul(snow.oneMinus()).toVar();
    if (own) near.mulAssign(float(own[0]).oneMinus());
    // the side of the box it lies on: three flat views, never one that turns with the surface (far from the middle of the map that tore the grain apart on everything round)
    const flat = step(0.72, abs(S.y)).toVar(), across = step(abs(S.z), abs(S.x)).mul(flat.oneMinus()).toVar(), right = S.z.sign().mul(flat.add(across).oneMinus()).add(flat).toVar(), back = S.x.sign().negate().mul(across).toVar(),
      u = P.x.mul(right).add(P.z.mul(back)).toVar(), v = mix(P.y, P.z.negate(), flat).toVar(), tall = stands.mul(timber).add(timber.oneMinus()).toVar();
    If(near.greaterThan(0), () => {
      const uv = mix(vec2(v, u), vec2(u, v), tall), size = of('size').add(planks.mul(STUFF.boards.size - STUFF.timber.size)).max(0.1).toVar(), d = px.div(size).toVar(),
        layer = timber.mul(LAYER.timber).mul(planks.oneMinus()).add(zinc.mul(LAYER.zinc)).add(concrete.mul(LAYER.concrete)).add(rubber.mul(LAYER.rubber)).add(paint.mul(LAYER.paint)).add(0.5).toInt(),
        skin = stuffAt({ full: maps.full, hue: maps.hue, ss: maps.ss, uv: uv.div(size), dx: vec2(d, 0), dy: vec2(0, d), layer, near }).toVar(),
        s = skin.element(0), lean = mix(s.yx, s.xy, tall).toVar();
      c.mulAssign(mix(vec3(1), skin.element(1).xyz, near));
      // in the axes of the thing the surface leans right and up; N follows by as much as it stands in the world like S
      const e = vec3(right.mul(lean.x), lean.y.mul(flat.oneMinus()), back.mul(lean.x).sub(lean.y.mul(flat)));
      N.assign(normalize(N.add(turn(e))));
      way.x.assign(mix(way.x, s.z, near));
      way.z.assign(skin.element(1).w);
    });
    // Steel and concrete that stand outside are never one even tone: soft patches, drawn out downwards as the rain runs, seen from further off than the grain.
    const aged = zinc.add(concrete).mul(smoothstep(0.05, 0.02, px)).toVar();
    If(aged.greaterThan(0), () => {
      const patch = t.noiseAt(P.mul(vec3(3.1, 0.9, 3.1))).sub(0.5).mul(0.8).toVar();
      c.mulAssign(patch.mul(aged).mul(0.75).add(1));
      way.x.assign(way.x.sub(patch.mul(aged).mul(0.35)).clamp(0.3, 0.84));
    });
    // Wood keeps its light and dark from afar: no board is as light as the next, a dark gap lies between them, and one piece has long streaks. Drawn by how much of a dot they cover, and gone before a dot is as wide as a board.
    const grown = timber.mul(smoothstep(0.1, 0.045, px)).toVar();
    If(grown.greaterThan(0), () => {
      const b = mix(v, u, stands).div(BOARD).toVar(), w = max(px.div(BOARD), 0.05).toVar(), gap = smoothstep(w, 0, abs(fract(b).sub(0.5)).sub(0.5).abs()).mul(float(0.05).div(w)).mul(planks),
        each = fract(sin(floor(b).mod(997).mul(12.9898).add(across.mul(7))).mul(43758.55)).sub(0.5).mul(planks), streak = t.noiseAt(P.mul(mix(vec3(0.7, 19, 0.7), vec3(19, 0.7, 19), stands))).sub(0.5);
      c.mulAssign(each.mul(0.62).add(streak.mul(0.55)).mul(grown).add(1).mul(gap.mul(grown).mul(-0.75).add(1)));
    });
    if (long) {
      // At its lower edge wood goes grey and pale from wet snow, and on paint stands a thin line of dirt.
      const edge = low.oneMinus().mul(px).div(fall).toVar(), side1 = smoothstep(0.6, 0.3, abs(S.y)).mul(step(1e-3, low)).toVar(), grey = timber.mul(side1).mul(exp(edge.mul(-9))).mul(smoothstep(0.12, 0.05, px)).mul(0.5), line = paint.mul(broad).mul(side1).mul(smoothstep(px.add(0.045), 0, edge)).mul(float(0.045).div(px.add(0.045)));
      c.assign(mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))).mul(vec3(1.5, 1.42, 1.3)), grey).mul(line.mul(-0.6).add(1)));
      way.x.addAssign(line.mul(0.3));
    }
    if (sheets) {
      const on = is1(PANELS).mul(step(0.5, paint)).toVar(), here = varying(positionGeometry).toVar(), ends = step(0.9, abs(varying(normalGeometry).z.div(long))).toVar();
      If(on.greaterThan(0), () => {
        const skin = panels(t, mix(here.z, here.x, ends), here.y, px, smoothstep(0.6, 0.3, abs(S.y)));
        c.mulAssign(skin.tone);
        way.x.assign(skin.rough);
      });
    }
    way.x.addAssign(timber.add(concrete).add(rubber).mul(smoothstep(0.015, 0.035, px)).mul(0.45)); // the faint gleam of what is matt is not worth its sums from afar
    if (own) way.assign(mix(way, own[1], own[0]));
    return t.matter(c, N, sheets ? positionWorld.add(S.mul(is1(PANELS).mul(0.15))) : positionWorld, extra, way); // panels: lit a hand's breadth above themselves, or the dots of the shadow picture stand on them like bricks
  });
  return body();
}

/** What is given to `matter` for a part whose look somebody works out himself. */
export const wayOf = (rough, metal = 0, open = 1) => vec3(rough, metal, open);
