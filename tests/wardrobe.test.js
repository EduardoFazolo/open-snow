// The wardrobe: whatever is made up there can be worn. Every garment in every fabric, ridden and fallen in, and no outfit leaves anything behind on the next one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THREE, Figure, Rider, hills, orient } from '../tools/rider/headless.mjs';
import { geometry } from '../src/figure.js';
import { Cloth } from '../src/motion/cloth.js';
import { OUTFITS, FABRICS, PARTS, jacket, trousers, dyes, patternOf, fabricOf } from '../src/motion/wardrobe.js';
import { sew, seams, onGlove } from '../src/motion/sewn.js';
import { SHEET } from '../src/motion/cloth.js';
import { roll, linedLegs } from '../src/motion/edges.js';

const f = readFileSync(new URL('../public/rider/shell.bin', import.meta.url)), bytes = f.buffer.slice(f.byteOffset, f.byteOffset + f.length);
const SMALL = [jacket({ long: -0.02, wide: -0.006, sleeve: -0.004 }), trousers({ wide: 0, hem: 0, long: 0 })], BIG = [jacket({ long: 0.16, wide: 0.03, hem: 0.02, sleeve: 0.02, cuff: 0.006, loose: 1.3 }), trousers({ wide: 0.055, long: 0.04, seat: 0.08, loose: 1.3 })];
// every named outfit, then each fabric once tight and once huge, tops and bottoms mixed
const names = Object.keys(FABRICS), mixes = [...Object.keys(OUTFITS), ...names.flatMap((n, i) => [SMALL, BIG].map((cuts, k) => ({ jacket: { cut: cuts[0], fabric: n }, trousers: { cut: [SMALL, BIG][(i + k) % 2][1], fabric: names[(i + 3) % names.length] } })))];
const label = o => (typeof o === 'string' ? o : `${o.jacket.fabric} ${o.jacket.cut === BIG[0] ? 'big' : 'small'} over ${o.trousers.fabric} ${o.trousers.cut === BIG[1] ? 'big' : 'small'}`);

test('every garment in every fabric rides and falls: never inside him for long, never torn', () => {
  const bad = [], all = [];
  mixes.forEach((o, run) => {
    const ground = hills(0.3, 0.3 + 0.05 * run, 1), r = new Rider(ground), fig = new Figure(), q = new THREE.Quaternion(), dt = 1 / 60;
    fig.dress.cloth.wear(o);
    r.place(0, 0, Math.PI * 0.8, 9 + (run % 5) * 2);
    let inside = 0, worst = 0, long = 0, far = 0, what = '';
    for (let i = 0; i < 60 * 7; i++) {
      const t = i * dt;
      if (!fig.ragdoll.active) {
        Object.assign(r.input, { steer: Math.sin(t * 3 + run), jump: t % 1.4 > 0.7 });
        r.step(1 / 120), r.step(1 / 120);
        r.crash = 0;
        if (i === 60 * 3) fig.fall({ vel: r.vel });
      }
      fig.update(r, r.pos, orient(r, q), dt, t);
      const c = fig.dress.cloth.check();
      inside = c.deep > 0.02 ? inside + dt : 0;
      if (inside > worst) (worst = inside), (what = c.what.deep);
      (long = Math.max(long, c.long)), (far = Math.max(far, c.far));
    }
    if (process.env.PRINT) console.log(label(o).padEnd(42), worst.toFixed(2), long.toFixed(2), far.toFixed(2), what);
    all.push(worst);
    if (!(worst <= 1 && long <= 3.5 && far <= 0.4)) bad.push(`${label(o)}: inside ${worst.toFixed(2)} s (${what}), stretch ${long.toFixed(2)}, reach ${far.toFixed(2)}`);
  });
  assert.equal(bad.join('\n'), '');
  // A tumble is chance: of 66 falls measured one lies on its own trouser leg for more than half a second, whatever he wears. So all of them together are judged.
  assert.ok(all.filter(s => s > 0.5).length <= 1 && all.reduce((a, b) => a + b) / all.length < 0.22, all.map(s => s.toFixed(2)).join(' '));
});

test('the shell and the nets are cut alike, every corner a number, every dye there', () => {
  for (const o of mixes) {
    const p = geometry(bytes, o).attributes.position, d = dyes(o);
    let ok = true;
    for (let i = 0; i < p.count; i++) ok &&= Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)) && Math.abs(p.getX(i)) < 0.9;
    assert.ok(ok, label(o));
    assert.equal(d.length, 16 * PARTS.length);
    assert.ok(d.flat().every(v => v >= 0 && Number.isFinite(v)), label(o));
  }
});

test('changing clothes leaves nothing behind', () => {
  const a = new Cloth('own'), b = new Cloth('own');
  for (const o of ['puffy', 'film', mixes.at(-1), 'own']) b.wear(o);
  for (const k of ['at', 'rest', 'push', 'pull', 'hold', 'free', 'light']) assert.deepEqual(b[k], a[k], k);
  assert.deepEqual(b.tubes, a.tubes);
});

test('the seams follow what he wears: both sides alike, and a pattern of one\'s own takes the place of the usual one', () => {
  const count = () => { let n = 0; for (let i = 0; i < seams.image.data.length; i += 4) n += seams.image.data[i] < 26; return n; }; // points within 4 mm of a line
  sew('own');
  const usual = count();
  assert.ok(usual > 5000, `${usual} points on a seam`);
  sew({ jacket: { pattern: {} }, trousers: { pattern: {} } });
  const gloves = count();
  assert.ok(gloves > 500 && gloves < usual / 2, `${gloves} points on the gloves alone`);
  sew({ jacket: { pattern: {} }, trousers: { pattern: {} }, gloves: { pattern: {} } });
  assert.equal(count(), 0);
  sew({ jacket: { pattern: { coat: { lines: [{ kind: 'zip', at: [[0, 0], [0, 0.4]] }], patches: [] } } } });
  assert.ok(count() > 0 && count() < usual);
  const [left, right] = ['leg0', 'leg1'].map(p => patternOf('own', p));
  left.lines.forEach((l, i) => l.at.forEach(([t, y], k) => assert.deepEqual([-t + 0, y], [right.lines[i].at[k][0] + 0, right.lines[i].at[k][1]])));
});

test('every hem and cuff is rolled as thick as its fabric says, and the trousers are closed from below', () => {
  const [count, , end] = new Uint32Array(bytes, 0, 3);
  const { data, index, at, many } = linedLegs(new Float32Array(bytes.slice(12, 12 + 48 * count)), new Uint16Array(bytes, 12 + 48 * count), end);
  assert.ok(many > 40 && many < 60, `${many} pieces of lining`);
  assert.equal((at - end) / 3, 6 * many);
  assert.ok(Math.max(...index.subarray(end, at)) < data.length / 12);
  for (const name of Object.keys(OUTFITS)) {
    const o = OUTFITS[name], rolled = data.slice();
    roll(o, data, rolled);
    for (const [bone, part] of [[16, 'jacket'], [7, 'jacket'], [9, 'jacket'], [3, 'trousers'], [5, 'trousers'], [14, 'jacket'], [17, 'jacket']]) {
      const thick = fabricOf(o, part).thick;
      let most = 0, moved = 0;
      for (let j = 0; j < data.length; j += 12) {
        if (data[j + 9] !== bone) continue;
        const d = Math.hypot(rolled[j] - data[j], rolled[j + 1] - data[j + 1], rolled[j + 2] - data[j + 2]);
        most = Math.max(most, d), (moved += d > 0);
        assert.ok(Math.abs(Math.hypot(rolled[j + 3], rolled[j + 4], rolled[j + 5]) - 1) < 0.02, `${name}: light of bone ${bone}`);
      }
      assert.ok(moved > 50 && Math.abs(most - thick) < 0.0005, `${name}, bone ${bone}: ${most} instead of ${thick}, ${moved} corners`);
    }
  }
});

test('every corner of a hand finds its own side of the glove pattern, clear of the sleeves, and creases most at the joints', () => {
  const g = geometry(bytes, 'own'), bone = g.attributes.skinIndex, net = g.attributes.net, pleat = g.attributes.pleat, sides = [0, 0];
  for (let i = 0; i < bone.count; i++) {
    const b = bone.getX(i), hand = b === 11 || b === 12 || (b >= 18 && b <= 25);
    if (!hand) { assert.ok(pleat.getX(i) < 5, `bone ${b} is taken for a glove`); continue; }
    if (pleat.getX(i) < 5) continue; // the strap, and the ball in the wrist
    const column = net.getW(i) * 10 + 1.5, row = ((pleat.getX(i) % 10) * 0.55) / 0.0635;
    assert.ok(column > 13.5 && column < SHEET.width && row > 31 && row < 42, `column ${column}, row ${row}`);
    sides[+(column > 20.3)]++;
  }
  assert.ok(sides[0] > 500 && sides[1] > 500, `${sides}`);
  const deep = y => Math.floor(onGlove(0, y, true, [0, 0])[1] / 10);
  assert.ok(deep(-0.126) > 2 * deep(-0.06));
});
