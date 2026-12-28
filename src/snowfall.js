import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, cos, float, floor, fract, hash, instanceIndex, length, max, min, mix, positionGeometry, screenUV, select, sin, smoothstep, uniform, varyingProperty, vec2, vec3, vec4,
} from 'three/tsl'; // prettier-ignore
// Falling snow, on days that ask for it (`snowing` in src/weather.js). No list of flakes exists: each one is worked out on the graphics chip from its number and the time. They fill three
// boxes round the eye, small and dense to wide and thin; who leaves a box on one side comes in on the other. Where a flake was one picture ago against where the eye was then gives its
// streak, as in a camera. They are drawn over the finished picture, behind whatever stands nearer: in the picture itself the smoothing takes something so small for a flaw and wipes it out.
export const LAYERS = [
  { many: 11000, box: 7 },
  { many: 22000, box: 16 },
  { many: 23000, box: 34 },
];
const ALL = LAYERS.reduce((n, l) => n + l.many, 0),
  STEPS = 8, // a flake falls at a whole number of eighths of a metre a second, so a box repeats after eight of its heights
  EDDY = 3.4; // metres
/** x in 0..m, also from below zero. Worked out here in full precision: on the chip a place 8 km from the middle of the map is only known to a millimetre. */
export const wrap = (x, m) => ((x % m) + m) % m;
const turned = (m, [x, y, z]) => [0, 1, 2].map(i => m[i] * x + m[3 + i] * y + m[6 + i] * z);
/** What the game's camera makes of a light: AgX as in three.js, its values for the screen, then the last steps of the picture in src/main.js.
 * The turn into the wide colours AgX works in is left out: for the pale light of flakes it makes no difference one could see. */
export function developed(light, { keep = 1, gain = 1, contrast = 0, colour = 1 } = {}) {
  const inset = [0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859],
    outset = [1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405],
    clamp = v => Math.min(Math.max(v, 0), 1),
    curve = x => 15.5 * x ** 6 - 40.14 * x ** 5 + 31.96 * x ** 4 - 6.868 * x ** 3 + 0.4298 * x ** 2 + 0.1191 * x - 0.00232,
    steep = (x, k) => x + (x * x * (3 - 2 * x) - x) * k,
    luma = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2],
    towards = (c, k) => c.map(v => clamp(luma(c) + (v - luma(c)) * k));
  let c = turned(inset, light).map(v => curve(clamp((Math.log2(Math.max(v, 1e-10)) + 12.47393) / 16.5)));
  c = turned(outset, c).map(v => clamp(Math.max(v, 0) ** 2.2)).map(v => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  const cold = clamp((c[2] - c[0] - 0.02) / 0.28);
  c = towards(c, 1.03 + (keep - 1.03) * cold * cold * (3 - 2 * cold)).map(v => clamp(steep(v, 0.36) * gain));
  return towards(c.map(v => steep(v, contrast)), colour);
}
/** The rooms near the eye where no snow falls: { at: middle, axis: which way its u points from above, half: [u, up, v] }. His own cabin first, then the halls of the lifts. */
export function rooms(eye, own, halls, most = 2) {
  const list = own ? [own] : [];
  for (const h of halls) {
    if (list.length >= most) break;
    const u = (h.ua + h.ub) / 2,
      [x, z] = h.place(u, (h.rear + h.far) / 2);
    if (Math.hypot(x - eye.x, z - eye.z) > 70) continue;
    list.push({ at: [x, (h.floor + h.ceil) / 2, z], axis: h.side, half: [(h.ub - h.ua) / 2, (h.ceil - h.floor) / 2 + 0.3, (h.far - h.rear) / 2] });
  }
  return list;
}
export class Snowfall {
  scene = new THREE.Scene();
  time = 0;
  gap = 0; // seconds since the last picture
  gone = new THREE.Vector3(); // the way of the wind so far, and how far a flake of 1 m/s fell
  wind = new THREE.Vector3();
  constructor({ renderer, terrain, weather, cam, resort, shutter, balance, sky, depth }) {
    Object.assign(this, { renderer, terrain, weather, cam, resort, balance, sky });
    const V3 = () => new THREE.Vector3(),
      u = (this.u = {
        lens: uniform(new THREE.Matrix4()),
        turn: uniform(new THREE.Matrix4()),
        was: uniform(new THREE.Matrix4()),
        move: uniform(V3()), // of the eye, since the last picture
        gap: uniform(0),
        wind: uniform(V3()),
        time: uniform(0),
        size: uniform(new THREE.Vector2(1, 1)), // of the picture, in points
lit: uniform(V3()), // a flake as the finished picture shows it, by the sky
        lamp: uniform(V3()), // and close to a lamp
        much: uniform(0),
        eddy: uniform(V3()), // the eye among the eddies
        homes: LAYERS.map(() => uniform(V3())),
        falls: LAYERS.map(() => uniform(0)),
        rooms: [0, 1].map(() => ({ at: uniform(V3()), axis: uniform(new THREE.Vector2(1, 0)), half: uniform(V3()) })),
      }),
      eye = (this.eye = uniform(V3())),
      shape = varyingProperty('vec4', 'vFlakeShape'), // across it in points, half its streak, half its width
      look = varyingProperty('vec4', 'vFlakeLook'), // how much of it, how deep, its own number, how near
      colour = varyingProperty('vec3', 'vFlakeColour'),
      m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true });
    const flake = Fn(() => {
      const n = instanceIndex,
        r = k => hash(n.add(k * 50021)),
        seed = vec3(r(1), r(2), r(3)),
        speed = floor(r(4).mul(6)).add(5).div(STEPS).toVar(),
        ends = [LAYERS[0].many, LAYERS[0].many + LAYERS[1].many],
        pick = (a, b, c) => select(n.lessThan(ends[0]), a, select(n.lessThan(ends[1]), b, c)),
        box = pick(...LAYERS.map(l => float(l.box))).toVar(),
        rel = fract(seed.add(pick(...u.homes)).sub(vec3(0, speed.mul(pick(...u.falls)), 0))).sub(0.5).mul(box).toVar();
      // Eddies some metres wide carry neighbours together; each flake wavers in its own way on top.
      const w = rel.add(u.eddy).div(EDDY).toVar(),
        t = u.time,
        a = w.z.add(t.mul(0.7)).toVar(),
        b = w.x.sub(t.mul(0.55)).toVar(),
        c = w.x.add(w.z).add(t.mul(0.8)).toVar(),
        own = t.mul(r(5).mul(1.6).add(1.2)).add(r(6).mul(6.28)).toVar(),
        v = u.wind.add(vec3(cos(a).mul(0.34), speed.negate().add(cos(c).mul(0.14)), cos(b).mul(0.3))).add(vec3(cos(own), 0, sin(own)).mul(0.13)).toVar();
      rel.addAssign(vec3(sin(a).mul(0.48), sin(c).mul(0.18), sin(b).mul(-0.55)));
      rel.addAssign(vec3(sin(own), 0, cos(own).negate()).mul(0.07));
      const d = length(rel).toVar(),
        before = rel.sub(v.mul(u.gap)).add(u.move),
        A = u.lens.mul(vec4(u.turn.mul(vec4(rel, 0)).xyz, 1)).toVar(),
        B = u.lens.mul(vec4(u.was.mul(vec4(before, 0)).xyz, 1)).toVar(),
        half = u.size.mul(0.5),
        p = A.xy.div(A.w).mul(half).toVar(),
        way = p.sub(B.xy.div(max(B.w, 0.05)).mul(half)).mul(shutter).toVar(),
        long = length(way).toVar();
      way.assign(select(long.greaterThan(0.01), way.div(max(long, 1e-4)), vec2(1, 0)));
      long.assign(min(long, u.size.y.mul(0.22)));
      // Its size on the picture, and the soft rim a lens gives to what is too near for it.
      const scale = u.lens.element(1).element(1).mul(half.y).div(d),
        big = r(7).mul(r(8)).mul(0.004).add(0.0016).toVar(),
        seen = big.mul(scale).toVar(),
        blur = float(0.0016).mul(scale).toVar(),
        wide = seen.add(blur).toVar(),
        least = u.size.y.mul(0.00085),
        drawn = max(wide, least).toVar(),
        g = positionGeometry.xy;
      const clear = smoothstep(0.22, 0.55, d)
        .mul(smoothstep(box.mul(0.5), box.mul(0.34), d))
        .mul(smoothstep(0, 0.12, u.much.mul(1.12).sub(r(9)))) // they come and go one by one
        .mul(wide.div(drawn).pow(1.3))
        .mul(max(seen.div(wide).pow(1.5), 0.16))
        .mul(drawn.div(drawn.add(long.mul(0.5))).pow(0.72))
        .toVar();
      for (const { at, axis, half } of u.rooms) {
        const q = rel.sub(at),
          o = abs(vec3(q.x.mul(axis.x).add(q.z.mul(axis.y)), q.y, q.z.mul(axis.x).sub(q.x.mul(axis.y))));
        clear.mulAssign(select(o.x.lessThan(half.x).and(o.y.lessThan(half.y)).and(o.z.lessThan(half.z)), 0, 1));
      }
      const out = vec4(0, 0, -1, 1).toVar();
      shape.assign(vec4(g.x.mul(long.mul(0.5).add(drawn)), g.y.mul(drawn), long.mul(0.5), drawn));
      look.assign(vec4(clear, A.z.div(A.w), r(10), smoothstep(2.5, 7, wide)));
      If(A.w.greaterThan(0.15).and(B.w.greaterThan(0.05)).and(clear.greaterThan(0.01)), () => {
        const at = p.sub(way.mul(long.mul(0.5))).add(way.mul(shape.x)).add(vec2(way.y.negate(), way.x).mul(shape.y)).div(half).toVar();
        out.assign(vec4(at, 0.5, 1));
        // By the sky, and by the lamps of the street near them. The corners of the picture are a little darker.
        const lamp = terrain.lampAt(rel.add(eye).xz).mul(12).clamp(0, 1),
          corner = smoothstep(0.3, 0.8, length(at.mul(vec2(0.525, 0.475))));
        colour.assign(mix(u.lit, u.lamp, lamp).mul(mix(float(1), weather.rim, corner)));
      });
      return out;
    });
    m.vertexNode = flake();
    m.colorNode = colour;
    m.opacityNode = Fn(() => {
      const hidden = depth.sample(screenUV).r.greaterThan(look.y),
        q = vec2(max(abs(shape.x).sub(shape.z), 0).mul(shape.x.sign()), shape.y).div(shape.w).toVar(),
        // near ones are clumps of crystals, not discs
        turn = look.z.mul(40),
        k = vec2(q.x.mul(cos(turn)).sub(q.y.mul(sin(turn))), q.x.mul(sin(turn)).add(q.y.mul(cos(turn)))),
        rag = sin(k.x.mul(5).add(turn)).mul(sin(k.y.mul(4.3).sub(turn))).mul(0.34).mul(look.w),
        d = length(q).mul(rag.add(1.08));
      return select(hidden, 0, smoothstep(1, 0.25, d).mul(look.x));
    })();
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = ALL;
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.scene.add(this.mesh);
  }
  /** Time goes by. much: how hard it snows, up: metres from the eye down to the ground, gust 0..1. */
  pass(dt, much, up, gust = 0) {
    const t = Math.min(Math.max((up - 60) / 200, 0), 1);
    this.u.much.value = much * (1 - t * t * (3 - 2 * t)); // from high up they are too far away to see
    this.mesh.visible = this.u.much.value > 0.004;
    if (!this.mesh.visible) return void (this.last = null);
    this.time += dt;
    this.gap += dt;
    const w = 0.35 + 0.75 * gust;
    this.wind.set(0.88 * w, 0, -0.48 * w); // as src/spray.js blows it
    this.gone.addScaledVector(this.wind, dt);
    this.gone.y += dt;
  }
  /** They are laid over the finished picture, so their colour goes the whole way of the picture's own (film curve and all, `film` in src/main.js), but once for all of them. */
  #colours() {
    const { u, terrain, weather, balance, sky, renderer } = this,
      a = terrain.ambient.value.toArray(),
      grey = 0.3 * a[0] + 0.52 * a[1] + 0.18 * a[2],
      sun = terrain.sunColor.value.toArray(),
      white = balance.value.toArray(),
      own = 3 - 0.8 * sky.night, // lit from the sky and from all the snow below, and brighter than true: white on white nobody would see them
      light = a.map((v, i) => (0.4 * grey * [0.93, 1, 1.1][i] + 0.6 * v) * own + 0.3 * sun[i]),
      { x: gain, y: contrast, z: colour } = weather.tone.value,
      show = c => developed(c.map((v, i) => v * renderer.toneMappingExposure * white[i]), { keep: weather.colour.value, gain, contrast, colour });
    u.lit.value.set(...show(light));
    u.lamp.value.set(...show(light.map((v, i) => v + [0.055, 0.041, 0.028][i])));
  }
  /** The rooms round the eye where none falls. ride: the lift he is in. */
  inside(e, ride) {
    let own = null;
    if (ride?.room && ride.matrix) {
      const k = ride.room,
        m = ride.matrix.elements;
      own = { at: [m[12], m[13] + (k.floor + k.ceiling) / 2, m[14]], axis: [m[0], m[2]], half: [k.w, (k.ceiling - k.floor) / 2 + 0.1, k.l] };
    }
    return rooms(e, own, this.resort.halls ?? []);
  }
  /** Over the finished picture. ride: the lift he is in. */
  draw(ride) {
    if (!this.mesh.visible) return;
    const { u, cam, gone, renderer } = this,
      e = cam.position,
      last = (this.last ??= { at: e.clone(), turn: new THREE.Matrix4().extractRotation(cam.matrixWorldInverse) });
    u.lens.value.copy(cam.projectionMatrix);
    u.turn.value.extractRotation(cam.matrixWorldInverse);
    u.was.value.copy(last.turn);
    u.move.value.copy(e).sub(last.at);
    if (u.move.value.length() > 4) u.move.value.set(0, 0, 0); // he stands somewhere else now
    last.at.copy(e);
    last.turn.copy(u.turn.value);
    u.gap.value = this.gap;
    this.gap = 0;
    u.wind.value.copy(this.wind);
    u.time.value = this.time;
    this.#colours();
    this.eye.value.copy(e);
    renderer.getDrawingBufferSize(u.size.value);
    const round = 2 * Math.PI * EDDY;
    u.eddy.value.set(wrap(e.x, round), 0, wrap(e.z, round));
    LAYERS.forEach(({ box }, i) => {
      u.homes[i].value.set(wrap(gone.x - e.x, box) / box, wrap(-e.y, box) / box, wrap(gone.z - e.z, box) / box);
      u.falls[i].value = wrap(gone.y, box * STEPS) / box;
    });
    const list = this.inside(e, ride);
    u.rooms.forEach((r, i) => {
      const q = list[i];
      if (!q) return r.half.value.set(0, 0, 0);
      r.at.value.set(...q.at).sub(e);
      r.axis.value.set(...q.axis);
      r.half.value.set(...q.half);
    });
    const { toneMapping, outputColorSpace, autoClear } = renderer;
    Object.assign(renderer, { toneMapping: THREE.NoToneMapping, outputColorSpace: THREE.ColorManagement.workingColorSpace, autoClear: false });
    renderer.render(this.scene, cam);
    Object.assign(renderer, { toneMapping, outputColorSpace, autoClear });
  }
}
