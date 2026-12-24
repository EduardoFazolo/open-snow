import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { encodeRide, decodeRide, sample } from '../src/replay/format.js';
import { Recorder } from '../src/replay/recorder.js';
import { poseAt, Snow } from '../src/replay/player.js';
import { Rider } from '../src/rider.js';

const track = (values, hz = 1) => ({ hz, values });
test('ride directory preserves film metadata, opaque payloads, independent rates and quantisation bounds', () => {
  const tracks = {
    position: track(
      Array.from({ length: 99 }, (_, i) => Math.sin(i * 7) * 8000),
      30,
    ),
    headOrientation: track([0, 0, 0, 1, 0, Math.SQRT1_2, 0, Math.SQRT1_2], 60),
    wind: { codec: 'future', hz: 23, raw: Uint8Array.of(0, 12, 42, 255) },
    hour: track([23, 1]),
    whiteBalance: track([0.91234, 1, 1.34]),
    exposure: track([1.35791]),
  };
  const meta = {
    duration: 1,
    date: '2026-12-24',
    weather: [{ time: 0, fog: [3] }],
    lens: { fov: 71 },
    events: [{ time: 0.5, type: 'jump' }],
  };
  const ride = decodeRide(encodeRide(decodeRide(encodeRide({ ...meta, tracks }))));
  const { tracks: t, ...rest } = ride;
  assert.deepEqual(rest, meta);
  assert.deepEqual(t.wind, tracks.wind);
  tracks.position.values.forEach((v, i) => assert.ok(Math.abs(v - t.position.values[i]) <= 0.000250001));
  assert.ok(Math.abs(t.exposure.values[0] - 1.35791) <= 0.00005);
  assert.equal(sample(t, 'hour', 0.5), 0);
  assert.ok(Math.abs(sample(t, 'headOrientation', 1 / 120)[1] - Math.sin(Math.PI / 8)) < 0.00001);
  const data = encodeRide(ride);
  assert.throws(() => decodeRide(data.slice(0, -1)));
  new Uint8Array(data)[4]++;
  assert.throws(() => decodeRide(data));
});
test('cubic positions, short arcs, antipodal quaternions, stepped state and clamped endpoints', () => {
  const t = {
    position: track([0, 0, 0, 1, 0, 0, 4, 0, 0, 9, 0, 0]),
    stance: track([1, 7]),
    headOrientation: track([0, 0, 0, 1, 0, 0, 0, -1]),
    heading: track([3, -3]),
  };
  assert.ok(Math.abs(sample(t, 'position', 1.5)[0] - 2.25) < 1e-8);
  assert.equal(sample(t, 'position', -4)[0], 0);
  assert.equal(sample(t, 'position', 6)[0], 9);
  assert.equal(sample(t, 'stance', 0.999), 1);
  assert.equal(sample(t, 'stance', 1), 7);
  assert.ok(Math.abs(sample(t, 'heading', 0.5) - Math.PI) < 1e-7);
  assert.equal(sample(t, 'headOrientation', 0.5)[3], 1);
});
test('rolling window rebases all lanes and sparse events after wrapping at uneven frame times', () => {
  const r = new Recorder(2),
    play = {
      rider: new Rider(),
      at: new Vector3(),
      cam: { position: new Vector3(), quaternion: new Quaternion(), fov: 71 },
      first: false,
      steps: [],
    };
  r.record(play, 10, 0);
  for (let i = 1; i <= 301; i++) {
    play.at.x = i / 100;
    play.rider.pos.copy(play.at);
    r.record(play, 10, 0.01);
    if (i === 20 || i === 200) r.event('land', { impact: i });
  }
  const { tracks, events, duration } = r.snapshot();
  assert.equal(duration, 2);
  assert.ok(Math.abs(tracks.position.values[0] - 1) < 1e-8);
  assert.ok(Math.abs(tracks.position.values.at(-3) - 3) < 1e-8);
  assert.equal(events.length, 1);
  assert.ok(Math.abs(events[0].time - 1) < 1e-8);
});

test('seeking backward or forward reconstructs continuous pose, contact history and groove filters', () => {
  const ride = decodeRide(
    encodeRide({
      duration: 35,
      events: [{ time: 31.5, type: 'step', speed: 1, x: 315, y: 2968, z: 0, side: 1, heading: 0, depth: 0.03, groomed: 1 }],
      tracks: {
        position: track(Array.from({ length: 36 }, (_, i) => [i * 10, 3000 - i, Math.sin(i)]).flat()),
        grounded: track([1, 1, 1, 0, 1], 0.5),
        heading: track([0, 1, 2, 3, 4, 5], 0.2),
        speed: track([10]),
        steer: track([1, -1], 0.1),
      },
    }),
  );
  const seen = [],
    marks = {
      jobs: [],
      farJobs: [],
      lift() {
        this.last = null;
      },
      board(r) {
        if (!r.grounded) return this.lift();
        if (this.last) this.along += r.pos.distanceTo(this.last);
        this.last = r.pos.clone();
        this.jobs.push(r.pos.x);
      },
      flush() {
        seen.push(...this.jobs);
        this.jobs.length = 0;
      },
    };
  const play = {
    tracks: marks,
    footprint() {
      marks.jobs.push('step');
    },
  };
  const snow = new Snow(ride, play, null);
  const state = t => {
    const r = new Rider(),
      at = new Vector3();
    poseAt(ride.tracks, t, r, at);
    return [r.pos, r.vel, r.heading, r.input.steer, at, marks.along, seen.slice(-400)];
  };
  const expected = new Map();
  for (let tick = 0; tick <= 4200; tick++) {
    snow.advance(tick / 120, false);
    marks.flush();
    if (tick === 3840 || tick === 4200) expected.set(tick / 120, state(tick / 120));
  }
  for (const t of [32, 35, 32]) {
    seen.length = 0;
    snow.seek(t);
    while (!snow.advance(t, true)) {}
    marks.flush();
    assert.deepEqual(state(t), expected.get(t));
  }
});

test('cuts hold the old camera and exclude the next shot from its tangent', () => {
  const t = { camera: { ...track([0, 0, 0, 1, 0, 0, 500, 0, 0, 501, 0, 0]), cuts: new Set([2]) } };
  assert.equal(sample(t, 'camera', 0.5)[0], 0.5);
  assert.equal(sample(t, 'camera', 1.75)[0], 1);
  assert.equal(sample(t, 'camera', 2)[0], 500);
  assert.equal(sample(t, 'camera', 2.5)[0], 500.5);
});

test('falls keep the whole body and come back on time', () => {
  const r = new Recorder(20),
    p = { rider: new Rider(), at: new Vector3(), cam: { position: new Vector3(), quaternion: new Quaternion(), fov: 71 }, first: false, steps: [] };
  const bodyAt = (t, row, at) => {
    for (let i = 0; i < 3; i++) row[at + i] = 100 * i + t;
    for (let q = 0; q < 17; q++) row.set([0, Math.sin(t + q), 0, Math.cos(t + q)], at + 3 + 4 * q);
  };
  let now = 0;
  p.figure = { ragdoll: { active: false }, save: (row, at) => bodyAt(now, row, at) };
  for (let i = 0; i < 600; i++) {
    now = i / 60;
    p.figure.ragdoll.active = (now > 2 && now < 4) || (now > 6 && now < 7);
    r.record(p, 10, i ? 1 / 60 : 0);
  }
  const ride = decodeRide(encodeRide(r.snapshot()));
  assert.equal(ride.falls.length, 2);
  assert.ok(Math.abs(ride.falls[0].time - 2) < 0.05 && Math.abs(ride.falls[1].time - 6) < 0.05);
  const want = new Float64Array(71);
  for (const f of ride.falls)
    for (let k = 0; k < f.count; k++) {
      bodyAt(f.time + k / 30, want, 0);
      for (let c = 0; c < 71; c++) assert.ok(Math.abs(ride.tracks.body.values[(f.from + k) * 71 + c] - want[c]) < 0.002);
    }
});
