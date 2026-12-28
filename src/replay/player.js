import { Handprints } from './snow-close.js';
import { filmSnow } from '../snowday.js';
import { Quaternion, Vector3 } from 'three';
import { Rider } from '../rider.js';
import { corked } from '../motion/cork.js';
import { Walker } from '../walker.js';
import { sample, schema, stances } from './format.js';
import { blend } from './recorder.js';
import { onScreen } from './lens.js';

const scratch = new Float64Array(4);
const from = new Vector3(),
  to = new Vector3();
const fields = ['edge', 'skid', 'load', 'crash', 'charge', 'flip', 'air', 'spinRate', 'drift', 'tweak'];
const controls = ['steer', 'tuck', 'brake'];
const value = (tracks, key, t, fallback = 0) => (tracks[key] ? sample(tracks, key, t) : fallback);
const vector = (out, tracks, key, t) => out.fromArray(sample(tracks, key, t, scratch));

// Where the board is and which way it points and moves: all that decides where its nose has been.
function wayAt(tracks, t, r, at) {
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
}
// The sampled state depends only on time, never on which way we got here.
export function poseAt(tracks, t, r, at) {
  wayAt(tracks, t, r, at);
  for (const key of fields) r[key] = value(tracks, key, t, key === 'load' ? 1 : 0);
  for (const key of controls) r.input[key] = value(tracks, key, t);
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

function resetSnow(tracks) {
  tracks.lift();
  tracks.ox = tracks.oz = tracks.fx = tracks.fz = null;
  tracks.jobs.length = tracks.farJobs.length = 0;
  tracks.along = 0;
  tracks.trailD = tracks.trailW = tracks.tip = tracks.yaw = undefined;
}
// While a replay catches up nothing is drawn, so most of a picture's time may go into it. Input is still answered in between.
const CATCH_UP = 10; // ms; the last step may run a few over
const RUN_UP = 60; // m. The groove's width, depth and lean forget their past over 0.9 m: after 60 m less than 1e-28 of it is left

// Replay board contacts on the same fixed grid in both directions. Once the rider has crossed a whole window, earlier cells
// have wrapped. From the distant past only two things still matter: where the nose was and how far it had come (the groove wanders
// with the way travelled). A light pass finds those, once per ride, and notes them every second. The full pass starts a run-up
// before the window, where the groove's filters settle.
export class Snow {
  at = new Vector3();
  // [s]: before the first tick of second s
  checkpoints = [{ last: null, farAt: null, along: 0, event: 0 }];
  constructor(ride, play, renderer) {
    this.ride = ride;
    this.play = play;
    this.renderer = renderer;
    this.rider = new Rider(play.ground);
    this.seek(0);
  }
  seek(t) {
    resetSnow(this.play.tracks);
    vector(this.at, this.ride.tracks, 'position', t);
    let sec = Math.floor(t);
    this.near = 0;
    for (; sec > 0; sec--) {
      vector(from, this.ride.tracks, 'position', sec);
      const d = Math.max(Math.abs(from.x - this.at.x), Math.abs(from.z - this.at.z));
      if (!this.near && d > 45) this.near = sec;
      if (d > 275) break;
    }
    this.far = sec;
    this.scouting = true;
    this.resume(Math.min(sec, this.checkpoints.length - 1));
  }
  resume(sec) {
    const { event, ...state } = this.checkpoints[sec];
    Object.assign(this.play.tracks, state);
    this.event = event;
    this.tick = sec * 120;
  }
  /** One tick of the board in the snow. The light pass gives it only the board's way. */
  contact(time, pose) {
    const { play, ride, rider: r } = this,
      snow = play.tracks;
    pose(ride.tracks, time, r, this.at);
    while (this.event < ride.events.length && ride.events[this.event].time <= time) {
      const e = ride.events[this.event++];
      if (e.type === 'cut') snow.lift();
      if (time >= this.near && (e.type === 'step' || e.type === 'toe')) play.footprint(e, e.speed);
    }
    if (r.stance === 'walk' || r.stance === 'lift') snow.lift();
    else snow.board(r);
    if (time < this.near) snow.jobs.length = 0;
    if (time < this.far) snow.farJobs.length = 0;
    if (++this.tick % 120 === 0 && this.tick / 120 === this.checkpoints.length)
      this.checkpoints.push({ last: snow.last, farAt: snow.farAt, along: snow.along, event: this.event });
  }
  /** Light pass up to the window, then back by the run-up. */
  scout(deadline) {
    while (this.tick < this.far * 120) {
      this.contact(this.tick / 120, wayAt);
      if (!(this.tick % 32) && performance.now() > deadline) return false;
    }
    const { along } = this.checkpoints[this.far];
    let sec = this.far;
    while (sec > 0 && along - this.checkpoints[sec].along < RUN_UP) sec--;
    const snow = this.play.tracks;
    snow.trailD = snow.trailW = snow.tip = snow.yaw = undefined;
    this.resume(sec);
    this.scouting = false;
    return true;
  }
  advance(t, rebuilding, deadline = performance.now() + CATCH_UP) {
    const snow = this.play.tracks,
      end = Math.floor(t * 120 + 1e-7);
    if (this.scouting && !this.scout(rebuilding ? deadline : Infinity)) return false;
    let submitted = 0;
    while (this.tick <= end) {
      const time = this.tick / 120;
      // A second without a new groove (a lift, a walk, a rest) leaves the filters alone: step over it.
      if (time < this.far && Number.isInteger(time) && this.checkpoints[time].along === this.checkpoints[time + 1].along) {
        this.resume(time + 1);
        continue;
      }
      this.contact(time, poseAt);
      if (rebuilding && time >= this.far && (this.tick % 12 === 0 || snow.jobs.length >= 20)) {
        submitted += snow.jobs.length + snow.farJobs.length;
        snow.flush(this.renderer, this.at.x, this.at.z);
      }
      if (rebuilding && (submitted >= 96 || (!(this.tick % 32) && performance.now() > deadline))) return false;
    }
    return true;
  }
}

// On the chair his gloves hold the bar.
const GLOVES = true;

export class Player {
  speed = 1;
  paused = false;
  time = 0;
  view = null;
  lift = { lift: { kind: 'chair_lift' }, v: 0 };
  constructor(ride, game, wake) {
    if (!ride.tracks.position) throw Error('This ride has no board path.');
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
    this.ride = { ...ride, tracks, events: ride.events ?? [] };
    this.game = game;
    this.wake = wake;
    const { play: p, day, cam } = game;
    this.clocks = [game.spray.blow, wake.clock];
    this.saved = { rider: p.rider, walker: p.walker, walking: p.walking, ride: p.ride, first: p.first, time: p.time };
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
    this.snow = new Snow(this.ride, p, game.renderer);
    this.seek(0);
  }
  seek(time) {
    this.time = Math.min(this.ride.duration, Math.max(0, time));
    this.game.resort.props.at(this.time);
    if (this.ride.weather?.length > 1) this.game.weather.pass(this.ride.weather, this.time + (this.ride.source?.from_ ?? 0));
    this.game.resort.show(this.time + (this.ride.source?.from_ ?? 0));
    this.snow.seek(this.time);
    this.hands = new Handprints();
    this.seeking = true;
    this.warm = Math.min(78, Math.floor(this.time * 30));
    this.warmed = false;
    this.wake.clock = this.game.spray.blow = this.time - this.warm / 30;
    this.event = 0;
    const p = this.game.play;
    p.steps.length = 0;
    p.walker = new Walker(p.ground);
    while (this.event < this.ride.events.length && this.ride.events[this.event].time <= this.time - this.warm / 30)
      this.foot(this.ride.events[this.event++]);
    this.clear();
  }
  clear() {
    const { play: p, spray, sound } = this.game;
    this.wake.clear();
    spray.life.fill(0);
    spray.debt.fill(0);
    spray.cloud = spray.airy = 0;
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
    if (p.ride) {
      this.lift.v = r.vel.length();
      this.lift.lift.kind = value(tracks, 'cabin', t) ? 'gondola' : 'chair_lift';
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
      p.figure.updateWalk(w, dt, t);
    } else if (!this.fallen(t, dt)) p.replayPose(dt, this.measured(t));
    if ((this.game.terrain.snowDay.busy || this.game.terrain.wobble) && this.view !== false) this.hands.pose(t, p, tracks);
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
    this.game.play.figure.show(this.row, 0, dt, t);
    return true;
  }
  // Keep old snow in view until the new groove, the body springs and the
  // last 2.6 seconds of airborne powder are all ready. Never play old sounds.
  approach(deadline) {
    const { play: p, ground, spray } = this.game,
      events = this.ride.events;
    while (this.warm > 0) {
      this.warm--;
      const t = this.time - this.warm / 30;
      const begin = this.event;
      while (this.event < events.length && events[this.event].time <= t) this.foot(events[this.event++]);
      this.pose(t, 1 / 30);
      this.warmed = true;
      const r = p.rider,
        soft = 1 - ground.surface(r.pos.x, r.pos.z, 0);
      spray.off = p.walking || !!p.ride;
      for (let i = begin; i < this.event; i++) {
        const e = events[i];
        if (e.type === 'land') spray.burst(r, e.impact, soft);
        if (e.type === 'step' || e.type === 'toe') spray.kick(e, p.walker);
      }
      spray.update(r, 1 / 30, ground);
      this.wake.update(r, 1 / 30, soft, spray.off);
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
    if (jump) {
      const deadline = performance.now() + CATCH_UP;
      if (!this.snow.advance(this.time, true, deadline) || !this.approach(deadline)) return null;
    }
    const elapsed = jump || this.paused ? 0 : Math.min(dt * this.speed, this.ride.duration - this.time);
    this.time += elapsed;
    this.game.resort.props.at(this.time);
    if (this.ride.weather?.length > 1) this.game.weather.pass(this.ride.weather, this.time + (this.ride.source?.from_ ?? 0));
    this.game.resort.show(this.time + (this.ride.source?.from_ ?? 0));
    if (!jump) this.snow.advance(this.time, false);
    if (this.ride.duration - this.time < 1e-9) {
      this.time = this.ride.duration;
      this.paused = true;
    }
    if (!jump && !elapsed) return null;
    if (jump) this.seeking = false;
    const firstEvent = this.event;
    while (this.event < events.length && events[this.event].time <= this.time) {
      const e = events[this.event++];
      if (e.type === 'step' || e.type === 'toe') {
        this.foot(e);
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
    [this.game.spray.blow, this.wake.clock] = this.clocks;
    Object.assign(p, this.saved);
    p.at.copy(this.at);
    p.dir.copy(this.dir);
    p.q.copy(this.q);
    p.figure.headless(p.first);
    cam.position.copy(this.camera.position);
    cam.quaternion.copy(this.camera.quaternion);
    cam.fov = this.camera.fov;
    cam.updateProjectionMatrix();
    this.game.terrain.snowDay.player = null;
    this.game.terrain.snowDay.set(this.snowDay);
    sky.date = this.date;
    this.game.setHour(this.hour);
    resetSnow(p.tracks);
    p.steps.length = 0;
    if (p.walking) p.figure.updateWalk(p.walker, 0, p.time);
    else p.figure.update(p.rider, p.at, p.q, 0, p.time);
  }
}
