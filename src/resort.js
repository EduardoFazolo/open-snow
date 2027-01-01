import { houses } from './lay.js';
import { free } from './load.js';
import { mountain } from './mountain.js';
import { stairWells } from './resort/stairs.js';
import { Traffic } from './snow/everyday.js';
import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  attribute,
  positionWorld,
  positionGeometry,
  normalGeometry,
  cameraPosition,
  normalize,
  vec2,
  vec3,
  vec4,
  float,
  max,
  length,
  mix,
  smoothstep,
  instancedDynamicBufferAttribute,
  sin,
  context,
  cos,
  dot,
  reflect,
  cross,
  texture,
  atan,
  varying,
  mrt,
  mx_noise_float,
  min,
  step,
  abs,
} from 'three/tsl';
import { driftNormal, trail } from './resort/roof.js';
import { built, ownStation, railsPast, replaced, wheels } from './resort/own.js';
import { panorama } from './resort/panorama.js';
import { streetFurniture } from './resort/street.js';
import { avenue } from './resort/avenue.js';
import { banks } from './resort/banks.js';
import { things } from './resort/things.js';
import { FIR, Solids, read as readThings } from './resort/thingfile.js';
import { rig } from './resort/rope.js';
import { thin } from './thin.js';
import { Forest } from './resort/forest.js';
import { Props } from './resort/props.js';
import { greatRoofs, roofRails } from './resort/greatroof.js';
import { AHEAD, EYE, OwnChair, RAISE } from './resort/seat.js';
import { CarrierShadows } from './resort/swing.js';
import { KINDS, NAME, OwnCabin, lettered, shellGeo } from './resort/cabin.js';
import {
  bars,
  blackCabin,
  words,
  loadingAreas,
  hardware,
  streetLights,
  chair,
  chairWidth,
} from './resort/lifts.js';
import { lettering } from './resort/lettering.js';
import { built as made, stuff, wayOf } from './resort/stuff.js';
import { facade } from './resort/facade.js';
import { block, join, details, buildingIndex } from './resort/details.js';
import { within } from './resort/halls.js';
import { hallwork, wallBoxes, floors } from './resort/hallwork.js';
import { entrances, openStation, stations } from './resort/gates.js';
import { gatework } from './resort/gatework.js';
import { signs } from './resort/signs.js';

const basic = (t, color, pos) => {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false });
  m.colorNode = color;
  if (pos) m.positionNode = pos;
  m.userData.cast = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
  m.userData.cast.colorNode = vec4(t.castDepth(positionWorld), 0, 0, 1);
  if (pos) m.userData.cast.positionNode = pos;
  m.mrtNode = mrt({ velocity: t.velocity(positionWorld) });
  return m;
};

/** Where the parts of something in the resort stand: [{ x, y, z, span }], or undefined if nobody can say (it moves, or the graphics chip sets its corners). */
export function whereabouts(o) {
  const kept = o.userData;
  if (kept.spots || kept.anywhere) return kept.spots;
  const { geometry: g, material: m } = o,
    corners = g?.attributes.position;
  if (o.isInstancedMesh || !o.isMesh || o.isSkinnedMesh || !o.matrixAutoUpdate || g.indirect || m.positionNode || m.vertexNode || !(corners?.array.length < 3e5) || !corners.array.length)
    return void (kept.anywhere = true);
  if (!g.boundingSphere) g.computeBoundingSphere();
  o.updateMatrixWorld();
  const { center, radius } = g.boundingSphere.clone().applyMatrix4(o.matrixWorld);
  return (kept.spots = [{ x: center.x, y: center.y, z: center.z, span: radius + 2 }]);
}

/** Seconds the cabins of a cable car stand in the stations. A guess. */
const WAIT = 60;
/** On a lift with chairs and cabins every so many is a cabin. */
const MIX = 5;
/** Numbers of the surveyed shells whose middle lies within a metre of these places. */
function shellsAt(v, places) {
  const found = new Map();
  for (let a = 0; a < v.length; a += 10)
    if (places.some(([x, z]) => Math.abs(v[a] - x) < 40 && Math.abs(v[a + 2] - z) < 40)) {
      const m = found.get(v[a + 9]) ?? [0, 0, 0];
      found.set(v[a + 9], m);
      m[0] += v[a];
      m[1] += v[a + 2];
      m[2]++;
    }
  return [...found].filter(([, m]) => places.some(([x, z]) => Math.hypot(m[0] / m[2] - x, m[1] / m[2] - z) < 1)).map(([s]) => s);
}

/** An open station, measured in a film: chairs brake over 13 m to 0.75 m/s, 9 m past the wheel, and turn at 13 m. */
const OPEN = [0.75, 1.3];
/** Where a chair is at which second. Detachable grips let go of the rope: the chair brakes to walking pace in the station and speeds up again on the way out,
    so in there the chairs follow each other a few metres apart. when[i]: seconds at i metres. */
export function timetable(len, speed, detaches, creep, [walk, brake] = [1, 2.4]) {
  const slow = detaches ? Math.min(walk, speed) : speed, // brake is twice the braking, in m/s2
    n = Math.max(2, Math.ceil(len)),
    when = new Float32Array(n + 1),
    [a, b] = Array.isArray(creep) ? creep : [creep, creep], // metres of creeping at the bottom and at the top
    pace = x => Math.min(speed, Math.sqrt(slow * slow + brake * Math.max(Math.min(x - a, len - x - b), 0)));
  for (let i = 1; i <= n; i++) when[i] = when[i - 1] + len / n / pace(((i - 0.5) * len) / n);
  return { when, T: when[n], pace };
}
/** The way of the chairs: along the rope, on through the hall on a level rail, and round its back to the middle, where the other side takes over.
    Without it chairs vanish at the wheel. on: metres of rail past the wheel, at the bottom and at the top. */
export function round(path, end, k, on, fine) {
  const extra = (e, top) => {
    const s = e.s.clone().multiplyScalar(k * e.gauge),
      out = new THREE.Vector3(e.s.z, 0, -e.s.x).multiplyScalar(top ? 1 : -1), // away from the line
      c = e.center.clone().addScaledVector(out, on[top]);
    const n = fine?.[top] ? 14 : 7, // in a hall one stands right beside them
      arc = Array.from({ length: n + 1 }, (_, i) => {
        const a = (i / n) * (Math.PI / 2);
        return c
          .clone()
          .addScaledVector(s, Math.cos(a))
          .addScaledVector(out, e.gauge * Math.sin(a));
      });
    return on[top] > 0.5 ? arc : arc.slice(1);
  };
  const before = extra(end[0], 0).reverse(),
    after = extra(end[1], 1),
    p = [...before, ...path.p, ...after],
    d = [0];
  for (let i = 1; i < p.length; i++) d.push(d[i - 1] + p[i].distanceTo(p[i - 1]));
  return {
    p,
    d,
    len: d.at(-1),
    lead: d[before.length],
    tail: d.at(-1) - d[p.length - after.length - 1],
    soft: !!fine?.some(Boolean),
  };
}
/** Seconds the rope has run by a second of the day. It takes about four seconds to come to rest, and as long to start. */
function ran(stops = [], t) {
  let lost = 0;
  for (const [from, to] of stops) {
    if (t < from - 2) break;
    const u = Math.min(t - from + 2, 4),
      v = Math.min(Math.max(t - to + 2, 0), 4);
    lost += Math.min(t, to + 2) - (from - 2) - (u - (u * u) / 8) - (v * v) / 8;
  }
  return t - lost;
}
/** The rectangle all ropes of a line lie in: x z x z. */
const around = paths => {
  const p = paths.flatMap(q => q.p), X = p.map(v => v.x), Z = p.map(v => v.z);
  return [Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z)];
};
const STRETCHES = 32;
/** Metres along the line at a second. */
export function placeAt(line, t, len) {
  const { when } = line,
    near = line.near ?? 0; // cars are asked for one after the other: the next is close to the last
  let a = 0,
    b = when.length - 1;
  if (when[near] <= t && t < when[Math.min(near + 8, b)]) (a = near), (b = Math.min(near + 8, b));
  while (b - a > 1) {
    const m = (a + b) >> 1;
    when[m] <= t ? (a = m) : (b = m);
  }
  line.near = a;
  return ((a + (t - when[a]) / Math.max(when[b] - when[a], 1e-6)) * len) / (when.length - 1);
}

/** Metres up the line of a cable car's climbing cabin: up, wait, down on the same ropes, wait. */
export function shuttled(line, at, len) {
  const { T, wait } = line;
  return at < T ? placeAt(line, at, len) : at < T + wait ? len : at < 2 * T + wait ? len - placeAt(line, at - T - wait, len) : 0;
}

/** How a lift runs: its way through the stations, its speed, how many hang on it, and when they are where. */
export function lineOf(l, lineRig, halls = [], housed = new Set()) {
  // Real speed and spacing where the map knows the ride time and how many people an hour the lift carries.
  const { paths, big } = lineRig,
    cabin = ['gondola', 'cable_car', 'mixed_lift'].includes(l.kind),
    seats = parseInt(l.seats) || (cabin ? 8 : 4),
    speed = l.minutes ? Math.min(Math.max(paths[0].len / l.minutes / 60, 2), 7) : cabin ? 5.5 : 4.2,
    gap = l.kind === 'cable_car' ? 1e9 : l.flow ? Math.min(Math.max((seats * speed * 3600) / l.flow, 10), 400) : cabin ? 70 : 26;
  const ends_ = lineRig.ends,
    own = ends_.some(e => ownStation(e.p)),
    hall = [0, 1].map(i => halls.find(h => h.lift === l && h.end === i)),
    shuttle = l.kind === 'cable_car',
    on = [0, 1].map(i =>
      hall[i]
        ? hall[i].on
        : ownStation(ends_[i].p)
          ? railsPast(ends_[i].p)
          : housed.has(ends_[i].p[0] + ' ' + ends_[i].p[2])
            ? 0
            : 5,
    ),
    rails = lineRig.up.map(i => (ends_[0].modern ? round(paths[i], ends_, i ? -1 : 1, on, hall.map(Boolean)) : paths[i])),
    len = rails[0].len,
    creep = hall.some(Boolean)
      ? [0, 1].map(i => (hall[i] && ends_[0].modern ? (i ? rails[0].tail : rails[0].lead) + 3 : own ? 9.7 : on[i] + 9))
      : own
        ? 9.7
        : Math.max(...on) + 9;
  const line = {
    name: l.name,
    lift: l,
    seats,
    paths: rails,
    lead: ends_[0].modern ? (hall[0] ? rails[0].lead : rails[0].d[on[0] > 0.5 ? 8 : 7]) : 0, // metres of rail before the rope begins
    tail: ends_[0].modern ? rails[0].tail : 0,
    hall,
    shuttle,
    speed,
    list: big ? 'big' : cabin ? 'cabin' : 'chair' + [2, 4, 6, 8].find(n => n >= Math.min(seats, 8)),
    n: 1,
    ...(shuttle
      ? timetable(len, speed, true, 1, [0.3, 1])
      : timetable(len, speed, ends_[0].modern, creep, own ? OPEN : undefined)),
  };
  line.n = Math.max(1, Math.floor((line.T * speed) / gap));
  // One rope, two kinds: every fifth is a cabin, chairs with red cushions between them (counted in film r9 at 1016 to 1040 s).
  if (l.kind === 'mixed_lift') {
    line.mix = [mountain.lifts[l.name]?.cabin ? 'named' : 'black', 'red'];
    line.n = MIX * Math.max(1, Math.round(line.n / MIX));
  }
  if (shuttle) {
    // Two cabins, one on each side: while one climbs the other comes down, then both wait for people.
    line.n = 1;
    line.wait = WAIT;
  }
  line.every = shuttle ? 2 * (line.T + WAIT) : line.T / line.n;
  line.creep = shuttle ? [1, [0.3, 1]] : [creep, own ? OPEN : undefined];
  line.home = { speed, T: line.T, when: line.when, pace: line.pace, every: line.every };
  line.phase = [0, 0];
  return line;
}

export class Resort {
  group = new THREE.Group();
  time = 0;
  constructor(terrain, ground, raw) {
    this.ground = ground;
    this.data = raw.resort;
    terrain.snowDay.resort = this;
    terrain.snowDay.lifts = this.data.lifts;
    terrain.snowDay.traffic = new Traffic(this.data);
    this.trees = raw.trees;
    this.cells = raw.cells;
    this.boxes = raw.boxes;
    this.t = terrain;
    this.batches = [];
    this.nightly = []; // only drawn while the lamps burn
    this.seldom = []; // only drawn near by: their programs are made behind the loading screen (src/warm.js)
    this.halls = raw.halls?.halls ?? [];
    if (this.halls.length) this.boxes = wallBoxes(this.boxes, this.halls);
    if (raw.queue !== false) openStation(this.boxes);
    this.maps = stuff();
    // shells of the survey that are built by hand go under the ground: every other list counts on their number
    const gone = new Set((this.data.gone ?? []).map(Math.fround));
    for (const s of shellsAt(raw.bv, replaced)) gone.add(s);
    if (gone.size) for (let a = 0; a < raw.bv.length; a += 10) if (gone.has(raw.bv[a + 9])) raw.bv[a + 1] -= 900;
    const near = raw.queue !== false && stations(this.data.lifts, raw.bv);
    this.#buildings(raw.bv, raw.bi);
    this.#lifts();
    this.#boxGrid();
    this.props = new Props(this, basic);
    built.build?.(this, basic);
    greatRoofs(this, basic);
    roofRails(this, basic);
    if (raw.queue !== false) this.gates = entrances(this, near, { placeAt, shuttled }); // where one waits at the lifts, for src/people/queue.js too
    hallwork(this, basic);
    signs(this, basic);
    if (this.gates) gatework(this, basic);
    for (const h of this.halls) h.around = h.high = null; // only for building; the outlines of all neighbours hang on them
    if (this.halls.length) ground.floors = floors(this.halls); // last: everything that is set down by rule stands on the snow
    this.at = new THREE.Vector2(1e9, 0);
    this.things = raw.things ? readThings(raw.things) : []; // what stands along the streets
    this.firs = this.things.filter(o => o.kind === FIR);
    this.solids = new Solids(this.things, (x, z) => ground.height(x, z));
    this.t.looseAt = (x, z) => ground.snow?.at(x, z)?.loose; // how deep the loose snow lies: for the feet of the trees
    this.forest = new Forest(this);
    things(this, basic, this.things);
    // They fetch their lists first. The rehearsal behind the loading screen waits for them (src/main.js), or it would not know them.
    const heaps = streetFurniture(this, basic).catch(e => console.warn('Street details unavailable', e));
    this.laid = Promise.all([
      heaps,
      banks(this, basic, heaps).catch(e => console.warn('Banks of the plough unavailable', e)),
      avenue(this, basic).catch(e => console.warn('Things along the avenue unavailable', e)),
      streetLights(this, basic).catch(e => console.warn('Street lamps unavailable', e)),
    ]);
  }
  #buildings(v, i) {
    const cores = stairWells(v, i);
    const walls = details(this, v, basic, cores);
    let info;
    [v, i, info] = cores.finish(walls);
    const g = new THREE.BufferGeometry(),
      b = new THREE.InterleavedBuffer(v, 10),
      at = (n, o) => new THREE.InterleavedBufferAttribute(b, n, o);
    // Four numbers a corner in 16 bits each, a millimetre fine: half the memory of plain ones.
    const span = new Float64Array(4).fill(1);
    for (let j = 0; j < info.length; j++) if (info[j] > span[j & 3] || -info[j] > span[j & 3]) span[j & 3] = Math.abs(info[j]);
    const wall = new Int16Array(info.length); // 3.6 million of them: a plain loop takes 7 ms, `Int16Array.from` half a second
    for (let j = 0; j < info.length; j++) wall[j] = Math.round((info[j] / span[j & 3]) * 32767);
    g.setAttribute('wall', new THREE.BufferAttribute(wall, 4, true));
    g.setAttribute('position', at(3, 0));
    g.setAttribute('normal', at(3, 3));
    g.setAttribute('uv', at(2, 6));
    g.setAttribute('kind', at(2, 8));
    buildingIndex(this, g, v, i);
    const t = this.t,
      probe = (this.probe = panorama(this.ground, mountain.village?.middle ?? houses(this.ground, this.boxes))),
      color = Fn(() => {
        const uv = attribute('uv', 'vec2'),
          k = attribute('kind', 'vec2'),
          px = max(length(uv.dFdx()), length(uv.dFdy())),
          n0 = normalize(varying(normalGeometry)),
          eye = normalize(positionWorld.sub(cameraPosition)),
          wall = attribute('wall', 'vec4').mul(vec4(...span)),
          ray = vec2(eye.x.mul(n0.z).sub(eye.z.mul(n0.x)), eye.y).div(max(0.26, abs(dot(eye, n0)))),
          surface = facade({
            full: this.maps.full,
            hue: this.maps.hue,
            ss: this.maps.ss,
            facing: n0.xz,
            dx: uv.dFdx(),
            dy: uv.dFdy(),
            uv,
            kind: k.x,
            seed: k.y,
            px,
            ray,
            bay: wall.x,
            shop: wall.y,
            height: wall.z,
            layoutCode: wall.w,
          }).toVar(),
          c = surface.element(0),
          relief = surface.element(1),
          roof = step(0.5, k.x).mul(step(k.x, 1.5)),
          wallNormal = normalize(n0.add(vec3(n0.z.mul(relief.x), relief.y, n0.x.negate().mul(relief.x)))),
          n = wallNormal.toVar(),
          trodden = float(0).toVar(),
          paneId = uv.x.div(wall.x.max(1)).mul(2).floor().mul(17.31).add(uv.y.div(2.75).floor().mul(79.47)).add(k.y.mul(213)),
          tilt = vec3(wallNormal.z.mul(sin(paneId)), cos(paneId.mul(7.1)), wallNormal.x.negate().mul(sin(paneId))).mul(0.012).toVar(),
          span4 = wall.toVar(),
          at = vec2(uv).toVar();
        // Drifts only on roofs, a mirrored world only in panes: everywhere else nobody works them out.
        If(roof.greaterThan(0), () => {
          const mark = trail({ uv: at, span: span4.x }).toVar(),
            dent = vec3(mark.x.mul(span4.y).add(mark.y.mul(span4.z)), 0, mark.x.mul(span4.z).sub(mark.y.mul(span4.y)));
          trodden.assign(mark.z);
          n.assign(mix(n, driftNormal(t, positionWorld, n0.sub(dent)), step(0.4, n0.y)));
        });
        const packed = max(0, c.a.negate()),
          trade = step(33, packed), // the room of a shop, whose colours shine
          room = packed.mod(32),
          glow = room.fract().mul(2.42);
        const temp = mix(vec3(1, 0.347, 0.082), vec3(0.84, 0.85, 0.87), room.floor().mod(16).sub(1).max(0).div(14));
        const glass = c.a.max(0).add(step(16.5, room)).min(1).toVar(),
          reflection = vec3(0).toVar();
        If(glass.greaterThan(0), () => {
          const V = normalize(positionWorld.sub(cameraPosition)), r = reflect(V, normalize(n0.add(tilt))).toVar();
          const sky = t.skyAt(normalize(vec3(r.x, max(0.015, r.y), r.z)));
          const sample = texture(
            probe,
            vec2(
              atan(r.x, r.z.negate())
                .div(2 * Math.PI)
                .add(0.5),
              r.y.div(max(length(r.xz), 0.01)).add(0.42),
            ),
          ).level(0);
          const slope = sample.rgb.mul(2).sub(1);
          const diffuse = t.ambient
            .mul(0.88)
            .add(t.sunColor.mul(max(0, dot(slope, t.sunDir))).mul(0.55))
            .mul(sample.a);
          const groundLight = t.ambient.add(t.sunColor.mul(t.sunDir.y.max(0)).mul(0.46));
          const mountains = mix(groundLight.mul(vec3(0.83, 0.89, 0.98)), diffuse, smoothstep(-0.15, 0.08, r.y));
          const environment = mix(sky, mountains, smoothstep(0.02, 0.18, sample.a));
          const fresnel = float(1)
            .sub(abs(dot(V, wallNormal)))
            .pow(4)
            .mul(0.47)
            .add(0.115);
          reflection.assign(environment
            .mul(glass)
            .mul(fresnel)
            .mul(sin(paneId.mul(13.7)).mul(0.27).add(0.84))
            .mul(vec3(0.89, 0.95, 1.0)));
        });
        return t.matter(
          c.rgb.mul(trodden.oneMinus()),
          normalize(mix(n, n0.add(tilt), glass.mul(roof.oneMinus()))), // no pane hangs quite straight: so the sun flashes in one and not in the next
          positionWorld,
          reflection.add(temp.mul(glow).mul(mix(vec3(1), c.rgb.mul(8.5), trade)).mul(t.lamps.mul(trade.mul(3.4).add(1)).add(step(0.6, glow).mul(0.012)))),
          vec3(relief.z, relief.w, surface.element(2).x),
        );
      })();
    const m = basic(t, color);
    m.side = THREE.DoubleSide;
    // The paint of a wall is dear, and walls stand one behind the other: so first only how far away they are, then only what is really seen is painted.
    // Both must come to exactly the same depth, on every chip: `invariant`.
    const bare = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide, colorWrite: false });
    m.contextNode = bare.contextNode = context({ invariant: true });
    const first = new THREE.Mesh(g, bare);
    Object.assign(first, { frustumCulled: false, renderOrder: -0.4 }); // before the trees too
    first.userData.noCast = true;
    first.onAfterRender = renderer => this.unseen.rest(renderer);
    this.group.add(first);
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    // Once the chip has its own copy of the corners, ours (45 MB) is let go. The rehearsed start (warm.js) comes by here too without having sent anything,
    // and a shadow picture sends only a part: so the chip is asked.
    o.onAfterRender = renderer => {
      this.unseen.rest(renderer);
      const { backend } = renderer;
      if (![b, g.attributes.wall].every(a => backend.get(a).buffer)) return;
      free(b.array.buffer, g.attributes.wall.array.buffer);
      b.array = new Float32Array(0);
      g.attributes.wall.array = new Int16Array(0); // the kind of number must stay: a later drawing step reads it from here
      o.onAfterRender = first.onAfterRender;
    };
    this.group.add(o);
  }
  #lifts() {
    const rope = [],
      ropeD = [],
      ropeK = [],
      idx = [],
      masts = [],
      ends = [],
      cars = { chair2: [], chair4: [], chair6: [], chair8: [], cabin: [], big: [], black: [], named: [], red: [] };
    this.lines = [];
    for (const { lift, end, wheel: at } of wheels) {
      const l = this.data.lifts.find(l => l.name === lift);
      if (l?.heads) [l.pts[end], l.heads[end]] = [[at[0], l.pts[end][1], at[2]], at];
    }
    for (const l of this.data.lifts) {
      const lineRig = rig(l, this.ground);
      l.ride = lineRig.ride;
      if (!lineRig.paths) continue;
      const { paths, turns, heavy, big } = lineRig;
      l.gauge = lineRig.gauge;
      masts.push(...lineRig.masts);
      ends.push(...lineRig.ends);
      // Face each strip towards the camera even on nearly end-on spans.
      // The big gondola runs on two thick ropes a side and is pulled by a third below them.
      const side = (pts, across, down) =>
        pts.map((q, i) => {
          const a = pts[Math.max(i - 1, 0)],
            b = pts[Math.min(i + 1, pts.length - 1)],
            n = Math.hypot(b.x - a.x, b.z - a.z) || 1;
          return new THREE.Vector3(q.x - ((b.z - a.z) / n) * across, q.y - down, q.z + ((b.x - a.x) / n) * across);
        });
      const strands = big
        ? [
            ...paths.flatMap(({ p }) => [side(p, -0.45, 0), side(p, 0.45, 0), side(p, 0, 0.55)]),
            ...turns.map(p => side(p, 0, 0.55)),
          ]
        : [paths[0].p, ...turns, paths[1].p];
      (this.strands ??= []).push(...strands); // for whoever flies through them (src/wing/ropes.js)
      for (const points of strands) {
        for (let i = 0; i < points.length; i++) {
          const p = points[i],
            b = rope.length / 3;
          const dir = points[Math.min(i + 1, points.length - 1)]
            .clone()
            .sub(points[Math.max(i - 1, 0)])
            .normalize();
          ropeK.push(big ? 0.4 : 1, big ? 0.4 : 1);
          rope.push(p.x, p.y, p.z, p.x, p.y, p.z);
          ropeD.push(dir.x, dir.y, dir.z, -dir.x, -dir.y, -dir.z);
          if (i) idx.push(b - 2, b, b - 1, b - 1, b, b + 1);
        }
      }
      if (!heavy) continue;
      const line = lineOf(l, lineRig, this.halls, this.housed);
      for (let i = 0; i < line.n * 2 + 14; i++) for (const k of line.mix ?? [line.list]) cars[k].push(0); // a film may space them closer
      this.lines.push(line);
    }
    const t = this.t,
      g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(rope, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(ropeD, 3));
    g.setAttribute('bundle', new THREE.Float32BufferAttribute(ropeK, 1)); // ropes side by side share the darkness, or they add up to a band
    g.setIndex(idx);
    const steel = (c, stain) => made(t, this.maps, { rgb: stain(c), kind: c });
    // A rope thinner than a pixel breaks into dots. It is drawn one pixel wide instead and let through as much light as its true width leaves:
    // the same amount of dark, but in one piece.
    const away = length(positionGeometry.sub(cameraPosition)),
      looks = max(
        away.mul(0.00036).mul(
          // End-on spans need extra coverage at the reduced scene resolution.
          smoothstep(0.5, 0.87, abs(dot(normalGeometry, normalize(positionGeometry.sub(cameraPosition)))))
            .mul(0.52)
            .add(1),
        ),
        0.026,
      ),
      drawn = max(looks, away.mul(length(t.pixR)).mul(0.56));
    const rm = basic(
      t,
      t.shade(
        mix(vec3(0.1), vec3(0.05, 0.054, 0.06), smoothstep(40, 160, length(positionWorld.sub(cameraPosition)))),
        vec3(0, 1, 0),
        positionWorld,
        vec3(0),
      ),
      positionGeometry.add(normalize(cross(normalGeometry, positionGeometry.sub(cameraPosition))).mul(drawn)),
    );
    // However far, a cable takes a steady share of the light of the pixels it crosses: thin, dark and never broken. Only very far away it fades.
    rm.opacityNode = varying(
      mix(
        looks.div(drawn).min(1),
        mix(0.52, 0.14, smoothstep(220, 1300, away)).mul(attribute('bundle', 'float')),
        smoothstep(60, 160, away),
      ),
    );
    rm.transparent = true;
    rm.depthWrite = false;
    rm.side = THREE.DoubleSide;
    const r = new THREE.Mesh(g, rm);
    r.frustumCulled = false;
    r.userData.noCast = true;
    this.group.add(thin(r, t));
    // Rain has drawn dark streaks down the zinc. They fade out with distance, before they could shimmer.
    const weathered = c => {
      const w = positionWorld,
        near = smoothstep(140, 30, length(w.sub(cameraPosition))),
        blot = mx_noise_float(w.mul(vec3(1.3, 0.35, 1.3))),
        streak = mx_noise_float(w.mul(vec3(9, 0.55, 9)));
      return c
        .mul(blot.mul(0.34).add(streak.mul(0.42).mul(near)).add(0.96))
        .mul(mix(vec3(1), vec3(1.04, 0.985, 0.92), blot.max(0).mul(1.4).min(1)));
    };
    const pole = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.4, 0.49, 1, 14).translate(0, 0.5, 0),
        basic(t, steel(vec3(0.27, 0.29, 0.29), weathered)),
        masts.length,
      ),
      arm = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 0.42, 0.5),
        basic(t, steel(vec3(0.062, 0.066, 0.067), weathered)),
        masts.length,
      ),
      o = new THREE.Object3D(),
      up = new THREE.Vector3(0, 1, 0),
      foot = new THREE.Vector3(),
      axis = new THREE.Vector3();
    masts.forEach((m, i) => {
      if (m.saddles) return void [pole, arm].forEach(q => q.setMatrixAt(i, o.matrix.makeScale(0, 0, 0))); // stands on its own steel
      // From 1.5 m under the snow, along its true lean, to the crossarm just below the wheels.
      const k = m.modern ? 1 : m.heavy ? 0.86 : 0.55,
        under = m.modern ? 0.95 : m.heavy ? 0.7 : 0.35;
      foot.set(...m.p);
      axis.copy(m.center).sub(foot);
      const long = axis.length();
      axis.normalize();
      o.quaternion.setFromUnitVectors(up, axis);
      o.position.copy(foot).addScaledVector(axis, -1.5);
      o.scale.set(k, long + 1.5 - under + 0.2, k);
      o.updateMatrix();
      pole.setMatrixAt(i, o.matrix);
      o.position.copy(m.center).addScaledVector(up, -under);
      o.rotation.set(0, Math.atan2(-m.s.z, m.s.x), 0);
      o.scale.set(m.gauge * 2 - 0.14, k, k);
      o.updateMatrix();
      arm.setMatrixAt(i, o.matrix);
    });
    pole.frustumCulled = arm.frustumCulled = false;
    this.group.add(pole, arm);
    this.masts = masts;
    hardware(this, basic, ends);
    loadingAreas(this, basic, ends);
    // Carriers: one yaw and position each, moved along the rope every frame.
    this.cars = {};
    // Seen from far: the same few bars in quiet tones. Black against white made them look cut out of paper.
    const frame = [0.045, 0.049, 0.052],
      shell = [0.022, 0.026, 0.03];
    const cushions = [0.17, 0.014, 0.012];
    const distantChair = (n, seat = shell) => {
      const w = chairWidth(n);
      return bars([
        [0.12, 1.75, 0.12, 0, -0.88, 0.2, frame],
        [w * 0.8, 0.14, 0.12, 0, -2.4, 0.1, [0.07, 0.074, 0.075]],
        [w * 0.35, 0.12, 0.1, 0, -2.2, 0.1, frame],
        ...[-1, 1].map(k => [0.09, 0.95, 0.09, (k * w) / 2, -3.2, 0.1, frame]),
        [w, 0.06, 0.06, 0, -2.88, -0.28, frame],
        [w, 0.5, 0.12, 0, -3.36, 0.08, seat],
        [w - 0.2, 0.26, 0.04, 0, -3.26, 0.17, [0.2, 0.205, 0.2]],
        [w, 0.16, 0.56, 0, -3.66, -0.18, seat],
      ]);
    };
    const distantBig = bars([
      [0.3, 3.5, 0.3, 0, -1.7, 0, frame],
      [3.6, 2.48, 3.6, 0, -5, 0, [0.03, 0.038, 0.046]],
    ]);
    const distantCabin = bars([
      [0.14, 1.62, 0.14, 0, -0.81, 0, frame],
      [2, 2.06, 2.25, 0, -2.61, 0, [0.09, 0.1, 0.116]],
    ]);
    const distantBlack = bars([
      [0.12, 1.4, 0.12, 0, -0.7, 0.2, frame],
      [1.9, 1.95, 2.2, 0, -2.6, 0, [0.02, 0.022, 0.026]],
      [1.2, 0.09, 1.4, 0, -1.5, 0, [0.6, 0.62, 0.65]],
    ]);
    const wide = (2 * words.half) / (words.hi - words.lo),
      mark = (this.mark = cars.black.length + cars.named.length + cars.big.length ? texture(built.mark ? lettering([], wide, '#000', '#fff', built.mark) : lettering([mountain.name.toUpperCase()], wide, '#000', '#fff')) : null),
      name = cars.named.length ? texture(lettering([Object.values(mountain.lifts).find(l => l.cabin).cabin], wide, '#000', '#fff')) : null;
    for (const [k, geo, close] of [
      ['red', chair(6, cushions), true],
      ['red', distantChair(6, cushions), false],
      ...['black', 'named'].flatMap(k => [
        [k, blackCabin(), true],
        [k, distantBlack, false],
      ]),
      ...[2, 4, 6, 8].flatMap(n => [
        ['chair' + n, chair(n), true],
        ['chair' + n, distantChair(n), false],
      ]),
      ['cabin', shellGeo('cabin'), true],
      ['cabin', distantCabin, false],
      ['big', shellGeo('big'), true],
      ['big', distantBig, false],
    ]) {
      if (!cars[k].length) continue;
      // where it hangs now, and where it hung one picture ago
      const a = new THREE.InstancedInterleavedBuffer(new Float32Array(cars[k].length * 8), 8).setUsage(THREE.DynamicDrawUsage),
        p = instancedDynamicBufferAttribute(a, 'vec4', 8, 0),
        before = instancedDynamicBufferAttribute(a, 'vec4', 8, 4),
        old = before.xyz,
        shut = varying(before.w), // how deep it is in a hall, away from the sky
        c = cos(p.w),
        s = sin(p.w),
        rot = v => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))),
        n = normalize(varying(rot(normalGeometry)));
      // Far away every bar is kept a pixel thick and let through the light its true thickness would: nothing blinks, nothing glares.
      const px = length(p.xyz.sub(cameraPosition)).mul(length(t.pixR));
      let body = positionGeometry,
        cover = null;
      if (!close) {
        const half = attribute('half', 'vec3'),
          drawn = max(half, px.mul(0.52)),
          share = half.div(drawn);
        body = attribute('mid', 'vec3').add(positionGeometry.sub(attribute('mid', 'vec3')).mul(drawn.div(half)));
        // a bar is long one way and thin two ways: the thicker of the two decides
        cover = share.x
          .add(share.y)
          .add(share.z)
          .sub(max(share.x, max(share.y, share.z)))
          .sub(min(share.x, min(share.y, share.z)));
      }
      const dark = k === 'black' || k === 'named',
        [lo, hi] = dark ? words.panes : k === 'big' ? [-5.6, -4] : [-3.02, -1.92],
        here = varying(positionGeometry),
        glass = step(lo, here.y).mul(step(here.y, hi));
      let coat = attribute('finish', 'vec3');
      if (dark && close) {
        // words on the two long sides, white on black
        const side = varying(normalGeometry).x,
          ink = lettered(mark, words, here, side);
        coat = mix(coat, vec3(0.55), k === 'named' ? mix(ink, lettered(name, words, here, side), step(0, side)) : ink);
      } else if (k === 'big' && close) coat = mix(coat, vec3(0.55), lettered(mark, NAME, here, varying(normalGeometry).x));
      const cs = varying(vec2(c, s)),
        color = made(t, this.maps, {
          rgb: coat,
          kind: attribute('finish', 'vec3'),
          cast: 0,
          n,
          at: here,
          side: normalize(varying(normalGeometry)),
          turn: v => vec3(v.x.mul(cs.x).add(v.z.mul(cs.y)), v.y, v.z.mul(cs.x).sub(v.x.mul(cs.y))),
          own: k !== 'cabin' && k !== 'big' && !dark ? null : [glass, wayOf(0.13)],
        });
      const mesh = new THREE.InstancedMesh(
        geo,
        basic(t, this.halls.length ? color.mul(shut.mul(-0.62).add(1)) : color, rot(body).add(p.xyz)),
        cars[k].length,
      );
      mesh.frustumCulled = false;
      if (cover) {
        mesh.material.opacityNode = varying(max(cover, smoothstep(650, 300, length(p.xyz.sub(cameraPosition))).mul(0.6))); // thin bars stay to be seen: a seat without its arm seems to float
        mesh.material.transparent = true;
        mesh.material.depthWrite = false;
      }
      mesh.material.mrtNode = mrt({ velocity: t.velocity(positionWorld, varying(rot(body).add(old))) });
      mesh.userData.noCast = true; // swing.js lays their shadows
      this.group.add(cover ? thin(mesh, t) : mesh);
      this.cars[k + (close ? 'Near' : 'Far')] = { mesh, a };
    }
  }
  along(path, s, out) {
    let a = 0,
      b = path.d.length - 1;
    s = Math.min(Math.max(s, 0), path.len);
    const near = path.near ?? 0;
    if (path.d[near] <= s && s < path.d[near + 1]) a = near;
    else {
      while (b - a > 1) {
        const m = (a + b) >> 1;
        path.d[m] <= s ? (a = m) : (b = m);
      }
      path.near = a;
    }
    b = a + 1;
    const t = (s - path.d[a]) / Math.max(path.d[b] - path.d[a], 1e-6);
    out.lerpVectors(path.p[a], path.p[b], t);
    path.way ??= path.p.slice(1).map((p, i) => new THREE.Vector3().subVectors(p, path.p[i]).normalize());
    path.yaw ??= path.p.slice(1).map((p, i) => Math.atan2(-(p.x - path.p[i].x), -(p.z - path.p[i].z)));
    (this.way ??= new THREE.Vector3()).copy(path.way[a]);
    if (!path.soft) return path.yaw[a];
    // round the back of a hall one stands beside it: it turns evenly, not from piece to piece
    const turn = (i, j) => ((((path.yaw[j] - path.yaw[i] + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI,
      k = t < 0.5 ? a - 1 : a + 1;
    return path.yaw[a] + (k < 0 || k >= path.yaw.length ? -turn(a, 2 * a - k) : turn(a, k)) * Math.abs(t - 0.5);
  }
  cellAt(x, z) {
    const g = this.ground,
      w = Math.ceil(g.w / 100),
      i = Math.floor((x - g.west) / 200),
      j = Math.floor((z - g.north) / 200);
    return i < 0 || j < 0 || i >= w || j >= Math.ceil(g.h / 100) ? null : [this.cells[j * w + i], this.cells[j * w + i + 1]];
  }
  grow(p) {
    // Riding on, the lists are filled one after the other, a few a picture: all at once was a jolt every 12 m. It begins after 9 m
    // now instead of 12 and what is left after 3 m comes at once, so nothing comes in later than it did. Somewhere else at once: all of them now.
    const way = Math.hypot(p.x - this.at.x, p.z - this.at.y);
    if (way > 40) {
      this.at.set(p.x, p.z);
      this.waits = 0;
      for (const update of this.batches) update(p);
      return;
    }
    if (!this.waits && way >= 9) {
      this.at.set(p.x, p.z);
      this.waits = this.batches.length;
    }
    for (const t = performance.now(); this.waits > 0 && (way > 3 || performance.now() - t < 1); ) this.batches[--this.waits]?.(p);
  }
  #boxGrid() {
    this.bg = new Map();
    const b = this.boxes;
    for (let i = 0; i < b.length; i += 6) {
      const r = Math.hypot(b[i + 3], b[i + 4]) + 16;
      for (let x = Math.floor((b[i] - r) / 40); x <= (b[i] + r) / 40; x++)
        for (let z = Math.floor((b[i + 1] - r) / 40); z <= (b[i + 1] + r) / 40; z++) {
          const k = x * 4096 + z;
          this.bg.has(k) ? this.bg.get(k).push(i) : this.bg.set(k, [i]);
        }
    }
  }
  /** Push the rider out of trunks and walls. Returns the speed taken off, 0 if nothing was touched. */
  collide(r) {
    const p = r.pos,
      v = r.vel,
      T = this.trees;
    let hit = 0;
    this.pressed = null; // what he leans against right now
    const bounce = (nx, nz, depth, material = 'wall', tree = -1) => {
      p.x += nx * depth;
      p.z += nz * depth;
      const into = -(v.x * nx + v.z * nz);
      this.pressed = { x: nx, z: nz };
      if (into > 0) {
        v.x += nx * into * 1.15;
        v.z += nz * into * 1.15;
        if (into > hit) {
          hit = into;
          this.touched = { x: nx, z: nz, material, tree }; // what the last blow was, for the camera, the sound and the body
        }
      }
    };
    for (let j = -1; j <= 1; j += 2)
      for (let i = -1; i <= 1; i += 2) {
        const c = this.cellAt(p.x + i, p.z + j);
        if (
          !c ||
          (i > -1 && c[0] === this.cellAt(p.x - 1, p.z + j)?.[0]) ||
          (j > -1 && c[0] === this.cellAt(p.x + i, p.z - 1)?.[0])
        )
          continue;
        for (let k = c[0]; k < c[1]; k++) {
          const o = k * 4,
            dx = p.x - T[o],
            dz = p.z - T[o + 2],
            R = 0.25 + T[o + 3] * 0.011,
            d2 = dx * dx + dz * dz;
          if (d2 < R * R && p.y < T[o + 1] + T[o + 3] * 0.8) {
            const d = Math.sqrt(d2) || 1e-3;
            bounce(dx / d, dz / d, R - d, 'wood', k);
          }
        }
      }
    for (const i of this.bg.get(Math.floor(p.x / 40) * 4096 + Math.floor(p.z / 40)) ?? []) {
      const b = this.boxes,
        c = Math.cos(b[i + 2]),
        s = Math.sin(b[i + 2]),
        dx = p.x - b[i],
        dz = p.z - b[i + 1],
        u = dx * c + dz * s,
        w = dz * c - dx * s,
        eu = b[i + 3] + 0.35 - Math.abs(u),
        ew = b[i + 4] + 0.35 - Math.abs(w);
      if (eu > 0 && ew > 0 && p.y < b[i + 5] - 0.5)
        eu < ew ? bounce(c * Math.sign(u), s * Math.sign(u), eu) : bounce(-s * Math.sign(w), c * Math.sign(w), ew);
    }
    // another rider: both give way, so it is a shove and not a wall
    this.people?.meet(p, v, (nx, nz, depth) => {
      const before = hit;
      hit = 0;
      bounce(nx, nz, depth, 'body');
      hit = Math.max(before, hit * 0.4);
    });
    this.people?.night.meet(p, (nx, nz, depth) => bounce(nx, nz, depth, 'wall')); // a groomer at work
    this.people?.cars?.meet(p, (nx, nz, depth) => bounce(nx, nz, depth, 'wall'));
    this.solids?.meet(p, (nx, nz, depth) => bounce(nx, nz, depth, 'wall'));
    // a net catches him: it gives, so it hurts less than half as much as a wall, and it drags at him
    this.props?.fences.hold(p, v, 1 / 120, (nx, nz, depth, soft) => {
      const before = hit;
      hit = 0;
      bounce(nx, nz, depth, soft ? 'net' : 'wall');
      if (soft && hit) v.multiplyScalar(0.97);
      hit = Math.max(before, soft ? hit * 0.45 : hit);
    });
    return hit;
  }
  /** Redraw the sun's view of trees, roofs and pylons when the camera has moved far enough. The picture always lies on the
      same grid of the ground, so a redraw gives the very same shadows and nobody can see it happen. */
  castShadows(renderer, sun, cam, force, moved, busy) {
    // Three pictures seen from the sun: near, middle, wide. One a frame at most: a redraw of all three was the longest hitch while riding.
    // `moved`: the sun has gone on a little, all three are due, each in its turn. `force`: all of them now. `busy`: the chip has other work in this picture, only what cannot wait.
    const t = this.t,
      due = (this.due ??= [false, false, false]),
      off = [this.sat0, this.sat, this.sat2].map(p => (p ? p.distanceTo(cam) : Infinity)),
      drawn = (this.sunPicture ??= { k: 0, matrix: { value: new THREE.Matrix4() }, at: { value: new THREE.Vector3() } }),
      // Its edges are made straight and it is handed out: the two large ones a picture later than they are drawn, or that one picture has twice the work.
      ready = () => {
        const [matrix, at] = [[t.nearMat, t.nearAt], [t.castMat, t.castAt], [t.farMat, t.farAt]][drawn.k];
        matrix.value.copy(drawn.matrix.value);
        at.value.copy(drawn.at.value);
        t.topped(renderer, drawn.k);
        drawn.waits = false;
      },
      draw = k => {
        due[k] = false;
        this[['sat0', 'sat', 'sat2'][k]] = cam.clone();
        drawn.k = k;
        this.#sunView(renderer, sun, cam, [23, 190, 960][k], t.castInto[k], drawn.matrix, drawn.at);
        if (force || !k || off[0] > 40) ready();
        else drawn.waits = true;
      };
    if (moved) due.fill(true);
    if (t.walls?.fresh) due[0] = due[1] = true; // a rock wall that has only now arrived
    if (drawn.waits) {
      ready();
      if (!force && off[0] <= 40) return;
    }
    if (force || off[0] > 40) return [1, 0, 2].forEach(k => (force || k < 2 || off[2] > 90) && draw(k)); // somewhere else at once
    // The finest first when it runs out of room; else the middle one goes before it, and the wide one waits for both.
    if (off[0] > 4.9) draw(0);
    else if (busy && off[1] < 25 && off[2] < 95) return;
    else if (due[1] || off[1] > 22) draw(1);
    else if (due[0] || off[0] > 4.3) draw(0);
    else if (due[2] || off[2] > 90) draw(2);
  }
  #sunView(renderer, sun, cam, half, target, matrix, origin) {
    const c = (this.sc ??= new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 5000)),
      size = (half * 2) / target.width,
      at = new THREE.Vector3();
    Object.assign(c, { left: -half, right: half, top: half, bottom: -half });
    c.updateProjectionMatrix();
    c.position.copy(sun);
    c.lookAt(0, 0, 0);
    c.updateMatrixWorld();
    const x = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0),
      y = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1),
      z = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 2);
    at.addScaledVector(x, Math.round(cam.dot(x) / size) * size)
      .addScaledVector(y, Math.round(cam.dot(y) / size) * size)
      .addScaledVector(z, cam.dot(z));
    c.position.copy(at).addScaledVector(z, 2500);
    c.updateMatrixWorld();
    origin.value.copy(at);
    matrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1)
      .multiply(c.projectionMatrix)
      .multiply(c.matrixWorldInverse);
    this.t.castFrom.value.copy(at);
    const near = half < 50,
      trees = (near && this.forest.nearCaster) || this.forest.caster; // the trees' real shape, if they have one for this
    this.forest.shade(renderer, at, near ? Math.min(Math.max(30 / Math.max(sun.y, 0.05), 60), 285) : half * 1.5, near); // a tree far up the sun's way still throws its shadow here
    const s = (this.ss ??= Object.assign(new THREE.Scene(), { background: new THREE.Color(-1e5, 0, 0) })),
      parent = this.group.parent,
      kids = this.group.children,
      was = kids.map(o => o.material),
      seen = kids.map(o => o.visible);
    // Lists with nothing in them, or nothing that stands in this picture, cost the processor as much as full ones (as skipUnseen in src/main.js).
    const box = (this.box ??= new THREE.Frustum()).setFromProjectionMatrix((this.boxed ??= new THREE.Matrix4()).multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), renderer.coordinateSystem, c.reversedDepth),
      ball = (this.ball ??= new THREE.Sphere()),
      idle = o => {
        const spots = o.visible && whereabouts(o);
        if (!o.visible || o.userData.held || (!o.isInstancedMesh && !spots) || (o.userData.shaded = (o.userData.shaded ?? 0) + 1) < 4) return false; // the chip has to have seen it once
        return o.count === 0 || (!!spots && !spots.some(t => box.intersectsSphere((ball.center.set(t.x, t.y, t.z), (ball.radius = t.span), ball))));
      };
    kids.forEach(o => {
      if (o.userData.noCast || (!near && o.userData.nearCast) || idle(o)) o.visible = false;
      else o.material = o.material.userData.cast;
    });
    trees.visible = true;
    for (const c of this.casters ?? []) c.cast(renderer, at, half, sun); // stones and rock walls
    s.add(this.group);
    this.unseen.whole(); // what he does not see still throws its shadow
    renderer.setRenderTarget(target);
    renderer.render(s, c);
    renderer.setRenderTarget(null);
    parent.add(this.group);
    kids.forEach((o, i) => {
      o.material = was[i];
      o.visible = seen[i];
    });
    trees.visible = false;
  }
  /** Right before a picture is drawn. */
  frame() {
    this.props.frame();
    // Two pictures in a row without a step in between: nothing moves.
    if (this.time === this.drawn) {
      if (this.gone && this.eye) this.#carriers(this.eye, 0);
      this.own?.rest();
      this.people?.rest();
    }
    this.drawn = this.time;
  }
  /** cam: where the eye is. eye: the camera itself, when it already looks where it will in this picture: then cars far behind it are left out. */
  update(dt, cam, eye) {
    this.time += dt;
    this.#look(eye);
    this.grow(cam);
    this.props.update(cam);
    for (const o of this.nightly) o.visible = this.t.lamps.value > 0.02;
    this.eye = (this.eye ?? new THREE.Vector3()).copy(cam);
    const since = this.time - (this.drawn ?? this.time);
    this.people?.before(dt, cam, this.time); // who gets on the chairs of this picture
    this.#carriers(cam, since < 0.3 ? since : 0);
    this.people?.update(dt, since); // after the chairs: some sit on them
  }
  /** Lifts as they ran on a certain day: { name: { speed, every, up, down, stops: [[from, to]], bar, leave } }, or null for everyday.
      speed m/s; every: seconds from chair to chair; up, down: metres along the rope from the bottom at which a chair hung at second 0; stops: when the
      rope stood still; bar: second at which the rider begins to lift the bar; leave: second at which he gets off. show(seconds) moves them. */
  clock(day) {
    this.day = day;
    for (const l of this.lines) {
      const d = day?.[l.name],
        len = l.paths[0].len;
      Object.assign(l, l.home, { day: d, phase: [0, 0], lag: 0 });
      if (!d) continue;
      Object.assign(l, timetable(len, d.speed, true, ...l.creep), { speed: d.speed, every: d.every });
      // both sides pass a spot in the middle of the line at the second the film says
      const spot = 700,
        when = x => l.when[Math.round((x / len) * (l.when.length - 1))];
      l.phase = [when(spot + l.lead) - (spot - d.up) / d.speed, when(len - spot - l.lead) - (d.down - spot) / d.speed];
    }
  }
  show(seconds) {
    this.film = seconds;
  }
  /** The bar in the rider's hands, or null: { left, right, axis, up, land, rise }. */
  get bar() {
    return this.own?.shown ? (this.own.grips ?? null) : null;
  }
  /** The cabin somebody gets into on this lift, or null if it has chairs: { line, stand, floor, spot, ... }. */
  room(lift) {
    const line = this.lines.find(l => l.lift === lift),
      kind = line && !line.day && KINDS[line.list];
    if (!kind) return null;
    // In a hall he gets in and out beside the wheel, if people can stand there. Else where the cabin comes out of the station and before it goes into the next one.
    const path0 = line.paths[0];
    line.open ??= [0, 1].map(top => {
      if (line.hall[top]?.exit) return top ? path0.len - line.tail - 1 : line.lead + 1;
      const path = line.paths[0],
        q = new THREE.Vector3();
      let edge = line.lead + 1;
      for (let s = edge; s < Math.min(path.len / 3, line.lead + 90); s++) {
        this.along(path, top ? path.len - s : s, q);
        if (!this.clear(q.x, q.z, kind.l + 0.6)) edge = s + 1;
      }
      return top ? path.len - edge : edge;
    });
    // from here to there he sees the mountain and not the inside of a hall
    const free = [0, 1].map(i => (line.hall[i]?.exit ? line.hall[i].far - line.hall[i].wheel : 0));
    return {
      ...kind,
      line,
      from: line.open[0],
      to: line.open[1],
      out: line.open[0] + free[0],
      into: line.open[1] - free[1],
      hall: line.hall[1]?.exit ? line.hall[1] : null,
    };
  }
  /** Is this spot r metres clear of every house? */
  clear(x, z, r) {
    if (this.halls.some(h => within(h.house.walls, x, z))) return false; // of those only the walls are boxes
    const B = this.boxes;
    for (let i = 0; i < B.length; i += 6) {
      const dx = x - B[i],
        dz = z - B[i + 1],
        c = Math.cos(B[i + 2]),
        k = Math.sin(B[i + 2]);
      if (Math.abs(dx * c + dz * k) < Math.abs(B[i + 3]) + r && Math.abs(dz * c - dx * k) < Math.abs(B[i + 4]) + r) return false;
    }
    return true;
  }
  /** Just off the top of a lift: a free spot on the snow near its end, and the way back down the line, { x, z, back }. */
  exit(lift) {
    const t = lift.pts.at(-1),
      b = lift.pts[0],
      back = Math.atan2(b[0] - t[0], -(b[2] - t[2])),
      { ground } = this,
      n = new THREE.Vector3(),
      // the first 30 m of the way down from there lead past every house, pylon and snow gun
      free = (x, z) => {
        for (let i = 0; i < 10; i++) {
          ground.normal(x, z, n);
          const l = Math.hypot(n.x, n.z) || 1;
          if (!this.clear((x += (n.x / l) * 3), (z += (n.z / l) * 3), 2.5)) return false;
          if (this.masts.some(m => Math.hypot(m.p[0] - x, m.p[2] - z) < (m.saddles ? 8 : 3))) return false;
          if (this.props.guns.some(o => Math.hypot(o.x - x, o.z - z) < 4)) return false;
        }
        return true;
      };
    let near = null;
    for (let r = 12; r < 90; r += 3)
      for (let k = 0; k < 24; k++) {
        const w = back + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.2618,
          x = t[0] + Math.sin(w) * r,
          z = t[2] - Math.cos(w) * r;
        if (
          Math.abs(ground.height(x, z) - ground.height(t[0], t[2])) < 6 &&
          this.clear(x, z, 3) &&
          this.clear(x - Math.sin(back) * 7, z + Math.cos(back) * 7, 1.5)
        ) {
          near ??= { x, z, back };
          if (free(x, z)) return { x, z, back };
        }
      }
    return near ?? { x: t[0], z: t[2], back };
  }
  /** Somebody rides a lift: seat = { at, first, eye }. Finds the climbing strand he hangs on and the metre along it. */
  #mine() {
    const at = this.seat?.at;
    if (!at) return null;
    const inside = this.seat.room;
    if (inside) return this.#clocked({ line: inside.line, s: this.seat.s, room: inside });
    let best = { d: 1.6 ** 2 };
    for (const line of this.lines) {
      const { p, d: along } = line.paths[0];
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1],
          dx = p[i].x - a.x,
          dz = p[i].z - a.z,
          u = Math.min(Math.max(((at.x - a.x) * dx + (at.z - a.z) * dz) / Math.max(dx * dx + dz * dz, 1e-6), 0), 1),
          d = (a.x + dx * u - at.x) ** 2 + (a.z + dz * u - at.z) ** 2,
          y = a.y + (p[i].y - a.y) * u;
        if (d < best.d && y > at.y && y < at.y + 8) best = { d, line, s: along[i - 1] + (along[i] - along[i - 1]) * u };
      }
    }
    return !best.line?.list.startsWith('chair') ? (best.line ? best : null) : this.#clocked(best);
  }
  /** Which second of the lift's own clock belongs to this spot; the others are moved so that one of them hangs exactly there. */
  #clocked(best) {
    const { line, s } = best,
      m = line.when.length - 1,
      x = Math.min(Math.max((s / line.paths[0].len) * m, 0), m - 1e-3),
      i = Math.floor(x);
    best.at = line.when[i] + (line.when[i + 1] - line.when[i]) * (x - i);
    if (!line.day) {
      // the everyday chairs are shifted along so that one of them hangs exactly there
      const want = best.at - this.time;
      line.phase = [want, want];
    } else if (this.film <= (line.day.leave ?? 1e9)) {
      // On a film's day the climbing side follows the rider's own chair; the second or two that this is off the day's clock is given back slowly afterwards.
      const off = best.at - ran(line.day.stops, this.film) - line.phase[0];
      line.lag = ((((off + line.every / 2) % line.every) + line.every) % line.every) - line.every / 2;
    }
    return best;
  }
  /** 0 under the open sky, 1 deep in a hall. */
  #roofed(l, k, s, len) {
    const [a, b] = l.hall,
      up = k ? len - s : s,
      in_ = (h, on, d) => (h ? Math.min(Math.max((on + h.front - h.wheel - d) / 7 + 0.35, 0), 1) : 0);
    return Math.max(in_(a, l.lead, up), in_(b, l.tail, len - up));
  }
  /** Draw the chair round the rider. */
  #hold(own) {
    const { line, s } = own,
      day = line.day,
      q = (this.q2 ??= new THREE.Vector3());
    if (this.own?.line !== line) {
      this.own?.hide();
      this.owns ??= new Map();
      if (own.room) this.own = Object.assign(this.cabinOf(line.list), { line });
      else {
        if (!this.owns.has(line)) this.owns.set(line, Object.assign(new OwnChair(this, basic, chairWidth(line.seats)), { line }));
        this.own = this.owns.get(line);
      }
    }
    const yaw = this.along(line.paths[0], s, q);
    if (own.room) return this.own.set(q, yaw);
    let raised, land, left; // land: with the bar up he lifts the board for the ramp; left: seconds until he stands
    if (day?.bar != null) {
      raised = (this.film - day.bar) / RAISE;
      land = this.film - day.bar - RAISE;
      left = (day.leave ?? 1e9) - this.film;
      // the film knows where the eyes were: the chair is built round them
      const e = this.seat.eye;
      if (this.seat.first && e) q.set(e.x + Math.sin(yaw) * AHEAD, e.y + EYE, e.z + Math.cos(yaw) * AHEAD);
    } else {
      // comes down once everybody sits, goes up before the station
      const sat = (s - line.lead) / 4.6;
      left = (line.paths[0].len - line.lead - s) / 4.6;
      raised = Math.max(1 - (sat - 3) / RAISE, 1 - (left - 3) / RAISE);
      land = 1.5 - left;
    }
    this.own.set(
      q,
      yaw,
      Math.min(Math.max(raised, 0), 1),
      Math.min(Math.max(land, 0), 1),
      Math.min(Math.max((1.2 - left) / 0.8, 0), 1),
    );
  }
  /** Made once, when he first gets into one, and kept. */
  cabinOf(kind) {
    return ((this.rooms ??= {})[kind] ??= new OwnCabin(this, basic, kind, this.mark));
  }
  pair = {};
  /** Which way the eye looks over the ground, or 0 0: looking steeply down it also sees what lies behind it. */
  look = new THREE.Vector3();
  #look(eye) {
    if (eye) eye.getWorldDirection(this.look);
    if (!eye || Math.abs(this.look.y) > 0.6) this.look.set(0, 0, 0);
  }
  /** The rectangles in which the cars of a strand are at each part of their way: whole stretches of a long lift lie too far off to be drawn, and there no car is worked out. x z x z each. */
  #stretches(l, k, longer) {
    const kept = (l.stretches ??= []);
    if (kept[k]?.when === l.when) return kept[k].box; // a film may run its lift at another speed
    const box = new Float32Array(4 * STRETCHES),
      path = l.paths[k],
      { len } = l.paths[0],
      p = new THREE.Vector3(),
      at = t => (this.along(path, k ? (len - placeAt(l, t, len)) * longer : placeAt(l, t, len), p), p);
    for (let i = 0; i < STRETCHES; i++) {
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (let j = 0; j <= 16; j++) at((Math.min(i + j / 16, STRETCHES - 1e-6) / STRETCHES) * l.T), (x0 = Math.min(x0, p.x)), (x1 = Math.max(x1, p.x)), (z0 = Math.min(z0, p.z)), (z1 = Math.max(z1, p.z));
      box.set([x0 - 20, z0 - 20, x1 + 20, z1 + 20], 4 * i); // 20 m to spare for the bends between
    }
    kept[k] = { when: l.when, box };
    return box;
  }
  #carriers(cam, since) {
    this.gone = since > 0;
    const q = (this.q ??= new THREE.Vector3());
    for (const key in this.cars) this.cars[key].mesh.count = 0;
    this.swing ??= new CarrierShadows(this);
    this.swing.begin();
    const own = this.#mine(),
      off = own?.line.day?.leave != null && this.film > own.line.day.leave;
    if (own && !off && (own.room || own.line.list.startsWith('chair'))) this.#hold(own);
    else this.own?.hide();
    for (let i = 0; i < this.lines.length; i++) {
      const l = this.lines[i],
        [x0, z0, x1, z1] = (l.box ??= around(l.paths));
      // Of a line that ends further off nothing is drawn: then its cars need not be worked out one by one.
      if (Math.max(x0 - cam.x, 0, cam.x - x1) ** 2 + Math.max(z0 - cam.z, 0, cam.z - z1) ** 2 > 3200 ** 2) continue;
      const len = l.paths[0].len,
        seats = chairWidth(l.seats),
        longer = l.paths[0].soft ? l.paths[1].len / len : 1,
        clock = l.day ? ran(l.day.stops, this.film ?? 0) : this.time,
        still = l.day && this.film != null && ran(l.day.stops, this.film) === ran(l.day.stops, this.film - 0.05),
        big = l.list === 'big';
      for (let k = 0; k < 2; k++) {
        const lag = k || !l.day || !l.lag ? 0 : l.lag * Math.min(Math.max(1 - (this.film - (l.day.leave ?? 1e9)) / 240, 0), 1),
          first = (((clock + l.phase[l.shuttle ? 0 : k] + lag) % l.every) + l.every) % l.every;
        const pieces = l.shuttle ? null : this.#stretches(l, k, longer);
        for (let at = first; at < (l.shuttle ? l.every : l.T); at += l.every) {
          if (pieces) {
            const o = 4 * Math.floor((at / l.T) * STRETCHES);
            const off2 = Math.max(pieces[o] - cam.x, 0, cam.x - pieces[o + 2]) ** 2 + Math.max(pieces[o + 1] - cam.z, 0, cam.z - pieces[o + 3]) ** 2,
              { x, z } = this.look;
            // Behind him nobody sees them. Nearer than 1 km they still throw their shadow ahead and people get on and off.
            if (off2 > 3200 ** 2 || (off2 > 1000 ** 2 && x * ((x > 0 ? pieces[o + 2] : pieces[o]) - cam.x) + z * ((z > 0 ? pieces[o + 3] : pieces[o + 1]) - cam.z) < 0)) continue;
          }
          const s = l.shuttle ? shuttled(l, at, len) : placeAt(l, at, len),
            mine = own?.line === l && !k && !off && Math.abs(at - own.at) < l.every / 2 && this.own?.shown;
          let y = this.along(l.paths[k], k ? (len - s) * longer : s, q);
          // the rider's own chair stands in for the one that would hang there
          if (mine) q.setFromMatrixPosition(this.own.matrix);
          const d = q.distanceToSquared(cam);
          if (d > 3200 ** 2) continue;
          // every car keeps its number all the way round, and with it what it is
          const number = Math.round((clock + l.phase[k] + lag - at) / l.every),
            list = l.mix ? l.mix[number % MIX ? 1 : 0] : l.list,
            { near, far } = (this.pair[list] ??= { near: this.cars[list + 'Near'], far: this.cars[list + 'Far'] }),
            room = near.a.array.length / 8,
            cabin = list === 'cabin' || (l.mix && list !== 'red'),
            kind = big ? 2 : cabin ? 1 : 0,
            wide = big ? 3.64 : cabin ? 2.1 : seats;
          this.swing.add(q, y, wide, big ? 3.64 : cabin ? 2.1 : 0.6, kind, cam, (i * 2 + k) * 100000 + number);
          if (!kind && !k && !l.day) this.people?.riders.sit(l, number, s, q, y, d, mine, this.way, still ? 0 : l.pace(s));
          if (mine) continue;
          // Just got off: the chair moves on through the place where his head still is. From inside it is only bars across the picture.
          if (!kind) {
            const X = cam.x - q.x,
              Z = cam.z - q.z,
              ahead = X * Math.sin(y) + Z * Math.cos(y),
              side = X * Math.cos(y) - Z * Math.sin(y);
            if (Math.abs(ahead) < 1.1 && Math.abs(side) < wide + 0.2 && Math.abs(q.y - EYE - cam.y) < 1.3) continue;
          }
          // just got off: the empty chair creeps on over his shoulders and must not cut through the picture
          if (off && !k && own.line === l && Math.hypot(q.x - cam.x, q.z - cam.z) < 3.4) continue;
          const bucket = d < (big ? 420 : 110) ** 2 ? near : far;
          if (bucket.mesh.count >= room) continue;
          const a = bucket.a.array,
            o = bucket.mesh.count++ * 8,
            back =
              still || (l.shuttle && at % (l.T + WAIT) > l.T)
                ? 0
                : (k ? 1 : -1) * (l.shuttle && at > l.T ? -1 : 1) * l.pace(s) * since; // metres along the strand to where it was
          a[o] = q.x;
          a[o + 1] = q.y;
          a[o + 2] = q.z;
          a[o + 3] = y + k * Math.PI;
          a[o + 4] = q.x + this.way.x * back;
          a[o + 5] = q.y + this.way.y * back;
          a[o + 6] = q.z + this.way.z * back;
          a[o + 7] = d < 300 ** 2 ? this.#roofed(l, k, s, len) : 0;
        }
      }
    }
    this.swing.end();
    for (const key in this.cars) {
      // Only what is in the list is sent, and nothing of an empty one.
      const { mesh, a } = this.cars[key];
      if (!mesh.count) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, mesh.count * 8);
      a.needsUpdate = true;
    }
  }
}
