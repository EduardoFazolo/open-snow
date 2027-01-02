// The fine shell of the model hangs on the simulated nets of cloth.js: every corner moves by what the net has moved there, and its light follows.
import * as THREE from 'three/webgpu';
import { Fn, If, attribute, texture, uniformArray, positionLocal, positionPrevious, normalLocal, vec2, OnObjectUpdate, positionGeometry, property, float, vec3, mix, normalViewGeometry, sign, cross, vec4, varying, positionView, faceDirection, step, int } from 'three/tsl';
import { SHEET } from './cloth.js';
import { Palette } from './palette.js';
import { FIELD } from './caked.js';
import { PARTS, fabricOf } from './wardrobe.js';
import * as sewn from './sewn.js';

const sheet = (data, height = SHEET.height, format = THREE.RGBAFormat) => {
  const t = new THREE.DataTexture(data, SHEET.width, height, format, THREE.FloatType);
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
const folds = sewn.folds(), crumple = sewn.crumple(), strains = new THREE.DataTexture(new Float32Array(SHEET.width * SHEET.height * 4), SHEET.width, SHEET.height, THREE.RGBAFormat, THREE.FloatType);
export { crumple };
strains.minFilter = strains.magFilter = THREE.LinearFilter;
strains.needsUpdate = true;
/** The fabric of each part of him, three lines a part: weave, grain, size, roughness; fuzz, depth of folds, height of quilting, its tubes to a row of the net; crispness, sheen, pull of the seams, light through it. */
const cloths = uniformArray(Array.from({ length: 3 * PARTS.length }, () => new THREE.Vector4()));
export const fabricAt = (slot, line) => cloths.element(int(slot).mul(3).add(line));
/** Nothing is sewn before Figure.outfit() calls this, and it does so before he is drawn for the first time. */
export const dress = o => {
  PARTS.forEach((part, k) => {
    const f = fabricOf(o, part);
    cloths.array[3 * k].set(f.weave, f.grain, f.size, f.rough);
    cloths.array[3 * k + 1].set(f.fuzz, f.folds, f.quilt, f.tubes * TALL);
    cloths.array[3 * k + 2].set(f.crisp, f.sheen, f.sewn, f.thin);
  });
  sewn.sew(o);
};
const own = fabricAt(attribute('weave', 'vec3').z, 1);
const net = attribute('net', 'vec4'), pleat = attribute('pleat', 'float');
// A glove hangs on no net: it brings its place on the sheet of seams and the depth of its folds along, see onGlove in sewn.js.
const glove = pleat.greaterThan(5);
const where = Fn(() => glove.select(vec2(net.w, pleat.mod(10)), vec2(pleat, net.y.mul(0.0635 / 0.55))))();
/** How deep each family of folds is here, in metres. */
const depth = Fn(() => {
  const s = smoothAt(strains, net.xy).toVar(), askew = s.z.mul(0.5), mean = s.x.add(s.y).mul(0.5);
  const squeeze = vec4(s.x, s.y, mean.add(askew), mean.sub(askew)).max(0).add(0.008);
  // the strongest direction wins, or crossing folds would crumple it like foil
  const most = squeeze.x.max(squeeze.y).max(squeeze.z).max(squeeze.w);
  const cloth = squeeze.sqrt().mul(squeeze.div(most).pow(2.4)).mul(0.031).min(0.017).mul(net.z.abs().smoothstep(0.2, 0.9)).mul(own.y);
  return glove.select(vec4(1, 0.2, 0.5, 0.5).mul(pleat.div(10).floor().mul(0.0001)).mul(own.y), cloth);
})();
const deep = varying(depth), spot = varying(where);
/** Filled tubes round the body, as sewn into a down jacket: round between two seams. */
const tube = at => at.mul(Math.PI).sin().abs().add(0.0004).sqrt();
const stuffed = own.z.mul(net.z.abs().smoothstep(0.2, 0.9));
// Snow that sticks. The fields of caked.js say how thick it lies; here it becomes lumps: thin snow keeps only to the high spots, thick snow closes over the cloth.
const cakes = sheet(new Float32Array(FIELD.width * FIELD.height * 2), FIELD.height, THREE.RGFormat);
const noise = p => { const t = globalThis.game?.terrain; return t?.noiseAt ? t.noiseAt(p) : float(0.5); };
/** One size of lump, a cell of the noise being 1 / scale metres. Each size is turned another way: the noise lies in straight rows, and rows on rows look like cut squares. */
const TURNS = [[[0.8, 0.36, -0.48], [-0.6, 0.48, -0.64], [0, 0.8, 0.6]], [[0.36, -0.8, 0.48], [0.48, 0.6, 0.64], [-0.8, 0, 0.6]], [[-0.48, 0.6, 0.64], [0.64, -0.2571, 0.7244], [0.6, 0.7576, -0.2571]]];
const lumps = (k, scale, p = positionGeometry) => noise(vec3(...TURNS[k % 3].map(r => p.dot(vec3(...r)))).mul(scale).add(7 * k + 3));
/** The big and middle lumps, which stand up for real; the outline knows them too. */
const big = () => {
  const a = lumps(0, 9).toVar(), p = positionGeometry.add(a.sub(0.5).mul(0.09)).toVar();
  return { p, h: a.mul(0.27).add(lumps(1, 24, p).mul(0.2)) };
};
/** How far the snow is above or below the point where it shows, metres. */
const heap = (much, lump) => much.mul(2.2).sub(lump.sub(0.3).max(0).mul(0.05)).sub(0.0008);
/** Its height over the cloth: round at the edge, flat and soft on top. */
const pad = (h, much) => h.max(0).div(-0.004).exp().oneMinus().mul(much.mul(0.75).add(0.0015));
// Thickness, damp (-1: a lining, where no snow lies); then the place on the filled tubes and their height. One input for both: the first person view uses all sixteen a pixel may have.
const caked = varying(vec4(0), 'cakedV');
export const crust = property('float', 'crustV'), damp = property('float', 'dampV'), heaped = property('float', 'heapedV');
/** Called first in the colour of the shell: how much of this pixel is snow, how damp the cloth beside it is. */
export const settle = () => {
  crust.assign(0), heaped.assign(0), damp.assign(caked.y.max(0));
  If(caked.x.greaterThan(0.00004), () => {
    const { p, h } = big(), c = lumps(2, 62, p).toVar(), d = lumps(0, 155, p).toVar(), e = lumps(1, 390).toVar();
    const up = heap(caked.x, h.add(c.mul(0.22)).add(d.mul(0.19)).add(e.mul(0.12))).toVar();
    // Between the lumps dust: grains that get fewer the further the next lump is.
    const near = up.min(0).div(0.0075).exp().mul(caked.x.smoothstep(0, 0.0012)).toVar(), grain = e.mul(0.6).add(d.mul(0.4));
    const dust = grain.sub(near.mul(-0.42).add(0.82)).smoothstep(0, 0.16).mul(0.75).max(near.mul(near).mul(0.12));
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
// What the cloth does between the points of the net: folds, crumple, and all that comes from the sewing. One height for the light, the colour and the shade.
const MEAN = 0.26; // of the pictures of folds
const REPEAT = 0.55, FAR = sewn.FAR; // metres to one of `spot`
const highV = property('float', 'highV');
const relief = (at, look, dx, dy, px) => {
  const sum = deep.dot(vec4(1)).toVar(), on = sum.smoothstep(0.0002, 0.002).toVar();
  // From further away the fine creases melt together; what is left stands out more, as it does to the eye.
  const far = px.smoothstep(0.0015, 0.006).toVar();
  // Cloth that does not crease sharply folds round: it has its own copy of the folds.
  const fold = texture(folds, at).depth(int(float(1).sub(look.x.div(0.0016)).clamp(0, 1).mul(sewn.ROUND).add(0.5))).grad(dx, dy).dot(deep).sub(deep.dot(vec4(MEAN))).mul(far.mul(1.1).add(1)), c = texture(crumple, at.mul(2)).grad(dx.mul(2), dy.mul(2)).toVar();
  const worn = c.r.sub(0.46).add(c.g.sub(0.13).mul(0.15)).mul(look.x).mul(sum.div(0.017).mul(0.75).add(0.14)).mul(far.mul(0.5).add(1));
  // The sewing lines. `spot` leads back to the net: ten columns round a sleeve and the hood, twelve to a repeat elsewhere.
  const row = at.y.mul(REPEAT / TALL).toVar(), around = step(30, row).mul(step(row, 56)).max(step(70, row)).mul(-2).add(12);
  const s = texture(sewn.seams, vec2(at.x.mul(around).add(1.5), row).div(SIZE)).level(0).toVar(), d = s.r.mul(FAR).toVar(), along = s.g.greaterThan(0.5).select(at.yx, at).toVar();
  // A line thinner than a pixel becomes as wide as one and as much fainter, or it would crawl.
  const mark = (off, wide) => { const w = px.mul(0.7).max(wide).toVar(); return d.sub(off).abs().sub(0.0004).max(0).div(w).pow(2).negate().exp().mul(float(wide).div(w)); };
  const seam = s.b.sub(0.5).abs().lessThan(0.12).select(float(1), float(0)), zip = step(0.75, s.b), dash = mix(along.x.mul(REPEAT / 0.0032).fract().sub(0.5).abs().smoothstep(0.32, 0.44).oneMinus(), 0.76, px.smoothstep(0.0006, 0.0014));
  // A thread is a quarter of a millimetre thick and lies sunk in the cloth: drawn thicker and deeper, the stitches were a row of rivets.
  const groove = mark(0, 0.0013).mul(zip.oneMinus()).toVar(), thread = mark(0.0042, 0.0003).mul(seam).add(mark(0, 0.0003).mul(seam.oneMinus()).mul(zip.oneMinus())).mul(dash).toVar();
  const tape = d.smoothstep(0.0085, px.add(0.0095)).oneMinus().mul(zip).toVar(), teeth = d.smoothstep(0.002, px.add(0.003)).oneMinus().mul(zip).toVar();
  // The puckers beside a seam. Where two seams meet they fade out (`s.g` changes over a centimetre there), or they jumped from one to the other along a jagged line.
  const pull = texture(crumple, vec2(along.x.mul(6), along.y.mul(2.6))).grad(vec2(dx.dot(dx).sqrt().mul(6), 0), vec2(0, dy.dot(dy).sqrt().mul(2.6))).r.sub(0.46).mul(d.div(-0.009).exp()).mul(s.g.sub(0.5).abs().smoothstep(0.04, 0.3)).mul(look.z).mul(0.0014);
  const h = fold.add(worn).add(on.mul(pull.add(groove.mul(seam.mul(0.0005).add(0.0003)).negate()).add(thread.mul(-0.00015)).add(tape.mul(0.0012)).add(teeth.mul(0.0008)).add(s.a.mul(0.0022))));
  return { h, dark: on.mul(groove.mul(seam.mul(0.14).add(0.16)).add(thread.mul(0.3))).min(0.7), zip: tape.mul(0.55).add(teeth.mul(0.3)).mul(on), worn, fold };
};
const pixel = (dx, dy) => dx.dot(dx).max(dy.dot(dy)).sqrt().mul(REPEAT);
/** The light on the folds, on top of the woven normal. */
export const folded = (normal, look) =>
  Fn(() => {
    const n = mix(normal, normalViewGeometry, crust).normalize().toVar(), dx = spot.dFdx().toVar(), dy = spot.dFdy().toVar(), px = pixel(dx, dy).toVar(), bare = crust.oneMinus();
    const h = at => relief(at, look, dx, dy, px).h;
    const full = tube(caked.z).toVar(), quilt = d => tube(caked.z.add(d)).sub(full).mul(caked.w);
    const hx = h(spot.add(dx)).sub(highV).add(quilt(caked.z.dFdx())).mul(bare).add(heaped.dFdx()), hy = h(spot.add(dy)).sub(highV).add(quilt(caked.z.dFdy())).mul(bare).add(heaped.dFdy());
    const vx = positionView.dFdx(), vy = positionView.dFdy(), r1 = vy.cross(n), r2 = n.cross(vx), det = vx.dot(r1).mul(faceDirection);
    return det.abs().mul(n).sub(sign(det).mul(r1.mul(hx).add(r2.mul(hy)))).normalize();
  })();
/** Only the broad folds, for a small chip: three looks at one picture. Gives back the normal, and the light that is left down in them. */
export const pleated = (normal, look) => {
  const dx = spot.dFdx().toVar(), dy = spot.dFdy().toVar(), kind = int(float(1).sub(look.x.div(0.0016)).clamp(0, 1).mul(sewn.ROUND).add(0.5)).toVar(), h = at => texture(folds, at).depth(kind).grad(dx, dy).dot(deep), full = h(spot).toVar(), bare = crust.oneMinus();
  const hx = h(spot.add(dx)).sub(full).mul(bare), hy = h(spot.add(dy)).sub(full).mul(bare), vx = positionView.dFdx(), vy = positionView.dFdy(), r1 = vy.cross(normal), r2 = normal.cross(vx), det = vx.dot(r1).mul(faceDirection).toVar();
  return { normal: det.abs().mul(normal).sub(sign(det).mul(r1.mul(hx).add(r2.mul(hy)))).normalize(), low: full.sub(deep.dot(vec4(MEAN))).mul(62).clamp(-0.55, 0.14).add(1) };
};
/** The dye where it is sewn and folded: less light down in the folds, dark lines, a dark zip. Called in the colour, before the light. */
export const worked = (dye, look) => {
  const dx = spot.dFdx().toVar(), dy = spot.dFdy().toVar(), r = relief(spot, look, dx, dy, pixel(dx, dy).toVar());
  highV.assign(r.h);
  const low = r.fold.mul(62).add(r.worn.mul(110)).clamp(-0.55, 0.14).add(1);
  dye.mulAssign(low.mul(r.dark.oneMinus()).mul(r.zip.oneMinus()));
};

/** How much sun comes through from the other side, 0..1. The lining lets it in from outside; from his side it only gets out where nothing of him is in the way: at the hems and in the hood. */
export const through = Fn(() => {
  const row = spot.y.mul(REPEAT / TALL).toVar(), up = row.lessThan(30).select(row.mod(15), row.sub(56)).toVar();
  const hem = up.smoothstep(1.5, 3).oneMinus().mul(0.32).mul(step(row, 30).max(step(56, row).mul(step(row, 70)))), hood = step(70, row).mul(0.25);
  return caked.y.negate().smoothstep(0.5, 1).max(hem).max(hood).mul(deep.dot(vec4(1)).smoothstep(0.0002, 0.002)).mul(crust.oneMinus());
});

export function hang(figure) {
  const cloth = figure.dress.cloth, now = sheet(cloth.sheet.slice()), was = sheet(cloth.sheet.slice());
  const up = Array.from({ length: 31 }, () => new THREE.Vector4(0, 1, 0, 0)), ups = uniformArray(up);
  const v = new THREE.Vector3(), snow = figure.dress.snow, FIELDS = vec2(FIELD.width, FIELD.height);
  let frame = -1;
  const palette = (figure.palette = new Palette(figure.bones));
  figure.sheets = { now, was };
  return Fn((_, builder) => {
    // Once a frame, like the bones: what was shown last becomes the past, for the motion of every pixel.
    OnObjectUpdate(({ frameId }) => {
      if (frame === frameId) return;
      frame = frameId;
      palette.update();
      // The two displacement grids trade storage. Keep the last one intact
      // for velocity. Strain and snow only need the current simulation.
      const spare = was.image.data;
      was.image.data = now.image.data;
      now.image.data = spare;
      now.image.data.set(cloth.sheet);
      strains.image.data = cloth.strain;
      cakes.image.data = snow.sheet;
      was.needsUpdate = cakes.needsUpdate = now.needsUpdate = strains.needsUpdate = true;
      for (let i = 0; i < 31; i++) up[i].copy(v.set(0, 1, 0).applyQuaternion(figure.bones[i].quaternion));
    });
    palette.skin(builder.needsPreviousData());
    // The shadow on the snow needs the outline alone, not every fold and crumb.
    if (builder.material !== figure.exterior && builder.material !== figure.interior && builder.material !== figure.simple && builder.material?.isMeshBasicNodeMaterial && !builder.material.userData.fine) {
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
      // Only what the corners can follow, a good centimetre apart: finer folds pulled single corners out, and the outline had teeth. A hem is sewn double and stays even.
      const up = net.y.lessThan(30).select(net.y.mod(15), net.y.lessThan(56).select(net.y.sub(30).mod(13), net.y.sub(56))), hem = up.smoothstep(1.6, 2.5).mul(0.85).add(0.15);
      const lift = texture(folds, where).depth(int(0)).level(3.6).dot(depth).sub(depth.dot(vec4(MEAN))).mul(1.7).max(-0.003).mul(hem).add(tube(net.y.mul(own.w)).mul(stuffed));
      positionLocal.addAssign(bent.mul(lift));
      if (builder.needsPreviousData()) positionPrevious.addAssign(bent.mul(lift));
    });
    // Snow has a body: it stands off the cloth. Nothing lies on the inside of a hem or under the board.
    const much = net.z.lessThan(0).select(vec2(0, net.z.lessThan(-0.01).select(float(-1), float(0))), smoothAt(cakes, net.xy, FIELDS).xy).toVar();
    caked.assign(vec4(much, net.y.mul(own.w), stuffed));
    If(much.x.greaterThan(0.00004), () => {
      const thick = normalLocal.normalize().mul(pad(heap(much.x, big().h.add(0.265)), much.x)).toVar();
      positionLocal.addAssign(thick);
      if (builder.needsPreviousData()) positionPrevious.addAssign(thick);
    });
    if (builder.material === figure.interior || builder.material === figure.simple) { // his own eyes: what comes into the picture moves in from below (`#slide` in src/figure.js)
      const bone = float(attribute('skinIndex', 'uvec4').x).toVar(), arm = bone.greaterThan(6.5).and(bone.lessThan(12.5)).or(bone.greaterThan(17.5).and(bone.lessThan(25.5))), second = bone.equal(9).or(bone.equal(10)).or(bone.equal(12)).or(bone.greaterThan(21.5)), board = bone.lessThan(2.5).or(bone.greaterThan(28.5));
      const move = s => arm.select(figure.outward.mul(second.select(s.y, s.x)), board.select(figure.sunk.mul(s.z), figure.outward.mul(s.w).mul(figure.slid.w.lessThan(0.999).select(float(1), float(0))))); // out of the picture it stays where it is: a triangle that ends at his shoulder would be drawn out to a red loop
      positionLocal.addAssign(move(figure.slid));
      if (builder.needsPreviousData()) positionPrevious.addAssign(move(figure.slidWas));
    }
    return positionLocal;
  })();
}
