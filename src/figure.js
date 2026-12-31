import { maps, smaller } from './graphics.js';
import * as THREE from 'three/webgpu';
import { bring, bringPicture } from './bring.js';
import { BONES, TIP, SHIN, THIGH, BELLY, BIND, BOARD, PELVIS, AT, STANCE, SEGMENTS, makeBody, copyBody, joinBody } from './motion/skeleton.js';
import { Carrier, Wish, between, clamp } from './motion/carrier.js';
import { Ride } from './motion/ride.js';
import { Walk } from './motion/walk.js';
import { sit, holds } from './motion/sit.js';
import { aboard } from './motion/aboard.js';
import { stance } from './motion/stance.js';
import { Dress } from './motion/dress.js';
import { trunk, closeSeams, place as onNet } from './motion/cloth.js';
import { hang, folded, worked, settle, through, tucked, crust, damp, fabricAt, dress } from './motion/shell.js';
import { lie } from './motion/caked.js';
import { onGlove, ready as creased } from './motion/sewn.js';
import { Fall } from './motion/fall.js';
import { strap } from './motion/strap.js';
import { whiteDeck, helmetCamera, closedCuffs } from './motion/outfit.js';
import { roll, linedLegs } from './motion/edges.js';
import { outfit as wardrobe, dyes, cut, PARTS } from './motion/wardrobe.js';
import {
  smoothstep,
  positionGeometry,
  positionWorld,
  normalWorld,
  uv,
  reflectVector,
  vec2,
  vec3,
  atan,
  texture,
  Fn,
  If,
  attribute,
  float,
  uniform,
  uniformArray,
  int,
  varying,
  mix,
  max,
  normalView,
  positionViewDirection,
  positionView, cameraProjectionMatrix, cameraViewMatrix, vec4,
  faceDirection,
  normalMap as normalMapped,
  specularColor,
  diffuseColor,
  specularColorBlended,
  specularF90,
} from 'three/tsl';

const X = new THREE.Vector3(1, 0, 0),
  Y = new THREE.Vector3(0, 1, 0);

const PART = b => (b === 0 ? 0 : b === 1 || b === 2 ? 4 : b === 3 || b === 5 || b === 13 ? 2 : b === 15 ? 5 : b === 11 || b === 12 || b >= 18 ? 3 : 1); // of PARTS in wardrobe.js, by bone
const HANDS = b => b === 11 || b === 12 || (b >= 18 && b <= 25);
/** tips: fingers bend in the middle too (bones from TIP on, for the drawn rider only). outfit: from the wardrobe. thin: the lighter triangles of tools/rider/thin.mjs, for riding distance and for the shadow. */
export function geometry(bytes, outfit = 'own', thin = null, tips = false) {
  const g = new THREE.BufferGeometry();
  let [count, gearEnd, bodyEnd] = new Uint32Array(bytes, 0, 3),
    index = new Uint16Array(bytes, 12 + count * 48);
  let data = new Float32Array(bytes.slice(12, 12 + count * 48));
  let camera;
  ({ data, index, at: bodyEnd } = closedCuffs(data, index, bodyEnd));
  ({ data, index, at: bodyEnd } = linedLegs(data, index, bodyEnd));
  ({ data, camera } = helmetCamera(data));
  g.userData = { gearEnd, bodyEnd };
  count = data.length / 12;
  const buffer = new THREE.InterleavedBuffer(data, 12);
  for (const [name, size, offset] of [
    ['position', 3, 0],
    ['normal', 3, 3],
    ['uv', 2, 6],
  ])
    g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, offset));
  const surface = new Float32Array(count * 11), spot = [0, 0, 0, 0]; // fabric, shade, and where it hangs on the simulated cloth
  // Nominal panel width, length and channel of the repeatable scan.
  const scans = [
    [0.278 / 0.28522, 0.102 / 0.2789, 3],
    [0.59 / 0.26456, 0.815 / 0.2644, 2],
    null,
    [0.47 / 0.29102, 0.648 / 0.2808, 1],
    [1.18 / 0.29102, 0.633 / 0.2808, 1],
  ];
  const indices = new Uint16Array(count * 4),
    weights = new Float32Array(count * 4);
  // The seat of the trousers was a flat plug hidden in the jacket. Folded deep, the jacket opened on a hole: give him a behind.
  for (let j = 0; j < data.length; j += 12)
    if (data[j + 9] === 13 && data[j + 1] < 0.02) {
      if (data[j + 1] < -0.1) data[j] = data[j + 2] = 0; // its open end is closed
      const low = Math.min(1, (0.02 - data[j + 1]) / 0.13),
        r = Math.hypot(data[j], data[j + 2]) || 1,
        wide = 1 + 0.06 * low * Math.min(1, r / 0.1);
      data[j] = data[j] * wide - 0.006 * low;
      data[j + 1] -= 0.062 * low;
      data[j + 2] *= Math.min(wide, 0.165 / Math.max(Math.abs(data[j + 2]), 0.01));
    }
  // Round, and always inside the body the jacket lies on (the tubes of the coat in cloth.js): its square corners looked out through the back of the jacket.
  for (let j = 0; j < data.length; j += 12)
    if (data[j + 9] === 13) {
      const up = THREE.MathUtils.clamp((data[j + 1] + 0.1) / 0.12, 0, 1), x = data[j] + 0.005, out = Math.hypot(x / (0.116 + 0.008 * up), data[j + 2] / (0.172 + 0.01 * up)), fit = Math.min(1, 0.92 / Math.max(out, 0.01));
      data[j] = x * fit - 0.005;
      data[j + 2] *= fit;
    }
  const sewn = data.slice(); // as modelled: where each corner belongs on the nets
  cut(outfit, data);
  roll(outfit, sewn, data);
  for (let i = 0; i < count; i++) {
    const j = 12 * i;
    indices[i * 4] = data[j + 9];
    indices[i * 4 + 1] = data[j + 10];
    weights[i * 4] = 1 - data[j + 11];
    weights[i * 4 + 1] = data[j + 11];
    if (tips && data[j + 9] >= 18 && data[j + 9] < 26) {
      const far = THREE.MathUtils.smoothstep(-sewn[j + 1], 0.119, 0.141);
      indices[i * 4 + 1] = TIP + data[j + 9] - 18;
      // its root stays with the hand, or a bent finger opens a gap to the palm
      const root = 1 - THREE.MathUtils.smoothstep(-sewn[j + 1], 0.096, 0.112);
      indices[i * 4 + 2] = data[j + 9] < 22 ? 11 : 12;
      weights[i * 4] = 1 - far - root;
      weights[i * 4 + 1] = far;
      weights[i * 4 + 2] = root;
    }
    // The jacket was made for one stiff trunk. Give it a back: hem, belly, chest, by height above the hips.
    if (data[j + 9] === 14 || data[j + 9] === 16) {
      const chestShare = data[j + 9] === 14 ? 1 - data[j + 11] : data[j + 10] === 14 ? data[j + 11] : 0;
      if (chestShare > 0) {
        const [b0, b1, b2, w0, w1, w2] = trunk(data[j + 1], chestShare);
        indices.set([b0, b1, b2, 0], i * 4);
        weights.set([w0, w1, w2, 0], i * 4);
      }
    }
    const u = data[j + 6] * 4,
      v = data[j + 7] * 4,
      tile = Math.floor(u) + 4 * Math.floor(v);
    const scan = scans[tile],
      bone = data[j + 9];
    if (HANDS(bone) && data[j + 10] === bone) {
      // Hand and fingers: across, tools/rider/glovebake.mjs has measured over the skin; the same size of weave on every side of them.
      surface[11 * i] = (((v % 1) - 0.514) * 0.24) / 0.972 / 0.28;
      surface[11 * i + 1] = sewn[j + 1] / 0.28;
      surface[11 * i + 2] = 0.5;
    } else if (HANDS(bone) && (tile === 9 || tile === 8)) {
      // the strap is woven webbing: coarse, and no plastic
      surface[11 * i] = Math.atan2(data[j + 2], data[j]) * 0.32;
      surface[11 * i + 1] = data[j + 1] / 0.14;
      surface[11 * i + 2] = 0.5;
    } else if (
      scan &&
      ((tile === 0 && (bone === 11 || bone === 12 || (bone >= 18 && bone <= 25))) ||
        (tile === 1 && (bone === 3 || bone === 5)) ||
        (tile === 3 && (bone === 7 || bone === 9)) ||
        (tile === 4 && (bone === 16 || bone === 14)))
    ) {
      surface[11 * i] = (((u % 1) - 0.014) / 0.972) * scan[0];
      surface[11 * i + 1] = (((v % 1) - 0.014) / 0.972) * scan[1];
      surface[11 * i + 2] = 0.5; // woven
    } else if ((PART(bone) === 1 || PART(bone) === 2) && tile !== 14 && tile !== 2 && !(PART(bone) === 1 && tile === 11)) {
      // Hood, collar, patches and linings were never laid out for a weave: straight through, a little askew, in the same measure. A zip has no weave.
      surface[11 * i] = (data[j + 2] + 0.7 * data[j]) / 0.28;
      surface[11 * i + 1] = data[j + 1] / 0.28;
      surface[11 * i + 2] = 0.5;
    }
    const part = data[j + 9];
    // The painted shade on the cuff of the glove had teeth, plain to see on light leather: there it only gets darker towards the sleeve.
    const cuff = (part === 11 || part === 12) && tile === 0 && data[j + 1] > -0.05 ? 1 - 0.55 * THREE.MathUtils.smoothstep(data[j + 1], -0.03, 0.02) : data[j + 8];
    surface.fill(cuff, i * 11 + 3, i * 11 + 6);
    surface[11 * i + 2] += PART(part); // which part of him, for fabric and dye
    // What is sewn to trousers, sleeves or jacket moves with that cloth. Its lining fades into the body, and turns its other side out.
    // Seat and upper trousers lie flat under the jacket, or they would bulge through it when he folds.
    const under = part === 13 ? 0.012 : part === 3 || part === 5 ? 0.012 * THREE.MathUtils.smoothstep(sewn[j + 1], 0.64, 0.76) : 0;
    if (under) for (let k = 0; k < 3; k++) data[j + k] -= under * data[j + 3 + k];
    const x = sewn[j], y = sewn[j + 1], z = sewn[j + 2], pair = data[j + 10], far = Math.hypot(x, z);
    const cloth = part === 3 || part === 5 ? +(pair === part + 1 || (y < 0.0595 && far > 0.079)) : part === 7 || part === 9 ? +!(pair === part) : part === 16 ? (pair === 13 ? 1 - data[j + 11] : 1) : +(part === 17 || (part === 14 && y < 0.46)); // the pulls of the zips on his chest go with the jacket
    if (cloth > 0) {
      // Patches and seams lie a little prouder than modelled, or a fold below would show through.
      if (tile !== 1 && tile !== 3 && part < 14) for (let k = 0; k < 3; k++) data[j + k] += 0.0022 * data[j + 3 + k];
      onNet(part, x, y, z, spot);
      surface.set([spot[0], spot[1], cloth * (data[j + 3] * (part === 17 ? spot[4] : x) + data[j + 5] * z < 0 ? -1 : 1), spot[2], spot[3]], i * 11 + 6);
    } else {
      // Everything else only needs to know which field of snow it lies in; the bottom of the board and the linings in none.
      // Round a glove the snow is counted from the middle of the bent fingers, back and palm each on its own half: across the end of the count it would be smeared over a knuckle as white threads.
      const hand = HANDS(part), palmSide = part === 11 || (part > 17 && part < 22) ? 1 : -1, bend = hand && y < -0.095 ? (1 - Math.cos(8.5 * (y + 0.095))) / 8.5 : 0;
      const across = hand && y < -0.03 ? palmSide * (tile === 0 ? Math.min : Math.max)(palmSide * z - bend, tile === 0 ? -1e-4 : 1e-4) : z;
      if (!lie(part, x, y, across, spot)) onNet(part, x, y, z, spot);
      const none = part === 0 ? data[j + 4] < 0.2 : cloth === 0 && part !== 15 && part > 2 && data[j + 3] * x + data[j + 5] * z < -0.02 && part < 10;
      surface.set([spot[0], spot[1], none ? -1e-4 : 0, 1, 0], i * 11 + 6);
      // Hand and fingers, not the strap and the ball in the wrist: the palm is the side painted in its own field.
      if (hand && y < 0.02 && tile !== 10 && !(tile === 9 && part < 13) && data[j + 8] !== 0.3) surface.set(onGlove(x, y, tile !== 0, spot), i * 11 + 9);
    }
  }
  closeSeams(index, surface, 11, 6);
  // The bindings stay on the board when the boots walk away.
  for (let i = 0; i < gearEnd; i++) if (indices[4 * index[i]] === 1 || indices[4 * index[i]] === 2) indices[4 * index[i]] += BIND - 1;
  g.setAttribute('skinIndex', new THREE.BufferAttribute(indices, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  // Share one slot to leave room for the shadow and velocity pass inputs.
  const cloth = new THREE.InterleavedBuffer(surface, 11);
  g.setAttribute('weave', new THREE.InterleavedBufferAttribute(cloth, 3, 0));
  g.setAttribute('color', new THREE.InterleavedBufferAttribute(cloth, 3, 3));
  g.setAttribute('net', new THREE.InterleavedBufferAttribute(cloth, 4, 6));
  g.setAttribute('pleat', new THREE.InterleavedBufferAttribute(cloth, 1, 10));
  // One long list: every triangle, then the few for riding distance, then those for the shadow. Each in the order gear, body, head, camera.
  const runs = (g.userData.runs = []), lists = [];
  const run = (list, gear, body, head) => {
    const at = runs.length ? runs.at(-1)[4] : 0;
    runs.push([at, at + gear, at + body, at + head, at + head + camera.length]);
    lists.push(list, camera);
  };
  run(index, gearEnd, bodyEnd, index.length);
  // Only the list of triangles differs, never the corners: one lighter model does for every cut.
  if (thin)
    for (let k = 0, from = 6; k < 6; k += 3) {
      const [gear, body, head] = thin.subarray(k, k + 3), many = gear + body + head;
      run(thin.subarray(from, (from += many)), gear, gear + body, many);
    }
  index = new Uint32Array(runs.at(-1)[4]);
  let at = 0;
  for (const l of lists) index.set(l, at), (at += l.length);
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

// Keep the directional key and specular response. Substitute the snow's
// directional skylight for the generic hemisphere diffuse irradiance.
/** What the snow round him throws back up at him, as it lies in the sun (src/main.js, shadeRider). Without it the shaded side of a sleeve was thirty times darker than its lit side; over sunlit snow it is four to seven times. */
export const fromSnow = uniform(new THREE.Color(0, 0, 0));
class ShellMaterial extends THREE.MeshStandardNodeMaterial {
  setupModelViewProjection() {
    return cameraProjectionMatrix.mul(vec4(positionView.mul(tucked.div(positionView.length().max(0.05)).add(1)), 1)); // same spot of the picture, a little deeper
  }
  setupSpecular() {
    super.setupSpecular();
    // Cloth is a mat of threads: it throws back less than a smooth skin, most of all along its edge. As a smooth skin it lay under a pale film of sky.
    specularColor.mulAssign(this.gloss), specularColorBlended.mulAssign(this.gloss), specularF90.assign(this.gloss);
  }
  setupLightingModel(builder) {
    const model = super.setupLightingModel(builder);
    const terrain = globalThis.game?.terrain;
    if (terrain?.skyLight) {
      const diffuse = model.indirectDiffuse.bind(model);
      model.indirectDiffuse = builder => {
        builder.context.irradiance.assign(terrain.skyLight(normalWorld).add(fromSnow.mul(normalWorld.y.mul(-0.5).add(0.5))).mul(Math.PI));
        diffuse(builder);
      };
    }
    return model;
  }
}

async function build(figure) {
  const { bones } = figure;
  const loader = new THREE.TextureLoader();
  const [bytes, thin, map, normalMap, finish, mirror, print, weave] = await Promise.all([
    ...['shell', 'thin'].map(name => bring(`/rider/${name}.bin`)),
    ...['dye', 'grain', 'finish', 'mirror', 'print', 'weave'].map(name => bringPicture(`/rider/${name}.png`, at => loader.loadAsync(at))),
    creased(),
  ]);
  if (!maps) for (const t of [map, normalMap, finish, print, weave]) t.image = await smaller(t.image, 0.5);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  print.flipY = false;
  print.colorSpace = map.colorSpace = mirror.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, normalMap, finish, print, weave]) {
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 4;
  }
  mirror.wrapS = THREE.RepeatWrapping;
  const mat = new ShellMaterial({
    map,
    normalMap,
    roughnessMap: finish,
    metalnessMap: finish,
    metalness: 1,
    vertexColors: true,
    side: THREE.FrontSide,
  });
  const deck = uv().x.lessThan(0.25).and(uv().y.greaterThan(0.75));
  const printUV = uv().mul(4).sub(vec2(0.014, 3.014)).div(0.972);
  // Cloth, rubber and metal share one sheet. Too coarse a copy of it lets the metal bleed into the jacket as black specks.
  const detail = size => {
    const a = uv().dFdx().mul(size),
      b = uv().dFdy().mul(size);
    return max(a.dot(a), b.dot(b)).max(1e-8).log2().mul(0.5).clamp(0, 2);
  };
  mat.positionNode = hang(figure);
  mat.metalnessNode = texture(finish).level(detail(512).min(1)).b.mul(crust.oneMinus());
  // A scratched, snowy deck: matt enough that the sun is a sheen on it, never a mirror flash.
  const slot = attribute('weave', 'vec3').z.add(0.01).floor().toVarying().setInterpolation('flat'), cloth = fabricAt(slot, 0), touch = fabricAt(slot, 1), look = fabricAt(slot, 2);
  mat.normalNode = folded(normalMapped(texture(normalMap)), look);
  const woven = attribute('weave', 'vec3').z.fract();
  mat.roughnessNode = max(texture(finish).level(detail(512).min(1.5)).g.add(cloth.w.sub(look.y.mul(0.4)).mul(woven).mul(2)), deck.select(float(0.55), float(0))).mul(damp.mul(-0.25).add(1)).max(crust.mul(0.9));
  const tints = (figure.tints = uniformArray(dyes('own').map(c => new THREE.Vector3(...c))));
  figure.prints = { own: print };
  figure.printed = texture(print, printUV);
  // Only his helmet, goggles and board are smooth. Boots, buckles and rubber on the clothes are scuffed: with the shine of plastic they stood in the sun like chrome.
  const smooth = slot.lessThan(0.5).or(slot.greaterThan(4.5)).select(float(1), float(0.3));
  mat.gloss = mix(smooth, look.y.mul(0.45).add(0.1), woven.greaterThan(0.25).select(float(1), float(0)).mul(crust.oneMinus()));
  mat.colorNode = Fn(() => {
    const dye = texture(map).level(detail(1024)).rgb.toVar();
    const cut = attribute('weave', 'vec3').toVar();
    const fine = texture(weave, cut.xy.mul(cloth.z)).rgb;
    const grain = cloth.x.lessThan(1.5).select(fine.r, cloth.x.lessThan(2.5).select(fine.g, fine.b));
    dye.mulAssign(
      woven.greaterThan(0.25).select(grain.sub(0.5).mul(cloth.y).add(1).max(0), float(1)),
    );
    // The outfit: one dye per painted field, for each part of him.
    const field = uv().mul(4).floor().clamp(0, 3);
    dye.mulAssign(tints.element(int(field.x.add(field.y.mul(4)).add(slot.mul(16)))));
    // Dyed cloth is deeper than paint; what is dark already stays as it is.
    If(woven.greaterThan(0.25), () => dye.mulAssign(mix(vec3(1), dye.pow(0.18).mul(0.95), dye.dot(vec3(0.3, 0.6, 0.1)).smoothstep(0.03, 0.2))));
    worked(dye, look);
    // A soft pile catches the light along his outline.
    dye.mulAssign(normalView.dot(positionViewDirection).abs().oneMinus().pow(3).mul(touch.x).mul(woven).mul(4).add(1));
    const dx = printUV.dFdx().toVar(),
      dy = printUV.dFdy().toVar();
    If(deck, () => {
      dye.assign(figure.printed.grad(dx, dy).rgb);
    });
    // Snow lies on it, and what has melted leaves the cloth dark.
    settle();
    dye.mulAssign(mix(1, 0.6, damp.mul(deck.select(float(0), float(1)))));
    return mix(dye, vec3(0.86, 0.89, 0.93), crust);
  })();
  // TerrainView owns the current radiance lookup. The asset viewer can
  // inject the same function, or use the studio fallback without a game.
  mat.emissiveNode = Fn(() => {
    const reflection = vec3(0).toVar();
    const glass = uv().x.greaterThan(0.75).and(uv().y.greaterThan(0.25)).and(uv().y.lessThan(0.5));
    const steel = uv().x.greaterThan(0.5).and(uv().x.lessThan(0.75)).and(uv().y.greaterThan(0.25)).and(uv().y.lessThan(0.5));
    If(deck.or(steel).or(glass), () => {
      const d = reflectVector;
      const skyAt = figure.skyAt ?? globalThis.game?.terrain?.skyAt;
      const sky = skyAt ? skyAt(d) : mix(vec3(0.86, 0.9, 1), vec3(0.14, 0.35, 0.7), d.y.max(0));
      const fresnel = normalView.dot(positionViewDirection).abs().oneMinus().pow(5);
      // Edge and deck are small and turn fast: the sun itself in them would be a hard white spot under the tail.
      reflection.assign(sky.min(1.1).mul(steel.select(float(0.13), fresnel.mul(0.79).add(0.054))));
      If(glass, () => {
        const coord = vec2(
          atan(d.z, d.x)
            .div(2 * Math.PI)
            .add(0.5),
          d.y.mul(0.5).add(0.5),
        );
        const hills = texture(mirror, coord).level(0).rgb;
        const terrain = globalThis.game?.terrain;
        const lit = terrain?.sunlit ? terrain.sunlit(positionWorld.xz) : float(1);
        const tint = mix(vec3(0.09, 0.19, 0.34), vec3(0.54, 0.64, 0.73), lit);
        const ridge = hills.r.mul(vec3(0.26, 0.42, 0.64)).mul(sky.g);
        reflection.assign(mix(ridge, sky, d.y.smoothstep(0.09, 0.32)).mul(tint));
      });
    });
    // The sun on the other side of a thin cloth: it glows in its own colour, deeper than where the light falls on it.
    const t = globalThis.game?.terrain;
    if (t?.sunlit) If(woven.greaterThan(0.25).and(look.w.greaterThan(0)), () => {
      const behind = normalView.dot(cameraViewMatrix.transformDirection(t.sunDir)).negate().smoothstep(0.05, 0.7).toVar();
      If(behind.greaterThan(0), () => reflection.addAssign(diffuseColor.rgb.pow(1.25).mul(t.sunColor).mul(behind.mul(look.w).mul(through()).mul(t.sunlit(positionWorld.xz)))));
    });
    return reflection.mul(crust.oneMinus());
  })();
  figure.cut = outfit => geometry(bytes, outfit, new Uint32Array(thin), true);
  const mesh = new THREE.SkinnedMesh(figure.cut(figure.wears), mat);
  mesh.name = 'Snow Trip Simulator';
  mesh.frustumCulled = false;
  mesh.bind(
    new THREE.Skeleton(
      bones,
      bones.map(() => new THREE.Matrix4()),
    ),
  );
  return mesh;
}

export const boneCount = BONES + 8;

const seen = new THREE.Vector3();
/** His own eyes: how many metres the lens must go forward until this shoulder is out of the picture (below 0: it is out by so much). There the sleeve ends on nothing. */
export function shoulderAhead(cam, chest, side) {
  seen.copy(AT.shoulder[side]).applyQuaternion(chest.q).add(chest.p).applyMatrix4(cam.matrixWorldInverse);
  const high = Math.tan((cam.fov * Math.PI) / 360), size = 0.15; // the ball of the shoulder, with its padding
  return -seen.z - Math.max((Math.abs(seen.x) - size) / (high * cam.aspect), (Math.abs(seen.y) - size) / high, -size);
}
const from = new THREE.Vector3(), to = new THREE.Vector3();
/** Head over heels an arm swings right past the lens, and what of a sleeve lies nearer than 0.2 m is cut away there: does this open sleeve, or the shoulder it ends at, stand in the picture? */
export function sleeveOpen(cam, world, side, was) {
  if (shoulderAhead(cam, world[14], side) > (was ? -0.06 : 0)) return true;
  const fore = world[7 + 2 * side], high = Math.tan((cam.fov * Math.PI) / 360), size = 0.09, near = was ? 0.38 : 0.32; // a sleeve is some 9 cm thick each way
  for (let k = 0; k <= 8; k++) { // from the shoulder over the elbow to the wrist
    if (k % 4 === 0 && k < 8) {
      if (k) from.copy(to); else from.copy(AT.shoulder[side]).applyQuaternion(world[14].q).add(world[14].p).applyMatrix4(cam.matrixWorldInverse);
      to.set(0, k ? 0 : 0.27, 0).applyQuaternion(fore.q).add(fore.p).applyMatrix4(cam.matrixWorldInverse);
    }
    seen.lerpVectors(from, to, k === 8 ? 1 : (k % 4) / 4);
    if (seen.z < 0 && seen.length() < near && Math.abs(seen.x) < -seen.z * high * cam.aspect + size && Math.abs(seen.y) < -seen.z * high + size) return true;
  }
  return false;
}
/** His own eyes, looking down at himself: how far the lens must go which way (into `out`, level, metres) until the collar is out of the picture. It lies open without the head in it, and nobody ever sees his own. */
export function pastCollar(cam, world, h, out) {
  const { q, p } = world[14], fov = Math.tan((cam.fov * Math.PI) / 360), wide = fov * cam.aspect, size = 0.2;
  seen.copy(AT.neck).applyQuaternion(q).add(p);
  out.copy(seen).sub(world[PELVIS].p).setY(0); // on from his back, over his head; upright he looks out over his toes
  out.x += Math.sin(h) * 0.25; out.z -= Math.cos(h) * 0.25;
  out.normalize();
  const c = seen.applyMatrix4(cam.matrixWorldInverse), e = cam.matrixWorld.elements, dot = i => out.x * e[i] + out.z * e[i + 2], ux = dot(0), uy = dot(4), uz = dot(8);
  let least = 0.75;
  // Four edges and the lens itself: the first of them he passes will do.
  for (const [at, step] of [[c.x - size - wide * -c.z, -ux - wide * uz], [-c.x - size - wide * -c.z, ux - wide * uz], [c.y - size - fov * -c.z, -uy - fov * uz], [-c.y - size - fov * -c.z, uy - fov * uz], [c.z - 0.05, -uz]]) {
    if (at >= 0) return out.setScalar(0);
    if (step > 1e-3) least = Math.min(least, -at / step);
  }
  return out.multiplyScalar(least);
}
/** 0..1: the board shows in his own picture as long as it lies under him and points the way he looks, not when he spins above it. */
export function deckSeen(cam, board) {
  const e = cam.matrixWorld.elements, long = Math.hypot(e[8], e[10]) || 1;
  seen.set(0, 0, 1).applyQuaternion(board.q);
  const along = Math.abs(seen.x * e[8] + seen.z * e[10]) / long;
  return THREE.MathUtils.smoothstep(along, 0.67, 0.73) * THREE.MathUtils.smoothstep(seen.set(0, 1, 0).applyQuaternion(board.q).y, 0.3, 0.4);
}
export class Figure {
  root = new THREE.Group();
  fine = 2.3; // metres: closer than this every triangle of him is drawn
  bones = Array.from({ length: boneCount }, () => new THREE.Bone());
  wish = new Wish();
  carrier = new Carrier();
  dress = new Dress();
  ride = new Ride();
  walk = new Walk();
  /** The whole body in the world, now and one frame ago: what a fall starts from. */
  world = makeBody();
  past = makeBody();
  pastDt = 1 / 60;
  everyday = new URLSearchParams(globalThis.location?.search).get('wear') ?? 'own'; // what he puts on when no film asks for something else
  goofy = false; // right foot forward, seen from measured heads
  side = 1; // -1: riding switch, tail first
  seat = null; // set to the kind of lift while sitting on one
  cabin = null; // and to the cabin he stands or sits in
  grip = [0, 0];
  /** The body in a fall: active, phase, center, velocity, heading, slide, hurry, steer. */
  ragdoll = new Fall();
  thrown = false; // head over heels, seen by himself: an arm whose shoulder would show is left out as well, or it looks severed
  hide = [true, true, true]; // his own eyes: does each arm and the board belong out of the picture (src/play.js, #unseen)
  trunk = false; // and does he look down at himself, so that legs and trunk belong into it
  slid = uniform(new THREE.Vector4(1, 1, 1, 1)); // 0 there, 1 out of the picture: left arm, right arm, board, legs and trunk
  slidWas = uniform(new THREE.Vector4(1, 1, 1, 1)); // a picture ago
  outward = uniform(new THREE.Vector3()); // which way arms and trunk leave the picture, and how far (m)
  sunk = uniform(new THREE.Vector3()); // and the board: into the snow
  way = [1, 1, 1, 1];
  clock = 0;
  handy = 0; // m: how much closer to the lens his hands may come before they thin out, while he works with them
  onContact = null; // ({ point, normal, force, speed, part, material }) for everything the body hits
  lies = null; // the ground a fall ends on, if it is another than the one he rides on: the snow with its drifts (`lying` in src/wobble/game.js)
  obstacles = null; // (x, y, z, radius, out) => boolean, out: { nx, ny, nz, depth, material }
  /** bare: only the bones, no body to draw (src/ghost/body.js). */
  constructor(bare) {
    this.root.add(...this.bones);
    if (bare) return;
    this.ready = build(this).then(mesh => {
      this.mesh = mesh;
      this.exterior = mesh.material;
      this.interior = mesh.material.clone();
      this.interior.gloss = this.exterior.gloss;

      this.interior.side = THREE.DoubleSide; // a fold that hangs over shows its inside: open, one saw the snow through his sleeve
      // Looking ahead shows no body at all: in a deep crouch even a lone knee rises into view and looks severed.
      this.ahead = uniform(0);
      this.sleeve = uniform(0.2); // m: nearer to the lens than this a sleeve is cut off
      // Collar and hood sit right at the lens: seen from there they are only black spikes.
      // ahead 3: sleeves, gloves and, while it points his way, the board: so he sees himself riding. Legs without a trunk above them look severed.
      // ahead 2: only sleeves and gloves. Fallen forward over his hands, that is all a helmet camera sees of a man.
      // One number for a whole triangle: halfway between a hand (12) and its finger (25) there is no bone 17 that would have to be hidden.
      const bone = varying(float(attribute('skinIndex', 'uvec4').x)).setInterpolation('flat'),
        gear = bone.lessThan(2.5).or(bone.greaterThan(28.5)),
        arm = bone.greaterThan(6.5).and(bone.lessThan(12.5)).or(bone.greaterThan(17.5).and(bone.lessThan(25.5)));
      // A hand that comes too close to the lens goes as a whole, not torn to shreds where it crosses a line: `slide` moves it out of the picture (src/motion/shell.js), and once it is out it is left out.
      const second = bone.equal(9).or(bone.equal(10)).or(bone.equal(12)).or(bone.greaterThan(21.5)),
        there = second.select(this.slid.y, this.slid.x).lessThan(0.999);
      const shown = this.ahead
        .lessThan(0.5)
        .or(this.slid.w.lessThan(0.999))
        .or(this.ahead.greaterThan(1.5).and(arm))
        .or(this.ahead.greaterThan(2.5).and(gear).and(this.slid.z.lessThan(0.999)))
        .and(faceDirection.greaterThan(0).or(arm.and(positionView.length().greaterThan(0.3))))
        .and(arm.select(there.and(bone.greaterThan(10.5).or(positionView.length().greaterThan(this.sleeve))), positionView.length().greaterThan(0.12)));
      this.interior.opacityNode = shown.select(float(1), float(0));
      this.interior.alphaTestNode = float(0.5); // as a plain number it went along into the picture of his shadow, and the first look through his eyes waited for a program of its own
      this.headless(this.first);
      this.outfit(this.wears);
      // The override pass needs the complete head even in goggles. Draw
      // contiguous index ranges so omitted parts cost no fragment work.
      mesh.onBeforeRender = (_, scene, camera, geometry) => {
        const shade = !!scene.overrideMaterial, far = (!this.first || this.watched || (this.walking && this.outside)) && camera.position.distanceToSquared(axis.copy(this.bones[13].position).applyQuaternion(this.root.quaternion).add(this.root.position)) > this.fine ** 2;
        const [first, gearEnd, bodyEnd, headEnd, all] = geometry.userData.runs[shade ? 2 : far ? 1 : 0], last = wardrobe(this.worn).camera ? all : headEnd;
        if (!scene.overrideMaterial && camera.isPerspectiveCamera) this.#slide(camera);
        this.sleeve.value = (this.ahead.value === 3 ? 0.12 : 0.2) - this.handy; // riding, a sleeve close under the lens is whole, or one looks into its open end
        const start = this.walking && wardrobe(this.worn).alone ? gearEnd : first; // in the films nobody shows where the board is
        const end = !this.watched && (this.walking ? !this.seen && !this.outside : this.first) && !shade ? bodyEnd : last;
        geometry.setDrawRange(start, end - start);
      };
      this.root.add(mesh);
      // On foot and in first person he wears another program. Never drawn: with it that one is made behind the loading screen (src/warm.js), not at the first step. It hangs in
      // the scene itself: on him, the rehearsal of his shadow would take it for the shape that throws it.
      const inner = (this.inner = new THREE.SkinnedMesh(mesh.geometry, this.interior));
      inner.frustumCulled = inner.visible = false;
      inner.bind(mesh.skeleton, mesh.bindMatrix);
      // The program keeps asking the first thing it was made for where the body stands: with a place of its own, he was drawn kilometres away from his own eyes.
      Object.assign(inner, { bindMatrix: mesh.bindMatrix, bindMatrixInverse: mesh.bindMatrixInverse, updateMatrixWorld() {} });
    });
  }
  load() {
    return this.ready;
  }
  /**
   * What he sees of himself comes into the picture like everything else does: it moves in from below, solid all the time. It used to fade in point by point, and glove and board stood over the snow as a mesh of holes.
   */
  #slide(camera) {
    if (this.clock === this.slidAt) return void this.slidWas.value.copy(this.slid.value);
    const dt = Math.min(this.clock - (this.slidAt ?? this.clock), 0.1), all = this.ahead.value === 0, q = back.copy(this.root.quaternion).conjugate(), e = camera.matrixWorld.elements;
    this.slidAt = this.clock;
    this.slidWas.value.copy(this.slid.value);
    for (let i = 0; i < 4; i++) {
      let gone = i === 3 ? !all && !this.trunk : !all && this.hide[i];
      if (i < 2) {
        const o = this.world[11 + i], was = this.way[i] > 0.5;
        axis.set(0, -0.08, 0).applyQuaternion(o.q).add(o.p);
        if (!(this.ahead.value === 3 || this.thrown)) gone = false;
        gone ||= Math.min(axis.distanceTo(camera.position), o.p.distanceTo(camera.position)) < (was ? 0.31 : 0.26) - this.handy;
      }
      const w = (this.way[i] = clamp(this.way[i] + (gone ? dt : -dt) / (this.thrown ? 0.08 : 0.2), 0, 1));
      this.slid.value.setComponent(i, w * w * (3 - 2 * w));
    }
    this.outward.value.set(-e[4], -e[5], -e[6]).multiplyScalar(0.55).applyQuaternion(q);
    this.sunk.value.set(0, -0.5, 0).applyQuaternion(q);
  }
  headless(on) {
    if (on && !this.first) this.way.fill(1), this.slid.value.set(1, 1, 1, 1); // nothing of him is in the picture yet
    this.first = on;
    if (this.mesh) this.mesh.material = (this.walking ? !this.outside : on) && !this.watched ? this.interior : this.exterior;
  }
  /** Somebody else's eyes look at him (the mountain from above, a pause): he is whole, head and all, whatever he himself sees. */
  watched = false;
  outside = false; // on foot, seen from behind
  watch(on) {
    if (on === this.watched) return;
    this.watched = on;
    this.headless(this.first);
  }
  /** Dress him: a name of the wardrobe ('own', 'film', ...) or an outfit of one's own, { jacket: { cut, fabric, main: '#rrggbb' }, trousers: ... }. */
  outfit(o = 'own') {
    if (o === 'own') o = this.everyday;
    this.wears = o;
    if (!this.tints || this.worn === o) return;
    const { deck = 'own', snow = 0.0035 } = wardrobe(o);
    const old = this.worn === undefined ? null : this.mesh.geometry;
    this.worn = o;
    this.dress.cloth.wear(o);
    this.dress.snow.wear(o);
    this.dress.snow.start(snow);
    dress(o);
    dyes(o).forEach((c, i) => this.tints.array[i].set(...c));
    this.printed.value = this.prints[deck] ??= whiteDeck();
    // Only what he wears is kept: a wardrobe may be as large as it likes.
    if (old) (this.mesh.geometry = this.cut(o)), old.dispose();
  }
  /** Eye point in world space, from the posed head. */
  eye(out) {
    return out
      .set(0.154, 0.071, 0.076)
      .applyQuaternion(this.bones[15].quaternion)
      .add(this.bones[15].position)
      .applyQuaternion(this.root.quaternion)
      .add(this.root.position);
  }

  /** The body as a whole goes to another place at once: a new start, a rewind. */
  #place(p, q) {
    this.carrier.fresh = true;
    this.dress.fresh = true;
    this.frameP.copy(p);
    this.frameQ.copy(q);
    this.frameV.set(0, 0, 0);
    this.frameW.set(0, 0, 0);
    this.sag.set(0, 0, 0);
    this.sagV = null;
    this.calmN = null;
  }
  frameP = new THREE.Vector3(NaN);
  frameQ = new THREE.Quaternion();
  frameV = new THREE.Vector3();
  frameW = new THREE.Vector3();
  /** The frame the body rides in moves smoothly, or it jumps (a landing in switch, another movement, a reset). A jump must not move the body. */
  #frame(p, q, dt, vel, changed) {
    const c = this.carrier;
    if (!(p.distanceToSquared(this.frameP) < 9) || (changed && !dt)) this.#place(p, q);
    else if (dt > 0) {
      guess.copy(this.frameP).addScaledVector(this.frameV, dt);
      spin.setFromAxisAngle(axis.copy(this.frameW).normalize(), this.frameW.length() * dt).multiply(this.frameQ);
      const off = between(spin, q, axis).length();
      if (changed || off > 0.12 + 1.2 * dt || guess.distanceTo(p) > 0.25) {
        this.crooked = changed ? 0 : off; // he came down askew: straightening takes a moment
        c.rebase(p, q, changed ? axis.subVectors(this.frameV, vel).clampLength(0, 2.5) : null); // a chair takes most of his speed with it
        this.frameW.set(0, 0, 0);
      } else between(this.frameQ, q, this.frameW).divideScalar(dt);
      this.frameV.copy(vel);
      this.frameP.copy(p);
      this.frameQ.copy(q);
    }
  }
  #show(p, q, dt, time, wind) {
    const c = this.carrier, b = this.bones;
    c.v.copy(this.frameV);
    c.carry(this.wish, p, q, dt);
    this.root.position.copy(p);
    this.root.quaternion.copy(q);
    if (dt > 0) {
      copyBody(this.world, this.past);
      this.pastDt = dt;
    }
    for (const i of SEGMENTS) {
      const s = c.body[i], o = this.world[i];
      b[i].position.copy(s.p);
      b[i].quaternion.copy(s.q);
      o.p.copy(s.p).applyQuaternion(q).add(p);
      o.q.multiplyQuaternions(q, s.q);
    }
    for (let i = 0; i < 2; i++) {
      b[SHIN + 2 * i].scale.y = b[THIGH + 2 * i].scale.y = c.reach[i];
      this.grip[i] = clamp(c.firm[i].value.x, 0, 1);
      this.curls[i] = c.curl[i].value.x + 0.5 * this.grip[i];
    }
    this.#bindings();
    this.dress.update(b, dt, time, wind, this.curls, this.grip, this.root, this.ground);
  }
  /** The safety bar of the chair, seen from the body. Set from outside: { left, right, axis, up } in the world, or null. */
  bar = null;
  #tube = { left: new THREE.Vector3(), right: new THREE.Vector3(), axis: new THREE.Vector3(), up: 0, hold: 0 };
  #bar(p, q, dt) {
    const t = this.#tube, b = this.bar;
    if (!b) return ((t.hold = t.after = 0), (t.up = NaN), null);
    const speed = dt > 0 && !Number.isNaN(t.up) ? (b.up - t.up) / dt : 0;
    if (dt > 0) t.hold += (holds(b.up, speed) - t.hold) * (1 - Math.exp(-12 * dt));
    t.after = Math.max(t.hold, (t.after ?? 0) * Math.exp(-2 * dt));
    t.up = b.up;
    t.land = b.land ?? 0;
    t.rise = b.rise ?? 0;
    back.copy(q).conjugate();
    for (const k of ['left', 'right']) t[k].copy(b[k]).sub(p).applyQuaternion(back);
    t.axis.copy(b.axis).applyQuaternion(back);
    return t;
  }
  /** Onto the board without the straps (a lift, a jump in time): it lies under his boots at once, or it would pull his legs along from under his arm. */
  #under() {
    const { board, body } = this.carrier;
    for (const o of [board.p.value, board.p.goal, board.p.speed, board.p.lead, board.q.speed, board.q.lead, body[BOARD].p]) o.set(0, 0, 0);
    for (const o of [board.q.value, board.q.goal, body[BOARD].q]) o.identity();
  }
  #bindings() {
    const B = this.bones[BOARD];
    for (let i = 0; i < 2; i++) {
      const o = this.bones[BIND + i];
      o.position.copy(AT.binding[i]).applyQuaternion(B.quaternion).add(B.position);
      o.quaternion.copy(B.quaternion).multiply(spin.setFromAxisAngle(Y, STANCE[i]));
    }
  }
  /** Lose it. From here the ragdoll has the body, with the motion of this very moment, until it stands again.
   *  { cause, vel, spin, contact }: all optional, in the world. */
  fall(e = {}) {
    if (!this.ground || this.ragdoll.active || this.carrier.fresh) return;
    const f = this.ragdoll;
    f.onContact = c => this.onContact?.(c);
    f.obstacles = this.obstacles;
    f.begin(this.lies ?? this.ground, this.world, this.past, this.pastDt, e);
  }
  /** A knock that is not a fall: a branch, a shoulder against a trunk. { part, impulse (N s, world), point }. The body gives and catches itself. */
  knock({ part = 'shoulder', impulse, point }) {
    if (this.ragdoll.active) return;
    back.copy(this.root.quaternion).conjugate();
    axis.copy(impulse).applyQuaternion(back);
    const side = point ? +(push.copy(point).sub(this.root.position).applyQuaternion(back).z > 0) : 0, s = this.state;
    this.carrier.kick(part, axis, side);
    s.shaken = Math.min(1, s.shaken + impulse.length() / 220);
    s.shakenSide = Math.sign(axis.z || 1);
  }
  /** Shoulders, head and hands meet trunks while riding past. */
  #brush(r, dt) {
    this.brushed = Math.max(0, (this.brushed ?? 0) - dt);
    if (!this.obstacles || this.brushed || r.vel.lengthSq() < 4) return;
    for (const [k, y, radius, part] of BRUSH) {
      const o = this.world[k];
      push.set(0, y, 0).applyQuaternion(o.q).add(o.p);
      if (!this.obstacles(push.x, push.y, push.z, radius, HIT)) continue;
      n.set(HIT.nx, HIT.ny, HIT.nz);
      const speed = -r.vel.dot(n);
      if (speed < 0.5) continue;
      this.brushed = 0.35;
      const force = Math.min(speed * 14, 240);
      this.knock({ part, impulse: axis.copy(n).multiplyScalar(force).clone(), point: push });
      this.onContact?.({ point: push, normal: n, force, speed, part, material: HIT.material });
      return;
    }
  }
  /** Show the body at a measured moment (replays of films). In the world: board { p, q } (its place on the snow and its turn),
   *  head { p, q } (the eye of the helmet camera, turned like a three.js camera) as a firm target,
   *  mount: where that camera sits on the head (forward, up, left-right from the middle of the helmet), state: still, ride, sit, strap, kneel, rise, lie. */
  pose({ board, head, state = 'still', t, mount = LENS }, dt) {
    this.clock += dt;
    if (this.walking) this.walking = false;
    if (this.mesh) this.headless(this.first);
    const p = place.copy(board.p), q = face.copy(board.q);
    if (head) {
      // Which way does he face? Along his gaze, or along the top of the picture when he looks at his feet. Riders of either stance: the board is the same both ways.
      axis.set(0, 0, -1).applyQuaternion(head.q);
      push.set(0, 1, 0).applyQuaternion(head.q).multiplyScalar(-axis.y).add(axis);
      const toes = push.dot(axis.set(1, 0, 0).applyQuaternion(q));
      if (this.goofy ? toes > 0.35 : toes < -0.35) this.goofy = !this.goofy;
      if (this.goofy) q.multiply(AROUND);
    }
    const changed = this.posed !== true;
    this.posed = true;
    axis.set(0, 0, 0);
    if (dt > 0 && this.frameP.distanceToSquared(p) < 9) axis.subVectors(p, this.frameP).divideScalar(dt);
    this.#frame(p, q, dt, axis.clone(), changed && !this.carrier.fresh);
    let aim = null;
    if (head) {
      back.copy(q).conjugate();
      EYE.q.copy(back).multiply(head.q).multiply(QUARTER);
      EYE.p.copy(head.p).sub(p).applyQuaternion(back).sub(axis.set(...mount).applyQuaternion(EYE.q));
      aim = EYE;
    }
    stance(this.wish, state, t, aim);
    this.#show(p, q, dt, t, 0.1);
  }
  /** A new start somewhere else: no fall goes on, nothing is carried over. */
  reset() {
    this.ragdoll.active = false;
    this.ragdoll.phase = 'rest';
    this.frameP.x = NaN;
  }
  /** The whole body as numbers, for recordings: a place and 17 turns. Write `Figure.size` values into `row` from `at`. */
  static size = 3 + 4 * SEGMENTS.length;
  save(row, at = 0) {
    this.world[SEGMENTS[0]].p.toArray(row, at);
    SEGMENTS.forEach((k, i) => this.world[k].q.toArray(row, at + 3 + 4 * i));
    return row;
  }
  /** Show a recorded body exactly (falls). The next ordinary update carries on from it without a jump. */
  show(row, at, dt, time) {
    this.clock += dt;
    if (dt > 0) copyBody(this.world, this.past);
    this.pastDt = dt || 1 / 60;
    const w = this.world;
    SEGMENTS.forEach((k, i) => w[k].q.fromArray(row, at + 3 + 4 * i).normalize());
    w[13].p.fromArray(row, at);
    joinBody(w);
    this.root.position.copy(w[13].p);
    this.root.quaternion.identity();
    this.root.updateMatrixWorld();
    for (const k of SEGMENTS) {
      this.bones[k].position.subVectors(w[k].p, w[13].p);
      this.bones[k].quaternion.copy(w[k].q);
      this.bones[k].scale.y = 1;
    }
    this.#bindings();
    this.dress.update(this.bones, dt, time, 0.2, this.curls, this.grip, this.root, this.ground);
    this.shown = true;
  }
  #tumble(dt, time) {
    const f = this.ragdoll;
    Object.assign(this.dress.powder, { sink: 0, spray: 0.3 * Math.min(1, f.velocity.length() / 6) * (1 - this.ground.surface(f.center.x, f.center.z, 0)), vel: f.velocity, riding: false });
    if (f.phase === 'rise') this.dress.snow.shaking = 1;
    if (f.phase !== 'rise') {
      if (dt <= 0) return;
      const done = f.fly(dt), out = f.body.out, b = this.bones;
      this.root.position.copy(f.center);
      this.root.quaternion.identity();
      copyBody(this.world, this.past);
      this.pastDt = dt;
      for (const i of SEGMENTS) {
        this.world[i].p.copy(out[i].p);
        this.world[i].q.copy(out[i].q);
        b[i].position.subVectors(out[i].p, f.center);
        b[i].quaternion.copy(out[i].q);
        b[i].scale.y = 1;
      }
      // Hands open to catch the fall, then close loosely.
      for (let i = 0; i < 2; i++) {
        this.curls[i] += ((f.phase === 'fall' ? -0.15 : 0.35) - this.curls[i]) * (1 - Math.exp(-8 * dt));
        this.grip[i] *= Math.exp(-10 * dt);
      }
      this.#bindings();
      this.dress.update(b, dt, time, Math.min(f.velocity.length() / 23, 1) * 0.8, this.curls, this.grip, this.root, this.lies ?? this.ground);
      this.frameP.copy(f.center);
      if (done) {
        f.rise();
        this.carrier.adopt(this.world, this.past, this.pastDt, f.p, f.q, false, f.velocity);
        this.side = 1;
        this.sagV = null;
        this.sag.set(0, 0, 0);
        this.ride.channels = undefined;
        this.ride.edge = 0;
        if (f.caught) Object.assign(this.state, { shaken: 0.85, shakenSide: f.p.x * 7 % 1 > 0.5 ? 1 : -1 });
      }
      return;
    }
    const s = this.state;
    n.copy(Y).applyQuaternion(f.q);
    back.copy(f.q).conjugate();
    s.up.copy(Y).applyQuaternion(back);
    s.calm.identity();
    s.q.copy(f.q);
    Object.assign(s, { side: 1, speed: f.fast * f.velocity.length(), air: false, height: 0, give: 0, push: 0, powder: 0.15 * (1 - this.ground.surface(f.p.x, f.p.z, 0)) });
    Object.assign(REST, { normal: n, ground: this.ground, pos: f.p });
    const t = f.lift(this.wish, dt, time, w => this.ride.wish(w, REST, s, dt, time));
    this.frameV.copy(f.velocity);
    this.carrier.floor = f.floor;
    this.#show(f.p, f.q, dt, time, 0.1);
    this.carrier.floor = null;
    f.center.copy(this.world[13].p);
    front.set(0, 0, -1).applyQuaternion(f.q);
    f.heading = Math.atan2(front.x, -front.z);
    s.puff = Math.min(1, 0.25 + f.pain);
    s.crouch = 1;
    if (t >= 1) {
      f.active = false;
      f.phase = 'rest';
      if (!f.caught) s.shaken = 0.5 * Math.min(1, f.pain) * (1 - f.hurry); // still unsteady
      f.center.copy(f.p);
      this.frameP.copy(f.p);
      this.frameQ.copy(f.q);
      this.frameW.set(0, 0, 0);
    }
  }
  curls = [0, 0];
  /** Where a glove drags through the snow: how much (0..1), its place there, how deep the fingers are in (m), and the place of the picture before. */
  touch = [0, 1].map(() => ({ on: 0, deep: 0, p: new THREE.Vector3(), was: new THREE.Vector3(NaN) }));
  #touches(ground, held) {
    for (let i = 0; i < 2; i++) {
      const t = this.touch[i], o = this.world[11 + i], want = held && ground?.height ? this.wish.touch[i] : 0;
      t.on = 0;
      if (want < 0.3) {
        t.was.x = NaN;
        continue;
      }
      t.was.copy(t.p);
      if (!t.held) t.was.x = NaN;
      t.p.set(0, -0.11, 0).applyQuaternion(o.q).add(o.p);
      const floor = this.#top(t.p.x, t.p.z), over = t.p.y - floor;
      t.deep = clamp(0.055 - over, 0, 0.09); // half a glove is some 4 cm thick
      t.on = want * (1 - THREE.MathUtils.smoothstep(over, 0.03, 0.075));
      t.p.y = floor;
    }
    for (let i = 0; i < 2; i++) this.touch[i].held = held && this.wish.touch[i] >= 0.3;
  }
  /** How high the snow lies that one sees: with its drifts, where there are any. */
  #top = (x, z) => (this.lies ? this.lies.top(x, z) : this.ground.height(x, z));
  /** The ground beside him, seen from the frame he rides in: how high it lies at a place there. */
  #level = { k: 1, at: new THREE.Vector3(), of: (x, z) => {
    const l = this.#level, p = l.at.set(x, 0, z * l.k).applyQuaternion(face).add(place);
    return clamp((this.#top(p.x, p.z) - p.y) * l.up, -0.4, 0.5);
  } };
  state = { q: new THREE.Quaternion(), up: new THREE.Vector3(), calm: new THREE.Quaternion(), side: 1, speed: 0, air: false, height: 0, powder: 0, firm: 1, give: 0, push: 0, held: false, down: 0, shaken: 0, shakenSide: 0, puff: 0 };
  sag = new THREE.Vector3();

  updateWalk(w, dt, time) {
    this.clock += dt;
    const first = !this.walking;
    if (first) {
      this.walking = true;
      this.headless(this.first);
    }
    axis.set(1, 0, 0).applyQuaternion(this.world[13].q);
    const jumped = this.frameP.distanceToSquared(w.pos) > 1;
    if (first && this.buckled && !jumped) this.walk.start(w, 0, [this.world[1], this.world[2]], Math.atan2(-axis.z, axis.x));
    else if (first || !this.walk.pitch || jumped) this.walk.start(w);
    this.buckled = null;
    this.#frame(w.pos, STILL, dt, w.vel, first);
    hand.p.copy(this.carrier.board.p.value);
    hand.q.copy(this.carrier.board.q.value);
    this.walk.wish(this.wish, w, dt, time, hand, this.carrier.foot);
    this.#show(w.pos, STILL, dt, time, 0.13 * Math.min(w.speed / 1.35, 1.5));
  }

  update(r, pos, quat, dt, time) {
    this.clock += dt; // riding, sitting and falling alike
    this.ground = r.ground;
    if (this.shown) {
      this.shown = false;
      this.carrier.adopt(this.world, this.past, this.pastDt, pos, quat, false);
      this.frameP.copy(pos);
      this.frameQ.copy(quat);
      this.frameV.copy(r.vel);
      this.side = 1;
      this.sagV = null;
    }
    if (this.ragdoll.active) {
      this.fell = true;
      return this.#tumble(dt, time);
    }
    if (this.fell) this.carrier.join(); // up again, riding begins the way he stands
    this.fell = false;
    const changed = this.walking || this.seat !== this.sat, atOnce = this.walking && !this.buckled;
    this.sat = this.seat;
    if (this.walking) {
      this.walking = false;
      if (this.mesh) this.headless(this.first);
    }
    const speed = r.vel.length(), wind = Math.min(speed / 23, 1), ground = r.ground, air = !r.grounded, s = this.state;
    const soft = 1 - (ground?.surface(pos.x, pos.z, 0) ?? 1);
    Object.assign(this.dress.powder, { sink: air ? 0 : (r.sink ?? 0), spray: air ? 0 : Math.min(speed / 7, 1) * (0.1 + (0.12 + 0.03 * Math.min(speed, 16)) * soft + 0.12 * r.skid), vel: r.vel, riding: true });
    place.copy(pos);
    if (this.seat) {
      face.copy(quat).multiply(QUARTER);
      this.#frame(place, face, dt, r.vel, changed);
      if (atOnce) this.#under();
      if (this.cabin) aboard(this.wish, time, this.cabin.stand, place, face);
      else sit(this.wish, time, this.seat, this.#bar(place, face, dt));
      return this.#show(place, face, dt, time, 0.12);
    }
    // A landing in switch turns the numbers round, not the rider: the same body now rides tail first.
    face.copy(quat);
    if (this.side < 0) face.multiply(AROUND);
    if (this.frameP.distanceToSquared(pos) < 9) {
      if (face.angleTo(this.frameQ) > 1.75) {
        this.side = -this.side;
        face.multiply(AROUND);
      }
    } else if (this.side < 0) {
      this.side = 1;
      face.copy(quat);
    }
    // In the air everything turns about the middle of the body, not about the board.
    if (r.flip) {
      n.copy(Y).applyQuaternion(quat);
      place.addScaledVector(n, -0.82);
      n.copy(Y).applyQuaternion(spin.copy(quat).multiply(flip.setFromAxisAngle(X, r.flip)));
      place.addScaledVector(n, 0.82);
    }
    if (r.tilt && r.tilt.w < 0.99999) {
      n.copy(Y).applyQuaternion(quat);
      place.addScaledVector(n, -0.82);
      place.addScaledVector(n.applyQuaternion(spin.copy(r.tilt).conjugate()), 0.82);
    }
    this.#frame(place, face, dt, r.vel, changed);
    if (atOnce) this.#under();
    n.copy(Y).applyQuaternion(face);

    // The heavy body keeps moving while the snow pushes the board up or stops its fall; the legs are the spring in between.
    this.#sag(r, place, dt, air);
    const sunk = this.sag.dot(n);
    s.give = sunk < 0 ? -0.46 * Math.tanh(-sunk / 0.46) : Math.min(sunk, 0.13);
    // The trunk stays calm while the board follows every ripple.
    if (!this.calmN || n.dot(this.calmN) < 0.5) this.calmN = n.clone();
    this.calmN.lerp(n, 1 - Math.exp(-(air ? 14 : 5) * dt)).normalize();
    back.copy(face).conjugate();
    s.calm.setFromUnitVectors(Y, axis.copy(this.calmN).applyQuaternion(back).lerp(Y, 0.35).normalize());
    s.up.copy(Y).applyQuaternion(back);
    s.up.lerp(Y, 1 - THREE.MathUtils.smoothstep(s.up.y, 0.1, 0.75)).normalize();
    // Push along the board, in g, smoothed: the weight goes back when the snow brakes.
    const forth = axis.set(0, 0, -this.side).applyQuaternion(face).dot(r.vel);
    if (dt > 0) this.push = (this.push ?? 0) + (clamp((forth - (this.forth ?? forth)) / dt / 9.81, -1.5, 1.5) - (this.push ?? 0)) * (1 - Math.exp(-5 * dt));
    this.forth = forth;
    s.push = this.push ?? 0;
    if (this.side < 0) {
      s.up.z *= -1;
      s.calm.set(-s.calm.x, -s.calm.y, s.calm.z, s.calm.w);
    }
    const groomed = ground?.surface(pos.x, pos.z, 0) ?? 1, rock = ground?.surface(pos.x, pos.z, 1) ?? 0;
    this.posed = false;
    this.#brush(r, dt);
    s.shaken *= Math.exp(-2.4 * dt);
    s.puff *= Math.exp(-0.16 * dt);
    s.crouch = (s.crouch ?? 0) * Math.exp(-1.5 * dt);
    Object.assign(s, { side: this.side, speed, air, firm: groomed, powder: (1 - groomed) * (1 - Math.min(1, 2.6 * rock)), sink: r.sink ?? null });
    s.q.copy(face);
    s.height = air && ground?.height ? Math.max(0, (pos.y - ground.height(pos.x, pos.z)) * r.normal.y) : 0;
    s.hips = this.carrier.hips.value.y;
    s.first = !!this.first && !this.watched; // his own eyes: the hands come up into the picture
    Object.assign(this.#level, { k: this.side, up: Y.dot(axis.copy(Y).applyQuaternion(face)) });
    s.snow = ground?.height ? this.#level.of : null;
    this.ride.wish(this.wish, r, s, dt, time);
    // From a chair or from walking onto the board: he takes a moment to find his stance.
    this.settling = changed ? 1 : Math.max((this.settling ?? 0) * Math.exp(-2.5 * dt), clamp(((this.crooked ?? 0) - 0.3) * 1.6, 0, 0.8));
    this.crooked = 0;
    this.wish.ease *= 1 - 0.45 * this.settling;
    // Straps: set by the game while he gets on or off the board, { out, t }.
    if (this.buckled) {
      hand.p.copy(this.carrier.board.p.value);
      hand.q.copy(this.carrier.board.q.value);
      stand.turn.copy(face);
      stand.ground = ground;
      strap(this.wish, this.buckled, time, hand, stand);
    }
    this.#show(place, face, dt, time, wind);
    this.#touches(ground, !air && !this.buckled);
  }
  #sag(r, p, dt, air) {
    if (!this.sagV) {
      this.sagV = r.vel.clone();
      this.falls = 0;
      this.sag.set(0, 0, 0);
      (this.sagP ??= new THREE.Vector3()).copy(p);
    }
    const n = Math.max(1, Math.ceil(dt * 90)), h = dt / n;
    axis.subVectors(p, this.sagP).divideScalar(n);
    this.sagP.copy(p);
    // The push of the legs becomes the speed of the jump: seen from the rider the hips stop rising in that moment.
    if (air && !this.flew && r.charge === 0 && this.ride.coil > 0.05) {
      this.sagV.copy(r.vel);
      for (const o of [this.carrier.hips.speed, this.carrier.hips.lead]) o.y = Math.min(o.y, 0.2 + 0.4 * o.y);
    }
    // Touchdown: the board stops, the hips fall on as fast as they came. For a second the legs are a softer spring: down, and once a little up again.
    if (this.flew && !air) {
      const hit = clamp(axis2.subVectors(r.vel, this.sagV).dot(n3.copy(Y).applyQuaternion(face)), 0, 9);
      this.landed = THREE.MathUtils.smoothstep(hit, 0.8, 2.6);
      this.since = 0;
      this.falls = 0.85 * Math.min(hit, 5.5);
    }
    // In the picture of the touchdown the board itself has still come down most of the way. The hips take over only what it has stopped short of, the rest in the next picture: all at once he dropped twice as fast for one picture.
    if (this.falls > 0) {
      const down = -axis.dot(n3.copy(Y).applyQuaternion(face)) / h, now = this.since > 0 ? this.falls : clamp(this.falls - Math.max(0, down + r.vel.dot(n3)), 0, this.falls);
      for (const o of [this.carrier.hips.speed, this.carrier.hips.lead]) o.y -= now;
      this.falls -= now;
    }
    this.since = (this.since ?? 9) + dt;
    const soft = air ? 0 : (this.landed ?? 0) * (1 - THREE.MathUtils.smoothstep(this.since, 0.6, 1.2)), w = 7.5 - 1.3 * soft, damp = 2 * w * (1 - 0.42 * soft);
    this.state.since = this.since;
    this.state.soft = soft;
    this.flew = air;
    if (axis.length() * n > 3) return void (this.sagV = null);
    for (let k = 0; k < n; k++) {
      push.subVectors(this.sagV, r.vel).multiplyScalar(-damp).addScaledVector(this.sag, -w * w);
      if (air) push.y -= 9.81;
      this.sagV.addScaledVector(push, h);
      this.sag.addScaledVector(this.sagV, h).sub(axis);
    }
  }
}
const axis2 = new THREE.Vector3(), n3 = new THREE.Vector3();
const hand = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
const stand = (at, out) => {
  out.copy(at).applyQuaternion(face).add(place);
  if (stand.ground) out.y = stand.ground.height(out.x, out.z);
  return out;
};
stand.turn = new THREE.Quaternion();
const STILL = new THREE.Quaternion(), AROUND = new THREE.Quaternion().setFromAxisAngle(Y, Math.PI), QUARTER = new THREE.Quaternion().setFromAxisAngle(Y, Math.PI / 2);
const REST = { vel: new THREE.Vector3(), input: { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0 }, edge: 0, slip: 0, skid: 0, charge: 0, load: 1, spinRate: 0, flipRate: 0, flip: 0, air: 0, grounded: true };
const LENS = [0.154, 0.071, 0.076];
const BRUSH = [[8, 0.57, 0.13, 'shoulder'], [10, 0.57, 0.13, 'shoulder'], [15, 0, 0.16, 'head'], [11, -0.08, 0.07, 'hand'], [12, -0.08, 0.07, 'hand']], HIT = {}, EYE = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
const front = new THREE.Vector3(), guess = new THREE.Vector3(), axis = new THREE.Vector3(), n = new THREE.Vector3(), place = new THREE.Vector3(), push = new THREE.Vector3(), spin = new THREE.Quaternion(), face = new THREE.Quaternion(), flip = new THREE.Quaternion(), back = new THREE.Quaternion();
