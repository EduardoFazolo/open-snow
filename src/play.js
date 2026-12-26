import * as THREE from 'three/webgpu';
import { Walker } from './walker.js';
import { Hands } from './handsnow/hands.js';
import { Rider } from './rider.js';
import { Figure } from './figure.js';
import { BOARD } from './motion/skeleton.js';
import { obstacles } from './motion/obstacles.js';
import { OUT, IN } from './motion/strap.js';
import { urge } from './motion/fall.js';
import { Chase } from './chase.js';
// The lens of a helmet camera, solved from landmarks in its film: 71 degrees up and down, 109 across on a wide screen.
// A narrower one works like a zoom: it pulls the far things in and cuts away the slope you stand on.
const LENS = 71;
const V = () => new THREE.Vector3(),
  ease = (r, dt) => 1 - Math.exp(-r * dt),
  DT = 1 / 120,
  clamp = THREE.MathUtils.clamp;
const DOWN = new THREE.Matrix4();
const SIDEWAYS = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2); // from a head, which looks along +X, to a camera
export class Play {
  keys = new Set();
  acc = 0;
  time = 0;
  dir = new THREE.Vector3(0, 0, -1);
  yaw = 0;
  pitch = 0;
  idle = 9;
  fresh = true;
  safe = [];
  manual = false;
  prev = V();
  prevQ = new THREE.Quaternion();
  curQ = new THREE.Quaternion();
  at = V();
  q = new THREE.Quaternion();
  constructor(ground, tracks, cam, dom, resort) {
    this.resort = resort;
    this.rider = new Rider(ground);
    this.figure = new Figure();
    // What a limb can hit: trunks and walls, and the real stones as soon as they are there.
    const solid = resort && obstacles(resort),
      limb = V(),
      rest = V();
    this.figure.obstacles =
      solid &&
      ((x, y, z, radius, out) => {
        const met = solid(x, y, z, radius, out),
          h = this.stones?.hit(limb.set(x, y, z), rest, radius);
        if (!h || (met && out.depth >= h.depth)) return met;
        out.nx = h.normal.x;
        out.ny = h.normal.y;
        out.nz = h.normal.z;
        out.depth = h.depth;
        out.material = 'rock';
        return true;
      });
    this.walker = new Walker(ground);
    this.hands = new Hands({ ground, walker: this.walker, figure: this.figure, tracks }); // snow he takes in his hands
    this.walking = false;
    this.steps = [];
    this.tracks = tracks;
    this.cam = cam;
    this.ground = ground;
    this.chase = new Chase(resort, ground);
    const r = this.rider;
    r.onFall = e => this.#fall(e);
    r.onPop = power => this.rumble(0.12 + 0.2 * power, 0.35, 90);
    this.figure.onContact = e => this.contact(e);
    addEventListener('keydown', e => {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.code === 'KeyR' && !e.repeat) this.rewind();
      this.keys.add(e.code);
      if (e.code === 'KeyG' && !e.repeat && this.walking && !this.paused) this.hands.input.kneelHit = true;
      if (e.code === 'KeyB' && !e.repeat && this.walking && !this.paused) this.hands.input.ballHit = true;
      if (e.code === 'KeyT' && !e.repeat && this.walking && !this.paused) this.hands.input.trimHit = true;
      if (!e.repeat) this.tapped.add(e.code); // a tap shorter than one picture still counts
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => {
      this.keys.clear();
      this.tapped.clear();
    });
    dom.addEventListener('click', () => !this.replaying && dom.requestPointerLock?.());
    // On foot the buttons are his hands. The very first click only catches the mouse.
    dom.addEventListener('mousedown', e => {
      if (!this.walking || document.pointerLockElement !== dom) return;
      const i = this.hands.input;
      if (e.button === 0) i.main = i.mainHit = true;
      if (e.button === 2) i.other = i.otherHit = true;
    });
    addEventListener('mouseup', e => {
      if (e.button === 0) this.hands.input.main = false;
      if (e.button === 2) this.hands.input.other = false;
    });
    dom.addEventListener('contextmenu', e => this.walking && e.preventDefault());
    // The wheel: a finger, the hand, both hands wide.
    addEventListener('wheel', e => {
      if (this.walking && !this.paused && this.hands.trim?.kind) this.hands.trim.turn = clamp(this.hands.trim.turn - e.deltaY * 0.002, -1.6, 1.6);
      else if (this.walking && !this.paused && this.hands.mode === 'kneel') this.hands.size = clamp(this.hands.size * Math.exp(-e.deltaY * 0.0022), 0.35, 1.7);
    }, { passive: true });
    const letGo = () => (this.hands.input.main = this.hands.input.other = false);
    addEventListener('blur', letGo);
    document.addEventListener('pointerlockchange', () => document.pointerLockElement !== dom && letGo());
    addEventListener('mousemove', e => {
      if (document.pointerLockElement === dom) this.look(e.movementX * 0.0026, e.movementY * 0.002);
    });
  }
  paused = false;
  tapped = new Set();
  falling = false; // the body, not the board, decides where he goes
  slow = 0; // seconds of stretched time left after a hard hit
  flicked = null; // (pole, 0..1) for the sound
  heard = null; // ({ point, normal, force, speed, part, material }) for sound and snow
  hum = [0, 0];
  buzz = 0;
  /** Time stands almost still for a blink when it really hurts. The world asks this how long its next moment lasts. */
  pace(dt) {
    if (this.paused || !(this.slow > 0)) return dt;
    this.slow = Math.max(this.slow - dt, 0);
    return dt * (1 - 0.72 * Math.min(this.slow / 0.22, 1));
  }
  rumble(strong, weak, ms) {
    const a = this.pad?.vibrationActuator;
    a?.playEffect?.('dual-rumble', {
      duration: ms,
      strongMagnitude: clamp(strong, 0, 1),
      weakMagnitude: clamp(weak, 0, 1),
    })?.catch?.(() => {});
    this.buzz = ms / 1000;
  }
  /** What the hands feel the whole time: the grain of the snow, and the pull of the turn. */
  #tremble(dt) {
    if (!this.pad?.vibrationActuator || (this.buzz -= dt) > 0) return;
    const r = this.rider,
      v = r.vel.length(),
      on = r.grounded && !this.ride && !this.walking && !this.falling,
      hard = this.ground.surface(r.pos.x, r.pos.z, 0),
      weak = on ? Math.min(v / 30, 1) * (0.05 + 0.13 * hard) + 0.3 * r.skid * Math.min(v / 12, 1) : 0,
      strong = on ? 0.16 * clamp(r.g - 1.4, 0, 1.6) + 0.35 * r.stumble : 0;
    if (weak + strong > 0.02) this.rumble(strong, weak, 110);
  }
  /** Something of the rider met something of the mountain. The one place all impacts pass through. */
  contact(e) {
    const k = clamp(e.speed / 11, 0, 1) * (e.part === 'hand' || e.material === 'branch' ? 0.35 : 1);
    this.chase.knock(k * 0.6, e.normal.x * Math.cos(this.rider.heading) + e.normal.z * Math.sin(this.rider.heading));
    this.joltV += k * 0.8;
    if (k > 0.12) this.rumble(k, 0.5 * k, 80 + 160 * k);
    // where rock shows through, it is rock he hits
    if ((e.material === 'powder' || e.material === 'piste') && this.ground.surface(e.point.x, e.point.z, 1) > 0.55)
      e.material = 'rock';
    this.heard?.(e);
  }
  landed(e) {
    const k = clamp((e.g - 1.4) / 9, 0, 1);
    this.chase.knock(0.25 * clamp(e.impact / 5, 0, 1) + 0.9 * k, this.rider.stumbleSide * this.rider.stumble);
    if (e.g > 1.5) this.rumble(0.15 + 0.85 * k, 0.3 + 0.4 * k, 70 + 170 * k);
  }
  #fall(e) {
    const v = e.vel.length();
    this.slow = Math.max(this.slow, 0.1 + 0.22 * clamp(v / 22, 0, 1));
    this.figure.fall({ cause: e.cause, vel: e.vel }); // his true speed is enough: the body meets the snow or the trunk by itself
    this.falling = this.slipped = this.figure.ragdoll.active;
    this.down = 0;
    // The body reports its own blows against the snow. Walls and trunks are ours.
    if (e.contact && (!this.falling || e.cause === 'tree' || e.cause === 'wall' || e.cause === 'rock')) this.contact(e.contact);
    else {
      this.chase.knock(0.8, 1);
      this.rumble(0.9, 0.5, 200);
    }
    return this.falling;
  }
  /** While the body tumbles, the rider is wherever it is, until it stands on the board again. */
  #follow(dt) {
    const b = this.figure.ragdoll,
      r = this.rider,
      was = V().copy(this.at).addScaledVector(b.velocity, dt);
    this.at.copy(b.center);
    if (this.slipped) this.chase.hop.add(was).sub(this.at);
    this.slipped = false;
    if (b.active) {
      if (b.phase !== 'rise') b.plough(this.tracks); // the furrow he leaves
      r.pos.copy(b.center);
      r.pos.y = this.ground.height(r.pos.x, r.pos.z);
      r.vel.copy(b.velocity);
      r.crash = 0.4;
      r.skid = r.edge = 0;
      return;
    }
    this.falling = false;
    r.place(b.center.x, b.center.z, b.heading, 0);
    r.vel.copy(b.velocity);
    r.strain = 0.35;
    this.#pose(this.curQ);
    this.prevQ.copy(this.curQ);
    this.q.copy(this.curQ);
    this.prev.copy(r.pos);
    this.at.copy(r.pos);
    this.chase.hop.add(was).sub(this.at);
    this.tracks.lift();
  }
  ride = null;
  first = false;
  shake = 0;
  jolt = 0;
  joltV = 0;
  eyes = V();
  peers = 0;
  peer = 0; // how much he looks at his boots
  boot = V();
  tumble = 0; // how much of the first-person view is his head in a fall
  headed = new THREE.Quaternion();
  #turned = new THREE.Quaternion();
  gaze = V();
  bank = 0;
  pov = 0;
  toggleView() {
    if (this.walking) return;
    this.first = !this.first;
    this.figure.headless(this.first);
    this.fresh = true;
    this.gaze.copy(this.dir);
    this.yaw = this.pitch = 0;
  }
  stats = { age: 0 };
  /** Nearest lift whose bottom station is within reach. */
  get nearLift() {
    const p = this.rider.pos;
    if (this.rider.vel.length() > 9) return null;
    let best = 45,
      hit = null;
    for (const l of this.resort.data.lifts) {
      const a = l.pts[0],
        d = Math.hypot(a[0] - p.x, a[2] - p.z);
      if (l.ride && d < best) {
        best = d;
        hit = l;
      }
    }
    return hit;
  }
  strapping = null; // { out, t } while he bends over the bindings (src/motion/strap.js)
  #flight = null; // the view on its way from one place to another
  /** Off the board or onto it as a person does it: bend down, open or close the straps, carry the board. */
  strap() {
    const r = this.rider;
    if (this.ride || this.falling || this.strapping) return;
    if (!this.walking) {
      if (r.vel.length() <= 4 && r.grounded) this.strapping = { out: true, t: 0 };
      return;
    }
    // Nobody straps in pointing down the hill: the board goes across it, and he keeps facing the way he stands.
    const w = this.walker,
      n = this.ground.normal(w.pos.x, w.pos.z, V()),
      fall = Math.atan2(n.x, -n.z),
      heading = Math.hypot(n.x, n.z) > 0.12 ? fall + (Math.cos(w.yaw - fall) < 0 ? 1.45 : -1.45) : w.yaw - 1.2,
      look = w.yaw;
    this.#fly(0.9);
    this.walking = false;
    this.hands.clear();
    this.start(w.pos.x, w.pos.z, heading, 0);
    this.figure.root.visible = true;
    this.stats.age = 0;
    this.strapping = { out: false, t: 0 };
    this.yaw = Math.atan2(Math.sin(heading - look), Math.cos(heading - look)); // the view stays where the player looked
    this.idle = 0;
  }
  #fly(long) {
    this.#flight = { p: this.cam.position.clone(), q: this.cam.quaternion.clone(), t: 0, long };
  }
  #land(dt) {
    const f = this.#flight,
      c = this.cam;
    if (f && (f.t += dt / f.long) >= 1) this.#flight = null;
    this.figure.seen = false;
    if (!this.#flight) return;
    if (this.first && this.figure.ahead) this.figure.ahead.value = 1; // passing through his own shoulder shows nothing
    const k = f.t * f.t * (3 - 2 * f.t);
    c.position.lerpVectors(f.p, c.position, k);
    c.quaternion.copy(f.q.clone().slerp(c.quaternion, k));
    this.figure.seen = c.position.distanceTo(this.figure.eye(V())) > 0.42; // his head is there until the view arrives in it
  }
  /** Bent over the bindings. Returns true while the board has to wait for him. */
  #strap(dt) {
    const s = this.strapping,
      r = this.rider;
    if (!s) return ((this.figure.buckled = null), false);
    // Whoever is in a hurry holds a key.
    if (s.out ? r.vel.length() < 1.2 : true) s.t += dt * (r.input.tuck || r.input.steer || r.input.jump ? 1.5 : 1);
    Object.assign(r.input, { steer: 0, tuck: 0, brake: 1, jump: false, pitch: 0 });
    this.figure.buckled = s;
    // Through his own eyes: at the boot he works on, then at the other one, and up again when it is done.
    this.peers = s.t > 0.12 && s.t < (s.out ? OUT : IN - 0.4) ? 1 : 0;
    this.boot.lerpVectors(
      this.figure.world[1].p,
      this.figure.world[2].p,
      THREE.MathUtils.smoothstep(s.t, s.out ? 0.62 : 1.3, s.out ? 0.95 : 1.6),
    );
    if (s.t < (s.out ? OUT : IN)) return !s.out;
    this.strapping = null;
    if (s.out) {
      this.#fly(0.8);
      this.toggleWalk();
    } else {
      this.figure.buckled = null;
      r.forward(r.vel).multiplyScalar(1.5);
    }
    return false;
  }
  /** Step out of the bindings, or back in, at once. */
  toggleWalk() {
    if (this.ride) return;
    this.strapping = null;
    const r = this.rider,
      w = this.walker;
    if (!this.walking) {
      if (r.vel.length() > 4 || !r.grounded) return;
      const y = Math.atan2(this.dir.x, -this.dir.z);
      w.place(r.pos.x, r.pos.z, y);
      w.pitch = -0.12;
      this.walking = true;
    } else {
      this.walking = false;
      this.hands.clear();
      this.start(w.pos.x, w.pos.z, w.yaw, 1.5);
    }
    this.figure.root.visible = true;
    this.stats.age = 0;
  }
  footprint(e, speed) {
    if (e.type === 'step') this.tracks.boot(e);
    else if (e.depth > 0.075) {
      const L = 0.13 + speed * 0.13;
      this.tracks.add(
        e.x + Math.sin(e.heading) * (0.13 + L),
        e.z - Math.cos(e.heading) * (0.13 + L),
        e.heading + Math.sin(e.x * 71) * 0.12,
        L,
        0.03,
        e.depth * 0.34,
        3,
      );
    }
  }
  /** Keys and pad become hands: trigger and left button take and throw, the others pull, kneel down, make a ball and pat. */
  #handle(on, w) {
    const i = this.hands.input, p = this.pad?.buttons, held = n => (p?.[n]?.value ?? 0) > 0.3, was = (this.padWas ??= {});
    for (const [n, k, hit] of [[7, 'main', 'mainHit'], [6, 'other', 'otherHit'], [3, 'kneel', 'kneelHit'], [1, 'ball', 'ballHit'], [12, 'trim', 'trimHit']]) {
      const now = held(n);
      if (now && !was[n]) i[hit] = true;
      if (k === 'main' || k === 'other') now !== !!was[n] && (i[k] = now);
      was[n] = now;
    }
    i.pack = !!on('Space') || held(0);
    i.dig = w.input.run || held(5);
    i.side = w.input.x;
    i.walk = w.input.y;
  }
  #walk(dt) {
    const w = this.walker,
      on = (...k) => +k.some(c => this.keys.has(c)),
      pad = (this.pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean)),
      ax = n => {
        const v = pad?.axes[n] ?? 0;
        return Math.abs(v) > 0.14 ? v : 0;
      };
    if (!this.manual) {
      w.input.x = clamp(on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + ax(0), -1, 1);
      w.input.y = clamp(on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') - ax(1), -1, 1);
      w.input.run = !!on('ShiftLeft', 'ShiftRight');
      w.yaw += ax(2) * 2 * dt;
      if (this.hands.mode === 'kneel') (this.hands.input.x += ax(2) * 1.2 * dt), (this.hands.input.y += ax(3) * 1.1 * dt), (w.yaw -= ax(2) * 2 * dt);
      else w.pitch = clamp(w.pitch - ax(3) * 1.4 * dt, -1.45, 1.3);
      this.#handle(on, w);
    }
    this.hands.update(dt);
    if (this.hands.busy) w.input.x = w.input.y = 0;
    else if (this.hands.mode === 'roll') this.hands.roll.steer(w, dt);
    for (; this.acc >= DT; this.acc -= DT) {
      w.step(DT);
      this.resort.collide(w);
    }
    this.hands.walkInto(w);
    if (this.figure.ahead) this.figure.ahead.value = this.hands.knees.v > 0.25 || this.hands.bow.v > 0.25 ? 2 : 0; // bent over his work he sees sleeves and gloves, not the inside of his collar
    this.figure.updateWalk(w, dt, this.time);
    this.hands.settle(dt);
    this.steps.length = 0;
    for (const e of w.events) {
      this.steps.push(e);
      this.footprint(e, w.speed);
    }
    w.events.length = 0;
    const r = this.rider,
      c = this.cam;
    r.pos.copy(w.pos);
    r.vel.copy(w.vel);
    r.edge = r.skid = 0;
    this.at.copy(w.pos);
    this.resort.forest?.pass?.(this.at, r.vel.x, r.vel.z);
    c.position.copy(w.eye);
    {
      const [lean, down] = this.hands.stoop();
      c.position.x += Math.sin(w.yaw) * lean;
      c.position.y += down;
      c.position.z -= Math.cos(w.yaw) * lean;
    }
    /* looking down carries the head, and a helmet camera, forward over the toes */ c.rotation.set(
      w.pitch,
      -w.yaw,
      -w.roll,
      'YXZ',
    );
    this.dir.set(Math.sin(w.yaw), 0, -Math.cos(w.yaw));
    if (Math.abs(c.fov - LENS) > 0.05) {
      c.fov += (LENS - c.fov) * ease(4, dt);
      c.updateProjectionMatrix();
    }
  }
  toggleLift() {
    if (this.walking) this.toggleWalk();
    if (this.ride) return this.leaveLift(true);
    const l = this.nearLift;
    if (l) {
      const room = this.resort.room(l);
      this.ride = { lift: l, room, s: room?.from ?? 0, v: 0 };
      this.fresh ||= !!room;
      this.rider.vel.set(0, 0, 0);
      this.pitch = -0.1;
    }
  }
  leaveLift(drop) {
    const l = this.ride;
    this.ride = null;
    if (!l || !drop) return;
    const n = this.ground.normal(this.rider.pos.x, this.rider.pos.z, V());
    this.start(this.rider.pos.x, this.rider.pos.z, Math.atan2(n.x, -n.z), 2);
    this.at.copy(this.rider.pos); // figure and camera of this very step already stand on the snow
    this.q.copy(this.curQ);
  }
  #lift(dt) {
    // sit back and watch the valley; Space hurries it along
    const l = this.ride,
      r = this.rider,
      hang = { chair_lift: 4.25, mixed_lift: 3.7, gondola: 3.5, cable_car: 3.5 }[l.lift.kind] ?? (l.lift.mast > 7 ? 3.5 : 0);
    if (l.room) return this.#cabin(dt);
    const real = { gondola: 5.5, cable_car: 8, chair_lift: 4.6, mixed_lift: 5, funicular: 10 }[l.lift.kind] ?? 3;
    l.v += (real - l.v) * ease(0.9, dt);
    l.s += l.v * dt;
    if (this.keys.has('Space') && l.v > 1.5) {
      const left = Math.max(l.lift.ride.len - 4 - l.s, 0);
      if (left > 5) {
        l.s += left;
        this.fresh = true;
        this.onSkip?.(left / real);
      }
    }
    const y = this.resort.along(l.lift.ride, l.s, this.at);
    if (!hang) this.at.y = this.ground.height(this.at.x, this.at.z);
    else this.at.y -= hang;
    r.pos.copy(this.at);
    r.normal.set(0, 1, 0);
    r.heading = -y;
    r.edge = 0;
    r.skid = 0;
    r.grounded = true;
    r.load = 1;
    this.#pose(this.curQ);
    this.q.slerp(this.curQ, ease(3, dt));
    if (l.s >= l.lift.ride.len - 3) {
      r.pos.x += Math.sin(r.heading) * 6;
      r.pos.z -= Math.cos(r.heading) * 6;
      this.leaveLift(true);
    }
  }
  /** In a cabin he goes as the lift goes, slowly through the station, and stands or sits on its floor. */
  #cabin(dt) {
    const l = this.ride,
      r = this.rider,
      { line, spot, floor } = l.room,
      path = line.paths[0],
      end = l.room.to;
    l.v = Math.max(line.pace(l.s), line.hall.some(Boolean) ? 0.3 : 1.6);
    l.s += l.v * dt;
    if (this.keys.has('Space') && l.v > 1.5) {
      const left = Math.max(l.room.into - 60 - l.s, 0);
      if (left > 5) {
        l.s += left;
        this.fresh = true;
        this.onSkip?.(left / line.speed);
      }
    }
    if (l.s >= end) {
      const { hall } = l.room;
      if (hall) {
        // out of the door on to the floor of the hall, the board in his hand, looking the way out
        const [x, z] = hall.place(...hall.exit.stand),
          [a, b] = hall.place(hall.exit.u + hall.exit.du * hall.exit.run, hall.exit.v + hall.exit.dv * hall.exit.run),
          yaw = Math.atan2(a - x, -(b - z));
        this.ride = null;
        this.start(x, z, yaw, 0);
        this.dir.set(Math.sin(yaw), 0, -Math.cos(yaw));
        this.toggleWalk();
        this.at.copy(this.walker.pos);
        this.q.copy(this.curQ);
        return;
      }
      // out of the door and on to the snow, where one gets off the lift
      const e = this.resort.exit(l.lift);
      r.pos.set(e.x, 0, e.z);
      return this.leaveLift(true);
    }
    const y = this.resort.along(path, l.s, this.at);
    (l.matrix ??= new THREE.Matrix4()).makeRotationY(y).setPosition(this.at);
    this.at.x += Math.cos(y) * spot[0] - Math.sin(y) * spot[1];
    this.at.z -= Math.sin(y) * spot[0] + Math.cos(y) * spot[1];
    this.at.y += floor;
    r.pos.copy(this.at);
    r.normal.set(0, 1, 0);
    r.heading = -y;
    r.edge = r.skid = 0;
    r.grounded = true;
    r.load = 1;
    this.#pose(this.curQ);
    this.q.copy(this.curQ);
  }
  trip = { m: 0, drop: 0, t: 0 };
  #from = null;
  /** Distance ridden, height lost and time since the last drop-in or lift. */
  #measure(dt) {
    const p = this.walking ? this.walker.pos : this.rider.pos,
      w = this.#from;
    if (this.ride) {
      this.trip = { m: 0, drop: 0, t: 0 };
      this.#from = null;
      return;
    }
    if (w && Math.hypot(p.x - w[0], p.z - w[2]) < 8) {
      this.trip.m += Math.hypot(p.x - w[0], p.y - w[1], p.z - w[2]);
      this.trip.drop += Math.max(w[1] - p.y, 0);
      this.trip.t += dt;
    } else this.trip = { m: 0, drop: 0, t: 0 };
    this.#from = [p.x, p.y, p.z];
  }
  look(x, y) {
    if (this.walking) {
      const w = this.walker, h = this.hands;
      if (h.mode === 'kneel') {
        h.input.x += x * 0.7; // the mouse is his hands, the view goes after them
        h.input.y += y * 0.8;
        return;
      }
      h.moved = true;
      w.yaw += x * 0.85;
      w.pitch = clamp(w.pitch - y, -1.45, 1.3);
      return;
    }
    this.yaw -= x;
    this.pitch = clamp(this.pitch - y, this.first ? -1.4 : -0.7, 0.9);
    this.idle = 0;
  }
  start(x, z, heading, v = 3) {
    this.strapping = null;
    this.tracks.lift();
    if (this.walking) {
      this.walker.place(x, z, heading);
      return;
    }
    if (this.figure.ragdoll.active || this.rider.pos.distanceToSquared(this.at.set(x, this.rider.pos.y, z)) > 9)
      this.figure.reset();
    this.rider.place(x, z, heading, v);
    this.falling = false;
    this.fresh = true;
    this.#pose(this.curQ);
    this.prevQ.copy(this.curQ);
    this.prev.copy(this.rider.pos);
    this.rider.forward(this.dir);
  }
  rewind() {
    const p = this.safe.at(-3) ?? this.safe[0];
    if (!p) return;
    this.safe.length = Math.max(this.safe.length - 2, 1);
    this.start(p.x, p.z, p.h, 3);
  }
  #input(dt) {
    if (this.manual) return;
    const on = (...k) => +k.some(c => this.keys.has(c) || this.tapped.has(c)),
      i = this.rider.input,
      up = !this.rider.grounded,
      pad = (this.pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean)),
      ax = n => {
        const v = pad?.axes[n] ?? 0;
        return Math.abs(v) > 0.14 ? v : 0;
      },
      b = n => pad?.buttons[n]?.value ?? 0;
    i.steer = clamp(on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + ax(0), -1, 1);
    i.tuck = Math.max(on('KeyW', 'ArrowUp'), b(7));
    i.brake = Math.max(on('KeyS', 'ArrowDown'), b(6));
    // Space, or A: hold to crouch, let go to jump. In the air it takes hold of the board. The two triggers grab as well.
    const left = up && b(6) > 0.3,
      right = up && b(7) > 0.3;
    i.jump = !!(on('Space') || b(0) || left || right);
    i.grab = left
      ? 'melon'
      : right
        ? 'indy'
        : i.tuck && !b(7)
          ? 'nose'
          : i.brake && !b(6)
            ? 'tail'
            : i.steer < -0.3
              ? 'melon'
              : 'indy';
    // Flips need a jump that was meant and a fresh press. Holding W over a bump must never throw the rider on their head.
    const ky = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
    if (!up) this.carry = !!ky;
    else if (!ky) this.carry = false;
    i.pitch = clamp((this.carry ? 0 : ky) - (up ? ax(1) : 0), -1, 1);
    this.tapped.clear();
    if (ax(2) || ax(3)) this.look(ax(2) * 2.4 * dt, ax(3) * 1.6 * dt);
    if (b(3) && !this.padY) this.rewind();
    if (b(4) && !this.padL) this.toggleView();
    this.padY = b(3);
    this.padL = b(4);
  }
  #pose(out) {
    const r = this.rider,
      f = r.nose(V()),
      x = V().crossVectors(f, r.normal),
      m = new THREE.Matrix4().makeBasis(x, r.normal, f.negate());
    out.setFromRotationMatrix(m);
    if (r.flip) out.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -r.flip));
  }
  /** film: { head: { p, q }, state, t, mount }, where a film shows how the body really was. */
  replayPose(dt, film) {
    this.#pose(this.q);
    if (film) return this.figure.pose({ board: { p: this.at, q: this.q }, ...film }, dt);
    this.figure.seat = this.ride?.lift.kind ?? null;
    this.figure.bar = this.resort?.bar ?? null;
    if (this.figure.ragdoll.active) this.figure.reset();
    this.figure.update(this.rider, this.at, this.q, dt, this.time);
  }
  update(dt) {
    const r = this.rider;
    this.#input(dt);
    this.time += dt;
    this.acc = Math.min(this.acc + dt, 0.1);
    this.stats.age += dt;
    this.#measure(dt);
    this.steps.length = 0;
    this.tracks.lie.value.w = 0; // no board lies in the snow, unless he rides (below)
    if (this.walking) {
      this.#walk(dt);
      this.#land(dt);
      return;
    }
    if (this.ride) {
      this.acc = 0;
      this.#lift(dt);
      if (this.walking) return void (this.#walk(dt), this.#land(dt)); // out on to the floor of a hall
      this.figure.seat = this.ride?.lift.kind ?? null;
      this.figure.cabin = this.ride?.room ?? null;
      this.figure.bar = this.resort.bar ?? null; // the safety bar he takes hold of
      this.figure.update(r, this.at, this.q, dt, this.time);
      this.#camera(dt);
      return;
    }
    this.figure.seat = null;
    if (this.falling) {
      this.acc = 0;
      this.figure.ragdoll.hurry = urge((this.down += dt), r.input);
      this.figure.update(r, this.at, this.q, dt, this.time);
      this.#follow(dt);
      this.#boughs(dt);
      this.#camera(dt);
      return;
    }
    if (this.#strap(dt)) {
      this.acc = 0;
      this.figure.update(r, this.at, this.q, dt, this.time);
      this.#camera(dt);
      this.#land(dt);
      return;
    }
    if (this.walking) return void (this.#walk(dt), this.#land(dt));
    this.#tremble(dt);
    this.#boughs(dt);
    while (this.acc >= DT && !this.falling) {
      this.prev.copy(r.pos);
      this.prevQ.copy(this.curQ);
      r.step(DT);
      this.#bump(this.resort.collide(r));
      this.#slipPast(DT);
      this.#stones();
      this.#pose(this.curQ);
      this.tracks.board(r);
      this.acc -= DT;
    }
    const t = this.acc / DT;
    this.at.lerpVectors(this.prev, r.pos, t);
    this.q.slerpQuaternions(this.prevQ, this.curQ, t);
    if (
      r.grounded &&
      !r.crash &&
      (!this.safe.length || Math.hypot(this.safe.at(-1).x - r.pos.x, this.safe.at(-1).z - r.pos.z) > 25)
    ) {
      this.safe.push({ x: r.pos.x, z: r.pos.z, h: r.heading });
      if (this.safe.length > 200) this.safe.shift();
    }
    this.figure.update(r, this.at, this.q, dt, this.time);
    if (r.sink != null) this.tracks.plate(this.figure.world[BOARD], this.ground);
    this.#camera(dt);
    this.#land(dt);
  }
  /** Riding or tumbling through boughs: they give, hold him back a little, and let go of their snow. */
  #boughs(dt) {
    const r = this.rider,
      v = r.vel.length(),
      forest = this.resort.forest;
    if (v < 1.5 || !forest?.touch || this.ground.surface(r.pos.x, r.pos.z, 2) < 0.01) return;
    forest.pass(this.at, r.vel.x, r.vel.z);
    const t = forest.touch(this.at, 0.25);
    if (!t) return;
    const deep = clamp(t.depth, 0, 1.2),
      way = Math.atan2(r.vel.z, r.vel.x);
    forest.shake(t.index, clamp((t.trunk ? 0.3 : 0.08) + deep * v * 0.028, 0, 1), way);
    if (t.trunk || this.falling) return;
    r.vel.multiplyScalar(Math.exp(-0.9 * deep * dt));
    if (deep > 0.7 && v > 13) r.stumble = Math.max(r.stumble, 0.22);
    if ((this.twig = (this.twig ?? 0) - dt) > 0) return;
    this.twig = 0.2 + 0.12 * Math.random();
    const e = this.#leaf;
    e.normal.set(t.nx, 0, t.nz);
    e.point.copy(this.at).addScaledVector(e.normal, -0.4);
    e.point.y += 1.1;
    e.speed = v * 0.5;
    e.force = (30 + 170 * deep) * clamp(v / 14, 0.2, 1.2);
    this.contact(e);
  }
  /** He rides into a marker pole: it gives. A small tug at the legs, no more. */
  flick(e) {
    if (e.speed < 1.5) return;
    const k = clamp(e.speed / 16, 0.1, 1),
      r = this.rider;
    if (!this.falling && !this.walking) r.vel.multiplyScalar(1 - 0.015 * k);
    this.chase.knock(0.12 * k, 0.5 * (e.nx * Math.cos(r.heading) + e.nz * Math.sin(r.heading)));
    this.rumble(0.12 * k, 0.4 * k, 60);
    this.flicked?.(e, k);
  }
  /** Stuck against a trunk or a wall: he shuffles the board round until it slides past. */
  #slipPast(dt) {
    const r = this.rider,
      n = this.resort.pressed;
    if (!n || r.crash || !r.grounded || r.vel.lengthSq() > 9) return;
    const x = Math.sin(r.heading),
      z = -Math.cos(r.heading),
      into = -(x * n.x + z * n.z);
    if (into < 0.05) return;
    // the shorter way round, unless the player says otherwise
    const side = r.input.steer || Math.sign(x * n.z - z * n.x) || 1;
    r.heading += Math.sign(side) * 3.6 * dt;
    r.vel.x += -n.z * -Math.sign(side) * 5 * dt;
    r.vel.z += n.x * -Math.sign(side) * 5 * dt;
  }
  /** Real stones: a low one is ridden over or knocks him, a high one stops him. */
  stones = null;
  #ball = V();
  #stones() {
    const r = this.rider;
    if (!this.stones || r.crash) return;
    for (let i = 0; i < 3; i++) {
      // at the height of the shins: whatever lies lower the board and the knees take
      const p = this.#ball.copy(r.pos);
      p.y += 0.62;
      const h = this.stones.hit(p, r.vel, 0.34);
      if (!h) return;
      const n = h.normal,
        flat = Math.hypot(n.x, n.z),
        speed = Math.max(h.speed, 0);
      r.pos.addScaledVector(n, h.depth);
      if (flat < 0.45) {
        // its top: he slides or hops over it
        const into = -r.vel.dot(n);
        if (into > 0) r.vel.addScaledVector(n, into);
        if (speed > 1.5) this.#blow('board', speed, n, h.point);
        continue;
      }
      if (speed > 0) r.vel.addScaledVector(n, speed * 1.1);
      this.resort.pressed = { x: n.x / flat, z: n.z / flat };
      this.#blow('knee', speed, n, h.point);
      if (r.crash) return;
    }
  }
  #blow(part, speed, normal, point) {
    if (speed < 1.2) return;
    const e = this.#hitAt,
      r = this.rider;
    e.normal.copy(normal);
    e.point.copy(point);
    e.part = part;
    e.material = 'rock';
    e.speed = speed;
    e.force = 80 * speed;
    r.hit(part === 'board' ? speed * 0.6 : speed, e);
    if (!r.crash) this.contact(e);
    e.part = 'shoulder';
  }
  #leaf = { point: V(), normal: V(), force: 0, speed: 0, part: 'arm', material: 'branch' };
  #hitAt = { point: V(), normal: V(), force: 0, speed: 0, part: 'shoulder', material: 'wall' };
  #bump(speed) {
    if (speed < 1.2) return;
    const r = this.rider,
      e = this.#hitAt,
      t = this.resort.touched;
    e.normal.set(t?.x ?? -Math.sin(r.heading), 0, t?.z ?? Math.cos(r.heading));
    e.point.copy(r.pos).addScaledVector(e.normal, -0.35);
    e.point.y += 0.9;
    e.speed = speed;
    e.force = 80 * speed;
    e.material = t?.material ?? 'wall';
    const down = r.crash > 0;
    if (e.material === 'wood' && t.tree >= 0)
      this.resort.forest?.shake?.(t.tree, clamp(speed / 9, 0.15, 1), Math.atan2(-e.normal.z, -e.normal.x));
    r.hit(speed, e);
    if (!down && !r.crash) this.contact(e);
  }
  /** Through the rider's goggles: steady gaze down the line, the body and board moving underneath. */
  #goggles(dt) {
    const { cam, rider: r } = this,
      speed = r.vel.length(),
      g = this.ground.surface(r.pos.x, r.pos.z, 0);
    this.idle += dt;
    if (this.idle > 1.8 && speed > 3) {
      this.yaw *= 1 - ease(1.6, dt);
      this.pitch *= 1 - ease(1.6, dt);
    }
    this.figure.eye(this.eyes);
    const want = speed > 1.5 && !this.ride ? r.vel.clone().normalize() : r.forward(V()),
      turn = r.forward(V());
    if (turn.dot(want) < 0) turn.negate();
    want.lerp(turn, 0.25);
    want.y = want.y * 0.62 - 0.1;
    this.gaze.lerp(want.normalize(), ease(4.2, dt)).normalize();
    // Knees and neck soak up most of it: a fine chatter on hard snow, almost none in powder, a soft dip on landing.
    const rough = r.grounded && !this.ride ? Math.min(speed / 16, 1) * (0.25 + 0.75 * g) * (0.5 + r.skid) : 0,
      t = this.time,
      n = (a, b, c) => (Math.sin(t * a) + Math.sin(t * b + 1.3) + Math.sin(t * c + 4.1)) / 3;
    this.shake += (rough - this.shake) * ease(8, dt);
    const hit = r.grounded && this.wasAir ? Math.min(Math.max(r.g - 1, 0) * 0.45, 2.4) : 0;
    this.wasAir = !r.grounded;
    this.joltV += hit * 0.55 - (this.jolt * 210 + this.joltV * 19) * dt;
    this.jolt += this.joltV * dt;
    this.bank += (-r.edge * Math.min(speed / 12, 1) * 0.11 - this.bank) * ease(4, dt);
    const h = Math.atan2(this.gaze.x, -this.gaze.z) - this.yaw,
      p = clamp(Math.asin(clamp(this.gaze.y, -1, 1)) + this.pitch, -1.4, 0.6);
    const level = clamp((p + 0.75) / 0.5, 0, 1);
    if (this.figure.ahead) this.figure.ahead.value = this.pitch > -0.42 ? 1 : 0;
    cam.position.copy(this.eyes);
    cam.position.x += Math.sin(h) * 0.24 * level;
    cam.position.z -= Math.cos(h) * 0.24 * level;
    cam.position.y += 0.09 * level - this.jolt * 0.35;
    const floor = this.ground.height(cam.position.x, cam.position.z) + 0.35;
    if (cam.position.y < floor) cam.position.y = floor;
    cam.rotation.set(
      p - this.jolt * 0.32 + n(61, 83, 47) * 0.0042 * this.shake,
      -h + n(53, 71, 39) * 0.0026 * this.shake,
      this.bank + r.stumbleSide * r.stumble * 0.09 * Math.sin(t * 7.5),
      'YXZ',
    );
    // Falling, the horizon goes round with his head, most of the way and never in jerks. It levels out while he gets up.
    const body = this.figure.ragdoll,
      goes = this.falling && body.phase !== 'rise' ? 0.66 : 0;
    this.tumble += (goes - this.tumble) * ease(goes ? 6 : 2.2, dt);
    if (this.tumble > 0.005) {
      this.#turned.copy(this.figure.world[15].q).multiply(SIDEWAYS);
      this.headed.slerp(this.#turned, ease(8, dt));
      cam.quaternion.slerp(this.headed, this.tumble);
    } else this.headed.copy(cam.quaternion);
    this.peer += ((this.strapping ? this.peers : 0) - this.peer) * ease(5, dt);
    if (this.peer > 0.005) {
      // the top of the picture is where his toes point, as for anyone who looks at their own feet
      const toes = V().set(1, 0, 0).applyQuaternion(this.figure.world[13].q).setY(0);
      cam.position.addScaledVector(toes, 0.13 * this.peer); // bent over, the eyes are well in front of the collar
      cam.quaternion.slerp(this.#turned.setFromRotationMatrix(DOWN.lookAt(cam.position, this.boot, toes)), this.peer);
      if (this.peer > 0.3 && this.figure.ahead) this.figure.ahead.value = 0;
    }
    this.dir.copy(this.gaze);
    if (Math.abs(cam.fov - LENS) > 0.05) {
      cam.fov += (LENS - cam.fov) * ease(6, dt);
      cam.updateProjectionMatrix();
    }
  }
  #camera(dt) {
    if (this.first) return this.#goggles(dt);
    const speed = this.rider.vel.length();
    this.idle += dt;
    if (this.idle > 1.6 && speed > 3) {
      this.yaw *= 1 - ease(1.4, dt);
      this.pitch *= 1 - ease(1.4, dt);
    }
    this.chase.update(this, dt, LENS);
  }
}
