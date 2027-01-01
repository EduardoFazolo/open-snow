// What everything people built is made of: eight surfaces, shared by houses, lifts, rails, street things and furniture (docs/HOUSES.md, "What they are made of"; the pictures: tools/resort/stuff.py).
// All of them lie as layers in two pictures, so a thing of six materials binds as much as a thing of one. How light falls on them is one rule for all: `matter` in src/terrain-view.js.
import * as THREE from 'three/webgpu';
import { Fn, If, abs, cameraPosition, dot, float, length, max, min, mix, normalGeometry, normalLocal, normalize, positionWorld, sampler, smoothstep, step, texture, varying, vec2, vec3, wgslFn } from 'three/tsl';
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
  Object.assign(map, { isArrayTexture: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, colorSpace: THREE.NoColorSpace });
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
  let a = textureSampleGrad(full, ss, uv * way, layer, dx * way, dy * way);
  var skin = mat4x4<f32>(vec4<f32>((a.xy - 0.502) * 2.0 * near, (a.w - 0.4) / 0.6, 0.5), vec4<f32>(vec3<f32>(a.z * 2.0), 1.0), vec4<f32>(0.0), vec4<f32>(0.0));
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

/** An upright piece has normals twice as long (`block` in details.js): then the grain of its wood runs up and down. */
export const UPRIGHT = 2;
/** Three times as long on a broad wooden face: it is made of boards, not of one piece. */
export const BOARDED = 3;

/** Everything that is not a wall, in its own light. rgb: its colour; n: its normal in the world; at: the place on it in metres, in axes that go with it (a thing that moves brings its own, or the grain swims);
 *  side: the normal in the same axes; turn: brings a direction from those axes into the world; kind: the colour that says what it is made of, if rgb is already stained; own: [share, way] where somebody has worked out the surface himself, a window for instance; extra: light of its own. upright: 1 where the grain runs up and down.
 *  Only what stands near enough to see it reads the pictures (6 to 14 mm a dot, some 9 m and more); further off it has the mean of its stuff, and the change goes over metres. */
export function built(t, maps, { rgb, n = normalize(varying(normalLocal)), at = positionWorld, side = n, extra = vec3(0), upright = step(1.5, varying(length(normalGeometry))).mul(step(varying(length(normalGeometry)), 2.5)), turn = v => v, kind = rgb, own = null, cast = 1, boarded = step(2.5, varying(length(normalGeometry))) }) {
  const body = Fn(() => {
    const c = vec3(rgb).toVar(), is = kindOf(vec3(kind), cast), timber = is.timber.toVar(), zinc = is.zinc.toVar(), concrete = is.concrete.toVar(), rubber = is.rubber.toVar(), snow = is.snow.toVar(), paint = is.paint.toVar(),
      N = vec3(n).toVar(), S = vec3(side).toVar(), P = vec3(at).toVar(), away = positionWorld.sub(cameraPosition).toVar(), far = length(away).toVar(),
      of = key => timber.mul(STUFF.timber[key]).add(zinc.mul(STUFF.zinc[key])).add(concrete.mul(STUFF.concrete[key])).add(rubber.mul(STUFF.rubber[key])).add(paint.mul(STUFF.paint[key])),
      way = vec3(of('rough').add(snow), zinc.mul(STUFF.zinc.metal), 1).toVar(),
      // how wide a dot of the picture is on it, in metres
      px = far.mul(length(t.pixR)).div(max(abs(dot(N, away)).div(far.max(0.01)), 0.18)).toVar(),
      planks = timber.mul(boarded).toVar(), reach = planks.mul(2).add(1).toVar(), near = smoothstep(reach.mul(0.014), reach.mul(0.006), px).mul(snow.oneMinus()).toVar();
    if (own) near.mulAssign(float(own[0]).oneMinus());
    If(near.greaterThan(0), () => {
      // the side of the box it lies on: three flat views, never one that turns with the surface (far from the middle of the map that tore the grain apart on everything round)
      const flat = step(0.72, abs(S.y)).toVar(), across = step(abs(S.z), abs(S.x)).mul(flat.oneMinus()).toVar(), right = S.z.sign().mul(flat.add(across).oneMinus()).add(flat).toVar(), back = S.x.sign().negate().mul(across).toVar(),
        u = P.x.mul(right).add(P.z.mul(back)), v = mix(P.y, P.z.negate(), flat), tall = upright.mul(timber).add(timber.oneMinus()).toVar(),
        uv = mix(vec2(v, u), vec2(u, v), tall), size = of('size').add(planks.mul(STUFF.boards.size - STUFF.timber.size)).max(0.1).toVar(), d = px.div(size).toVar(),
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
      const patch = t.noiseAt(P.mul(vec3(1.9, 0.6, 1.9))).mul(0.6).add(t.noiseAt(P.mul(vec3(7, 1.7, 7)).add(5)).mul(0.4)).sub(0.5).toVar();
      c.mulAssign(patch.mul(aged).mul(0.75).add(1));
      way.x.assign(way.x.sub(patch.mul(aged).mul(0.35)).clamp(0.3, 0.84));
    });
    if (own) way.assign(mix(way, own[1], own[0]));
    return t.matter(c, N, positionWorld, extra, way);
  });
  return body();
}

/** What is given to `matter` for a part whose look somebody works out himself. */
export const wayOf = (rough, metal = 0, open = 1) => vec3(rough, metal, open);
