import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Quaternion } from 'three';
import { encodeRide, decodeRide, sample } from '../src/replay/format.js';
import { Recorder } from '../src/replay/recorder.js';
import { poseAt, Snow } from '../src/replay/player.js';
import { Rider } from '../src/rider.js';
import { Walker } from '../src/walker.js';
import { Tracks } from '../src/tracks.js';
import { plane } from '../tools/feel/plane.mjs';

// A day out, recorded by the game's own recorder: riding with jumps, a fall, a rest, a walk, a lift back up over the same slope, a jump in place.
export function dayOut(ground, seconds, [x0, z0] = [0, 0]) {
  const r = new Rider(ground),
    w = new Walker(ground),
    rec = new Recorder(seconds),
    chair = { v: 6, lift: { kind: 'chair_lift' } },
    play = { rider: r, walker: w, at: new Vector3(), prev: new Vector3(), acc: 0, cam: { position: new Vector3(), quaternion: new Quaternion(), fov: 71 }, first: false, steps: [] },
    n = new Vector3(),
    start = (x, z) => (ground.normal(x, z, n), r.place(x, z, Math.atan2(n.x, -n.z), 6));
  start(x0, z0);
  let phase = '',
    round = 0;
  for (let i = 0; i <= seconds * 60; i++) {
    const s = (i / 60) % 150,
      now = s < 45 ? 'ride' : s < 48 ? 'fall' : s < 52 ? 'rest' : s < 66 ? 'walk' : s < 90 ? 'again' : 'lift';
    if (now !== phase) {
      if (now === 'walk') w.place(r.pos.x, r.pos.z, r.heading);
      if (now === 'again') r.place(w.pos.x, w.pos.z, w.yaw, 2);
      if (now === 'ride' && i) ++round % 3 ? start(r.pos.x, r.pos.z) : start(x0 + 400, z0); // every third round starts somewhere else
      phase = now;
    }
    play.steps.length = w.events.length = 0;
    play.walking = now === 'walk';
    play.ride = now === 'lift' ? chair : null;
    for (let k = 0; k < 2; k++) {
      play.prev.copy(r.pos);
      if (play.walking) {
        w.input.y = 1;
        w.step(1 / 120);
        play.steps.push(...w.events.splice(0));
        r.pos.copy(w.pos);
      } else if (play.ride) {
        const to = Math.hypot(x0 - r.pos.x, z0 - r.pos.z) || 1,
          step = Math.min(to, 0.2);
        r.pos.x += ((x0 - r.pos.x) / to) * step;
        r.pos.z += ((z0 - r.pos.z) / to) * step;
        r.pos.y = ground.height(r.pos.x, r.pos.z) + 7;
      } else if (now === 'rest') r.vel.set(0, 0, 0);
      else {
        r.crash = now === 'fall' ? 1 : 0;
        if (now === 'fall') r.vel.multiplyScalar(0.985);
        r.input.tuck = 1;
        r.input.steer = Math.sin(i / 47) * 0.8;
        r.step(1 / 120);
      }
    }
    play.at.copy(r.pos);
    rec.record(play, 11, i ? 1 / 60 : 0);
  }
  return decodeRide(encodeRide(rec.snapshot()));
}

const ground = plane(15, 0.4, d => 3 * Math.max(0, Math.sin(d / 6)) ** 4); // humps that throw him into the air
class Marks extends Tracks {
  out = [];
  flush() {
    this.out.push(...this.jobs.splice(0), ...this.farJobs.splice(0));
  }
}
const make = ride => {
  const play = {
    ground,
    tracks: new Marks(),
    footprint(e) {
      play.tracks.add(e.x, e.z, e.heading, 0.15, 0.055, e.depth, e.side < 0 ? 1 : 2);
    },
  };
  return { play, snow: new Snow(ride, play, null) };
};
const inOrder = marks => marks.map(m => m.join()).sort();

test('a seek leaves exactly the marks of a full re-run from the first second, over falls, walks, lifts and cuts, forwards and backwards', () => {
  const ride = dayOut(ground, 480),
    { tracks, events, duration } = ride,
    seen = new Set(tracks.stance.values);
  for (const stance of [1, 5, 7, 8]) assert.ok(seen.has(stance), 'the ride has stance ' + stance);
  assert.ok(tracks.grounded.values.includes(0) && events.some(e => e.type === 'step') && events.some(e => e.type === 'cut'));

  // The plain way: every tick from the first second, every mark with its time.
  const { play } = make(ride),
    t = play.tracks,
    r = new Rider(ground),
    at = new Vector3(),
    all = [];
  t.lift();
  for (let tick = 0, e = 0; tick <= duration * 120; tick++) {
    const time = tick / 120;
    poseAt(tracks, time, r, at);
    for (; e < events.length && events[e].time <= time; e++) {
      if (events[e].type === 'cut') t.lift();
      if (events[e].type === 'step' || events[e].type === 'toe') play.footprint(events[e]);
    }
    if (r.stance === 'walk' || r.stance === 'lift') t.lift();
    else t.board(r);
    for (const mark of t.jobs.splice(0)) all.push({ time, mark });
    for (const mark of t.farJobs.splice(0)) all.push({ time, mark, far: true });
  }
  const expected = (to, shown) => {
    const p = sample(tracks, 'position', to),
      away = sec => {
        const q = sample(tracks, 'position', sec);
        return Math.max(Math.abs(q[0] - p[0]), Math.abs(q[2] - p[2]));
      };
    let far = Math.floor(to),
      near = 0;
    for (; far > 0; far--) {
      if (!near && away(far) > 45) near = far;
      if (away(far) > 275) break;
    }
    return inOrder(all.filter(m => m.time <= shown + 1e-9 && m.time >= (m.far ? far : near)).map(m => m.mark));
  };

  const { play: p, snow } = make(ride);
  let dice = 5,
    marks = 0;
  const roll = () => (dice = (dice * 16807) % 2147483647) / 2147483647;
  const places = [duration, 240, 239, 30, 0, duration - 1, 47, 50, 60, 66.5, 100, 149.9, 151, 455, ...Array.from({ length: 30 }, () => roll() * (duration - 1))];
  places.forEach((to, i) => {
    if (i % 3 === 2) {
      // another seek that never gets to its end
      snow.seek(roll() * duration);
      for (let k = 0; k < 40 && !snow.advance(duration, true, 0); k++);
    }
    snow.seek(to);
    p.tracks.out = [];
    while (!snow.advance(to, true, i % 2 ? 0 : Infinity)); // stopped at every chance, and never
    const shown = Math.min(duration, Math.floor(to * 120 + 1e-7) / 120 + 1);
    for (let k = 1; k <= 60; k++) {
      snow.advance(shown - 1 + k / 60, false); // and a second of playing on
      p.tracks.flush();
    }
    marks += p.tracks.out.length;
    assert.deepEqual(inOrder(p.tracks.out), expected(to, Math.max(shown, to)), `seek to ${to}`);
  });
  assert.ok(marks > 10000, `only ${marks} marks compared`);
});

test('a catch-up gives the page back in time and does not start over', () => {
  const { snow } = make(dayOut(ground, 300));
  snow.seek(300);
  let calls = 1;
  while (!snow.advance(300, true, 0)) calls++; // no time at all: still a little further each call
  assert.ok(calls > 100, `${calls} calls`);
  const known = snow.checkpoints.length;
  snow.seek(299);
  assert.ok(snow.tick >= snow.far * 120 && snow.checkpoints.length === known, 'the distant past is worked out once');
});
