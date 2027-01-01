// Two skis, held against what real ones do (src/crafts/skis.js; every number: node tools/feel/skis.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { board } from '../src/crafts/board.js';
import { CRAFTS } from '../src/crafts/index.js';
import { go, skier, slope } from '../tools/feel/skis.mjs';
const DT = 1 / 120, kmh = r => r.vel.length() * 3.6,
  turn = (g, v, tuck = 0, s = 1.2) => { const r = skier(g, v); r.input.steer = 1; r.input.tuck = tuck; go(r, s); const h = r.heading; r.step(DT); return { m: (r.vel.length() * DT) / (r.heading - h), r }; };
test('a turn is as wide as his lean allows: v² over the radius is what he leans against', () => {
  for (const v of [10, 14, 20, 28]) {
    const { m, r } = turn(slope(10), v), g = r.vel.length() ** 2 / m / 9.81;
    assert.ok(g > 0.8 && g < 1.75, `${v} m/s: ${g.toFixed(2)} g`);
    assert.ok(Math.abs(r.incline) > 0.7 && Math.abs(r.edge) >= Math.abs(r.incline) && Math.abs(r.edge) < 1.23);
  }
  assert.ok(turn(slope(10), 28).m > 45 && turn(slope(10), 28).m < 75, 'at 100 km/h no 20 m turn');
  assert.ok(turn(slope(10), 16, 1).m < 0.85 * turn(slope(10), 16).m, 'driven with W it is tighter');
});
test('where the sidecut fits his way he carves clean; faster the skis smear, but by a few degrees', () => {
  assert.ok(Math.abs(turn(slope(10), 9).r.smear) < 0.03);
  const fast = Math.abs(turn(slope(10), 26).r.smear);
  assert.ok(fast > 0.03 && fast < 0.14, `${fast}`);
});
test('from edge to edge in less than a second, never at once', () => {
  for (const v of [10, 16, 25]) { const r = skier(slope(12), v); r.input.steer = 1; go(r, 1.2); const e = r.incline; r.input.steer = -1; r.step(DT); assert.ok(r.incline > 0.95 * e); const t = go(r, 3, q => q.incline > -0.85 * e); assert.ok(t > 0.4 && t < 1.05, `${v} m/s: ${t.toFixed(2)} s`); }
});
test('his weight comes off the skis between two turns, and the inner pole goes in', () => {
  const r = skier(slope(14), 12); r.input.steer = 1; go(r, 1.3); r.input.steer = -1;
  let light = 0, planted = -1; go(r, 1, q => { light = Math.max(light, q.light); if (q.poles[0].plant > 0.9) planted = 0; else if (q.poles[1].plant > 0.9) planted = 1; });
  assert.ok(light > 0.5 && planted === 0, `${light} ${planted}`);
});
test('the outer ski carries him, each has its own place, and in deep snow they share', () => {
  const load = (state, groomed) => { const { r } = turn(slope(14, state, groomed), 13); const [l, k] = r.skis; assert.ok(l.at.distanceTo(k.at) > 0.2 && l.at.distanceTo(k.at) < 0.7); return l.press / (l.press + k.press); }; // turning right the left one is outside
  const hard = load({}, 1), deep = load({}, 0);
  assert.ok(hard > 0.8 && hard < 0.95 && deep > 0.6 && deep < 0.75, `${hard} ${deep}`);
});
test('on ice the same turn slides out wide', () => {
  const ice = turn(slope(14, { ice: 1, hard: 1 }), 16), run = turn(slope(14), 16);
  assert.ok(ice.m > 1.5 * run.m && ice.r.wash > 0.4 && ice.r.skid > 0.4 && Math.abs(ice.r.smear) > 0.15 && Math.abs(ice.r.incline) < Math.abs(run.r.incline));
});
test('he stops as people stop: across his way when fast, in a plough when slow', () => {
  const stop = (g, v) => { const r = skier(g, v), p = r.pos.clone(); r.input.brake = 1; let most = 0, wedge = 0; const t = go(r, 20, q => { most = Math.max(most, Math.abs(q.slip)); wedge = Math.max(wedge, q.plough); return q.vel.length() > 0.4; }); return { t, m: r.pos.distanceTo(p), most, wedge }; };
  const usual = stop(slope(14), 20), slow = stop(slope(8), 4), deep = stop(slope(14, {}, 0), 20);
  assert.ok(usual.m > 38 && usual.m < 65 && usual.most > 1 && usual.wedge < 0.05, `${usual.m}`);
  assert.ok(slow.wedge > 0.8 && slow.most < 0.3 && slow.t < 5 && slow.m > 3, `${slow.t} s`);
  assert.ok(deep.m < usual.m);
});
test('on the flat he skates and pushes, on a hill he lets it run', () => {
  const r = skier(slope(0)); r.input.tuck = 1; const kinds = new Set(); go(r, 9, q => void kinds.add(q.stroke.kind));
  assert.ok(kmh(r) > 13 && kmh(r) < 26 && kinds.has('pole') && kinds.has('skate'), `${kmh(r)}`);
  const h = skier(slope(16), 12); h.input.tuck = 1; go(h, 2); assert.equal(h.stroke.kind, '');
  const s = skier(slope(20), 5); s.input.tuck = 1; go(s, 60); assert.ok(kmh(s) > 115 && kmh(s) < 165, `${kmh(s)}`);
});
test('skating slowly both poles go in at every second push, and none any more once he glides', () => {
  const r = skier(slope(0)), plants = []; r.input.tuck = 1; let had = 0;
  go(r, 12, q => { const s = q.stroke, now = q.poles[0].plant > 0.8 && q.poles[1].plant > 0.8; if (s.kind === 'skate' && now && !had) plants.push([s.beats, q.vel.length()]); had = now; });
  assert.ok(plants.length >= 2, `${plants.length}`);
  for (let i = 1; i < plants.length; i++) assert.equal(plants[i][0] - plants[i - 1][0], 2, `beats ${plants.map(p => p[0])}`);
  assert.ok(plants.every(p => p[1] < 5.7) && r.vel.length() > 5, `${plants.map(p => p[1].toFixed(1))}, at the end ${r.vel.length().toFixed(1)} m/s`);
});
test('skating, the ski he stands on glides along itself, out from under him, and never jumps', () => {
  const r = skier(slope(0), 4); r.input.tuck = 1; go(r, 1.5); const was = r.skis.map(k => k.at.clone()), about = r.pos.clone(); let beside = 0, most = 0, jump = 0, n = 0;
  go(r, 3, q => {
    q.skis.forEach((k, i) => {
      const go1 = k.at.clone().sub(was[i]), own = go1.clone().sub(q.pos).add(about); jump = Math.max(jump, own.length()); most = Math.max(most, k.at.distanceTo(q.pos));
      if (k.press > 0.3 && q.stroke.kind === 'skate' && go1.length() > 1e-4) (beside += Math.abs(go1.dot(k.across)) / go1.length()), n++;
      was[i].copy(k.at);
    }); about.copy(q.pos);
  });
  assert.ok(n > 100 && beside / n < 0.05, `${beside / n}`); assert.ok(most > 0.35 && most < 0.75, `${most}`); assert.ok(jump < 0.03, `${jump}`);
});
test('let go he comes round to the valley, held he ends across the hill and does not climb', () => {
  const r = skier(slope(18), 6, 1.3); go(r, 5); assert.ok(Math.abs(r.heading) < 0.25);
  const h = skier(slope(18), 9); h.input.steer = 1; go(h, 8); assert.ok(h.heading > 1.3 && h.heading < 1.75 && h.vel.length() > 2, `${h.heading} ${h.vel.length()}`);
});
test('linked turns keep the speed and find a rhythm', () => {
  const r = skier(slope(14), 13); go(r, 16, (q, t) => void (q.input.steer = Math.sign(Math.sin(t * 2)))); assert.ok(r.vel.length() > 13 && r.flow > 0.7);
});
test('he lands backwards without a fall, rides on that way, and turns round in one go as soon as he wants speed', () => {
  const r = skier(slope(18), 12); let fell = false; r.onFall = () => (fell = true);
  const points = () => Math.cos(Math.atan2(r.skis[0].along.x, -r.skis[0].along.z) - Math.atan2(r.vel.x, -r.vel.z));
  r.vel.y += 5; r.grounded = false; r.pos.y += 0.3; r.heading = 2.6; // nearly half a turn in the air
  let was = r.skis[0].along.clone(), jump = 0; const watch = () => void ((jump = Math.max(jump, was.angleTo(r.skis[0].along))), was.copy(r.skis[0].along));
  go(r, 4, () => !r.grounded); assert.ok(r.grounded && !fell); was.copy(r.skis[0].along);
  go(r, 2, watch); assert.ok(points() < -0.95 && r.vel.length() > 12, `${points()}`);
  r.input.tuck = 1; const v = r.vel.length(); const t = go(r, 3, () => (watch(), points() < 0.99));
  assert.ok(t > 0.3 && t < 0.9 && r.vel.length() > 0.9 * v && !fell, `${t} s, ${v} ${r.vel.length()}`);
  go(r, 0.5, watch); assert.ok(r.about === 0 && jump < 0.12, `never a jump: ${jump}`);
});
test('numbers stay numbers, whatever keys fall on him, and from board to skis and back', () => {
  let seed = 9; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let k = 0; k < 25; k++) {
    const r = skier(slope(rnd() * 38, { ice: rnd(), wet: rnd(), fresh: rnd() * 0.5 }, rnd() > 0.5 ? 1 : 0), rnd() * 25, rnd() * 6);
    for (let i = 0; i < 120 * 12; i++) {
      if (i % 50 === 0) Object.assign(r.input, { steer: rnd() > 0.3 ? rnd() * 2 - 1 : 0, tuck: rnd() > 0.5 ? 1 : 0, brake: rnd() > 0.7 ? rnd() : 0, jump: rnd() > 0.8, slide: rnd() > 0.8 ? rnd() * 2 - 1 : 0 });
      if (i === 700) r.mount(k % 2 ? board : CRAFTS.skis);
      r.step(DT);
    }
    for (const v of [...r.pos.toArray(), ...r.vel.toArray(), r.heading, r.edge, r.slip, r.skis[0].press, r.skis[1].at.y]) assert.ok(Number.isFinite(v));
    assert.ok(r.vel.length() < 60);
  }
});
