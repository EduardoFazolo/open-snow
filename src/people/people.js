// The other people on the mountain, joined to this game: where there is room on a run (flow.js) and in the village (street.js, town.js), how they look (crowd.js), and that the rider can meet them.
import * as THREE from 'three/webgpu';
import { Flow } from './flow.js';
import { Crowd } from './crowd.js';
import { Groomers } from './groomers.js';
import { Riders } from './riders.js';
import { Queues } from './queue.js';
import { Street } from './street.js';
import { Town, parked } from './town.js';
import { Cars, Roads, KINDS } from './cars.js';
import { CarLook } from './carlook.js';

export class People {
  on = true;
  /** village: what the village needs, from villageMaps, or null: then its streets stay empty. */
  constructor(bytes, { terrain, ground, resort, cam, day, play, many, rnd, village, dice }) {
    Object.assign(this, { terrain, ground, resort, cam, day, play });
    this.flow = new Flow({ pistes: resort.data.pistes, height: (x, z) => ground.height(x, z), free: (x, z) => this.free(x, z), many, rnd });
    this.crowd = new Crowd(bytes, terrain, village?.bodies);
    if (village) {
      const town = new Town(resort, ground, village);
      this.street = new Street({ ...town, roads: village.roads, rnd: dice, metres: this.crowd.village.metres });
      if (village.drive) {
        this.cars = new Cars({ roads: new Roads(village.drive), height: town.height, free: town.free, parked: parked(village.things, town.height, KINDS), rnd: dice });
        this.carLook = new CarLook(terrain, resort.probe);
        this.street.comes = (x, z) => this.cars.comes(x, z);
        this.street.errands.lets = c => this.cars.lets(c);
        this.street.cars = () => this.cars.list;
        resort.group.add(...this.carLook.meshes);
      }
    }
    this.night = new Groomers({ terrain, ground, flow: this.flow, rnd });
    this.riders = new Riders(this.flow);
    if (resort.gates) {
      const { free } = resort.gates, height = (x, z) => ground.height(x, z);
      this.queues = new Queues(resort.gates.list, { rnd: rnd ?? Math.random, somebody: r => this.flow.somebody(r), height, free, metres: this.crowd.village?.metres });
      this.flow.lift = p => this.queues.take(p);
      this.riders.waits = (l, s, d2) => this.queues.fills(l, s, d2);
    }
    resort.group.add(...this.crowd.meshes, ...this.night.meshes);
    this.sides = new THREE.Frustum();
    this.wide = new THREE.Matrix4();
    this.ball = new THREE.Sphere();
  }
  /** Groomed snow with no tree, house, pylon or snow gun on it. */
  free(x, z) {
    const { ground, resort } = this;
    if (ground.surface(x, z, 0) < 0.45 || ground.surface(x, z, 2) > 0.4) return false;
    const c = resort.cellAt(x, z), T = resort.trees;
    if (c) for (let k = c[0]; k < c[1]; k++) if ((T[4 * k] - x) ** 2 + (T[4 * k + 2] - z) ** 2 < 5) return false;
    for (const i of resort.bg.get(Math.floor(x / 40) * 4096 + Math.floor(z / 40)) ?? []) {
      const b = resort.boxes, cc = Math.cos(b[i + 2]), s = Math.sin(b[i + 2]), dx = x - b[i], dz = z - b[i + 1];
      if (Math.abs(dx * cc + dz * s) < b[i + 3] + 1.6 && Math.abs(dz * cc - dx * s) < b[i + 4] + 1.6) return false;
    }
    if (resort.masts.some(m => (m.p[0] - x) ** 2 + (m.p[2] - z) ** 2 < 9)) return false;
    return !resort.props.guns.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < 7);
  }
  sees = (x, y, z, r) => this.sides.intersectsSphere((this.ball.center.set(x, y, z), (this.ball.radius = r), this.ball));
  /** Somebody (place p, speed v) runs into one of them: push(nx, nz, depth) puts him out again. Both give way, the other one staggers aside and loses speed. */
  meet(p, v, push) {
    for (const q of this.close) {
      const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
      if (!(d < 0.7) || Math.abs(p.y - q.y) > 1.8) continue;
      const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
      v.x -= q.vx, v.z -= q.vz;
      push(nx, nz, 0.7 - d);
      v.x += q.vx, v.z += q.vz;
      (q.queue ?? (q.foot ? this.street : this.flow)).shove(q, -nx, -nz);
    }
  }
  walkers = true; // people in the village, and cars that drive
  /** What the player chose (src/ui/choices.js): how many on the runs and lifts (0..1), people in the village, queues at the lifts. What is off is not worked out. */
  want({ much, village, queues }) {
    if (much !== this.riders.much) (this.riders.much = much), this.riders.lines.clear();
    this.flow.want(much);
    this.queues?.want(queues && much > 0, much);
    if (village !== this.walkers) (this.walkers = village), this.street?.leave(), this.cars && (this.cars.list = []);
  }
  /** Two pictures without a step between them. */
  rest() {
    this.night.rest();
    this.crowd.rest();
    this.carLook?.rest();
  }
  /** Everybody he could touch, and everybody there is. */
  close = [];
  all = [];
  me = { x: 0, z: 0, vx: 0, vz: 0 };
  /** Before the lifts of a picture are gone through: who waits, and who gets on. */
  before(dt, eye, time) {
    const { hour } = this.day;
    this.riders.begin(hour, dt);
    if (this.queues && this.on && !this.terrain.snowDay.player) this.queues.update(dt, eye, hour, time, this.#seen, this.riders);
  }
  #seen = (x, z, y) => this.sees(x, y, z, 4) && !this.ground.hides(this.cam.position, x, y, z, 2);
  /** The cars: those that stand are always there, those that drive only while he rides (films show who was really there). */
  #drive(dt, since, me, shown) {
    const { cars, carLook } = this, eye = this.cam.position;
    if (!cars) return;
    if (!shown) return carLook.hide();
    if (this.terrain.snowDay.player) this.cam.updateMatrixWorld(), this.sides.setFromProjectionMatrix(this.wide.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse), THREE.WebGPUCoordinateSystem, this.cam.reversedDepth), (cars.list.length = 0);
    cars.update(dt, eye, me, this.terrain.snowDay.player || !this.walkers ? 3 : this.day.hour, this.street.close.concat(this.street.errands.asks), this.#seen);
    const list = cars.around?.length ? cars.list.concat(cars.around) : cars.list;
    this.terrain.asphalt.cars = () => list; // their lamps stand in the wet road
    if (list.length) carLook.show(list, eye, this.sees, since < 0.3 ? since : 0);
    else carLook.hide();
  }
  /** since: seconds since the last picture that was drawn. */
  update(dt, since = dt) {
    const { cam, flow, ground, play, terrain } = this, eye = cam.position;
    if (!this.on || terrain.snowDay.player) this.night.hide();
    if (!this.on || terrain.snowDay.player) this.#drive(0, since, null, terrain.snowDay.player);
    if (!this.on || terrain.snowDay.player) return void (this.shown && ((this.close.length = 0), this.crowd.show([], [], ground, eye, this.sees, 0), (this.shown = false)));
    cam.updateMatrixWorld();
    this.sides.setFromProjectionMatrix(this.wide.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), THREE.WebGPUCoordinateSystem, cam.reversedDepth);
    // Whom they have to let through: him, unless he sits on a lift.
    const v = play.walking ? play.walker.vel : play.rider.vel, me = play.ride ? null : Object.assign(this.me, { x: play.at.x, z: play.at.z, vx: v.x, vz: v.z });
    const { street } = this, seen = this.#seen;
    flow.update(dt, eye, me, this.day.hour, seen);
    if (this.walkers) street?.update(dt, eye, me, this.day.hour, seen);
    const more = [...((this.walkers && street?.close) || []), ...(this.queues?.close ?? [])];
    this.close = more.length ? flow.close.concat(more) : flow.close;
    this.all = more.length ? flow.people.concat(more) : flow.people;
    this.shown = true;
    this.#drive(dt, since, me, true);
    this.night.update(dt, eye, me, this.day.hour, this.sees, (x, y, z) => ground.hides(eye, x, y, z, 3));
    this.crowd.show(this.all, this.riders.list, ground, eye, this.sees, since < 0.3 ? since : 0);
  }
}
