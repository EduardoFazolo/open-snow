// A flight that was written down comes back as it was: body, suit, canopy, and on his feet afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE, Figure } from '../tools/rider/headless.mjs';
import { Wing } from '../src/wing/wing.js';
import { Recorder } from '../src/replay/recorder.js';
import { encodeRide, decodeRide, sample } from '../src/replay/format.js';
import { poseAt, Air } from '../src/replay/player.js';
import { Rider } from '../src/rider.js';
import { Walker } from '../src/walker.js';

const h = (x, z) => 1000 + Math.min(0, 1.1 * (z + 20)), ground = { height: h, normal: (x, z, o) => o.set(0, 1, z < -20 ? -1.1 : 0).normalize(), surface: () => 0 };
test('a recorded flight shows the same body, suit and canopy again', () => {
  const wing = new Wing({ ground }), figure = new Figure(true), rider = new Rider(ground), walker = new Walker(ground), cam = new THREE.PerspectiveCamera();
  Object.assign(figure, { ground, bare: true, headless() {} });
  figure.dress.update = () => {};
  const play = { rider, walker, cam, figure, wing, at: wing.at, steps: [], walking: false, ride: null, suited: true, flying: true, first: false, acc: 0 }, rec = new Recorder(), kept = [];
  wing.leap(new THREE.Vector3(0, 1000, -20), new THREE.Vector3(0, 0, -5), 0);
  let t = 0;
  for (let i = 0; i < 60 * 14; i++) {
    const dt = 1 / 60;
    if (i === 60 * 8) assert.ok(wing.pull());
    wing.input.bank = i > 300 && i < 400 ? 1 : 0;
    assert.equal(wing.update(dt), null);
    rider.pos.copy(wing.at), rider.vel.copy(wing.vel), (rider.heading = wing.flight.heading);
    figure.updateFly({ p: wing.at, q: wing.pose.q, vel: wing.vel, wind: 0.5 }, o => wing.pose.wish(o, wing.flight, { stage: wing.stage, open: wing.open, lands: wing.lands, time: t }), dt, t);
    rec.record(play, 12, dt);
    const f = wing.flight;
    kept.push({ t: rec.time, at: wing.at.clone(), body: figure.save(new Float64Array(71)), stage: wing.stage, bank: f.bank, open: f.open, spread: wing.open, load: f.load });
    t += dt;
  }
  Object.assign(play, { walking: true, flying: false });
  for (let i = 0; i < 60; i++) rec.record(play, 12, 1 / 60);
  const ride = decodeRide(encodeRide(rec.snapshot())), { tracks } = ride, r = new Rider(ground), at = new THREE.Vector3(), air = new Air(), seen = [];
  assert.equal(ride.falls.length, 1, 'his body in one piece, from the leap to the snow');
  for (const k of kept) {
    if (k.t > ride.duration - 0.1) break;
    poseAt(tracks, k.t, r, at);
    assert.equal(r.stance, 'fly');
    assert.equal(sample(tracks, 'cabin', k.t) & 2, 2);
    assert.ok(at.distanceTo(k.at) < 0.03, `${at.distanceTo(k.at)} m beside where he was`);
    for (const e of air.show(tracks, k.t, r, at, ground, false)) seen.push(e.type);
    if (k.t < 0.1 || Math.abs(k.t - 8) < 0.1 || k.t > 13.9) continue; // as he leaps, pulls and lands his numbers jump
    assert.ok(Math.abs(air.flight.bank - k.bank) < 0.05 && Math.abs(air.flight.open - k.open) < 0.06 && Math.abs(air.open - k.spread) < 0.06 && Math.abs(air.flight.load - k.load) < 0.35, `at ${k.t}`);
    assert.equal(air.stage === 'chute', k.stage === 'chute');
    const f = ride.falls[0], x = (k.t - f.time) * tracks.body.hz, i = Math.floor(x);
    if (i + 1 < f.count) for (let c = 0; c < 3; c++) assert.ok(Math.abs(tracks.body.values[71 * i + c] + (tracks.body.values[71 * (i + 1) + c] - tracks.body.values[71 * i + c]) * (x - i) - k.body[c]) < 0.05, 'the body is where he is');
  }
  assert.deepEqual(seen, ['leap', 'open']);
  poseAt(tracks, ride.duration - 0.2, r, at);
  assert.equal(r.stance, 'walk');
  assert.equal(air.ends()[0].type, 'land');
});
