import test from 'node:test';
import { bankField, turnAt } from '../src/replay/snow-banks.js';
import assert from 'node:assert/strict';
import { SnowHistory, snowMap, strips, bands, closeSpan, midSpan, wideSpan } from '../src/replay/snow-history.js';
import { SnowPaths, STRIDE } from '../src/replay/snow-paths.js';

test('the two new strips cover exactly the part of the window that moved, including negative world positions', () => {
  const n = snowMap().image.width;
  const level = {};
  assert.deepEqual(strips(level, -n, -16), [[-n, -16, n, n]]);
  assert.deepEqual(strips(level, -n, -16), []);
  assert.deepEqual(strips(level, -n + 16, -48), [
    [0, -48, 16, n],
    [-n + 16, -48, n - 16, 32],
  ]);
  assert.deepEqual(strips(level, -n, -16), [
    [-n, -16, 16, n],
    [-n + 16, n - 48, n - 16, 32],
  ]);
  assert.deepEqual(strips(level, 0, -16), [[0, -16, n, n]]);
});

test('whatever is drawn fits its picture: a quarter of the map or a moving edge, and the bands cover all of it once', () => {
  const n = snowMap().image.width;
  for (const rect of [[-n, -16, n, n], [48, -48, 16, n], [48, -48, 32, n], [48, -48, 48, n], [48, -48, 128, n], [48, -48, 144, n], [0, 32, n - 16, 32], [0, 32, n - 800, 800], [0, 32, 800, n - 16]]) {
    const all = bands(rect);
    let z = rect[1];
    for (const [x, top, w, h] of all) {
      assert.deepEqual([x, top, w], [rect[0], z, rect[2]]);
      assert.ok(w <= 128 || h <= n / 4);
      assert.equal(h % 16, 0); // or its coarser steps would not meet
      z += h;
    }
    assert.equal(z, rect[1] + rect[3]);
    assert.equal(all.length, rect[2] <= 128 ? 1 : Math.ceil((rect[3] * 4) / n));
  }
});

test('the same tracks cross strip boundaries after a seek, in time order and with fewer riders in the morning', () => {
  const g = {
    w: 512,
    west: -512,
    north: -512,
    sample: (x, z) => ({ gx: 0, gz: 0.24, y: 0.24 * z }),
    surface: (x, z, k) => (k !== 3 && Math.abs(x) < 35 && Math.abs(z) < 128 ? 1 : 0),
  };
  const lanes = new Float32Array(128 * 128 * 2);
  for (let i = 0; i < lanes.length; i += 2) lanes[i] = ((i / 2) % 128) * 8 - 508;
  const paths = new SnowPaths(g, lanes);
  const rect = [-10, -8, 20, 16];
  const day = paths.collect(...rect, 1);
  const morning = paths.collect(...rect, 0.5);
  assert.ok(day.length > 100 && morning.length > 0 && morning.length < day.length);
  assert.deepEqual(
    morning,
    day.filter(p => p.age < 0.5),
  );
  assert.ok(day.every((p, i) => !i || p.age >= day[i - 1].age));
  const edge = paths.collect(-2, -8, 4, 16, 1);
  assert.ok(edge.length > 20 && edge.every(p => day.includes(p)));
  assert.ok(day.some(p => p.data[12] === 0) && day.some(p => p.data[12] > 0));
  let light = 0,
    hard = 0,
    sweeps = 0,
    stops = 0;
  for (const { data } of day) {
    for (let i = 0; i < data.length; i += STRIDE) {
      const width = 2 * data[i + 7];
      const load = data[i + 9];
      const step = data[i + 15];
      assert.ok(width > 0 && width <= 2.1);
      // A braking board goes across the slope. Its path must keep
      // descending, with no abrupt reversals or square cut-offs.
      assert.ok(data[i + 5] < data[i + 1]);
      assert.ok(Math.abs(data[i + 6] - data[i + 2]) < 0.341);
      if (i + STRIDE === data.length && step > 0) assert.equal(load, 0);
      if (load < 0.2) light++;
      if (load > 0.9) hard++;
      if (width >= 0.5 && load > 0.5) sweeps++;
      if (step < 0) {
        assert.equal(i + STRIDE, data.length);
        stops++;
      }
      assert.equal(Math.abs(step), i / STRIDE + 1);
    }
    for (let i = STRIDE; i < data.length; i += STRIDE) {
      assert.equal(data[i + 8], data[i - STRIDE + 9]);
      assert.equal(data[i + 10], data[i - STRIDE + 11]);
      for (let k = 0; k < 4; k++) assert.equal(data[i + k], data[i - STRIDE + 4 + k]);
    }
  }
  assert.ok(light > hard && hard > 0);
  assert.ok(sweeps > 0 && stops > 0);
  paths.trim(1500, 1500, 160);
  assert.equal(paths.cells.size, 0);
  paths.trim(0, 0, 160);
  paths.advance();
  assert.equal(paths.cells.size, 1);
  while (paths.upcoming.length) paths.advance();
  assert.deepEqual(paths.collect(...rect, 1), day);
  assert.equal(paths.collect(...rect, 0).length, 0);
});

test('overlapping updates can wait one frame inside the unused border, but a seek redraws every map', () => {
  const history = Object.create(SnowHistory.prototype);
  const n = snowMap().image.width;
  history.levels = [closeSpan, midSpan, wideSpan].map(span => ({ pixel: span / n }));
  history.paths = { advance() {}, trim() {} };
  const drawn = [];
  history.draw = level => drawn.push(history.levels.indexOf(level));
  const go = x => {
    history.follow({ x, z: 0 }, {});
    return drawn.splice(0);
  };
  const all = [0, 1, 2].flatMap(level => Array(4).fill(level)); // in four bands each
  assert.deepEqual(go(0), all);
  assert.deepEqual(go(1.2), [0]);
  assert.deepEqual(go(1.2), [1]);
  assert.deepEqual(go(1.2), []);
  assert.deepEqual(go(6), [0, 0, 0, 0, 1]); // 4.8 m in one picture: too wide for a moving edge
  assert.deepEqual(go(6), [2]);
  assert.deepEqual(go(-1000), all);
  assert.deepEqual(go(-1000), []);
});

test('a brake or a change of fall line cannot pull a track back up a hollow', () => {
  const height = (x, z) => 0.009 * x * x + 0.12 * z + 1.3 * Math.sin(0.22 * z);
  const sample = {};
  const g = {
    w: 512,
    west: -512,
    north: -512,
    sample(x, z) {
      // Ground.sample reuses one object.
      sample.y = height(x, z);
      sample.gx = 0.018 * x;
      sample.gz = 0.12 + 0.286 * Math.cos(0.22 * z);
      return sample;
    },
    surface: (x, z, k) => (k !== 3 && Math.abs(x) < 25 && Math.abs(z) < 25 ? 1 : 0),
  };
  const paths = new SnowPaths(g, new Float32Array(128 * 128 * 2));
  const day = paths.collect(-25, -25, 50, 50, 1);
  assert.ok(day.length > 100);
  for (const { data } of day) {
    for (let i = 0; i < data.length; i += STRIDE) {
      assert.ok(height(data[i + 4], data[i + 5]) <= height(data[i], data[i + 1]) + 1e-5);
      assert.ok(Math.abs(data[i + 6] - data[i + 2]) < 0.341);
    }
    if (data.at(-1) > 0) assert.equal(data.at(-STRIDE + 9), 0);
  }
});

test('survey samples stay in world space across strip boundaries and negative coordinates', () => {
  const g = {
    w: 32,
    h: 32,
    cw: 16,
    north: -32,
    west: -32,
    control: new Uint8Array(16 * 16 * 4),
    data: new Float32Array(32 * 32),
  };
  for (let i = 0; i < 256; i++) g.control[4 * i] = i;
  for (let i = 0; i < 1024; i++) g.data[i] = 0.5 * (i % 32);
  const a = new Uint8ClampedArray(260 * 260 * 4),
    b = a.slice();
  const full = bankField(g, a, -256, -256, 512, 512);
  assert.deepEqual(full, { width: 260, height: 260 });
  const part = bankField(g, b, -5.125, -3.75, 11, 9);
  for (let j = 0; j < part.height; j++)
    for (let i = 0; i < part.width; i++) {
      const k = 4 * (j * part.width + i),
        q = 4 * ((126 + j) * 260 + 125 + i);
      assert.deepEqual(a.slice(q, q + 4), b.slice(k, k + 4));
    }
  const center = 4 * (130 * 260 + 130);
  assert.deepEqual([...a.slice(center, center + 4)], [132, 55, 128, 128]);
  assert.equal(a[3], 0);
  g.data[16 * 32 + 16] -= 0.5;
  bankField(g, a, -256, -256, 512, 512);
  assert.equal(a[center + 2], 200);
});

test('only soft sloping shoulders collect the extra traverses, seeded independently of the piste', () => {
  function marks(grade, rock) {
    const g = {
      w: 512,
      west: -512,
      north: -512,
      surface: (x, z, k) => (k === 1 ? rock : k === 3 ? 0 : 0.4),
      sample: (x, z) => ({ gx: grade, gz: 0, y: grade * x }),
    };
    const paths = new SnowPaths(g, new Float32Array(128 * 128 * 2));
    return paths.source(-1, 0).map(p => p.data);
  }
  assert.deepEqual(marks(0.05, 0), []);
  assert.deepEqual(marks(0.7, 1), []);
  const paths = marks(0.7, 0);
  assert.equal(paths.length, 10);
  assert.deepEqual(paths, marks(0.7, 0));
  for (const [i, row] of paths.entries()) {
    assert.ok(row[13] < 0);
    if (i) assert.ok(row[14] > paths[i - 1][14]);
    for (let j = 0; j < row.length; j += STRIDE) assert.ok(row[j + 4] < row[j]);
  }
});

test('a tight turn deposits snow on the inside, independent of lane direction and far from coordinate jumps', () => {
  const lane = new Float32Array(18),
    k = 8;
  function bend(radius, side, direction) {
    for (let i = 0; i < 9; i++) {
      const x = (i % 3) - 1,
        z = Math.floor(i / 3) - 1;
      lane[2 * i] = (side + x * 8 - z * z * radius) * direction;
      lane[2 * i + 1] = z * 8 * direction;
    }
    return turnAt(lane, k, 6);
  }
  assert.equal(bend(0, 0, 1), 0);
  assert.equal(bend(2, 0, 1), 1);
  assert.equal(bend(2, 0, -1), 1);
  assert.equal(bend(2, -12, 1), 0);
  assert.equal(bend(2, 2, 1), 1);
  lane[k + 3] = 100;
  assert.equal(turnAt(lane, k, 6), 0);
});

test('extra traffic starts after light use and does not change earlier passes', () => {
  const ground = { w: 512, west: -512, north: -512, surface: (x, z, k) => (k === 3 ? 0 : 1), sample: (x, z) => ({ gx: 0, gz: 0.18, y: z * 0.18 }) };
  const paths = new SnowPaths(ground, new Float32Array(128 * 128 * 2));
  const day = paths.source(-1, -1);
  const extra = day.filter(p => p.data[13] >= 64);
  assert.ok(extra.length > 30);
  assert.equal(day.filter(p => p.data[13] < 64).length, 114);
  assert.ok(extra.every(p => p.age >= 0.25 && p.age < 0.94));
  assert.ok(day.filter(p => p.age < 0.12).every(p => p.data[13] < 64));
});

test('powder turns need open sloping snow and access from a lift or a nearby run', () => {
  const cable = [
    {
      kind: 'chair_lift',
      pts: [
        [-12, 2500, -120],
        [-12, 2620, 120],
      ],
    },
  ];
  function lines({ slope = 0.46, rock = 0, wood = 0, lifts = cable, lane = 999, lip = 0.4 } = {}) {
    const ground = {
      w: 512,
      west: -512,
      north: -512,
      surface: (x, z, k) => (k === 1 ? rock : k === 2 ? wood : k === 3 ? 0 : z > 12 ? lip : 0),
      sample: (x, z) => ({ gx: 0, gz: slope, y: z * slope }),
    };
    const paths = new SnowPaths(ground, new Float32Array(128 * 128 * 2).fill(lane), lifts);
    return paths
      .source(-1, 0)
      .map(p => p.data)
      .filter(a => a[13] <= -80);
  }
  assert.deepEqual(lines({ slope: 0.04 }), []);
  assert.deepEqual(lines({ rock: 0.8 }), []);
  assert.deepEqual(lines({ wood: 0.6 }), []);
  assert.deepEqual(lines({ lifts: [] }), []);
  assert.ok(lines({ lifts: [], lane: 21 }).length > 0);
  const busy = lines();
  assert.deepEqual(busy, lines());
  assert.ok(busy.length > lines({ lip: 0 }).length);
  assert.ok(busy.length > 20 && busy.length > lines({ slope: 0.21 }).length);
  assert.ok(busy.some(a => a[12] > 0) && busy.some(a => a[12] === 0));
  for (const path of busy) {
    assert.ok(path[13] <= -80 && path[14] > 0.2);
    for (let i = 0; i < path.length; i += STRIDE) assert.ok(path[i + 5] < path[i + 1]);
  }
  const packed = lines({ lane: 12, lip: 1 });
  let shallow = 0,
    deep = 0;
  for (const path of packed) {
    for (let i = 0; i < path.length; i += STRIDE) {
      if (path[i + 5] > 12) {
        assert.ok(path[i + 9] < 0.34);
        shallow++;
      } else if (path[i + 9] > 0.6) deep++;
    }
  }
  assert.ok(shallow && deep);
});

test('a net along an accessible shoulder gathers traverses without changing the middle of a run', () => {
  const ground = {
    w: 512,
    west: -512,
    north: -512,
    surface: (x, z, k) => (k === 0 ? 1 : 0),
    sample: (x, z) => ({ gx: 0, gz: 0.21, y: z * 0.21 }),
  };
  const paths = new SnowPaths(ground, new Float32Array(128 * 128 * 2).fill(14), [
    {
      kind: 'chair_lift',
      pts: [
        [12, 2500, -60],
        [12, 2520, 60],
      ],
    },
  ]);
  const net = [
    {
      type: 'net',
      pts: [
        [0, -64],
        [0, 64],
      ],
    },
  ];
  const near = () => paths.source(0, 0);
  const groomed = lines => lines.filter(p => p.data[13] >= 0);
  const powder = lines => lines.filter(p => p.data[13] <= -80);
  const before = near();
  assert.ok(paths.setFences(net));
  const after = near();
  assert.deepEqual(groomed(before), groomed(after));
  assert.ok(powder(after).length > 2 * powder(before).length);
  assert.ok(!paths.setFences(net));
  assert.equal(near(), after);
  assert.ok(paths.setFences(undefined));
  assert.deepEqual(near(), before);
});
