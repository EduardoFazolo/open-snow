// The marks of earlier riders worked out by the worker must be those the game works out itself: every stroke, every number, in the same order.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Ground } from '../src/ground.js';
import { leaveIslands } from '../src/snow/islands.js';
import { Traffic, everyday } from '../src/snow/everyday.js';
import { SnowPaths } from '../src/replay/snow-paths.js';
import { SnowAhead, walled } from '../src/replay/snow-ahead.js';

const read = name => fs.readFileSync(new URL('../data/baked/' + name, import.meta.url)),
  floats = name => {
    const b = read(name);
    return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  },
  resort = JSON.parse(read('resort.json')),
  lanes = floats('lanes_8m.f32'),
  traffic = new Traffic(resort),
  ground = new Ground(JSON.parse(read('terrain.json')), floats('height_2m.f32'), new Uint8Array(read('control_4m.rgba')));
leaveIslands(ground, resort);
ground.pack();

// a worker that runs here, and like a real one knows only what it was told, gets copies and answers later; it stops after so many rows
let workers = 0;
const here = (rows = Infinity) => {
  const code = import('../src/replay/snow-worker.js?worker=' + workers++), // a memory of its own
    worker = { terminate: () => (rows = 0) };
  worker.postMessage = message => {
    const m = structuredClone(message);
    code.then(({ work }) => setTimeout(() => work(m, a => rows-- > 0 && worker.onmessage({ data: structuredClone(a) }))));
  };
  return worker;
};
const fences = (x, z) => [
  { type: 'net', pts: [[x - 40, z - 20], [x + 30, z + 25]] }, // prettier-ignore
  { type: 'boards', pts: [[x + 10, z - 60], [x + 60, z + 10], [x + 70, z + 50]] }, // prettier-ignore
  { type: 'pole', x, z },
];
function jump(paths, x, z, tracked) {
  return paths.collect(x - 271, z - 271, 542, 542, tracked);
}
function same(a, b) {
  assert.equal(a.length, b.length);
  for (let k = 0; k < a.length; k++) {
    for (const f of ['left', 'right', 'top', 'bottom', 'age']) assert.ok(Object.is(a[k][f], b[k][f]));
    const [p, q] = [a[k].data, b[k].data].map(d => Buffer.from(d.buffer, d.byteOffset, d.byteLength));
    if (Buffer.compare(p, q)) assert.fail(`stroke ${k} differs`);
  }
}
const until = everyday(10.5).tracked,
  places = {
    'the title view': [1500, 640, { traffic, until }],
    'a busy run': [-4231, 331, { traffic, until: everyday(15.5).tracked }],
    'the first place of a film': [-3952.7, 817.5, { until: 1, things: fences(-3952.7, 817.5) }],
    'a film on a busy run': [-4231, 331, { until: 1, things: fences(-4231, 331) }],
  };
for (const [name, [x, z, crowd]] of Object.entries(places))
  test('the worker makes the same marks: ' + name, async () => {
    const [plain, helped] = [0, 1].map(() => {
      const p = new SnowPaths(ground, lanes, resort.lifts);
      p.setFences(crowd.things);
      p.crowd(crowd.traffic ?? null, crowd.until);
      return p;
    });
    ground.ahead = null;
    const wanted = jump(plain, x, z, crowd.until);
    assert.ok(wanted.length > 500);
    ground.ahead = new SnowAhead(ground, lanes, resort.lifts, () => here());
    await ground.ahead.prepare({ x: x + 3, z: z - 3, ...crowd }, 60000); // the place need not be known to the metre
    let own = 0;
    const strokes = helped.strokes;
    helped.strokes = (...a) => (own++, strokes.apply(helped, a));
    same(jump(helped, x, z, crowd.until), wanted);
    assert.equal(own, 0, 'nothing was left to do');
  });

test('what the worker did not finish, or what is no longer true, the game works out itself', async () => {
  const [x, z] = [-4231, 331],
    crowd = { traffic, until },
    run = (ahead, change = () => {}) => {
      const p = new SnowPaths(ground, lanes, resort.lifts);
      p.setFences(undefined);
      p.crowd(traffic, until);
      ground.ahead = ahead;
      change(p);
      let own = 0;
      const strokes = p.strokes;
      p.strokes = (...a) => (own++, strokes.apply(p, a));
      const list = jump(p, x, z, 1);
      return { list, own, all: p.cells.size };
    };
  const wanted = run(null).list;
  const half = new SnowAhead(ground, lanes, resort.lifts, () => here(5));
  await half.prepare({ x, z, ...crowd }, 1500);
  const doing = half.doing;
  let r = run(half);
  assert.notEqual(half.prepare({ x, z, ...crowd }, 1), doing, 'used up: made again');
  assert.ok(r.own > 0 && r.own < r.all);
  same(r.list, wanted);

  const full = async () => {
    const a = new SnowAhead(ground, lanes, resort.lifts, () => here());
    await a.prepare({ x, z, ...crowd }, 60000);
    return a;
  };
  const later = p => p.crowd(traffic, 0.5);
  r = run(await full(), later); // another hour
  assert.equal(r.own, r.all);
  same(r.list, run(null, later).list);

  const net = fences(x, z),
    fence = p => p.setFences(net);
  r = run(await full(), fence); // other fences
  assert.equal(r.own, r.all);
  same(r.list, run(null, fence).list);

  // rock wall that came into memory in the meantime changes the ground there
  const wall = (a, b, s) => {
    if (Math.floor(a / 64) === Math.floor(x / 64) && Math.floor(b / 64) === Math.floor(z / 64)) s.y += 0;
  };
  const ready = await full();
  ground.touch = wall;
  try {
    r = run(ready);
    assert.ok(r.own > 9 && r.own < r.all / 4);
    same(r.list, wanted);
    assert.ok(walled(wall, Math.floor(x / 24), Math.floor(z / 24)));
    assert.ok(!walled(wall, Math.floor(x / 24) + 9, Math.floor(z / 24)));
  } finally {
    ground.touch = null;
  }
});

test('workers with nothing to do go home, and the next ones make the same marks', async () => {
  const [x, z] = [-4231, 331], // near lifts: only a crew that was told about them gets this right
    crowd = { traffic, until };
  let hired = 0,
    gone = 0;
  const ahead = new SnowAhead(ground, lanes, resort.lifts, () => {
    const worker = here(),
      { terminate } = worker;
    hired++;
    worker.terminate = () => (gone++, terminate());
    return worker;
  });
  const run = async (dx = 0) => {
    const [plain, helped] = [0, 1].map(() => {
      const p = new SnowPaths(ground, lanes, resort.lifts);
      p.crowd(traffic, until);
      return p;
    });
    ground.ahead = null;
    const wanted = jump(plain, x + dx, z, until);
    ground.ahead = ahead;
    await ahead.prepare({ x: x + dx, z, ...crowd }, 60000);
    let own = 0;
    const strokes = helped.strokes;
    helped.strokes = (...a) => (own++, strokes.apply(helped, a));
    same(jump(helped, x + dx, z, until), wanted);
    assert.equal(own, 0);
  };
  const home = async () => {
    ahead.idle = 20;
    await ahead.prepare({ x: ground.west + 50, z, ...crowd }); // a place without squares counts as nothing to do, too
    ahead.idle = 60000;
    await new Promise(r => setTimeout(r, 60));
    assert.equal(ahead.squares.size, 0);
    assert.equal(gone, hired);
  };
  await run();
  await run(400);
  const crew = hired;
  assert.ok(crew > 0 && !gone, 'the same crew for the next place');
  await home();
  await run();
  await run(400);
  assert.equal(hired, 2 * crew);
  await home();
});

test('on a phone all but one go home as soon as the marks are there', async () => {
  let here1 = 0; // prettier-ignore
  const ahead = new SnowAhead(ground, lanes, resort.lifts, () => {
    const worker = here(), { terminate } = worker; // prettier-ignore
    here1++;
    worker.terminate = () => (here1--, terminate());
    return worker;
  }, 1); // prettier-ignore
  for (const x of [-4231, 1500]) {
    await ahead.prepare({ x, z: 331, traffic, until }, 60000);
    assert.equal(here1, 1);
    assert.ok(ahead.squares.size > 500);
  }
  clearTimeout(ahead.old);
});

test('a worker that breaks, never answers or meets the end of the map stops nobody', async () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    const place = { x: -4231, z: 331, traffic, until };
    const none = new SnowAhead(ground, lanes, resort.lifts, () => {
      throw Error('no workers here');
    });
    await none.prepare(place);
    assert.equal(none.squares.size, 0);
    const dead = new SnowAhead(ground, lanes, resort.lifts, () => ({ postMessage() {}, terminate() {} }));
    await dead.prepare(place, 20);
    const first = dead.prepare({ ...place, x: 1500, z: 640 }, 60000);
    assert.equal(dead.prepare({ ...place, x: 1500, z: 640 }), first, 'asked twice, made once');
    dead.prepare(place, 20);
    await first; // the later wish sets the earlier one free
    const edge = new SnowAhead(ground, lanes, resort.lifts, () => here());
    await edge.prepare({ ...place, x: ground.west + 50 }, 60000);
    assert.equal(edge.squares.size, 0);
  } finally {
    console.warn = warn;
  }
});

test('the squares he rides towards come from the worker too, the same marks', async () => {
  const [x, z] = [-4231, 331],
    crowd = () => {
      const p = new SnowPaths(ground, lanes, resort.lifts);
      p.setFences(undefined);
      p.crowd(traffic, until);
      return p;
    },
    keys = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) if (i !== j) keys.push((Math.floor(z / 24) + j) * 65536 + Math.floor(x / 24) + i); // with holes: not every square of the rectangle is wanted
  ground.ahead = null;
  const plain = crowd(),
    helped = crowd(),
    at = key => [key - Math.round(key / 65536) * 65536, Math.round(key / 65536)];
  const ahead = new SnowAhead(ground, lanes, resort.lifts, () => here());
  ahead.roll(keys, traffic, until, helped.things);
  assert.ok(keys.every(key => ahead.coming(key)));
  for (let n = 0; n < 1000 && keys.some(key => ahead.coming(key)); n++) await new Promise(done => setTimeout(done, 20));
  assert.equal(ahead.squares.size, keys.length);
  helped.strokes = () => assert.fail('the game should not have to work this out itself');
  let strokes = 0;
  for (const key of keys) {
    ground.ahead = null;
    const a = plain.source(...at(key));
    ground.ahead = ahead;
    const b = helped.source(...at(key));
    assert.equal(b.length, a.length);
    a.forEach((s, k) => assert.deepEqual(b[k], s));
    strokes += a.length;
  }
  assert.ok(strokes > 20);
  ahead.roll([], traffic, until, helped.things);
  clearTimeout(ahead.old);
  ground.ahead = null;
});
