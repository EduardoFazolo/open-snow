// What suit and canopy look like: one kind of thin woven cloth in the light of this mountain, the same program for all of it, and the thin lines. The shapes come from cloth.js and canopy.js, once a picture.
import * as THREE from 'three/webgpu';
import { Discard, Fn, If, attribute, cameraPosition, cameraViewMatrix, cross, diffuseColor, faceDirection, float, int, max, min, mix, mrt, normalView, normalViewGeometry, normalize, positionView, positionWorld, sign, texture, uniform, uniformArray, varying, vec2, vec3 } from 'three/tsl';
import { ClothMaterial } from '../figure.js';
import { looks, seen } from '../looks.js';
import { crumple } from '../motion/shell.js';
import { garment } from '../motion/wardrobe.js';
import { Suit, KIND } from './cloth.js';
import { Canopy } from './canopy.js';
import { SUITS, CANOPIES } from './suits.js';
const KINDS = 8, CELLS = 16, inside = new THREE.Color();

/** One picture of a set of sheets on the graphics chip: the lists go over as they are. */
function sheeted(sheets, material) {
  const g = new THREE.BufferGeometry(), moving = (name, list, size = 3) => g.setAttribute(name, Object.assign(new THREE.BufferAttribute(list, size), { usage: THREE.DynamicDrawUsage }));
  moving('position', sheets.position);
  moving('normal', sheets.normal);
  moving('was', sheets.was);
  g.setAttribute('seam', new THREE.BufferAttribute(sheets.seam, 4));
  g.setIndex(new THREE.BufferAttribute(sheets.index, 1));
  return Object.assign(new THREE.Mesh(g, material), { frustumCulled: false, visible: false });
}
const sent = mesh => { for (const name of ['position', 'normal', 'was']) mesh.geometry.attributes[name].needsUpdate = true; };

export class Fabric {
  /** t: src/terrain-view.js, for light, haze and the motion of every pixel. */
  constructor(t, { suit = SUITS.own, canopy = CANOPIES.own } = {}) {
    this.suit = new Suit(suit);
    this.canopy = new Canopy(canopy);
    this.sun = uniform(1); // does the sun reach him? Not the ground far below him
    this.went = uniform(new THREE.Vector3()); // from where the numbers count now to where they counted one picture ago
    this.colours = uniformArray(Array.from({ length: KINDS }, () => new THREE.Vector3()));
    this.cells = uniformArray(Array.from({ length: CELLS }, () => new THREE.Vector3()));
    this.strips = uniformArray(Array.from({ length: 2 }, () => new THREE.Vector3())); // hem and light strip
    this.material = this.#cloth(t);
    this.meshes = [sheeted(this.suit.sheets, this.material), sheeted(this.canopy.sheets, this.material)];
    this.meshes[0].name = 'Wings of the suit';
    this.meshes[1].name = 'Canopy';
    // Through his own eyes the pack and the cloth between his legs lie behind the lens, or right on it. His shadow has them.
    const { sizes, index } = this.suit.sheets, wings = sizes.slice(0, 4).reduce((n, [a, b]) => n + (a - 1) * (b - 1) * 6, 0);
    this.meshes[0].onBeforeRender = (_, scene) => this.meshes[0].geometry.setDrawRange(0, this.own && !scene.overrideMaterial ? wings : index.length);
    this.lines = this.#lines(t);
    this.#at = new THREE.Vector3(NaN);
  }
  #at;
  #worn = null;
  /** The colours: its own, or those of what he wears. */
  #dye(outfit) {
    if (outfit === this.#worn) return;
    this.#worn = outfit;
    const { colours } = this.suit.spec, sky = this.canopy.spec, of = c => inside.set(c[0] === '#' ? c : (garment(outfit, c).main ?? '#bd4819')), into = (list, i, c) => (of(c), list.array[i].set(inside.r, inside.g, inside.b));
    into(this.colours, KIND.top, colours.main);
    into(this.colours, KIND.under, colours.under);
    into(this.colours, KIND.tail, colours.tail);
    into(this.colours, KIND.pack, colours.pack);
    into(this.colours, KIND.inside, sky.colours.main);
    into(this.strips, 0, colours.edge);
    into(this.strips, 1, colours.band);
    for (let i = 0; i < CELLS; i++) into(this.cells, i, sky.dark.includes(i) ? sky.colours.edge : sky.pale.includes(i) ? sky.colours.band : sky.colours.main);
  }
  #cloth(t) {
    const m = new ClothMaterial({ side: THREE.DoubleSide, metalness: 0 }), seam = attribute('seam', 'vec4'), kind = varying(seam.w).setInterpolation('flat'), rib = seam.x, edge = seam.y, along = seam.z;
    const flies = kind.greaterThan(3.5), cell = kind.sub(4.5).abs().lessThan(0.6).toVar();
    m.gloss = float(0.35);
    m.roughnessNode = float(0.62);
    // Thin cloth, blown up between its seams and drawn together along them, with the fine creases it has from the pack.
    const at = vec2(rib.mul(flies.select(float(0.93), float(0.11))), edge);
    const height = (r, p, dx, dy) => {
      const f = r.fract().sub(0.5).mul(2), tube = f.mul(f).oneMinus();
      return tube.mul(flies.select(float(0.045), float(0.011))).add(texture(crumple, p.mul(1.9)).grad(dx.mul(1.9), dy.mul(1.9)).r.mul(0.0032)).add(texture(crumple, p.yx.mul(0.7)).grad(dx.yx.mul(0.7), dy.yx.mul(0.7)).r.mul(0.006));
    };
    m.normalNode = Fn(() => {
      const n = normalViewGeometry.mul(faceDirection).normalize().toVar(), dx = at.dFdx().toVar(), dy = at.dFdy().toVar(), here = height(rib, at, dx, dy).toVar();
      const hx = height(rib.add(rib.dFdx()), at.add(dx), dx, dy).sub(here), hy = height(rib.add(rib.dFdy()), at.add(dy), dx, dy).sub(here);
      const vx = positionView.dFdx(), vy = positionView.dFdy(), r1 = vy.cross(n), r2 = n.cross(vx), det = vx.dot(r1);
      return det.abs().mul(n).sub(sign(det).mul(r1.mul(hx).add(r2.mul(hy)))).normalize();
    })();
    m.colorNode = Fn(() => {
      // Thrown out behind him the canopy flies right through the lens that follows: what comes nearer than some three metres dissolves, one look of the four after the other, or it hangs before it as black boards.
      // The suit is asked too and always says yes: a program that marks its looks only sometimes draws nothing the rest of the time.
      const near = positionView.length().toVar();
      Discard((looks.many ? seen((_, turn) => flies.not().or(near.greaterThan(1.9 + 1.5 * turn))).many.greaterThan(0) : flies.not().or(near.greaterThan(2.4))).not());
      const dye = this.colours.element(int(kind)).toVar(), px = positionView.length().mul(0.0008).toVar(); // a dot, roughly
      If(cell, () => {
        dye.assign(this.cells.element(int(rib.floor().clamp(0, CELLS - 1))));
        dye.assign(mix(dye, vec3(0.012), kind.greaterThan(4.5).select(along.smoothstep(0.02, 0.075).oneMinus(), float(0)))); // the open noses the air goes in by
      });
      If(kind.lessThan(2.5), () => {
        const { band } = this.suit.spec, strip = edge.smoothstep(0.05, px.add(0.053)).mul(edge.smoothstep(band + 0.05, px.add(band + 0.053)).oneMinus());
        dye.assign(mix(dye, this.strips.element(1), strip));
        dye.assign(mix(dye, this.strips.element(0), edge.smoothstep(0.016, px.add(0.019)).oneMinus()));
      });
      // Where two pieces are sewn together a fine dark line, as wide as a dot at least and as much fainter.
      const far = rib.add(0.5).fract().sub(0.5).abs().div(rib.fwidth().max(1e-5)).toVar(), metre = cell.select(float(0.93), float(0.11)), wide = float(0.004).div(rib.fwidth().mul(metre).max(1e-6)).toVar();
      dye.mulAssign(far.sub(wide).clamp(0, 1).oneMinus().mul(wide.min(1)).mul(0.45).oneMinus());
      const crease = texture(crumple, at.mul(1.9)).r.sub(0.46).mul(0.5).add(1).clamp(0.75, 1.15);
      return dye.mul(crease);
    })();
    // The sun behind it shines through, in its own colour, deeper than where it falls on it.
    m.emissiveNode = Fn(() => {
      const out = vec3(0).toVar(), behind = normalView.dot(cameraViewMatrix.transformDirection(t.sunDir)).negate().smoothstep(0, 0.8), { thin } = this.suit.spec, sky = this.canopy.spec.thin;
      const lets = kind.lessThan(1.5).select(float(thin * 0.5), cell.select(float(sky), kind.greaterThan(5.5).select(float(0.4), float(0))));
      out.assign(diffuseColor.rgb.pow(1.2).mul(t.sunColor).mul(behind.mul(lets).mul(this.sun)));
      return out;
    })();
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld, varying(attribute('was', 'vec3').add(this.went))) });
    return m;
  }
  /** Thin ribbons that turn to the eye, never thinner than a dot. */
  #lines(t) {
    const { canopy } = this, many = canopy.many, g = new THREE.BufferGeometry(), index = [];
    const from = new Float32Array(12 * many), to = new Float32Array(12 * many), was = new Float32Array(12 * many), side = new Float32Array(8 * many);
    for (let i = 0; i < many; i++) for (let c = 0; c < 4; c++) (side[8 * i + 2 * c] = c % 2 ? 1 : -1), (c === 0) && index.push(4 * i, 4 * i + 1, 4 * i + 2, 4 * i + 1, 4 * i + 3, 4 * i + 2);
    const moving = (name, list, size) => g.setAttribute(name, Object.assign(new THREE.BufferAttribute(list, size), { usage: THREE.DynamicDrawUsage }));
    moving('position', from, 3);
    moving('to', to, 3);
    moving('was', was, 3);
    moving('side', side, 2);
    g.setIndex(index);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false }), place = this.place = uniform(new THREE.Vector3());
    this.most = uniform(3); // dots a line is wide at the most: opening, they run past the lens
    this.held = uniform(1); // 1 while he hangs under it
    const p = attribute('position', 'vec3'), way = attribute('to', 'vec3').sub(p), look = p.add(place).sub(cameraPosition), s = attribute('side', 'vec2');
    // When he stands, the wing goes over backwards and draws its lines over the lens behind him: one that would pass close by it is not there.
    // And through his own eyes the straps from his shoulders run up right beside the lens: out of a hand's width they are grey boards at the edge of the picture.
    const past = look.add(way.mul(look.dot(way).negate().div(max(way.dot(way), 1e-6)).clamp(-1, 1))).length(), by = past.smoothstep(0.6, 1.8).max(this.held.mul(past.smoothstep(0.2, 0.32)));
    const dot = look.length().mul(t.pixR.length()).mul(0.7), wide = max(min(s.y, dot.mul(this.most)), dot).mul(s.y.greaterThan(0).select(float(0.5), float(0))).mul(by);
    m.positionNode = p.add(normalize(cross(way, look).add(vec3(0, 1e-6, 0))).mul(wide).mul(s.x));
    // Straps are dark webbing, lines are pale cord, and both are round to the eye.
    m.colorNode = t.haze(mix(vec3(0.5, 0.5, 0.52), vec3(0.13, 0.135, 0.15), s.y.smoothstep(0.008, 0.012)).mul(s.x.mul(s.x).mul(0.55).oneMinus()).mul(t.skyLight(vec3(0, 1, 0)).add(t.sunColor.mul(this.sun).mul(0.35))), positionWorld);
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld, varying(attribute('was', 'vec3').add(this.went))) });
    return Object.assign(new THREE.Mesh(g, m), { frustumCulled: false, visible: false, name: 'Lines of the canopy' });
  }
  #string(fresh) {
    const { from, to, wide } = this.canopy.lines, a = this.lines.geometry.attributes, P = a.position.array, T = a.to.array, W = a.was.array, S = a.side.array;
    if (!fresh) W.set(P);
    for (let i = 0; i < this.canopy.many; i++)
      for (let c = 0; c < 4; c++)
        for (let k = 0; k < 3; k++) {
          const o = 12 * i + 3 * c + k, x = from[3 * i + k], y = to[3 * i + k];
          P[o] = c < 2 ? x : y;
          T[o] = c < 2 ? y : 2 * y - x; // seen from its far end the line goes on
          S[8 * i + 2 * c + 1] = wide[i];
        }
    if (fresh) W.set(P);
    for (const k of ['position', 'to', 'was', 'side']) a[k].needsUpdate = true;
  }
  get all() {
    return [...this.meshes, this.lines];
  }
  /** One picture, after he has moved. play: src/play.js, lit 0..1: how much sun reaches him. */
  step(play, dt, lit = 1) {
    const { suit, canopy, meshes, lines } = this, { wing, figure } = play, f = wing.flight, on = play.suited;
    for (const e of play.aired) {
      if (e.type === 'open') canopy.throw();
      if (e.type === 'land' || e.type === 'crash') canopy.drop();
      if (e.type === 'back' || e.type === 'leap') canopy.pack();
    }
    if (!on) canopy.pack();
    const was = canopy.seen;
    meshes[0].visible = on;
    this.own = play.first && play.flying;
    if (on) {
      const at = play.at, set = !(this.#at.distanceToSquared(at) < 25);
      this.#dye(figure.worn);
      this.sun.value = lit;
      this.went.value.copy(set ? at : this.#at);
      this.#at.copy(at);
      const flies = play.flying && wing.stage !== 'chute';
      this.much = (this.much ?? 0) + (((flies ? wing.open : 0) - (this.much ?? 0)) * (1 - Math.exp(-(flies ? 14 : 5) * dt)));
      suit.lay(figure.world, at, { open: this.much, load: flies ? f.load : 0, speed: play.flying ? f.speed : 0, strain: flies ? f.strain : 0, empty: canopy.out }, set ? 0 : dt);
      meshes[0].position.copy(at);
      sent(meshes[0]);
      canopy.lay(figure.world, at, f, figure.lies ?? play.ground, set ? 0 : dt);
      if (canopy.seen) {
        this.#string(!this.strung || set);
        this.strung = true;
        meshes[1].position.copy(at);
        lines.position.copy(at);
        this.place.value.copy(at);
        this.most.value = play.first ? 1e3 : 3;
        this.held.value = canopy.stage === 'falls' ? 0 : 1;
        sent(meshes[1]);
      }
    } else this.#at.set(NaN, 0, 0);
    if (!canopy.seen) this.strung = false;
    meshes[1].visible = lines.visible = canopy.seen;
    return was;
  }
}
