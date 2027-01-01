import { filmSnow } from '../snowday.js';
import { Quaternion, Vector3 } from 'three';
import { Rider } from '../rider.js';
import { corked } from '../motion/cork.js';
import { Walker } from '../walker.js';
import { sample, schema, stances } from './format.js';
import { blend, facesAbout } from './recorder.js';
import { CRAFTS } from '../crafts/index.js';
import { under } from '../surface/surface.js';
import { onScreen } from './lens.js';

const scratch = new Float64Array(4);
const from = new Vector3(),
  to = new Vector3();
const fields = ['edge', 'skid', 'load', 'crash', 'charge', 'flip', 'air', 'spinRate', 'drift', 'tweak'];
const controls = ['steer', 'tuck', 'brake'];
const crafts = Object.values(CRAFTS), own = new Float64Array(schema.own[0]);
const value = (tracks, key, t, fallback = 0) => (tracks[key] ? sample(tracks, key, t) : fallback);
const vector = (out, tracks, key, t) => out.fromArray(sample(tracks, key, t, scratch));

// The sampled state depends only on time, never on which way we got here.
export function poseAt(tracks, t, r, at) {
  vector(at, tracks, 'position', t);
  if (tracks.lead) {
    const phase = 120 * t + value(tracks, 'tickPhase', t);
    const fraction = phase - Math.floor(phase + 1e-7);
    vector(r.pos, tracks, 'lead', t)
      .multiplyScalar(1 - fraction)
      .add(at);
  } else r.pos.copy(at);
  if (tracks.normal) vector(r.normal, tracks, 'normal', t);
  else r.normal.set(0, 1, 0);
  r.heading = value(tracks, 'heading', t);
  r.slip = value(tracks, 'slip', t);
  r.grounded = !!value(tracks, 'grounded', t, 1);
  r.stance = stances[value(tracks, 'stance', t, 1)] ?? 'ride';
  vector(from, tracks, 'position', t - 1 / 120);
  vector(to, tracks, 'position', t + 1 / 120);
  r.vel.subVectors(to, from);
  const speed = value(tracks, 'speed', t, r.vel.length() * 60);
  if (!r.vel.lengthSq()) r.forward(r.vel);
  r.vel.setLength(speed);
  for (const key of fields) r[key] = value(tracks, key, t, key === 'load' ? 1 : 0);
  for (const key of controls) r.input[key] = value(tracks, key, t);
  const craft = crafts[value(tracks, 'craft', t)] ?? CRAFTS.board;
  if (r.craft && r.craft !== craft) r.mount(craft);
  if (r.under && r.ground && r.grounded) under(r.ground, r.pos.x, r.pos.z, r.under);
  if (craft.recall && tracks.own && r.craft) craft.recall(r, sample(tracks, 'own', t, own));
  if (!r.tilt) return;
  if (r.grounded || r.air < 0.1 || Math.abs(r.spinRate) < 1) r.tilt.identity();
  else {
    // When this flight ends: looked for once a flight, the film knows it.
    if (!(t >= r.leaves && t < r.lands)) {
      r.leaves = t;
      for (r.lands = t; r.lands < t + 5 && !value(tracks, 'grounded', r.lands, 1); ) r.lands += 1 / 60;
    }
    corked(r, r.air, Math.max(r.lands - t, 0));
  }
}

// While a replay catches up nothing is drawn, so most of a picture's time may go into it. Input is still answered in between.
const CATCH_UP = 10; // ms; the last step may run a few over
const AROUND = 45; // metres within which he sees his boot prints
/** His boot prints round a place, laid again in the order he made them: after a jump in a film, and when he comes back from one. What his board cut the snow keeps by itself (src/wobble/trail.js).
    steps: all of them, the oldest first. */
export function printsRound(at, steps, play) {
  for (const e of steps.filter(e => Math.hypot(e.x - at.x, e.z - at.z) < AROUND).slice(-400)) play.footprint(e);
}

// On the chair his gloves hold the bar.
const GLOVES = true;

// A flight out of what the recorder kept of it (`aloft` in recorder.js): as much of src/wing/wing.js as cloth, canopy, snow and sound ask for.
export class Air {
  flight = { vel: new Vector3(), pos: new Vector3(), hand: { bank: { v: 0 }, pitch: { v: 0 }, brake: { v: 0 } }, air: 99, speed: 0, roll: 0, stall: 0 };
  events = [];
  near = 99;
  skim = this.beside = this.metres = this.lands = 0;
  /** dt 0: he was set down in the middle of it. */
  show(tracks, t, r, at, ground, sudden) {
    const f = this.flight, was = this.stage, v = k => value(tracks, k, t);
    f.vel.copy(r.vel);
    f.pos.copy(at);
    f.speed = r.vel.length();
    f.air = at.y - ground.height(at.x, at.z);
    [f.heading, f.bank, f.pitch, f.hand.bank.v, f.strain, f.load, f.open, f.flare, f.after] = [r.heading, v('edge'), v('slip'), v('drift'), v('tweak'), v('load'), v('charge'), v('brake'), v('sink')];
    this.open = v('skid');
    this.stage = v('tuck') ? 'chute' : this.open < 1 ? 'leap' : 'fly';
    this.near = Math.max(f.air - 0.3, 0);
    const close = this.stage === 'chute' ? 0 : Math.min(Math.max((9 - this.near) / 8, 0), 1) * Math.min(Math.max((f.speed - 14) / 22, 0), 1);
    this.skim = sudden ? close : this.skim + (close - this.skim) * 0.1;
    const now = [];
    if (this.stage === 'chute' && was !== 'chute') now.push({ type: 'open', speed: f.speed });
    if (this.stage !== 'chute' && (was === 'chute' || !was)) now.push({ type: 'leap', speed: f.speed });
    return now;
  }
  /** He is down. */
  ends() {
    const was = this.stage;
    this.stage = null;
    return was ? [{ type: 'land', into: 2, speed: this.flight.speed, chute: was === 'chute' }] : [];
  }
}

export class Player {
  speed = 1;
  paused = false;
  time = 0;
  view = null;
  lift = { lift: { kind: 'chair_lift' }, v: 0 };
  /** The same ride, with the places marked between which nothing may be drawn. */
  static cut(ride) {
    // Do not curve the path across a map drop or a change of camera.
    const tracks = { ...ride.tracks };
    for (const key of ['position', 'lead', 'camera', 'orientation', 'headPosition', 'headOrientation']) {
      if (!tracks[key]) continue;
      const cuts = new Set();
      for (const e of ride.events ?? []) {
        if (e.type === 'cut' || (e.type === 'view' && (key === 'camera' || key === 'orientation')))
          cuts.add(Math.round(e.time * tracks[key].hz));
      }
      if (cuts.size) tracks[key] = { ...tracks[key], cuts };
    }
    if (tracks.heading) {
      const { hz, values: v } = tracks.heading, cuts = new Set();
      for (let k = 1; k < v.length; k++) if (facesAbout(v[k - 1], v[k])) cuts.add(k);
      if (cuts.size) for (const key of ['heading', 'own']) if (tracks[key]?.hz === hz) tracks[key] = { ...tracks[key], cuts };
    }
    return { ...ride, tracks, events: ride.events ?? [] };
  }
  constructor(ride, game) {
    if (!ride.tracks.position) throw Error('This ride has no board path.');
    const { tracks } = this.ride = Player.cut(ride);
    this.game = game;
    const { play: p, day, cam } = game;
    this.saved = { rider: p.rider, walker: p.walker, walking: p.walking, ride: p.ride, first: p.first, time: p.time, flying: p.flying, suited: p.suited, wing: p.wing, aired: [] };
    p.wing = this.air = new Air();
    this.camera = cam.clone();
    this.at = p.at.clone();
    this.dir = p.dir.clone();
    this.q = p.q.clone();
    this.snowDay = game.terrain.snowDay.state;
    game.terrain.snowDay.player = this;
    if (game.ground) game.ground.snow = null; // a film knows its own snow; `snow` in main.js gives it back
    if (ride.snowDay) game.terrain.snowDay.set(ride.snowDay);
    else if (ride.film && tracks.hour) game.terrain.snowDay.set(filmSnow(sample(tracks, 'hour', 0), ride.weather?.[0]?.ridden));
    game.sound.film = !!ride.film && ride.events.some(e => e.type === 'rustle'); // the film's own happenings are known: no invented gusts or passers-by
    p.figure.outfit(ride.film ? 'film' : 'own');
    this.hour = day.hour;
    this.date = game.sky.date;
    p.rider = new Rider(p.ground);
    p.walker = new Walker(p.ground);
    p.rider.onLand = this.saved.rider.onLand;
    p.rider.onCrash = this.saved.rider.onCrash;
    if (ride.weather?.[0]) game.weather.set(ride.weather[0]);
    if (ride.props) game.resort.props.show(ride.props); // what really stood along this film
    if (ride.lifts) game.resort.clock(ride.lifts); // and how its lifts ran
    this.seek(0);
  }
  seek(time) {
    this.time = Math.min(this.ride.duration, Math.max(0, time));
    this.game.resort.props.at(this.time);
    if (this.ride.weather?.length > 1) this.game.weather.pass(this.ride.weather, this.time + (this.ride.source?.from_ ?? 0));
    this.game.resort.show(this.time + (this.ride.source?.from_ ?? 0));
    this.seeking = true;
    this.warm = Math.min(78, Math.floor(this.time * 30));
    this.warmed = false;
    this.event = 0;
    const p = this.game.play;
    p.steps.length = 0;
    p.walker = new Walker(p.ground);
    while (this.event < this.ride.events.length && this.ride.events[this.event].time <= this.time - this.warm / 30)
      this.foot(this.ride.events[this.event++]);
    this.clear();
  }
  clear() {
    const { play: p, sound } = this.game;
    sound.t = sound.slow = 2;
    p.figure.reset();
  }
  foot(e) {
    if (e.type !== 'step') return;
    const foot = this.game.play.walker.feet[e.side];
    if (foot) Object.assign(foot, { x: e.x, y: e.y + e.depth, z: e.z, depth: e.depth, heading: e.heading });
  }
  toggleView() {
    this.view = !this.game.play.first;
    this.game.shutter.value = 0;
    this.cameraAt();
  }
  cameraAt() {
    const { play: p, cam, ground } = this.game,
      { tracks, lens } = this.ride,
      t = this.time;
    const head = !!(tracks.headPosition && tracks.headOrientation);
    const recorded = !!value(tracks, 'first', t);
    p.first = this.view ?? (head || recorded);
    p.figure.outside = p.walking && !p.first;
    p.figure.headless(p.first);
    // A helmet camera sees own board, boots and gloves when looking down at them, on the chair his gloves on the bar, and his gloves in the snow when he goes down or pushes himself up. Lying, the shoulder is at the lens: nothing.
    const held = GLOVES && p.rider.stance === 'lift' && !!this.game.resort.bar, // he sits, board hanging, until the ride says he stands: also with the bar up
      busy = head && (held || ['sit', 'strap'].includes(p.rider.stance)),
      down = head && ['fall', 'rise'].includes(p.rider.stance);
    if (p.figure.ahead) p.figure.ahead.value = p.first && !p.walking && !busy ? (down ? 2 : 1) : 0;
    let fov = 71;
    if (p.first && head) {
      vector(cam.position, tracks, 'headPosition', t);
      vector(cam.quaternion, tracks, 'headOrientation', t);
      fov = lens?.fovY ?? lens?.fov ?? 71;
    } else if (p.first === recorded && tracks.camera && tracks.orientation) {
      vector(cam.position, tracks, 'camera', t);
      vector(cam.quaternion, tracks, 'orientation', t);
      fov = value(tracks, 'fov', t, 71);
    } else {
      // For the unrecorded angle use a short chord of the path to steady
      // the gaze. Scrubbing this camera needs no spring history.
      vector(from, tracks, 'position', t - 0.32);
      vector(to, tracks, 'position', t + 0.18);
      const d = to.sub(from);
      if (d.lengthSq() < 0.04 || d.lengthSq() > 2500) p.rider.forward(d);
      d.y *= 0.62;
      d.normalize();
      if (p.first) {
        p.figure.eye(cam.position);
        cam.position.addScaledVector(d, 0.24);
        cam.position.y += 0.09;
      } else {
        cam.position.copy(p.at).addScaledVector(d, -4.8);
        cam.position.y += 1.55;
      }
      cam.position.y = Math.max(cam.position.y, ground.height(cam.position.x, cam.position.z) + 0.45);
      from.copy(p.first ? cam.position : p.at).addScaledVector(d, 7);
      from.y += p.first ? -0.7 : 1.55;
      cam.lookAt(from);
    }
    cam.getWorldDirection(p.dir);
    this.game.lens.set(p.first && head ? lens : null, cam);
    if (!this.game.lens.now && cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }
  pose(t, dt) {
    const { play: p } = this.game,
      { tracks } = this.ride,
      r = p.rider,
      w = p.walker;
    p.time = t;
    poseAt(tracks, t, r, p.at);
    p.walking = r.stance === 'walk';
    p.ride = r.stance === 'lift' ? this.lift : null;
    p.flying = r.stance === 'fly';
    p.suited = p.figure.bare = !!(value(tracks, 'cabin', t) & 2);
    p.aired = p.flying ? this.air.show(tracks, t, r, p.at, p.ground, !dt || this.seeking) : this.air.ends();
    if (p.ride) {
      this.lift.v = r.vel.length();
      this.lift.lift.kind = value(tracks, 'cabin', t) & 1 ? 'gondola' : 'chair_lift';
      r.vel.setScalar(0);
    }
    if (p.walking) {
      w.pos.copy(r.pos);
      w.vel.copy(r.vel);
      w.speed = w.vel.length();
      w.yaw = r.heading;
      const phase = value(tracks, 'phase', t);
      w.side = phase >= 1 ? -1 : 1;
      w.phase = phase % 1;
      w.sink = value(tracks, 'sink', t);
      w.effort = value(tracks, 'effort', t);
      w.eye.copy(w.pos);
      w.eye.y += 1.68 - w.sink;
      if (tracks.camera && value(tracks, 'first', t)) vector(w.eye, tracks, 'camera', t);
      w.follow(dt);
      p.figure.updateWalk(w, dt, t, r.craft?.name === 'skis');
    } else if (!this.fallen(t, dt)) p.replayPose(dt, this.measured(t));
  }
  /** In a film the head is known to the centimetre. The camera sat on top of the helmet, as its shadow shows. */
  measured(t) {
    const { tracks } = this.ride;
    if (!tracks.headPosition || !tracks.headOrientation || this.game.play.ride) return null;
    const m = (this.film ??= { head: { p: new Vector3(), q: new Quaternion() }, mount: [0.03, 0.17, 0] });
    vector(m.head.p, tracks, 'headPosition', t);
    vector(m.head.q, tracks, 'headOrientation', t);
    m.state = stances[value(tracks, 'stance', t, 1)] ?? 'ride';
    m.t = t;
    return m;
  }
  /** While he fell the whole body was written down: show that. */
  fallen(t, dt) {
    const { falls, tracks } = this.ride,
      { body } = tracks;
    const f = body && falls?.find(f => t >= f.time && t <= f.time + (f.count - 1) / body.hz);
    if (!f) return false;
    const x = (t - f.time) * body.hz,
      i = Math.min(Math.floor(x), f.count - 2),
      w = schema.body[0];
    blend(body.values, (f.from + i) * w, (f.from + i + 1) * w, x - i, (this.row ??= new Float64Array(w)), 0);
    const last = (f.from + f.count - 1) * w;
    this.game.play.figure.show(this.row, 0, dt, t, this.game.play.rider.craft === CRAFTS.skis ? { since: t - f.time, left: (f.count - 1 - x) / body.hz, row: body.values.subarray(last, last + w) } : null);
    return true;
  }
  // Keep the old picture in view until the body and its clothes have gone through the last 2.6 seconds. Never play old sounds.
  approach(deadline) {
    const events = this.ride.events;
    while (this.warm > 0) {
      this.warm--;
      const t = this.time - this.warm / 30;
      while (this.event < events.length && events[this.event].time <= t) this.foot(events[this.event++]);
      this.pose(t, 1 / 30);
      this.warmed = true;
      if (performance.now() > deadline && this.warm) return false;
    }
    return true;
  }
  update(dt) {
    this.dt = dt;
    const { play: p, day, sound, sky } = this.game,
      { events, tracks } = this.ride;
    const jump = this.seeking;
    this.cut = jump;
    p.steps.length = 0;
    if (jump && !this.approach(performance.now() + CATCH_UP)) return null;
    const elapsed = jump || this.paused ? 0 : Math.min(dt * this.speed, this.ride.duration - this.time);
    this.time += elapsed;
    this.game.resort.props.at(this.time);
    if (this.ride.weather?.length > 1) this.game.weather.pass(this.ride.weather, this.time + (this.ride.source?.from_ ?? 0));
    this.game.resort.show(this.time + (this.ride.source?.from_ ?? 0));
    if (this.ride.duration - this.time < 1e-9) {
      this.time = this.ride.duration;
      this.paused = true;
    }
    if (!jump && !elapsed) return null;
    if (jump) {
      this.seeking = false;
      printsRound(p.at, events.slice(0, this.event).filter(e => e.type === 'step'), p);
    }
    const firstEvent = this.event;
    while (this.event < events.length && events[this.event].time <= this.time) {
      const e = events[this.event++];
      if (e.type === 'step' || e.type === 'toe') {
        this.foot(e);
        p.footprint(e);
        p.steps.push(e);
      }
      if (e.type === 'jump' && e.power) sound.charge = e.power;
    }
    if (!jump || !this.warmed) this.pose(this.time, jump ? 1 / 30 : elapsed);
    this.cameraAt();
    sound.s.snowStance = stances[value(tracks, 'stance', this.time, 1)];
    sound.s.snowBands = sound.film && tracks.snowBands && sound.s.snowStance !== 'lift'
      ? sample(tracks, 'snowBands', this.time, sound.s.snowBands)
      : null;
    for (const key of ['windBands', 'edgeBands'])
      sound.s[key] = sound.s.snowBands && tracks[key] ? sample(tracks, key, this.time, sound.s[key]) : null;
    day.hour = value(tracks, 'hour', this.time, this.hour);
    if (tracks.day) {
      const dayNumber = sample(tracks, 'day', this.time);
      if (this.dayNumber !== dayNumber) {
        this.dayNumber = dayNumber;
        sky.date = new Date(2025, 0, dayNumber);
      }
    }
    if (!jump) {
      for (let i = firstEvent; i < this.event; i++) {
        const e = events[i];
        if (e.type === 'land') p.rider.onLand?.(e);
        if (e.type === 'crash') p.rider.onCrash?.(e.speed);
        if (e.type === 'rustle' || e.type === 'knock' || e.type === 'chatter' || e.type === 'breath') sound.s.events.push(e);
        if (e.type === 'hit') this.game.sound.contact({ ...e, point: p.at }); // a blow the film's camera felt
      }
    }
    if (jump) this.game.setHour(day.hour);
    return elapsed;
  }
  /** The sun in the picture, and not behind a slope, fills the lens with a thin veil of light. */
  veil() {
    const { weather, sky, cam, ground, lens } = this.game,
      [first, later = first] = [this.ride.weather?.[0]?.lens ?? 0].flat(), // the camera settles in its first seconds, and the veil with it
      much = first + (later - first) * Math.min(1, this.time / 5);
    let goal = 0,
      seen = 0;
    if (lens.now) {
      const s = sky.sun,
        e = cam.matrixWorld.elements,
        { x, y, z } = cam.position,
        ahead = -(e[8] * s.x + e[9] * s.y + e[10] * s.z), // 1: straight at the sun
        h = Math.max(Math.hypot(s.x, s.z), 0.01);
      seen = Math.min(1, Math.max(0, (ahead - 0.5) / 0.3));
      for (let t = 12; seen && t < 5000; t *= 1.2) if (ground.height(x + (s.x / h) * t, z + (s.z / h) * t) > y + (s.y / h) * t) seen = 0;
      goal = much * seen;
      if (seen) {
        onScreen(e[0] * s.x + e[1] * s.y + e[2] * s.z, e[4] * s.x + e[5] * s.y + e[6] * s.z, -ahead, weather.flare.value);
        weather.flare.value.w = cam.aspect;
      }
    }
    const v = weather.veil,
      soon = this.cut || this.paused ? 1 : 1 - Math.exp(-4 * Math.min(this.dt || 1 / 60, 0.1)),
      clear = Math.min(1, Math.max(0, (sky.veil - 0.4) / 0.4)); // under thick cloud the sun is no lamp
    v.value += (goal - v.value) * soon;
    weather.flare.value.z += (seen * clear - weather.flare.value.z) * soon;
  }
  grade(balance) {
    const { tracks } = this.ride;
    // A seek is a cut. Its apparent velocity must not blur the still frame.
    if (this.cut || this.paused) this.game.shutter.value = 0;
    else this.game.shutter.value *= this.speed;
    if (tracks.stops && this.game.lens.now) {
      // what the filming camera did, instead of the game's own eye
      const { renderer, sky } = this.game;
      renderer.toneMappingExposure = sky.exposure * 2 ** sample(tracks, 'stops', this.time);
    }
    if (tracks.shutter && this.game.lens.now && !this.cut && !this.paused)
      this.game.shutter.value =
        Math.min(sample(tracks, 'shutter', this.time) / Math.max(this.dt || 1 / 60, 1 / 240), 1.2) * this.speed;
    this.veil();
    if (tracks.exposure) this.game.renderer.toneMappingExposure = sample(tracks, 'exposure', this.time);
    if (tracks.whiteBalance) balance.fromArray(sample(tracks, 'whiteBalance', this.time, scratch));
  }
  stop() {
    const { play: p, cam, sky } = this.game;
    this.game.lens.set(null, cam);
    this.game.weather.rest();
    if (this.ride.props) this.game.resort.props.show(null);
    this.game.sound.film = false;
    this.game.sound.s.snowBands = null;
    if (this.ride.lifts) this.game.resort.clock(null);
    p.figure.outfit('own');
    this.clear();
    Object.assign(p, this.saved);
    p.at.copy(this.at);
    p.dir.copy(this.dir);
    p.q.copy(this.q);
    p.figure.headless(p.first);
    p.figure.bare = !!p.suited;
    cam.position.copy(this.camera.position);
    cam.quaternion.copy(this.camera.quaternion);
    cam.fov = this.camera.fov;
    cam.updateProjectionMatrix();
    this.game.terrain.snowDay.player = null;
    this.game.terrain.snowDay.set(this.snowDay);
    sky.date = this.date;
    this.game.setHour(this.hour);
    p.steps.length = 0;
    if (p.walking) p.figure.updateWalk(p.walker, 0, p.time);
    else if (p.flying) p.aloft(0);
    else p.figure.update(p.rider, p.at, p.q, 0, p.time);
  }
}
