import * as THREE from 'three/webgpu';
import { Walker } from './walker.js';
import { Hands } from './handsnow/hands.js';
import { Rider } from './rider.js';
import { stony } from './surface/surface.js';
import { CRAFTS } from './crafts/index.js';
import { Figure, shoulderAhead, sleeveOpen, deckSeen, pastCollar } from './figure.js';
import { BOARD } from './motion/skeleton.js';
import { EYE as ON_BOARD } from './motion/ride.js';
import { bent, lens } from './motion/ski.js';
import { obstacles } from './motion/obstacles.js';
import { OUT, IN } from './motion/strap.js';
import { OUT as SKIS_OUT, IN as SKIS_IN } from './motion/bindings.js';
import { urge } from './motion/fall.js';
import { Chase } from './chase.js';
import { Input } from './input.js';
import { settings } from './settings.js';
import { Neck, recoil } from './recoil.js';
import { Rumble, TOUCH } from './rumble.js';
import { Wing, HIPS } from './wing/wing.js';
import { Ropes } from './wing/ropes.js';
import { Follow } from './wing/follow.js';
// The lens of a helmet camera, solved from landmarks in its film: 71 degrees up and down, 109 across on a wide screen.
// A narrower one works like a zoom: it pulls the far things in and cuts away the slope you stand on.
const LENS = 71;
settings.define({ 'ride.craft': 'board' }); // what he rode last (src/crafts/)
const GATHER = 0.32; // s: how long he bends his knees before he leaps from standing
const V = () => new THREE.Vector3(),
  ease = (r, dt) => 1 - Math.exp(-r * dt),
  DT = 1 / 120,
  STEPS_OFF = 6.5, // m/s: faster than that nobody gets off a board and stays on his feet
  clamp = THREE.MathUtils.clamp;
const DOWN = new THREE.Matrix4();
const SIDEWAYS = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2); // from a head, which looks along +X, to a camera
export class Play {
  input = new Input();
  keys = this.input.keys;
  motors = new Rumble(this.input);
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
    this.rider.mount(CRAFTS[settings.get('ride.craft')] ?? CRAFTS.board); // as he rode last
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
    const afoot = (this.afoot = tracks.wobble?.onFoot(ground) ?? ground); // he stands on the drifts one sees
    this.figure.lies = tracks.wobble?.lying(ground) ?? null; // and falls on them
    this.walker = new Walker(afoot);
    this.hands = new Hands({ ground: afoot, walker: this.walker, figure: this.figure, tracks }); // snow he takes in his hands
    this.walking = false;
    let ropes = null; // laid out the first time he flies near one
    this.wing = new Wing({ ground, lies: this.figure.lies ?? ground, solid: this.figure.obstacles, forest: () => resort?.forest, ropes: () => (ropes ??= resort?.strands && new Ropes(resort.strands, resort.masts)) });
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
    });
    dom.addEventListener('click', e => !this.replaying && e.pointerType !== 'touch' && dom.requestPointerLock?.());
    // On foot the buttons are his hands. The very first click only catches the mouse.
    dom.addEventListener('mousedown', e => {
      if (!this.walking || this.suited || document.pointerLockElement !== dom) return;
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
      if (this.walking && !this.paused) this.#size(-e.deltaY * 0.0022);
    }, { passive: true });
    const letGo = () => (this.hands.input.main = this.hands.input.other = false);
    addEventListener('blur', letGo);
    document.addEventListener('pointerlockchange', () => document.pointerLockElement !== dom && letGo());
    addEventListener('mousemove', e => {
      if (document.pointerLockElement === dom) this.look(e.movementX * 0.0026 * this.quick.mouse, e.movementY * 0.002 * this.quick.mouse);
    });
    settings.on('controls.mouse', v => (this.quick.mouse = v));
    settings.on('controls.stick', v => (this.quick.stick = v));
    settings.on('controls.flip', v => (this.quick.over = v ? -1 : 1));
  }
  quick = { mouse: 1, stick: 1, over: 1 }; // how fast he looks round, and whether up is down
  paused = false;
  falling = false; // the body, not the board, decides where he goes
  slow = 0; // seconds of stretched time left after a hard hit
  chooses = null; // (x, y): while the wheel is open the mouse points there
  ponders = 0; // 0..1: he chooses what to go by, and the world waits for him (src/ui/wheel.js)
  flicked = null; // (pole, 0..1) for the sound
  heard = null; // ({ point, normal, force, speed, part, material }) for sound and snow
  /** Time stands almost still for a blink when it really hurts. The world asks this how long its next moment lasts. */
  pace(dt) {
    if (this.paused) return dt;
    dt *= 1 - 0.8 * this.ponders;
    if (!(this.slow > 0)) return dt;
    this.slow = Math.max(this.slow - dt, 0);
    return dt * (1 - 0.72 * Math.min(this.slow / 0.22, 1));
  }
  rumble(strong, weak, ms) {
    this.motors.hit(strong, weak, ms);
  }
  /** What the hands feel the whole time: the pull of a pressed turn, the grain of hard snow under the edge, a board that slides. Straight on: nothing. */
  #tremble(dt) {
    if (!this.motors.on) return;
    if (this.heaved) this.rumble(0.30 * this.heaved, 0.06 * this.heaved, 120 + 80 * this.heaved);
    if (this.knocked) this.rumble(0.42 * this.knocked, 0.16 * this.knocked, 40 + 40 * this.knocked);
    const r = this.rider,
      v = r.vel.length(),
      on = r.grounded && !this.ride && !this.walking && !this.falling,
      fast = on ? Math.min(v / 14, 1) : 0,
      lean = Math.min(Math.abs(r.edge) / 0.9, 1),
      hard = fast && r.under.firm;
    this.motors.feel(
      dt,
      fast * 0.3 * lean * clamp((r.g - 1.1) / 1.5, 0, 1) + (on ? 0.35 * r.stumble : 0),
      fast * (lean * (0.06 + 0.16 * hard) + r.skid * (0.14 + 0.16 * hard)) + (on ? 0.5 * r.rattle : 0),
      fast * 0.35 * r.skid * Math.min(r.input.brake, 1),
    );
  }
  /** Something of the rider met something of the mountain. The one place all impacts pass through. */
  contact(e) {
    const k = clamp(e.speed / 11, 0, 1) * (e.part === 'hand' || e.material === 'branch' ? 0.35 : 1);
    this.chase.knock(k * 0.6, e.normal.x * Math.cos(this.rider.heading) + e.normal.z * Math.sin(this.rider.heading));
    this.joltV += k * 0.8;
    if (k > 0.12) this.rumble(k, 0.5 * k, 80 + 160 * k);
    // where rock shows through, it is rock he hits
    if ((e.material === 'powder' || e.material === 'piste') && stony(this.ground, e.point.x, e.point.z) > 0.55)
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
      r.pos.copy(b.center);
      r.pos.y = this.ground.height(r.pos.x, r.pos.z);
      r.vel.copy(b.velocity);
      r.crash = 0.4;
      r.skid = r.edge = 0;
      return;
    }
    this.falling = false;
    this.tracks.wobble?.stood(b.center.x, b.center.z);
    if (this.suited) {
      // no board that waits for him: he stands up on his feet and goes on
      const yaw = b.heading + 1.2;
      this.walking = true;
      this.walker.place(b.center.x, b.center.z, yaw);
      this.walker.pitch = -0.12;
      r.pos.copy(this.walker.pos);
      r.vel.set(0, 0, 0);
      this.at.copy(r.pos);
      this.outside = !this.first;
      return this.#fly(0.7);
    }
    r.place(b.center.x, b.center.z, b.heading, 0);
    r.vel.copy(b.velocity);
    r.strain = 0.35;
    this.#pose(this.curQ);
    this.prevQ.copy(this.curQ);
    this.q.copy(this.curQ);
    this.prev.copy(r.pos);
    this.at.copy(r.pos);
    this.chase.hop.add(was).sub(this.at);
  }
  ride = null;
  first = false;
  shake = 0;
  swings = 1; // how much the camera shakes and swings, 0..1: the player's choice (src/ui/choices.js)
  jolt = 0;
  /** How hard the ground has just knocked against the board, 0..1: a mound (src/wobble/bumps.js) or a stone (`struck` in src/rider.js). */
  get knocked() {
    return this.falling || this.ride || this.walking || this.flying ? 0 : Math.max(this.tracks.wobble?.bumps.knock ?? 0, this.rider.struck);
  }
  /** A rounded rise has just pressed his legs together, 0..1. */
  get heaved() {
    return this.falling || this.ride || this.walking || this.flying ? 0 : (this.tracks.wobble?.bumps.heave ?? 0);
  }
  joltV = 0;
  eyes = V();
  neck = new Neck();
  peers = 0;
  peer = 0; // how much he looks at his boots
  boot = V();
  own = 0; // how much the picture is that of his helmet camera while riding
  bowed = 0; // on skis: how far he is bent down, 0..1
  past = new THREE.Vector3(); goal = new THREE.Vector3(); // m: how far it has gone past his collar while he looks down
  lead = 0; // m: how far that camera has gone forward, so that his own shoulders stay out of the picture
  tumble = 0; // how much of the first-person view is his head in a fall
  headed = new THREE.Quaternion();
  #turned = new THREE.Quaternion();
  gaze = V();
  bank = 0;
  behind = false; // on foot he wants to be seen from behind
  whole = 0; // 0..1: how far he has come to look down at himself
  outside = false; // and is
  toggleView() {
    if (this.walking && !this.suited) return void (this.behind = !this.behind);
    if (this.walking) return void ((this.first = !this.first), (this.behind = !this.first), this.neck.fresh()); // in the suit he is seen on his feet as in the air
    this.first = !this.first;
    this.neck.fresh();
    this.figure.headless(this.first);
    this.fresh = this.follow.fresh = true;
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
    if (this.ride || this.falling || this.flying || this.strapping) return;
    if (!this.walking) {
      if (r.vel.length() > 4 || !r.grounded) return;
      this.strapping = { out: true, t: 0 };
      return;
    }
    this.#aboard(0.9);
    this.#flight.near = this.rider.craft === CRAFTS.skis;
    this.strapping = { out: false, t: 0 };
  }
  /** From his feet on to the board or the skis. long: s the view takes from the one place to the other. */
  #aboard(long) {
    // Nobody straps in pointing down the hill: the board goes across it, and he keeps facing the way he stands.
    const w = this.walker,
      n = this.ground.normal(w.pos.x, w.pos.z, V()),
      fall = Math.atan2(n.x, -n.z),
      heading = Math.hypot(n.x, n.z) > 0.12 ? fall + (this.rider.craft === CRAFTS.board ? (Math.cos(w.yaw - fall) < 0 ? 1.45 : -1.45) : Math.sin(w.yaw - fall) < 0 ? -1.45 : 1.45) : this.rider.craft === CRAFTS.board ? w.yaw - 1.2 : w.yaw,
      look = w.yaw;
    this.#fly(long);
    this.walking = false;
    this.#suit(false);
    this.hands.clear();
    const side = this.rider.craft === CRAFTS.skis && long > 0.5 ? (n.x * Math.cos(heading) + n.z * Math.sin(heading) < 0 ? -0.42 : 0.42) : 0; // he lays the skis down below him and steps over on to them
    this.start(w.pos.x + side * Math.cos(heading), w.pos.z + side * Math.sin(heading), heading, 0);
    if (this.rider.craft === CRAFTS.skis && this.tracks.wobble) this.tracks.wobble.carried = null; // laid down here, not come here gliding: at once as high as the snow of this place
    this.figure.root.visible = true;
    this.stats.age = 0;
    this.yaw = Math.atan2(Math.sin(heading - look), Math.cos(heading - look)); // the view stays where the player looked
    this.idle = 0;
  }
  // What he goes by. One key, held, opens the wheel (src/ui/wheel.js); what he points at he wears at once, no straps, no loading.
  suited = false; // he wears the suit he flies in, on his feet as in the air
  flying = false; // the air carries him (src/wing/)
  follow = new Follow();
  aired = []; // what happened in the air in this picture (`events` in src/wing/wing.js): for snow, sound and cloth
  get gear() {
    return this.suited ? 'suit' : this.walking ? 'walk' : this.rider.craft.name;
  }
  /** Can he change now? Not in a lift, a fall or a flight, and not with his hands in the snow. */
  get changes() {
    const r = this.rider;
    if (this.ride || this.falling || this.flying || this.strapping) return false;
    return this.walking ? !this.hands.busy : r.vel.length() < STEPS_OFF || !r.grounded;
  }
  /** 'walk', 'suit' or a craft ('board', 'skis'), now. False: not here. */
  wear(gear) {
    const { rider: r, walker: w } = this, was = this.gear;
    if (gear === was || !this.changes) return false;
    if (was in CRAFTS && !r.grounded) return gear === 'suit' && this.#spread();
    if (gear in CRAFTS) {
      r.mount(CRAFTS[gear]);
      settings.set('ride.craft', gear);
      if (this.walking) this.#aboard(0.4);
    } else {
      this.#fly(0.4);
      if (was in CRAFTS) {
        w.land(r.pos.x, r.pos.z, Math.atan2(this.dir.x, -this.dir.z), r.vel); // he steps off and runs out what way he still had
        w.pitch = -0.12;
        this.walking = true;
        this.yaw = this.pitch = 0;
      }
      this.#suit(gear === 'suit');
    }
    this.figure.root.visible = true;
    this.stats.age = 0;
    this.wing.events.push({ type: 'wear', gear });
    return true;
  }
  #suit(on) {
    if (on === this.suited) return;
    this.suited = this.figure.bare = on;
    this.walker.quick = on ? 1.3 : 1;
    this.hands.clear();
    this.runUp.length = 0;
    if (on) (this.lookedAt = this.behind), (this.behind = !this.first);
    else this.behind = this.lookedAt ?? false;
  }
  /** High in the air with the board under his feet: he lets it go and lies down on the air, if there is enough of it below him. */
  #spread() {
    const r = this.rider, v = r.vel, from = this.safe.at(-1), way = Math.atan2(v.x, -v.z);
    if (this.wing.edge(r.pos, way, Math.hypot(v.x, v.z)) < 6) return false;
    this.#suit(true);
    this.wing.take(V().copy(r.pos).setY(r.pos.y + HIPS), v, way, from && { x: from.x, z: from.z, yaw: from.h });
    this.wing.events.push({ type: 'wear', gear: 'suit' });
    this.#aloft(0.5);
    return true;
  }
  runUp = []; // the last metres he ran, for one key back
  #aloft(long) {
    this.#fly(long);
    this.walking = false;
    this.flying = true;
    this.follow.fresh = true;
    this.yaw = this.pitch = this.stats.age = 0;
    Object.assign(this.rider, { grounded: false, crash: 0, stumble: 0, strain: 0, flip: 0, edge: 0, skid: 0 });
  }
  gathers = 0; // s: how long he has been bending his knees for a leap from standing
  /** On his feet in the suit: running over an edge that is high enough he leaps, and one key leaps anywhere. */
  #leaps(dt) {
    const w = this.walker, run = this.runUp, last = run.at(-1);
    if (!last || Math.hypot(w.pos.x - last.x, w.pos.z - last.z) > 1) {
      run.push({ x: w.pos.x, z: w.pos.z, yaw: w.yaw });
      if (run.length > 9) run.shift();
    }
    const key = this.manual ? this.wants : !this.chooses && this.input.hit('leap'), v = w.speed;
    this.wants = false;
    // Standing he gathers himself first, down in the knees and his arms behind him, and goes with all of it at once. Out of a run he just goes.
    if (this.gathers || (key && v < 1.2)) {
      w.gather = Math.min((this.gathers += dt) / GATHER, 1);
      if (w.gather < 1) return false;
    } else if (!key && (this.chooses || !(v > 3 && w.input.y > 0.3 && this.wing.lip(w.pos, Math.atan2(w.vel.x, -w.vel.z), v, dt)))) return false;
    this.gathers = w.gather = 0;
    this.wing.leap(w.pos, w.vel, w.yaw, { ...run[0] });
    run.length = 0;
    this.rumble(0.15, 0.3, 80);
    this.#aloft(0.55);
    return true;
  }
  #pulls = 0; // s: he reached for the canopy a moment too early
  /** One picture of flying. */
  #soar(dt, begins) {
    const { wing, walker: w, rider: r, input: pad, resort } = this, i = wing.input, f = wing.flight, forest = resort?.forest;
    this.acc = 0;
    if (!this.manual) {
      i.pitch = pad.axis('flatten', 'dive');
      // Under the canopy the brake is what lands him: a finger still on the other key must not take it away.
      if (f.chute) i.pitch = -pad.value('flatten') || i.pitch;
      i.bank = pad.axis('bankLeft', 'bankRight');
      i.brake = pad.value('airBrake');
      i.fine = pad.fine || pad.by !== 'keys';
      if (begins) this.#pulls = 0;
      else {
        if (pad.hit('dodgeLeft')) wing.dodge(-1);
        if (pad.hit('dodgeRight')) wing.dodge(1);
        if (pad.hit('chute')) this.#pulls = 0.5;
        if (this.#pulls > 0 && (wing.pull() || (this.#pulls -= dt) <= 0)) this.#pulls = 0;
      }
    }
    const end = wing.update(dt);
    r.pos.copy(wing.at);
    r.vel.copy(wing.vel);
    r.heading = f.heading;
    r.normal.set(0, 1, 0);
    this.at.copy(wing.at);
    if (this.first && !end) this.follow.looks(this, wing, dt);
    this.aloft(dt);
    if (forest && f.air < 45) forest.pass?.(this.at, r.vel.x, r.vel.z);
    for (const e of wing.events) {
      if (e.type === 'graze') this.#grazes(e);
      else if (e.type === 'bough') forest?.shake?.(e.tree, clamp(0.15 + e.deep * f.speed * 0.03, 0, 1), Math.atan2(r.vel.z, r.vel.x));
      else if (e.type === 'knock') this.contact({ ...e, force: 80 * e.speed, material: e.material ?? 'rock' });
      else if (e.type === 'full') this.chase.knock(0.55, 0), this.rumble(0.55, 0.4, 180);
      else if (e.type === 'pass') this.rumble(0.25 * clamp(1 - e.near / 5, 0, 1), 0.35, 90);
    }
    if (this.motors.on) this.motors.feel(dt, 0.35 * f.strain * (wing.stage === 'chute' ? 0 : 1), 0.22 * wing.skim, 0);
    if (!end) {
      this.first ? this.follow.eyes(this, wing, dt, LENS) : this.follow.behind(this, wing, dt, LENS);
      this.#land(dt);
      return;
    }
    this.flying = false;
    if (end.type === 'crash') {
      this.fresh = true;
      this.neck.fresh();
      this.gaze.copy(this.dir);
      this.#fall(end);
      this.figure.update(r, this.at, this.q, 0, this.time);
      this.#camera(dt);
      return;
    }
    w.land(end.pos.x, end.pos.z, end.yaw, end.vel);
    w.pitch = -0.14;
    this.walking = true;
    this.outside = !this.first;
    this.yaw = this.pitch = 0;
    this.stats.age = 0;
    this.#fly(end.hop ? 0.4 : 0.7);
    this.chase.knock(clamp(end.into / 9, 0, 0.5), 0);
    this.rumble(0.15 + 0.08 * end.into, 0.3, 90);
    this.acc = dt;
    this.#walk(dt);
    this.#land(dt);
  }
  /** His body as the air holds it now. */
  aloft(dt) {
    const { wing } = this, f = wing.flight;
    this.figure.ground ??= this.ground; // who began on foot has never ridden, and without it no fall begins
    this.figure.updateFly({ p: wing.at, q: wing.pose.q, vel: wing.vel, wind: clamp(f.speed / 45, 0, 1) }, o => wing.pose.wish(o, f, { stage: wing.stage, lands: wing.lands, open: wing.open, time: this.time }), dt, this.time);
  }
  /** He brushes over the snow with his chest or a glove: heard and felt, a few times a second, not at every one of the hundred pictures. */
  #grazes(e) {
    if ((this.quiet = (this.quiet ?? 0) - 0.03) > 0) return;
    this.quiet = 0.09;
    this.contact({ point: e.point, normal: e.normal, speed: 1.5 + e.into, force: 60 * (1 + e.into), part: e.part, material: 'powder' });
  }
  /** Back to where he leapt, a few steps before the edge. */
  again() {
    const f = this.wing.from;
    if (!this.suited || !f || this.ride) return false;
    this.#afoot();
    this.walker.place(f.x, f.z, f.yaw);
    this.walker.pitch = -0.12;
    this.hands.clear();
    this.slow = this.jolt = this.joltV = this.shake = this.tumble = this.bank = this.yaw = this.pitch = 0;
    this.trip = { m: 0, drop: 0, t: 0 };
    this.stats.age = 0;
    this.runUp.length = 0;
    this.wing.events.push({ type: 'back' });
    return true;
  }
  /** Out of the air, or out of the snow, on to his feet, in the suit. */
  #afoot() {
    this.wing.stop();
    if (this.falling || this.figure.ragdoll.active) this.figure.reset();
    this.strapping = null;
    this.flying = this.falling = false;
    this.walking = true;
    this.outside = !this.first; // no slow way of the view from where he was
    this.#flight = null;
    this.figure.root.visible = true;
  }
  /** near: his head stays where it is, and he goes on seeing his own legs. */
  #fly(long) {
    this.#flight = { p: this.cam.position.clone(), q: this.cam.quaternion.clone(), t: 0, long };
  }
  #land(dt) {
    const f = this.#flight,
      c = this.cam;
    if (f && (f.t += dt / f.long) >= 1) this.#flight = null;
    const g = this.figure, whole = on => (on = on && this.walking) !== g.outside && ((g.outside = on), g.headless(this.first));
    g.seen = false;
    if (!this.walking) this.outside = false;
    if (!this.#flight) return void whole(this.outside);
    f.p.addScaledVector(this.rider.vel, dt); // it goes along with him
    if (this.first && this.figure.ahead && !f.near) this.figure.ahead.value = 1; // passing through his own shoulder shows nothing
    const smooth = THREE.MathUtils.smoothstep, s = f.t * f.long, stoops = this.first && f.near && this.walking, k = stoops ? smooth(s, 0.55, f.long) : f.t * f.t * (3 - 2 * f.t);
    if (stoops) { // he bends down for his skis and his eyes go with him: left where they were they looked down on his own helmet
      const eye = this.figure.eye(V()), y = this.walker.yaw;
      eye.x += 0.1 * Math.sin(y); eye.z -= 0.1 * Math.cos(y);
      c.position.lerpVectors(eye.lerp(c.position, smooth(s, 1.1, f.long)), f.p, 1 - smooth(s, 0, 0.3));
    } else c.position.lerpVectors(f.p, c.position, k);
    c.quaternion.copy(f.q.clone().slerp(c.quaternion, k));
    if (stoops) c.updateMatrixWorld(), c.position.add(pastCollar(c, this.figure.world, this.walker.yaw, V()).multiplyScalar(smooth(s, 0, 0.3) * (1 - smooth(s, 1.1, f.long)))); // never down his open collar
    this.figure.seen = !(this.first && f.near) && c.position.distanceTo(this.figure.eye(V())) > 0.42; // his head is there until the view arrives in it
    whole(g.seen);
  }
  /** Bent over the bindings. Returns true while the board has to wait for him. */
  #strap(dt) {
    const s = this.strapping,
      r = this.rider,
      on = r.craft === CRAFTS.skis,
      long = s?.out ? (on ? SKIS_OUT : OUT) : on ? SKIS_IN : IN;
    if (!s) return ((this.figure.buckled = null), false);
    // Whoever is in a hurry holds a key.
    const waits = s.out && !(on && s.t) && r.vel.length() >= (on ? 0.4 : 1.2); // skis open only when he stands: his boots go to places on the snow
    s.rides = on && waits; // till then he rides, and sees himself ride
    if (!waits) s.t += dt * (r.input.tuck || r.input.steer || r.input.jump ? 1.5 : 1);
    if (on && s.out && !waits) r.vel.multiplyScalar(Math.exp(-14 * dt));
    Object.assign(r.input, { steer: 0, tuck: 0, brake: 1, jump: false, pitch: 0, slide: 0, slideBrake: 0, tweak: 0 });
    this.figure.buckled = s.rides ? null : s;
    // Through his own eyes: at the boot he works on, then at the other one, and up again when it is done.
    this.peers = s.t > 0.12 && s.t < (s.out ? long : long - 0.4) ? 1 : 0;
    this.boot.lerpVectors(
      this.figure.world[1].p,
      this.figure.world[2].p,
      THREE.MathUtils.smoothstep(s.t, s.out ? 0.62 : 1.3, s.out ? 0.95 : 1.6),
    );
    if (s.t < long) return !s.out;
    this.strapping = null;
    if (s.out) {
      this.#fly(on ? 1.7 : 0.8);
      this.#flight.near = on;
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
      const y = Math.atan2(this.dir.x, -this.dir.z), at = this.figure.buckled && r.craft === CRAFTS.skis ? this.figure.stands(V()) : r.pos; // he has stepped off beside them
      w.place(at.x, at.z, y);
      w.pitch = -0.12;
      this.walking = true;
    } else {
      this.walking = false;
      this.#suit(false);
      this.hands.clear();
      this.start(w.pos.x, w.pos.z, w.yaw, 1.5);
    }
    this.figure.root.visible = true;
    this.stats.age = 0;
  }
  footprint(e) {
    if (e.type === 'step' && !e.bare) this.tracks.wobble?.boot(e.x, this.afoot.height(e.x, e.z) - e.depth, e.z, Math.PI - e.heading, e.side < 0);
  }
  /** Keys and pad become hands: trigger and left button take and throw, the others pull, kneel down, make a ball and pat. */
  #handle(w) {
    const i = this.hands.input, pad = this.input, was = (this.padWas ??= {});
    for (const [act, k] of [['take', 'main'], ['pull', 'other']]) {
      const now = pad.value(act) > 0.3; // the mouse holds the same two: only a change on the pad counts
      if (now && !was[k]) i[k + 'Hit'] = true;
      if (now !== !!was[k]) i[k] = now;
      was[k] = now;
    }
    for (const act of ['kneel', 'ball', 'trim']) if (pad.hit(act)) i[act + 'Hit'] = true;
    i.pack = pad.value('pat') > 0.3;
    i.dig = pad.value('dig') > 0.3;
    i.side = w.input.x;
    i.walk = w.input.y;
  }
  /** The wheel, or a shoulder button and the stick: a finger or the whole hand, or the tilt of what he presses in. */
  #size(k) {
    const H = this.hands;
    if (H.trim?.kind) H.trim.turn = clamp(H.trim.turn + k, -1.6, 1.6);
    else if (H.mode === 'kneel') H.size = clamp(H.size * Math.exp(k), 0.35, 1.7);
  }
  runs = false;
  #walk(dt) {
    const w = this.walker,
      pad = this.input;
    if (!this.manual && !this.chooses) {
      w.input.x = pad.axis('sideLeft', 'sideRight');
      w.input.y = pad.axis('behind', 'ahead');
      // On a pad one press starts him running, until the stick comes back: nobody holds a stick down and pushes it.
      const go = Math.hypot(w.input.x, w.input.y);
      if (pad.hit('run', 'pad')) this.runs = !this.runs;
      if (go < 0.35) this.runs = false;
      w.input.run = pad.value('run') > 0.3 || this.runs;
      const x = pad.axis('lookLeft', 'lookRight') * dt, y = pad.axis('lookUp', 'lookDown') * dt, { stick, over } = this.quick;
      if (!this.suited && pad.value('size') > 0.3 && (this.hands.mode === 'kneel' || this.hands.trim?.kind)) this.#size(-y * 1.6);
      else if (this.hands.mode === 'kneel') (this.hands.input.x += x * 1.2 * stick), (this.hands.input.y += y * 1.1 * stick);
      else (w.yaw += x * 2.6 * stick), (w.pitch = clamp(w.pitch - y * 1.7 * stick * over, -1.45, 1.3));
      if (!this.suited) this.#handle(w);
    }
    w.swings = this.swings;
    const { events } = this.hands, before = events.length;
    this.hands.update(dt);
    for (let i = before; i < events.length; i++) {
      const e = events[i], t = e.type === 'throw' ? TOUCH.squeeze : TOUCH[e.what];
      if (t) this.rumble(t[0] * (0.4 + e.force), t[1] * (0.4 + e.force), t[2]);
    }
    if (this.hands.busy) w.input.x = w.input.y = 0;
    else if (this.hands.mode === 'roll') this.hands.roll.steer(w, dt);
    const from = this.cam.position.clone(), turned = this.cam.quaternion.clone(); // the last picture
    // On foot the last piece of time is never left over: at a run 1/120 s is four centimetres, and the picture would shake.
    for (let n = Math.ceil(this.acc / DT - 1e-6), h = this.acc / n; n > 0; n--) {
      w.step(h);
      this.resort.collide(w);
    }
    this.acc = 0;
    this.hands.walkInto(w);
    this.figure.thrown = false;
    if (this.figure.ahead) this.figure.ahead.value = this.hands.knees.v > 0.25 || this.hands.bow.v > 0.25 ? 2 : 0; // bent over his work he sees sleeves and gloves, not the inside of his collar
    this.figure.updateWalk(w, dt, this.time, this.rider.craft === CRAFTS.skis);
    this.hands.settle(dt);
    this.steps.length = 0;
    for (const e of w.events) {
      this.steps.push(e);
      this.footprint(e);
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
    // From behind, as long as his hands do not work with the snow and there is room for the lens.
    const was = this.outside, idle = this.behind && this.hands.idle && this.hands.knees.v < 0.05;
    if (idle && (this.cramped = Math.max((this.cramped ?? 0) - dt, 0)) === 0) {
      const eye = V().copy(c.position), q = c.quaternion.clone();
      this.outside = this.chase.foot(this, dt, !was);
      if (!this.outside) c.position.copy(eye), c.quaternion.copy(q), (this.cramped = 0.5);
    } else this.outside = false;
    if (was !== this.outside) this.#flight = { p: from, q: turned, t: 0, long: 0.45 };
    this.dir.set(Math.sin(w.yaw), 0, -Math.cos(w.yaw));
    if (Math.abs(c.fov - LENS) > 0.05) {
      c.fov += (LENS - c.fov) * ease(4, dt);
      c.updateProjectionMatrix();
    }
  }
  toggleLift() {
    if (this.flying || (this.walking && !this.nearLift)) return;
    if (this.walking && this.suited) (this.walking = false), this.hands.clear(), this.rider.place(this.walker.pos.x, this.walker.pos.z, this.walker.yaw, 0); // the suit goes up with him
    else if (this.walking) this.toggleWalk();
    if (this.ride) return this.leaveLift(true);
    const l = this.nearLift;
    if (l) {
      const room = this.resort.room(l);
      this.ride = { lift: l, room, s: room?.from ?? 0, v: 0 };
      this.fresh ||= !!room;
      this.rider.vel.set(0, 0, 0);
      this.pitch = -0.1;
      this.rumble(0.22, 0.2, 150); // the seat takes him
    }
  }
  leaveLift(drop) {
    const l = this.ride;
    this.ride = null;
    if (!l || !drop) return;
    this.rumble(0.15, 0.2, 110);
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
    if (this.input.value('hurry') && l.v > 1.5) {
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
    if (this.input.value('hurry') && l.v > 1.5) {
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
        if (!this.walking) this.toggleWalk();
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
    if (this.chooses) return this.chooses(x, y);
    if (this.walking) {
      const w = this.walker, h = this.hands;
      if (h.mode === 'kneel') {
        h.input.x += x * 0.7; // the mouse is his hands, the view goes after them
        h.input.y += y * 0.8;
        return;
      }
      h.moved = true;
      w.yaw += x * 0.85;
      w.pitch = clamp(w.pitch - y * this.quick.over, -1.45, 1.3);
      return;
    }
    this.yaw -= x;
    this.pitch = clamp(this.pitch - y * this.quick.over, this.first ? -1.4 : -0.7, 0.9);
    this.idle = 0;
  }
  begun = null; // where he was last put on the snow: a run begins there (src/ghost/)
  ready = false; // he stands at the beginning and waits for a key
  start(x, z, heading, v = 3, on = false) {
    this.strapping = null;
    if (this.suited && !this.walking && !this.ride) this.#afoot();
    if (this.walking) {
      this.walker.place(x, z, heading);
      return;
    }
    if (this.figure.ragdoll.active || this.rider.pos.distanceToSquared(this.at.set(x, this.rider.pos.y, z)) > 9)
      this.figure.reset();
    this.rider.place(x, z, heading, v);
    this.ready = false;
    if (!on) this.begun = { x, z, heading };
    this.falling = false;
    this.fresh = true;
    this.neck.fresh();
    this.#pose(this.curQ);
    this.prevQ.copy(this.curQ);
    this.prev.copy(this.rider.pos);
    this.rider.forward(this.dir);
  }
  rewind() {
    const p = this.safe.at(-3) ?? this.safe[0];
    if (!p) return;
    this.safe.length = Math.max(this.safe.length - 2, 1);
    this.start(p.x, p.z, p.h, 3, true);
  }
  /** Back to where this run began, whatever he is doing: standing, board on, nothing carried over. */
  restart({ x, z, heading }) {
    this.start(x, z, heading, 0);
    this.safe.length = 0;
    this.slow = this.jolt = this.joltV = this.shake = this.tumble = this.peer = this.bank = 0;
    this.yaw = this.pitch = 0;
    this.gaze.copy(this.dir);
    this.trip = { m: 0, drop: 0, t: 0 };
    this.#flight = null;
    this.ready = true;
  }
  stale = { l: false, r: false };
  #input(dt) {
    if (this.manual || this.chooses) return; // the fingers point at something on the wheel, and he goes on with what he did
    const i = this.rider.input,
      up = !this.rider.grounded,
      pad = this.input,
      lt = pad.value('brake', 'pad') > 0.3,
      rt = pad.value('tuck', 'pad') > 0.3;
    i.steer = pad.axis('left', 'right');
    i.tuck = pad.value('tuck');
    i.brake = pad.value('brake');
    // Space, or A: hold to crouch, let go to jump. In the air it takes hold of the board. The two triggers grab as well, pressed anew: he who let it run over a bump did not ask for a grab.
    this.stale.l = lt && (!up || this.stale.l);
    this.stale.r = rt && (!up || this.stale.r);
    const left = lt && !this.stale.l,
      right = rt && !this.stale.r;
    i.jump = !!(pad.value('jump') > 0 || left || right);
    i.grab = left
      ? 'melon'
      : right
        ? 'indy'
        : pad.value('tuck', 'keys')
          ? 'nose'
          : pad.value('brake', 'keys')
            ? 'tail'
            : i.steer < -0.3
              ? 'melon'
              : 'indy';
    // Flips need a jump that was meant and a fresh press. Holding W over a bump must never throw the rider on their head.
    const ky = pad.axis('back', 'front', 'keys');
    if (!up) this.carry = !!ky;
    else if (!ky) this.carry = false;
    i.pitch = clamp((this.carry ? 0 : ky) + (up ? pad.axis('back', 'front', 'pad') : 0), -1, 1);
    // The second stick is the board, unless LB is held (or he sits in a lift, or is down): then it looks round. The mouse always looks.
    const looks = !!this.ride || this.falling || this.flying || pad.value('look', 'pad') > 0.3,
      by = looks ? 'keys' : undefined;
    i.slide = pad.axis('driftLeft', 'driftRight', by);
    i.slideBrake = pad.value('slideBrake', by);
    i.tweak = up ? pad.value('tweak', by) : 0;
    const x = pad.axis('lookLeft', 'lookRight', looks ? undefined : 'keys'), y = pad.axis('lookUp', 'lookDown', looks ? undefined : 'keys');
    if (!this.walking && (x || y)) this.look(x * 2.8 * this.quick.stick * dt, y * 1.8 * this.quick.stick * dt);
    if (this.suited) return void ((pad.hit('again') || pad.hit('rewind', 'keys')) && this.again());
    if (pad.hit('rewind', 'keys') || (!this.walking && pad.hit('rewind', 'pad'))) this.rewind(); // on foot the same button kneels
  }
  #pose(out) {
    const r = this.rider,
      f = r.nose(V()),
      x = V().crossVectors(f, r.normal),
      m = new THREE.Matrix4().makeBasis(x, r.normal, f.negate());
    out.setFromRotationMatrix(m);
    if (r.flip) out.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -r.flip));
    out.premultiply(r.tilt);
  }
  /** film: { head: { p, q }, state, t, mount }, where a film shows how the body really was. */
  replayPose(dt, film) {
    this.#pose(this.q);
    const snow = this.tracks.wobble; // in his own saved rides he rides over the mounds as he did; in a real film the lens is known to the centimetre
    if (snow) this.at.y += film ? (snow.raised = 0) : snow.carries(this.at, this.rider, dt, this.q);
    if (film) return this.figure.pose({ board: { p: this.at, q: this.q }, ...film }, dt);
    this.figure.seat = this.ride?.lift.kind ?? null;
    this.figure.bar = this.resort?.bar ?? null;
    if (this.figure.ragdoll.active) this.figure.reset();
    this.figure.update(this.rider, this.at, this.q, dt, this.time);
  }
  update(dt) {
    this.#update(dt);
    if (this.wing.events.length || this.aired.length) this.aired = this.wing.events.splice(0);
  }
  #update(dt) {
    const r = this.rider;
    this.#input(dt);
    this.time += dt;
    this.acc = Math.min(this.acc + dt, 0.1);
    this.stats.age += dt;
    this.#measure(dt);
    this.steps.length = 0;
    if (this.flying) return this.#soar(dt);
    if (this.walking) {
      if (this.suited && this.#leaps(dt)) return this.#soar(dt, true);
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
      if (this.walking) return void (this.#walk(dt), this.#land(dt));
      this.#boughs(dt);
      this.#camera(dt);
      return;
    }
    if (this.#strap(dt)) {
      this.acc = 0;
      if (r.craft === CRAFTS.skis) { // he stands where they lie, and as high as the snow there
        this.at.copy(r.pos);
        this.q.copy(this.curQ);
        if (this.tracks.wobble) this.at.y += this.tracks.wobble.carries(this.at, r, dt, this.q);
      }
      this.figure.update(r, this.at, this.q, dt, this.time);
      this.#camera(dt);
      this.#land(dt);
      return;
    }
    if (this.walking) return void (this.#walk(dt), this.#land(dt));
    if (this.ready && !this.strapping && !(r.input.steer || r.input.tuck || r.input.jump)) {
      this.acc = 0;
      this.at.copy(r.pos);
      this.q.copy(this.curQ);
      if (this.tracks.wobble) this.at.y += this.tracks.wobble.carries(this.at, r, dt, this.q);
      this.figure.update(r, this.at, this.q, dt, this.time);
      this.#camera(dt);
      return;
    }
    this.ready = false;
    this.#tremble(dt);
    this.#boughs(dt);
    r.struck = 0;
    while (this.acc >= DT && !this.falling) {
      this.prev.copy(r.pos);
      this.prevQ.copy(this.curQ);
      r.step(DT);
      this.#bump(this.resort.collide(r));
      this.#slipPast(DT);
      this.#stones();
      this.#pose(this.curQ);
      this.acc -= DT;
    }
    const t = this.acc / DT;
    this.at.lerpVectors(this.prev, r.pos, t);
    this.q.slerpQuaternions(this.prevQ, this.curQ, t);
    if (this.tracks.wobble) this.at.y += this.tracks.wobble.carries(this.at, r, dt, this.q); // over the mounds one sees
    if (
      r.grounded &&
      !r.crash &&
      (!this.safe.length || Math.hypot(this.safe.at(-1).x - r.pos.x, this.safe.at(-1).z - r.pos.z) > 25)
    ) {
      this.safe.push({ x: r.pos.x, z: r.pos.z, h: r.heading });
      if (this.safe.length > 200) this.safe.shift();
    }
    this.figure.update(r, this.at, this.q, dt, this.time);
    if (this.strapping?.rides === false && r.craft === CRAFTS.skis) for (const k of r.skis) k.press = 0; // he steps out of them: they lie as he left them and cut the snow no more
    this.#drag(dt);
    this.#camera(dt);
    this.#land(dt);
  }
  /** A hand on the snow in a deep turn: one hears it brush and feels it a little. The snow it throws comes from src/wobble/game.js. */
  #drag(dt) {
    for (const t of this.figure.touch) {
      if (t.on < 0.05) {
        t.from = null;
        continue;
      }
      t.bare = stony(this.ground, t.p.x, t.p.z) > 0.4 || this.ground.ways?.(t.p.x, t.p.z) > 1.5;
      if (t.bare) continue;
      const from = (t.from ??= t.p.clone());
      if (Math.hypot(t.p.x - from.x, t.p.z - from.z) < 0.1) continue;
      from.copy(t.p);
      if ((t.quiet = (t.quiet ?? 0) - dt) > 0) continue;
      t.quiet = 0.13 + 0.07 * Math.random();
      const force = clamp(0.2 + this.rider.vel.length() / 30, 0, 1) * t.on;
      this.hands.events.push({ type: 'hand', what: 'drag', force, at: t.p.clone() });
      this.rumble(TOUCH.drag[0], TOUCH.drag[1] * force, TOUCH.drag[2]);
    }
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
    const skis = this.figure.skiing;
    this.bowed += ((skis ? bent(this.figure.world[14].q, r.normal) : 0) - this.bowed) * ease(3, dt);
    const EYE = skis ? lens(this.bowed) : ON_BOARD;
    this.figure.eye(this.eyes);
    this.neck.hold(this.eyes, this.at, dt, !!this.ride || this.falling);
    const want = speed > 1.5 && !this.ride ? r.vel.clone().normalize() : r.forward(V()),
      turn = r.forward(V());
    if (turn.dot(want) < 0) turn.negate();
    want.lerp(turn, 0.25);
    want.y = want.y * 0.62 - 0.1;
    this.gaze.lerp(want.normalize(), ease(4.2, dt)).normalize();
    // Knees and neck soak up most of it: a fine chatter on hard snow, almost none in powder, a soft dip on landing.
    const rough = r.grounded && !this.ride ? Math.min(speed / 16, 1) * (0.25 + 0.75 * g) * (0.5 + r.skid) : 0,
      t = this.time,
      n = (a, b, c) => (Math.sin(t * a) + Math.sin(t * b + 1.3) + Math.sin(t * c + 4.1)) / 3,
      lies = V().set(0, 1, 0).applyQuaternion(r.tilt); // in a cork the hills lean over a little with him
    this.shake += (rough - this.shake) * ease(8, dt);
    const hit = r.grounded && this.wasAir ? Math.min(Math.max(r.g - 1, 0) * 0.45, 2.4) : 0;
    this.wasAir = !r.grounded;
    recoil(this, 'jolt', 'joltV', 210, 19, dt, hit * 0.55 + this.knocked * 1.1 + this.heaved * 1.7);
    this.bank += (-r.edge * Math.min(speed / 12, 1) * 0.11 - this.bank) * ease(4, dt);
    // Riding, the lens sits on his helmet and looks a little down: sleeves, gloves and board come into the lower edge. On a chair, falling or at the straps it does not.
    const rides = this.ride || this.falling || (this.strapping && !this.strapping.rides) ? 0 : 1, stands = skis && this.strapping && this.figure.buckled;
    this.own += (rides - this.own) * ease(rides ? 3 : 9, dt);
    const h = Math.atan2(this.gaze.x, -this.gaze.z) - this.yaw,
      way = Math.asin(clamp(this.gaze.y, -1, 1)) + this.pitch,
      p = clamp(way - EYE.down * this.own - 1.3 * Math.max(0, -1 - this.pitch), -1.75, 0.6); // right down he sees his own boots, as everybody does: the chin goes to the chest
    const level = (this.level = clamp((way + 0.75) / 0.5, 0, 1)),
      fore = (0.24 + (EYE.back - 0.24) * this.own) * level + this.lead,
      much = this.swings;
    if (this.figure.ahead) {
      const rolls = clamp((this.tumble - 0.3) / 0.16, 0, 1), // head over heels the lens is thrown about inside his jacket: only sleeves and gloves fly past, as in a helmet camera
        f = this.figure; // looking down at himself he is all there
      f.trunk = rolls <= 0 && this.pitch < (f.trunk ? -0.32 : -0.4);
      const whole = (this.whole = clamp(this.whole + (f.trunk ? dt : -dt) / 0.25, 0, 1));
      this.figure.thrown = rolls > 0;
      this.figure.ahead.value = whole < 1 && !stands ? (rolls > 0 ? 2 : this.own > 0.02 ? 3 : 1) : 0;
    }
    cam.position.copy(this.eyes);
    cam.position.x += Math.sin(h) * fore;
    cam.position.z -= Math.cos(h) * fore;
    cam.position.y += (0.09 + (EYE.up - 0.09) * this.own) * level - this.jolt * 0.35 * much;
    const floor = this.ground.height(cam.position.x, cam.position.z) + 0.35;
    if (cam.position.y < floor) cam.position.y = floor;
    cam.rotation.set(
      p + (n(61, 83, 47) * 0.0042 * this.shake - this.jolt * 0.32) * much,
      -h + n(53, 71, 39) * 0.0026 * this.shake * much,
      (this.bank + r.stumbleSide * r.stumble * 0.09 * Math.sin(t * 7.5) - 0.4 * Math.asin(clamp(lies.x * Math.cos(h) + lies.z * Math.sin(h), -1, 1))) * much,
      'YXZ',
    );
    this.#unseen(dt, h);
    // Falling, the horizon goes round with his head, most of the way and never in jerks. It levels out while he gets up.
    const body = this.figure.ragdoll,
      goes = this.falling && body.phase !== 'rise' ? 0.66 * much : 0;
    this.tumble += (goes - this.tumble) * ease(goes ? 6 : 2.2, dt);
    if (this.tumble > 0.005) {
      this.#turned.copy(this.figure.world[15].q).multiply(SIDEWAYS);
      this.headed.slerp(this.#turned, ease(8, dt));
      cam.quaternion.slerp(this.headed, this.tumble);
      if (this.figure.thrown) { // the lens looks another way now: which sleeves does it see from their open end?
        cam.updateMatrixWorld();
        for (let k = 0; k < 2; k++) this.figure.hide[k] = sleeveOpen(cam, this.figure.world, k, this.figure.hide[k]);
      }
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
  /** Laid down in a turn his own trunk would come into the picture, a jacket without a head: the lens goes forward just as far as it must. Whatever arm still ends on nothing goes at once, not slowly. */
  #unseen(dt, h) {
    const { cam, figure } = this,
      chest = figure.world[14],
      hide = figure.hide;
    cam.updateMatrixWorld();
    const need = [0, 1].map(k => shoulderAhead(cam, chest, k)),
      turns = figure.skiing ? Math.max(figure.ski.aloft ?? 0, clamp(Math.abs(this.rider.about) - 0.5, 0, 1)) : 0, // in the air and backwards on skis his shoulders turn past the lens: it goes the whole way, at once and a little further, however steep he looks down the hill
      goal = this.own > 0.02 ? clamp(this.lead + Math.max(...need) + 0.04 * turns, 0, 0.62) * THREE.MathUtils.lerp(this.level, 1 - this.whole, turns) : 0, // looking down at himself he is whole, and the lens stays where his eyes are
      go = (goal - this.lead) * ease(goal > this.lead ? 16 + 14 * turns : 3, dt);
    this.lead += go;
    const down = figure.ahead && figure.ahead.value !== 1 ? this.whole : 0; // looking down: past his open collar
    if (down > 0 && !this.strapping) pastCollar(cam, figure.world, h, this.goal).multiplyScalar(down); else this.goal.setScalar(0);
    this.past.lerp(this.goal, ease(18, dt));
    cam.position.add(this.past);
    cam.position.x += Math.sin(h) * go;
    cam.position.z -= Math.cos(h) * go;
    const rides = this.own > 0.5 || figure.thrown;
    for (let k = 0; k < 3; k++) {
      const was = hide[k];
      hide[k] = !rides || (k < 2 ? need[k] - go > (was ? 0.01 : 0.06) : deckSeen(cam, figure.world[BOARD]) < (was ? 0.6 : 0.3));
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
