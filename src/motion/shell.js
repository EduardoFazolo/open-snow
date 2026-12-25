// The fine shell of the model hangs on the simulated nets of cloth.js: every corner moves by what the net has moved there, and its light follows.
import * as THREE from 'three/webgpu';
import { Fn, If, attribute, texture, uniformArray, positionLocal, positionPrevious, normalLocal, vec2, OnObjectUpdate, positionGeometry, property, float, vec3, mix, normalViewGeometry, sign, cross, vec4, varying, positionView, faceDirection, step, int } from 'three/tsl';
import { SHEET } from './cloth.js';
import { FIELD } from './caked.js';
import { PARTS, fabricOf } from './wardrobe.js';

const sheet = (data, height = SHEET.height) => {
  const t = new THREE.DataTexture(data, SHEET.width, height, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
};
const SIZE = vec2(SHEET.width, SHEET.height), TALL = 0.0635; // metres between two rows
/** A smooth curve through the net (cubic B-spline), read with four soft samples. */
const smoothAt = (map, at, size = SIZE) => {
  const p = at.sub(0.5).toVar(), i = p.floor().toVar(), f = p.sub(i).toVar(), g = f.oneMinus().toVar();
  const w0 = g.mul(g).mul(g).div(6).toVar(), w1 = f.mul(f).mul(f.mul(0.5).sub(1)).add(2 / 3).toVar(), w3 = f.mul(f).mul(f).div(6).toVar(), w2 = w0.add(w1).add(w3).oneMinus().toVar();
  const a = w0.add(w1).toVar(), b = w2.add(w3).toVar(), lo = i.sub(0.5).add(w1.div(a)).div(size).toVar(), hi = i.add(1.5).add(w3.div(b)).div(size).toVar();
  const read = (x, y) => texture(map, vec2(x, y)).level(0);
  return read(lo.x, lo.y).mul(a.x.mul(a.y)).add(read(hi.x, lo.y).mul(b.x.mul(a.y))).add(read(lo.x, hi.y).mul(a.x.mul(b.y))).add(read(hi.x, hi.y).mul(b.x.mul(b.y)));
};


// Folds. Four families of them lie ready in every cloth: rings, long pleats and the two diagonals. Which ones are seen, and how deep, is up to how the net is
// squeezed there, so they come in the bent elbow and go when the arm is straight. They belong to the cloth and never swim over it.
const PERIODS = [[0, 9], [7, 0], [5, 5], [5, -5]];
function pattern(size = 256) {
  let s = 77;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0), s / 2 ** 32), T = 2 * Math.PI;
  const waves = Array.from({ length: 12 }, () => Array.from({ length: 5 }, () => [Math.floor(rnd() * 7) - 3, Math.floor(rnd() * 7) - 3, rnd() * T]).filter(w => w[0] || w[1]));
  const noise = (k, u, v) => waves[k].reduce((a, [x, y, p]) => a + Math.sin(T * (x * u + y * v) + p), 0) / Math.sqrt(waves[k].length);
  const data = new Uint8Array(size * size * 4);
  const ridge = p => Math.sqrt(Math.sin(p) ** 2 + 0.03) / 1.015;
  for (let y = 0, o = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (let k = 0; k < 4; k++, o++) {
        const u = x / size, v = y / size, [a, b] = PERIODS[k], phase = Math.PI * (a * u + b * v) + 1.1 * noise(k, u, v), reach = 0.62 + 0.38 * Math.tanh(1.6 * noise(k + 4, u, v));
        const fine = ridge(2 * Math.PI * (a * u + b * v) + 1.9 * noise(k + 8, u, v) + 1);
        data[o] = 255 * Math.min(1, reach * (0.88 * ridge(phase) + 0.12 * fine));
      }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
const folds = pattern(), strains = new THREE.DataTexture(new Float32Array(SHEET.width * SHEET.height * 4), SHEET.width, SHEET.height, THREE.RGBAFormat, THREE.FloatType);
strains.minFilter = strains.magFilter = THREE.LinearFilter;
strains.needsUpdate = true;
/** The fabric of each part of him, two lines a part: weave, grain, size, roughness; fuzz, depth of folds, height of quilting, its tubes to a row of the net. */
export const cloths = uniformArray(Array.from({ length: 2 * PARTS.length }, () => new THREE.Vector4()));
export const dress = o => PARTS.forEach((part, k) => {
  const f = fabricOf(o, part);
  cloths.array[2 * k].set(f.weave, f.grain, f.size, f.rough);
  cloths.array[2 * k + 1].set(f.fuzz, f.folds, f.quilt, f.tubes * TALL);
});
dress('own');
const own = cloths.element(int(attribute('weave', 'vec3').z).mul(2).add(1));
const net = attribute('net', 'vec4'), pleat = attribute('pleat', 'float');
const where = Fn(() => vec2(net.x.sub(1.5).mul(pleat), net.y.mul(0.0635 / 0.55)))();
/** How deep each family of folds is here, in metres. */
const depth = Fn(() => {
  const s = smoothAt(strains, net.xy).toVar(), askew = s.z.mul(0.5), mean = s.x.add(s.y).mul(0.5);
  const squeeze = vec4(s.x, s.y, mean.add(askew), mean.sub(askew)).max(0).add(0.006);
  // the strongest direction wins, or crossing folds would crumple it like foil
  const most = squeeze.x.max(squeeze.y).max(squeeze.z).max(squeeze.w);
  return squeeze.sqrt().mul(squeeze.div(most).pow(1.4)).mul(0.024).min(0.0135).mul(net.z.abs().smoothstep(0.2, 0.9)).mul(own.y);
})();
const deep = varying(depth), spot = varying(where);
/** Filled tubes round the body, as sewn into a down jacket: round between two seams. */
const tube = at => at.mul(Math.PI).sin().abs().add(0.0004).sqrt();
const stuffed = own.z.mul(net.z.abs().smoothstep(0.2, 0.9));
// Snow that sticks. The fields of caked.js say how thick it lies; here it becomes lumps: thin snow keeps only to the high spots, thick snow closes over the cloth.
const cakes = sheet(new Float32Array(FIELD.width * FIELD.height * 4), FIELD.height);
const noise = p => { const t = globalThis.game?.terrain; return t?.noiseAt ? t.noiseAt(p) : float(0.5); };
/** One size of lump, a cell of the noise being 1 / scale metres. Each size is turned another way: the noise lies in straight rows, and rows on rows look like cut squares. */
const TURNS = [[[0.8, 0.36, -0.48], [-0.6, 0.48, -0.64], [0, 0.8, 0.6]], [[0.36, -0.8, 0.48], [0.48, 0.6, 0.64], [-0.8, 0, 0.6]], [[-0.48, 0.6, 0.64], [0.64, -0.2571, 0.7244], [0.6, 0.7576, -0.2571]]];
const lumps = (k, scale, p = positionGeometry) => noise(vec3(...TURNS[k % 3].map(r => p.dot(vec3(...r)))).mul(scale).add(7 * k + 3));
/** The big and middle lumps, which stand up for real; the outline knows them too. */
const big = () => {
  const a = lumps(0, 9).toVar(), p = positionGeometry.add(a.sub(0.5).mul(0.09)).toVar();
  return { p, h: a.mul(0.36).add(lumps(1, 24, p).mul(0.27)) };
};
/** How far the snow is above or below the point where it shows, metres. */
const heap = (much, lump) => much.mul(2.2).sub(lump.sub(0.3).max(0).mul(0.05)).sub(0.0008);
/** Its height over the cloth: round at the edge, flat and soft on top. */
const pad = (h, much) => h.max(0).div(-0.004).exp().oneMinus().mul(much.mul(0.75).add(0.0015));
// Thickness, damp; then the place on the filled tubes and their height. One input for both: the first person view uses all sixteen a pixel may have.
const caked = varying(vec4(0), 'cakedV');
export const crust = property('float', 'crustV'), damp = property('float', 'dampV'), heaped = property('float', 'heapedV');
/** Called first in the colour of the shell: how much of this pixel is snow, how damp the cloth beside it is. */
export const settle = () => {
  crust.assign(0), heaped.assign(0), damp.assign(caked.y);
  If(caked.x.greaterThan(0.00004), () => {
    const { p, h } = big(), c = lumps(2, 62, p).toVar(), d = lumps(0, 155, p).toVar(), e = lumps(1, 390).toVar();
    const up = heap(caked.x, h.add(c.mul(0.18)).add(d.mul(0.12)).add(e.mul(0.07))).toVar();
    // Between the lumps dust: grains that get fewer the further the next lump is.
    const near = up.min(0).div(0.0075).exp().mul(caked.x.smoothstep(0, 0.0012)).toVar(), grain = e.mul(0.6).add(d.mul(0.4));
    const dust = grain.sub(near.mul(-0.42).add(0.82)).smoothstep(0, 0.16).mul(0.75).max(near.mul(near).mul(0.35));
    const solid = up.smoothstep(-0.0003, 0.0018).toVar();
    crust.assign(solid.max(dust));
    heaped.assign(pad(up, caked.x).add(d.mul(0.5).add(e.mul(0.35)).mul(crust).mul(0.0014)));
  });
};
/** Trousers and seat are drawn a little further away where they run under the jacket, metres: then no fold of theirs ever shows through it. */
export const tucked = Fn(() => {
  const leg = net.y.mod(15).sub(1.5).div(12).smoothstep(0.55, 0.68).mul(step(net.y, 30)), seat = step(FIELD.height - 5, net.y);
  return leg.max(seat).mul(0.035);
})();
/** The light on the folds, on top of the woven normal. */
export const folded = normal =>
  Fn(() => {
    const n = mix(normal, normalViewGeometry, crust).normalize().toVar(), dx = spot.dFdx(), dy = spot.dFdy(), bare = crust.oneMinus();
    const h = at => texture(folds, at).grad(dx, dy).dot(deep);
    const here = h(spot).toVar(), full = tube(caked.z).toVar(), quilt = d => tube(caked.z.add(d)).sub(full).mul(caked.w);
    const hx = h(spot.add(dx)).sub(here).add(quilt(caked.z.dFdx())).mul(bare).add(heaped.dFdx()), hy = h(spot.add(dy)).sub(here).add(quilt(caked.z.dFdy())).mul(bare).add(heaped.dFdy());
    const px = positionView.dFdx(), py = positionView.dFdy(), r1 = py.cross(n), r2 = n.cross(px), det = px.dot(r1).mul(faceDirection);
    return det.abs().mul(n).sub(sign(det).mul(r1.mul(hx).add(r2.mul(hy)))).normalize();
  })();
/** Less light down in the folds. */
export const shade = Fn(() => {
  const h = texture(folds, spot).dot(deep), top = deep.dot(vec4(0.62));
  return h.sub(top).mul(55).clamp(-0.45, 0.06).add(1);
})();

export function hang(figure) {
  const cloth = figure.dress.cloth, now = sheet(cloth.sheet.slice()), was = sheet(cloth.sheet.slice());
  const up = Array.from({ length: 31 }, () => new THREE.Vector4(0, 1, 0, 0)), ups = uniformArray(up);
  const v = new THREE.Vector3(), snow = figure.dress.snow, FIELDS = vec2(FIELD.width, FIELD.height);
  let frame = -1;
  figure.sheets = { now, was };
  return Fn((_, builder) => {
    // Once a frame, like the bones: what was shown last becomes the past, for the motion of every pixel.
    OnObjectUpdate(({ frameId }) => {
      if (frame === frameId) return;
      frame = frameId;
      was.image.data.set(now.image.data);
      now.image.data.set(cloth.sheet);
      strains.image.data.set(cloth.strain);
      cakes.image.data.set(snow.sheet);
      was.needsUpdate = cakes.needsUpdate = now.needsUpdate = strains.needsUpdate = true;
      for (let i = 0; i < 31; i++) up[i].copy(v.set(0, 1, 0).applyQuaternion(figure.bones[i].quaternion));
    });
    // The shadow on the snow needs the outline alone, not every fold and crumb.
    if (builder.material !== figure.exterior && builder.material !== figure.interior && builder.material?.isMeshBasicNodeMaterial) {
      positionLocal.addAssign(texture(now, net.xy.div(SIZE)).level(0).xyz.mul(net.z.abs()));
      return positionLocal;
    }
    If(net.z.notEqual(0), () => {
      const part = net.z.abs(), out = sign(net.z), D = smoothAt(now, net.xy).xyz.toVar();
      const near = (x, y) => texture(now, net.xy.add(vec2(x, y)).div(SIZE)).level(0).xyz, du = near(0.5, 0).sub(near(-0.5, 0)), dv = near(0, 0.5).sub(near(0, -0.5)); // its slope, smooth too
      if (builder.needsPreviousData()) positionPrevious.addAssign(smoothAt(was, net.xy).xyz.mul(part));
      positionLocal.addAssign(D.mul(part));
      const i = attribute('skinIndex', 'uvec4'), w = attribute('skinWeight', 'vec4');
      const axis = ups.element(i.x).xyz.mul(w.x).add(ups.element(i.y).xyz.mul(w.y)).add(ups.element(i.z).xyz.mul(w.z));
      const n = normalLocal.normalize().mul(out).toVar(), long = axis.sub(n.mul(axis.dot(n))).normalize().toVar(), round = cross(n, long).toVar();
      const bent = cross(long.add(dv.div(TALL).mul(part)), round.add(du.div(net.w).mul(part))).normalize();
      normalLocal.assign(bent.mul(out));
      // The folds stand out for real, so the outline has them too.
      const lift = texture(folds, where).level(2).dot(depth).sub(depth.dot(vec4(0.5))).add(tube(net.y.mul(own.w)).mul(stuffed));
      positionLocal.addAssign(bent.mul(lift));
      if (builder.needsPreviousData()) positionPrevious.addAssign(bent.mul(lift));
    });
    // Snow has a body: it stands off the cloth. Nothing lies on the inside of a hem or under the board.
    const much = net.z.lessThan(0).select(vec2(0), smoothAt(cakes, net.xy, FIELDS).xy).toVar();
    caked.assign(vec4(much, net.y.mul(own.w), stuffed));
    If(much.x.greaterThan(0.00004), () => {
      const thick = normalLocal.normalize().mul(pad(heap(much.x, big().h.add(0.185)), much.x)).toVar();
      positionLocal.addAssign(thick);
      if (builder.needsPreviousData()) positionPrevious.addAssign(thick);
    });
    return positionLocal;
  })();
}
