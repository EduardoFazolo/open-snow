// The ways in the streets (src/snow/ways.js): what goes in comes out where it was, under lanes that stay as they were.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { boxed, pack, under, crossed, inside, pavements, CELL, ROOM, FINE, KINDS, PAINT, REACH, TARRED, TILE, YARD } from '../src/snow/ways.js';
import { chosen, chosenPanes } from '../src/snow/lights.js';
import { read as readBanks } from '../src/resort/bankfile.js';
import { read as lampsOf } from '../src/resort/lampfile.js';
import { measured, STREETS } from '../tools/resort/measured.mjs';

const meta = { width: 1024, height: 512, step: 2, west: -300, north: 100 }, row = meta.width >> 2, top = row * (meta.height >> 2), across = (meta.width * 2) / CELL, first = (across * ((meta.height * 2) / CELL)) / 2;
/** As the ground reads them in src/snow/street.js. */
function at(map, x, z) {
  const i = Math.floor((x - meta.west) / CELL), j = Math.floor((z - meta.north) / CELL), head = map.ways[j * across + i], out = [];
  for (let k = 0; k < head % 256; k++) {
    const o = 2 * (first + Math.floor(head / 256) + k), e = [map.ways[o], map.ways[o + 1]], p = v => [(v & 2047) / FINE + i * CELL - ROOM + meta.west, ((v >> 11) & 2047) / FINE + j * CELL - ROOM + meta.north];
    out.push([...p(e[0]), ...p(e[1]), ...KINDS[(e[0] >> 22) | ((e[1] >> 22) << 2)]]);
  }
  return out;
}
const lanes = () => Float32Array.from({ length: 2 * top }, (_, i) => Math.sin(i));

test('a road is found again in every square it runs through, and the lanes stay as they were', () => {
  const map = under(lanes().buffer, pack([[-250, 150, 200, 260, 2, 5.2], [10, 700, 14, 700, 0, 2]], meta), meta);
  assert.deepEqual(map.lanes, lanes());
  assert.equal(map.ways.length % (2 * row), 0);
  for (let t = 0.02; t < 1; t += 0.05) {
    const x = -250 + 450 * t, z = 150 + 110 * t, near = at(map, x, z);
    assert.equal(near.length, 1);
    const [ax, az, bx, bz, pairs, wide, bare] = near[0], L = Math.hypot(bx - ax, bz - az);
    assert.ok(Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / L < 0.05, 'off its line');
    assert.deepEqual([pairs, wide, bare], [2, 5, 0]);
  }
  assert.deepEqual(at(map, 12, 701)[0].slice(4), [0, 2, 0]);
  assert.equal(at(map, 500, 1000).length, 0);
  assert.ok(crossed(map, meta, -250, 150) && !crossed(map, meta, 500, 1000) && !crossed(map, meta, -1e4, 0));
});
test('how deep a place lies in a street, and whether the plough keeps it bare', () => {
  const map = under(lanes().buffer, pack([[-250, 300, 200, 300, 2, 7.5, 1], [0, 200, 0, 400, 1, 3, 0]], meta), meta), near = (a, b) => assert.ok(Math.abs(a - b) < 0.06, `${a} for ${b}`);
  near(inside(map, meta, -100, 300).bare, 3.75);
  near(inside(map, meta, -100, 303).bare, 0.75);
  near(inside(map, meta, -100, 306).bare, -2.25);
  near(inside(map, meta, 0.5, 250).way, 1);
  assert.equal(inside(map, meta, 0.5, 250).bare, -99);
  assert.deepEqual({ ...inside(map, meta, 500, 900) }, { bare: -99, way: -99, stone: -99, path: -99 });
  assert.deepEqual({ ...inside(map, meta, -1e5, 0) }, { bare: -99, way: -99, stone: -99, path: -99 });
});
test('a pavement is swept, but no road; beside it people walk, over it none of the plough\'s banks lie', () => {
  const map = under(lanes().buffer, pack([[-250, 300, 200, 300, 2, 7.5, 1], [-250, 306.6, 200, 306.6, 0, 2.5, 1]], meta), meta), d = { ...inside(map, meta, 0, 306.6) }, on = pavements(map, meta);
  assert.ok(Math.abs(d.stone - 1.25) < 0.06 && Math.abs(d.bare + 2.85) < 0.06 && Math.abs(d.way - 1.25) < 0.06);
  assert.ok(on(0, 306) && !on(500, 306) && !on(-1e5, 0));
  if (!existsSync('data/baked/terrain.json')) return;
  const real = JSON.parse(readFileSync('data/baked/terrain.json')), ways = under(new ArrayBuffer(2 * real.width * real.height / 4), new Uint8Array(readFileSync('mountains/les-2-alpes/town/ways.bin')).buffer, real);
  const file = readFileSync('mountains/les-2-alpes/town/banks.bin'), all = readBanks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length)), street = readFileSync('mountains/les-2-alpes/town/street.f32'), things = new Float32Array(street.buffer.slice(street.byteOffset, street.byteOffset + street.length));
  let on2 = 0, cars = 0;
  for (let o = 0; o < all.length; o += 5) if (inside(ways, real, all[o], all[o + 1]).stone > 0.1) on2++;
  for (let i = 0; i < things.length; i += 9) if ((things[i] === 1 || things[i] === 7) && inside(ways, real, things[i + 1], things[i + 3]).stone > -0.4) cars++;
  assert.deepEqual([on2, cars], [0, 0]);
});
test('a bay ends square and is asphalt, a white line is nothing to walk or drive on, a path of asphalt is swept like stones', () => {
  const w = KINDS[YARD][1], map = under(lanes().buffer, pack([[-250, 300, 200, 300, KINDS[YARD][0], w, KINDS[YARD][2]], [-250, 500, 200, 500, ...KINDS[PAINT]], [-250, 700, 200, 700, ...KINDS[TARRED]]], meta), meta), on = pavements(map, meta);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.06, `${a} for ${b}`);
  near(inside(map, meta, -100, 300).bare, w / 2);
  near(inside(map, meta, 200.5, 300).bare, -0.5);
  near(inside(map, meta, 200.5, 300 + w / 2 - 0.2).bare, -0.5); // a corner, not a round end
  assert.deepEqual({ ...inside(map, meta, 0, 500) }, { bare: -99, way: -99, stone: -99, path: -99 });
  near(inside(map, meta, 0, 700).stone, 1.25);
  assert.ok(on(0, 700) && !on(0, 300));
});
test('the measured street: asphalt as wide as in the photo, no piste snow on it, cars in bays, lamps and posts beside them', { skip: !existsSync('data/baked/control_4m.rgba') }, () => {
  const file = n => { const b = readFileSync(n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, real = JSON.parse(readFileSync('data/baked/terrain.json')), map = under(new ArrayBuffer(2 * real.width * real.height / 4), new Uint8Array(file('mountains/les-2-alpes/town/ways.bin')), real), ctl = new Uint8Array(file('data/baked/control_4m.rgba'));
  for (const m of STREETS.filter(m => m.walk)) { // the one read by eye
    for (let s = 20; s < m.long - 20; s += 5) for (const side of [-1, 1]) {
      if (s > m.open[0] - 6 && s < m.open[1] + 48) continue; // the open place and the roundabout
      const e = Math.abs(m.edge(s, side)), at = o => inside(map, real, ...m.at(s, side * o));
      assert.ok(at(e - 0.6).bare > 0, `${m.name} ${s} m: no asphalt ${e - 0.6} m out`);
      assert.ok(at(e + 0.6).bare < 0, `${m.name} ${s} m: asphalt ${e + 0.6} m out`);
      const [x, z] = m.at(s, side * 5), i = Math.floor((x - real.west) / 4), j = Math.floor((z - real.north) / 4);
      assert.ok(ctl[4 * (j * (real.width >> 1) + i)] < 40, 'piste snow on a street');
    }
    const lamps = lampsOf(file('mountains/les-2-alpes/town/lamps.bin')).filter(l => measured(l.x, l.z)?.m === m), posts = new Float32Array(file('mountains/les-2-alpes/town/posts.bin')); let roped = 0;
    assert.ok(lamps.length > 12 && lamps.every(l => inside(map, real, l.x, l.z).bare < -0.2), 'a lamp on the asphalt');
    for (let i = 0; i < posts.length; i += 2) if (measured(posts[i], posts[i + 1])?.m === m) roped++, assert.ok(inside(map, real, posts[i], posts[i + 1]).stone < 0);
    assert.ok(roped > 30);
  }
});
test('the ground works out the same widths as the list', () => {
  const wgsl = readFileSync('src/snow/street.js', 'utf8').match(/fn streetWide\(kind: u32\) -> f32 \{(.*)\}/)[1].replace(/\/\*.*?\*\//, '').replace(/let k = f32\(kind\);/, 'const k = kind;').replace(/(\d)u\b/g, '$1');
  const wide = new Function('kind', wgsl);
  KINDS.forEach(([, w], i) => i && assert.equal(wide(i), w));
});
test('the lamps that shine in the road fade in and out while one walks, none jumps', () => {
  const lamps = Array.from({ length: 60 }, (_, i) => [(i % 2) * 9, 0, -i * 13]).flat();
  let last = new Map(), most = 0;
  for (let z = 0; z > -600; z -= 0.5) {
    const now = new Map(chosen(lamps, 4, z, 0, -1, 11));
    assert.ok(now.size <= 11 && now.size > 3);
    for (const k of new Set([...last.keys(), ...now.keys()])) if (z < 0) most = Math.max(most, Math.abs((last.get(k) ?? 0) - (now.get(k) ?? 0)));
    last = now;
  }
  assert.ok(most < 0.09, `a jump of ${most}`);
});
test('the shop windows that shine in the road fade too, also when one steps behind their wall', () => {
  const all = { at: [], out: [] };
  for (let i = 0; i < 40; i++) all.at.push(i % 2 ? 14 : -9, 0, -i * 7), all.out.push(i % 2 ? -Math.PI / 2 : Math.PI / 2); // both sides of a street, looking at each other
  for (const way of [t => [2, -t, 0, -1], t => [30 - t / 4, -90, -1, 0]]) { // along it, and through the houses across it
    let last = null, most = 0;
    for (let t = 0; t < 240; t += 0.4) {
      const [x, z, dx, dz] = way(t), now = new Map(chosenPanes(all, x, z, dx, dz, 8));
      for (const i of now.keys()) assert.ok((x - all.at[3 * i]) * Math.sin(all.out[i]) > -4, 'seen from behind');
      if (last) for (const k of new Set([...last.keys(), ...now.keys()])) most = Math.max(most, Math.abs((last.get(k) ?? 0) - (now.get(k) ?? 0)));
      last = now;
    }
    assert.ok(most < 0.25, `a jump of ${most}`);

  }
});
test('without the file there are no ways, and a file for another map is refused', () => {
  const map = under(lanes().buffer, null, meta);
  assert.ok(map.ways.every(v => v === 0));
  assert.throws(() => under(lanes().buffer, pack([[0, 200, 30, 200, 1, 4]], meta).slice(0, -6), meta));
});
test('the real ways fit the real map', { skip: !existsSync('data/baked/terrain.json') }, () => {
  const real = JSON.parse(readFileSync('data/baked/terrain.json')), file = new Uint8Array(readFileSync('mountains/les-2-alpes/town/ways.bin'));
  const map = under(new ArrayBuffer(2 * real.width * real.height / 4), file.buffer, real);
  assert.ok(map.ways.byteLength < 7e5, 'more than 0.7 MB on the graphics chip');
  assert.ok(map.ways.every(v => v >= 0 && v < 2 ** 24 && Number.isInteger(v)));
});
test('the banks of the plough lie beside the bare roads, never on one', { skip: !existsSync('data/baked/terrain.json') }, () => {
  const real = JSON.parse(readFileSync('data/baked/terrain.json')), map = under(new ArrayBuffer(2 * real.width * real.height / 4), new Uint8Array(readFileSync('mountains/les-2-alpes/town/ways.bin')).buffer, real);
  const file = readFileSync('mountains/les-2-alpes/town/banks.bin'), all = readBanks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
  assert.ok(all.length / 5 > 20000 && file.length < 4.5e5);
  let on = 0, wrong = 0;
  for (let o = 0; o < all.length; o += 5) {
    const [x, z, a, wide, high] = all.subarray(o, o + 5), { bare } = inside(map, real, x, z);
    assert.ok(wide > 0.3 && wide < 1.6 && high > 0.1 && high < 1.6);
    if (bare > 0) on++;
    // Its steep side looks to the road: that lies on its left.
    if (inside(map, real, x + Math.cos(a) * -1, z - Math.sin(a)).bare < bare) wrong++;
  }
  assert.equal(on, 0);
  assert.ok(wrong < all.length / 5 / 100, `${wrong} the wrong way round`);
});
test('the posts stand in rows beside a pavement, none on it, on a road or on a crossing', { skip: !existsSync('data/baked/terrain.json') }, () => {
  const real = JSON.parse(readFileSync('data/baked/terrain.json')), f = p => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, map = under(new ArrayBuffer(2 * real.width * real.height / 4), f('mountains/les-2-alpes/town/ways.bin'), real), p = new Float32Array(f('mountains/les-2-alpes/town/posts.bin'));
  assert.ok(p.length / 2 > 400);
  let roped = 0;
  for (let i = 0; i < p.length; i += 2) {
    const { bare, stone } = inside(map, real, p[i], p[i + 1]);
    assert.ok(bare < -0.2, `post ${i / 2} on a road: ${bare}`);
    assert.ok(stone < 0 && stone > -1.5, `post ${i / 2}: ${stone} m into the pavement`);
    if (Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) < 3.1) roped++;
  }
  assert.ok(roped > p.length * 0.35, 'a rope needs two posts');
});
test('the chip gets the same numbers in half the memory', () => {
  const real = JSON.parse(readFileSync('data/baked/terrain.json')), f = p => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const map = under(f('data/baked/lanes_8m.f32'), new Uint8Array(f('mountains/les-2-alpes/town/ways.bin')), real), box = boxed(map, real), w = real.width >> 2, h = real.height >> 2;
  let wrong = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = Math.min(Math.max(i - box.x, 0), box.width - 1), y = Math.min(Math.max(j - box.z + box.rows, box.rows), box.height - 1), a = 2 * (j * w + i), b = 2 * (y * box.width + x);
    if (map.lanes[a] !== box.data[b] || map.lanes[a + 1] !== box.data[b + 1]) wrong++;
  }
  for (let i = 0; i < map.ways.length; i++) if (map.ways[i] !== box.data[i]) wrong++;
  assert.equal(wrong, 0);
  assert.ok(box.data.length < 0.55 * (map.lanes.length + map.ways.length));
});
test('the short lists of a tile say the same as all pieces of its square, to the last digit', () => {
  const s = v => { const t = Math.min(Math.max((v + 3) / 3.3, 0), 1); return t * t * (3 - 2 * t); };
  /** wayFirm in src/snow/ways.js: `from` the first of `many` pieces, u and v the place in its square. */
  const most = (d, from, many, u, v) => {
    let out = 0;
    for (let k = from; k < from + many; k++) {
      const [a, b] = [d[2 * k], d[2 * k + 1]], kind = (a >> 22) | ((b >> 22) << 2), ax = (a & 2047) / FINE, az = ((a >> 11) & 2047) / FINE, dx = (b & 2047) / FINE - ax, dz = ((b >> 11) & 2047) / FINE - az, l = dx * dx + dz * dz, px = u + ROOM - ax, pz = v + ROOM - az;
      if (l < 4e-4 || kind === PAINT) continue;
      const t = Math.min(Math.max((px * dx + pz * dz) / l, 0), 1);
      out = Math.max(out, s(KINDS[kind][1] / 2 - Math.hypot(px - t * dx, pz - t * dz)) * (kind === 1 || kind === YARD || kind >= TARRED ? 1 : 0.75));
    }
    return out;
  };
  // What street.js goes by: every piece no further away than it reaches, in the same order (of two that are alike the first one counts).
  const close = (d, from, many, u, v) => {
    const out = [];
    for (let k = from; k < from + many; k++) {
      const [a, b] = [d[2 * k], d[2 * k + 1]], kind = (a >> 22) | ((b >> 22) << 2), ax = (a & 2047) / FINE, az = ((a >> 11) & 2047) / FINE, dx = (b & 2047) / FINE - ax, dz = ((b >> 11) & 2047) / FINE - az, l = dx * dx + dz * dz, px = u + ROOM - ax, pz = v + ROOM - az;
      if (l < 4e-4) continue;
      const t = Math.min(Math.max((px * dx + pz * dz) / l, 0), 1);
      if (Math.hypot(px - t * dx, pz - t * dz) <= KINDS[kind][1] / 2 + REACH) out.push(a, b);
    }
    return out.join();
  };
  const real = existsSync('data/baked/terrain.json') && JSON.parse(readFileSync('data/baked/terrain.json')), f = p => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  let seed = 5; const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647, at = i => [-300, 100][i] + dice() * [2048, 1024][i];
  const drawn = pack(Array.from({ length: 160 }, (_, i) => { const x = at(0), z = at(1), a = dice() * 7, r = dice() * 90; return [x, z, x + r * Math.cos(a), z + r * Math.sin(a), ...KINDS[i % KINDS.length]]; }), meta);
  for (const [map, m] of [[under(lanes().buffer, drawn, meta), meta], ...(real ? [[under(f('data/baked/lanes_8m.f32'), new Uint8Array(f('mountains/les-2-alpes/town/ways.bin')), real), real]] : [])]) {
    const { data: d, tiles, rows, width } = boxed(map, m), across = Math.ceil((m.width * m.step) / CELL), down = Math.ceil((m.height * m.step) / CELL), first = Math.ceil((across * down) / 2), PER = CELL / TILE, busy = [];
    for (let c = 0; c < across * down; c++) d[c] % 256 ? busy.push(c) : assert.equal(d[2 * tiles + c], 0);
    let on = 0, wrong = 0, all = 0, few = 0;
    for (let k = 0; k < 60000; k++) {
      const c = busy[Math.floor(dice() * busy.length)], u = dice() * CELL, v = dice() * CELL, from = d[2 * tiles + c], list = d[2 * from + Math.floor(v / TILE) * PER + Math.floor(u / TILE)];
      const a = most(d, first + Math.floor(d[c] / 256), d[c] % 256, u, v), b = most(d, from + (PER * PER) / 2 + Math.floor(list / 256), list % 256, u, v);
      if (a > 0) on++;
      if (a !== b || close(d, first + Math.floor(d[c] / 256), d[c] % 256, u, v) !== close(d, from + (PER * PER) / 2 + Math.floor(list / 256), list % 256, u, v)) wrong++;
      (all += d[c] % 256), (few += list % 256);
    }
    assert.ok(on > 4000, `${on} places in a street`);
    assert.equal(wrong, 0);
    assert.ok(few < all / (m === real ? 5 : 2), `${few} pieces read in place of ${all}`);
    assert.ok(d.subarray(0, 2 * rows * width).every(v => v >= 0 && v < 2 ** 24 && Number.isInteger(v)));
  }
});
test('every door is reached: a way begins before it and goes on without a gap to the street', { skip: !existsSync('data/baked/terrain.json') }, () => {
  const real = JSON.parse(readFileSync('data/baked/terrain.json')), ways = under(new ArrayBuffer(2 * real.width * real.height / 4), new Uint8Array(readFileSync('mountains/les-2-alpes/town/ways.bin')).buffer, real);
  const street = readFileSync('mountains/les-2-alpes/town/street.f32'), things = new Float32Array(street.buffer.slice(street.byteOffset, street.byteOffset + street.length)), lost = []; let doors = 0;
  for (let i = 0; i < things.length; i += 9) {
    if (things[i] !== 5) continue;
    const x = things[i + 1] - things[i + 5] * 0.9, z = things[i + 3] + things[i + 4] * 0.9, seen = new Set(['0,0']), next = [[0, 0]]; let there = false; doors++;
    while (next.length && !there) { // step by step over what is walked or driven, to a bare road or 8 m away
      const [a, b] = next.pop(), d = inside(ways, real, x + a / 2, z + b / 2); if (d.way < (a || b ? 0 : -0.6)) continue;
      if (d.bare > 0 || Math.hypot(a, b) > 16) there = true;
      for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${a + p},${b + q}`; if (!seen.has(k)) seen.add(k), next.push([a + p, b + q]); }
    }
    if (!there) lost.push([x.toFixed(0), z.toFixed(0)].join(' '));
  }
  assert.ok(doors > 500); assert.ok(lost.length <= 3, lost.join(', ')); // three have no street within 30 m, or lie beyond the map
});
