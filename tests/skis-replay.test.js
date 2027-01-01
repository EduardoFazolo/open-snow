// A ride on skis that was written down comes back as it was: both skis, both poles, pushing, turning, stopping, and landing backwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { Recorder } from '../src/replay/recorder.js';
import { encodeRide, decodeRide } from '../src/replay/format.js';
import { Player, poseAt } from '../src/replay/player.js';
import { CRAFTS } from '../src/crafts/index.js';
import { Rider } from '../src/rider.js';
import { slope } from '../tools/feel/skis.mjs';

const ground = slope(15);
const ride = (craft, seconds, keys) => {
  const r = new Rider(ground), at = new Vector3(), prev = new Vector3(), cam = new PerspectiveCamera(), rec = new Recorder(), kept = [];
  r.mount(CRAFTS[craft]);
  r.place(0, 0, 0, 0);
  const play = { rider: r, cam, at, prev, steps: [], walking: false, ride: null, first: false, acc: 0 };
  for (let i = 0; i < seconds * 60; i++) {
    keys(r, i / 60);
    for (let k = 0; k < 2; k++) prev.copy(r.pos), r.step(1 / 120);
    at.copy(prev); // no part of a step is left over (`acc` 0): what is seen is one step behind, as in the game
    rec.record(play, 12, 1 / 60);
    kept.push({ t: rec.time, about: r.about, heading: r.heading, skis: r.skis?.map(s => ({ along: s.along.clone(), across: s.across.clone(), edge: s.edge, at: s.at.clone().sub(r.pos), press: s.press })), poles: r.poles?.map(p => p.plant), kind: r.stroke?.kind, much: r.stroke?.much });
  }
  return { film: decodeRide(encodeRide(rec.snapshot())), kept };
};
test('skis and poles come back as they were', () => {
  const { film, kept } = ride('skis', 24, (r, t) => Object.assign(r.input, { tuck: t < 3 ? 1 : 0, steer: t > 5 && t < 18 ? Math.sin((t - 5) * 2.2) : 0, brake: t > 19 ? 1 : 0 })), r = new Rider(ground), at = new Vector3();
  let far = 0, turned = 0, edges = 0, poles = 0, n = 0;
  for (const k of kept) {
    if (k.t < 0.1 || k.t > film.duration - 0.1) continue;
    poseAt(film.tracks, k.t, r, at);
    assert.equal(r.craft, CRAFTS.skis);
    n++;
    for (const i of [0, 1]) {
      far = Math.max(far, r.skis[i].at.clone().sub(r.pos).distanceTo(k.skis[i].at));
      turned = Math.max(turned, r.skis[i].along.angleTo(k.skis[i].along));
      edges = Math.max(edges, Math.abs(r.skis[i].edge - k.skis[i].edge));
      if (Math.abs(r.poles[i].plant - k.poles[i]) > 0.3) poles++; // it goes in within one picture: up to a thirtieth of a second beside
    }
  }
  assert.ok(far < 0.03, `a ski ${far.toFixed(3)} m beside where it was`);
  assert.ok(turned < 0.05, `turned ${turned.toFixed(3)} rad`);
  assert.ok(edges < 0.05, `edge ${edges.toFixed(3)} rad`);
  assert.ok(poles < 0.03 * n, `${poles} of ${n} moments with another pole`);
});
test('landing backwards he never stands crosswise for a picture', () => {
  let jumped = false;
  const { film, kept } = ride('skis', 14, (r, t) => {
    Object.assign(r.input, { tuck: t < 6 ? 1 : 0, jump: t > 6 && t < 6.6 });
    if (!r.grounded && !jumped && r.air > 0.1) (jumped = true), (r.heading = 2.6);
  });
  assert.ok(kept.some(k => Math.abs(k.about) > 3), 'he rode backwards');
  const tracks = Player.cut(film).tracks, r = new Rider(ground), at = new Vector3(), was = new Vector3();
  for (let t = 0.2, first = true; t < film.duration - 0.1; t += 1 / 240, first = false) {
    poseAt(tracks, t, r, at);
    const on = kept[Math.round(t * 60)];
    if (!first && Math.abs(on.about) > 3.1) assert.ok(r.skis[0].along.angleTo(was) < 0.12, `${r.skis[0].along.angleTo(was)} rad in 4 ms at ${t}`);
    was.copy(r.skis[0].along);
  }
});
test('a ride on the board is written as before', () => {
  const { film } = ride('board', 6, (r, t) => Object.assign(r.input, { tuck: 1, steer: Math.sin(t * 2) })), r = new Rider(ground);
  assert.ok(!film.tracks.craft && !film.tracks.own);
  r.mount(CRAFTS.skis);
  poseAt(film.tracks, 3, r, new Vector3());
  assert.equal(r.craft, CRAFTS.board);
});
