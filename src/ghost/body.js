// The ghost's body: his own way of riding (src/figure.js without cloth), worked out from the few numbers of a run, on the fine body of the other people
// (src/people/near.js), which has a board and skis with poles on bones of their own: nothing new to load. What he stood on says the run. See-through like breath in cold air, brighter where the look only grazes it. No shadow, no track, no snow.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, dot, int, ivec2, max, min, mix, mrt, normalize, pow, smoothstep, texture, uniform, varying, vec3, vec4 } from 'three/tsl';
import { Figure } from '../figure.js';
import { Cork } from '../motion/cork.js';
import { BONES, BOARD, BIND, SKI, POLE } from '../motion/skeleton.js';
import { Rider } from '../rider.js';
import { CRAFTS } from '../crafts/index.js';
import { under } from '../surface/surface.js';
const ROW = 35 * 3, // three lines for each bone of the people's body
  STICKS = BONES, PAIR = BONES + 2, // their poles and their skis, left and right; what he does not have hangs on bones that are nothing
  SOLE = 0.041, // their skis are modelled that far under the boot, his begin at it
  TICK = 1 / 120,
  { min: least, max: most, hypot, floor, abs, exp } = Math,
  ease = (r, dt) => 1 - exp(-r * dt),
  X = new THREE.Vector3(1, 0, 0);
export class Body {
  place = uniform(new THREE.Vector3());
  was = uniform(new THREE.Vector3());
  fade = uniform(0);
  #q = new THREE.Quaternion();
  #turn = new THREE.Quaternion();
  #m = new THREE.Matrix4();
  #p = new THREE.Vector3();
  #n = new THREE.Vector3();
  #f = new THREE.Vector3();
  #s = new THREE.Vector3();
  #now = {};
  raised = 0;
  /** snow: the ground with the drifts of the wind on it, as it is drawn (play.afoot); the runs are written over the survey under them. */
  constructor(t, near, ground, snow = ground) {
    this.snow = snow;
    const f = (this.figure = new Figure(true));
    f.dress.cloth = f.dress.snow = { update() {} };
    this.rider = new Rider(ground); // only carried along the run, never let ride
    this.rider.sink = 0;
    this.flight = { time: 9 };
    this.cork = new Cork();
    this.map = Object.assign(new THREE.DataTexture(new Float32Array(2 * ROW * 4), ROW, 2, THREE.RGBAFormat, THREE.FloatType), { needsUpdate: true, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const bones = attribute('bones', 'uvec4'),
      much = attribute('much', 'vec4'),
      rest = vec4(attribute('position', 'vec4').xyz.mul(near.head.reach), 1).toVar(),
      dir = attribute('normal', 'vec4').xyz,
      lines = row => [0, 1, 2].map(k => ['x', 'y', 'z', 'w'].reduce((sum, c) => { const l = texture(this.map).load(ivec2(int(bones[c]).mul(3).add(k), row)).mul(much[c]); return sum ? sum.add(l) : l; }, null).toVar()),
      at = l => vec3(l[0].dot(rest), l[1].dot(rest), l[2].dot(rest)),
      now = lines(0),
      n = normalize(varying(vec3(now[0].xyz.dot(dir), now[1].xyz.dot(dir), now[2].xyz.dot(dir)))),
      wp = varying(at(now).add(this.place)),
      before = varying(at(lines(1)).add(this.was)),
      m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.FrontSide });
    m.positionNode = wp;
    const V = normalize(cameraPosition.sub(wp)),
      rim = pow(max(dot(n, V), 0).oneMinus(), 2.2).toVar(),
      grey = vec3(0.3, 0.55, 0.15),
      day = varying(t.skyLight(vec3(0, 1, 0)).dot(grey).mul(1.1).add(t.sunColor.dot(grey).mul(t.sunDir.y.max(0.12).mul(0.6).add(0.15))));
    m.colorNode = t.haze(mix(vec3(0.2, 0.42, 0.74), vec3(1.3, 1.42, 1.55), smoothstep(0.2, 0.75, rim)).mul(day), wp);
    m.opacityNode = min(rim.mul(0.55).add(0.36), 0.9).mul(this.fade);
    m.mrtNode = mrt({ velocity: vec4(t.velocity(wp, before).xyz, smoothstep(0.02, 0.2, this.fade)) });
    this.mesh = Object.assign(new THREE.Mesh(near.geometry, m), { frustumCulled: false, visible: false, renderOrder: 2.3 });
    this.mesh.userData.noCast = true;
  }
  /** Nothing goes on from before: he stands somewhere else. */
  begin() {
    this.figure.reset();
    this.fresh = true;
    this.rider.air = this.rider.low = this.rider.grab = 0;
    this.cork.clear();
    this.rider.tilt.identity();
  }
  /** The body at that moment of the run. dt: seconds since the last picture. */
  pose(way, time, dt) {
    const { rider: r, figure } = this,
      o = this.#now, craft = CRAFTS[way.run?.craft] ?? CRAFTS.board;
    if (this.fresh || r.craft !== craft) r.mount(craft);
    // The body measures its push from whole steps of the ride, as the real one gives them.
    way.at(floor(time / TICK) * TICK, o);
    const step = least(most(dt, 1e-3), 0.05),
      ax = (o.vx - r.vel.x) / step, ay = (o.vy - r.vel.y) / step, az = (o.vz - r.vel.z) / step;
    r.pos.set(o.x, o.y, o.z);
    r.vel.set(o.vx, o.vy, o.vz);
    r.grounded = !o.flies;
    this.#n.set(-o.gx, 1, -o.gz).normalize();
    if (o.flies && !this.fresh) r.normal.lerp(this.#n, ease(3, dt)).normalize();
    else r.normal.copy(this.#n);
    r.air = o.flies ? r.air + dt : 0;
    r.edge = o.edge, r.roll = o.rolling, r.slip = o.slip, r.charge = o.charge, r.compress = o.compress, r.flip = o.flip, r.flipRate = o.flipping;
    r.drift = o.flies || o.brake < 0.1 ? o.slip : 0; // turned by hand, not by braking: the hips go with it
    r.skid = least(abs(o.slip), 1);
    r.spinRate = o.flies ? o.turning : 0;
    r.g += ((o.flies || this.fresh ? (o.flies ? 0.05 : 1) : least(hypot(ax, ay + 9.81, az) / 9.81, 4)) - r.g) * ease(9, dt);
    r.load = r.g;
    r.low += (o.tuck * (1 - 0.85 * abs(o.steer)) - r.low) * ease(2.2, dt);
    if (o.grab) r.grabKind = o.grab;
    r.grab += (+!!(o.grab && o.flies) - r.grab) * ease(9, dt);
    r.input.steer = o.steer, r.input.tuck = o.tuck, r.input.brake = o.brake, r.input.jump = o.charge > 0;
    r.landing = o.flies ? this.flight : null;
    this.flight.time = o.flies ? way.lands(time) : 9;
    way.at(time, o);
    r.heading = o.heading;
    if (craft.seems) under(r.ground, o.x, o.z, r.under), craft.seems(r, step, o.turning, o.back); // what the few numbers do not say, worked out
    // The same turn the game gives the real board.
    const a = o.heading + o.slip, f = this.#f.set(Math.sin(a), 0, -Math.cos(a));
    f.addScaledVector(r.normal, -f.dot(r.normal)).normalize();
    this.#q.setFromRotationMatrix(this.#m.makeBasis(this.#s.crossVectors(f, r.normal), r.normal, f.negate()));
    if (r.flip) this.#q.multiply(this.#turn.setFromAxisAngle(X, -r.flip));
    if (o.flies) this.cork.step(r, dt);
    else if (this.cork.on) this.cork.clear(), r.tilt.identity();
    this.#q.premultiply(r.tilt);
    // He rides over the mounds one sees, as the rider does (`carries` in src/wobble/game.js), or his skis run under them.
    const v = r.vel.length(), late = 1 / (3 + v / 0.7), over = d => this.snow.height(d.x, d.z) - r.ground.height(d.x, d.z);
    let goal = 0;
    if (!o.flies) for (const k of [-0.55, 0, 0.55]) goal += over(this.#s.set(o.x + o.vx * late + Math.sin(a) * k, 0, o.z + o.vz * late - Math.cos(a) * k)) / 3;
    this.raised = this.fresh ? goal : this.raised + (goal - this.raised) * ease(o.flies ? 1.5 : 1 / late, dt);
    figure.update(r, this.#p.set(o.x, o.y + this.raised, o.z), this.#q, dt, time);
    this.#write();
    return o;
  }
  /** The world stands: so does he, and nothing of him is smeared. */
  still() {
    const d = this.map.image.data;
    if (this.was.value.equals(this.place.value)) return;
    d.copyWithin(4 * ROW, 0, 4 * ROW);
    this.was.value.copy(this.place.value);
    this.map.needsUpdate = true;
  }
  #write() {
    const { figure } = this,
      d = this.map.image.data,
      root = figure.root,
      m = this.#m,
      e = m.elements;
    if (!this.fresh) d.copyWithin(4 * ROW, 0, 4 * ROW), this.was.value.copy(this.place.value);
    const put = (i, b, up = 0) => {
      const k = 12 * i;
      this.#n.set(0, up, 0).applyQuaternion(b.quaternion).add(b.position).applyQuaternion(root.quaternion);
      m.compose(this.#n, this.#turn.multiplyQuaternions(root.quaternion, b.quaternion), b.scale);
      for (let r = 0; r < 3; r++) (d[k + 4 * r] = e[r]), (d[k + 4 * r + 1] = e[4 + r]), (d[k + 4 * r + 2] = e[8 + r]), (d[k + 4 * r + 3] = e[12 + r]);
    }, skis = figure.skiing, none = i => d.fill(0, 12 * i, 12 * i + 12);
    for (let i = 0; i < BONES; i++) skis && (i === BOARD || i >= BIND) ? none(i) : put(i, figure.bones[i]);
    for (let i = 0; i < 2; i++)
      if (skis) put(STICKS + i, figure.bones[POLE + i]), put(PAIR + i, figure.bones[SKI + 3 * i], SOLE);
      else none(STICKS + i), none(PAIR + i);
    this.place.value.copy(root.position);
    if (this.fresh) d.copyWithin(4 * ROW, 0, 4 * ROW), this.was.value.copy(this.place.value);
    this.fresh = false;
    this.map.needsUpdate = true;
  }
}
