import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { encodeRide, decodeRide, sample } from '../src/replay/format.js';
import { Recorder } from '../src/replay/recorder.js';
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
