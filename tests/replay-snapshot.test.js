// Saving copies the recorder's ring. The copy must be the same, byte for byte, as taking every value on its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { encodeRide, schema } from '../src/replay/format.js';
import { Recorder } from '../src/replay/recorder.js';
import { Rider } from '../src/rider.js';

const SECONDS = 7,
  FULL = SECONDS * 60 + 1; // rows in the ring
const noise = (i, k) => Math.sin(i * 12.9898 + k * 78.233);

// The game's own recorder, fed one picture per row with a different value in every place.
function ride(frames, seconds = SECONDS) {
  const r = new Recorder(seconds),
    play = {
      rider: new Rider(),
      at: new Vector3(),
      prev: new Vector3(),
      cam: { position: new Vector3(), quaternion: new Quaternion(), fov: 71 },
      acc: 0,
      first: false,
      steps: [],
    },
    { rider, at, prev, cam } = play;
  for (let i = 0; i < frames; i++) {
    const n = k => noise(i, k);
    at.set(i / 9, 2000 + n(1), n(2));
    rider.pos.copy(at);
    prev.set(at.x - n(3), at.y - n(4), at.z - n(5));
    cam.position.set(at.x + n(6), at.y + 2, at.z + n(7));
    cam.quaternion.set(n(8), n(9), n(10), 1).normalize();
    cam.fov = 71 + n(11);
    rider.normal.set(n(12), 1, n(13)).normalize();
    ['heading', 'edge', 'slip', 'skid', 'load', 'air', 'flip', 'spinRate', 'charge'].forEach((name, k) => (rider[name] = n(14 + k)));
    rider.grounded = i % 50 > 5;
    rider.vel.set(n(23) * 20, 0, 5);
    Object.assign(rider.input, { steer: n(24), tuck: n(25), brake: n(26) });
    if (i % 40 === 7) r.event('land', { impact: i });
    r.record(play, 10 + n(27), i ? 1 / 60 : 0);
  }
  assert.equal(r.frames, frames);
  return r;
}

// How the tracks were copied before: one track after the other, one value at a time.
function plain(r, tracks) {
  const start = Math.max(0, r.frames - r.capacity),
    { stride } = Recorder,
    sport = ['craft', 'own'].reduce((n, k) => n + schema[k][0], 0), // the last columns: left out of a ride on the board
    out = {};
  let offset = 0;
  for (const [name, { hz }] of Object.entries(tracks)) {
    if (name === 'day') break; // not in the ring, always last here
    const width = schema[name][0],
      step = 60 / hz,
      values = new Float64Array(Math.ceil((r.frames - start) / step) * width);
    for (let i = start, k = 0; i < r.frames; i += step)
      for (let c = 0; c < width; c++) values[k++] = r.at(i % r.capacity, offset + c);
    out[name] = { hz, values };
    offset += width;
  }
  assert.equal(offset + sport, stride, 'every column of the ring is saved');
  return out;
}

const bytes = v => Buffer.from(v.buffer, v.byteOffset, v.byteLength);

test('an empty ride cannot be saved', () => {
  assert.throws(() => new Recorder(SECONDS).snapshot(), /Ride for a moment first/);
});
for (const [name, frames] of [
  ['one row', 1],
  ['a short ride', 100],
  ['one row before full', FULL - 1],
  ['exactly full', FULL],
  ['one row past full', FULL + 1],
  ['wrapped several times', Math.round(FULL * 3.4)],
  ['wrapped to exactly the start again', FULL * 3],
])
  test(`the saved copy is the ring, byte for byte: ${name}`, () => {
    const r = ride(frames),
      before = r.pages.map(p => bytes(p).toString('base64')).join(),
      saved = r.snapshot({ date: 'then', name: 'x' }),
      old = plain(r, saved.tracks);
    assert.deepEqual(Object.keys(saved.tracks), [...Object.keys(old), 'day']);
    for (const lane in old) {
      assert.equal(saved.tracks[lane].hz, old[lane].hz);
      assert.ok(saved.tracks[lane].values instanceof Float64Array);
      assert.ok(bytes(saved.tracks[lane].values).equals(bytes(old[lane].values)), lane);
    }
    const file = Buffer.from(encodeRide(saved));
    assert.ok(file.equals(Buffer.from(encodeRide({ ...saved, tracks: { ...old, day: saved.tracks.day } }))), 'the saved file');
    assert.equal(r.pages.map(p => bytes(p).toString('base64')).join(), before, 'the ring itself is untouched');
  });

// Longer than one page of memory, and round the end of the ring in the middle of a page.
for (const [name, seconds, frames] of [
  ['a ride over two pages', 700, 25000],
  ['a ring of more than one page, wrapped', 400, 31000],
])
  test(`the saved copy is the ring, byte for byte: ${name}`, () => {
    const r = ride(frames, seconds),
      saved = r.snapshot({ date: 'then' }),
      old = plain(r, saved.tracks);
    for (const lane in old) assert.ok(bytes(saved.tracks[lane].values).equals(bytes(old[lane].values)), lane);
    assert.equal(saved.duration, (Math.min(frames, seconds * 60 + 1) - 1) / 60);
  });
test('a short ride takes little memory, and more than an hour is kept whole', () => {
  const r = new Recorder();
  assert.ok(r.capacity > 2 * 3600 * 60);
  assert.equal(r.pages.length, 0);
});
