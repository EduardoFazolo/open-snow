import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { back, forth, open, ruled } from '../src/packed/codec.js';
import { crew, packed, worth } from '../src/packed/packed.js';
import { loader, part } from '../src/load.js';
import { mark, pack } from '../tools/pack.mjs';

const dice = n => {
  let s = n;
  return () => (s = (s * 16807) % 2147483647);
};
const noise = (n, seed = 7) => {
  const d = dice(seed);
  return Uint8Array.from({ length: n }, () => d() & 255);
};
/** Heights with a soft shape and noise in the last digits, w to a row. */
const heights = (w, h, lift = 0) => {
  const d = dice(3);
  return new Uint8Array(Float32Array.from({ length: w * h }, (_, i) => 1800 + lift + 90 * Math.sin((i % w) / 70) + ((i / w) | 0) * 0.31 + (d() % 97) / 5000).buffer);
};

test('every rule gives back every byte, whatever the numbers are', () => {
  for (const e of [1, 2, 4])
    for (const ch of [1, 2, 4])
      for (const kind of [0, 1, 2, 3, 4])
        for (const w of [7, 1e9]) {
          const src = noise(e * ch * 7 * 9 - e * ch * 3), // the last row is not whole
            rule = ruled({ e, ch, w, p: Array(ch).fill(kind) }, src.length),
            out = new Uint8Array(src.length + 64).fill(9); // the cup may be larger than the piece
          back(forth(src, rule), rule, out.buffer);
          assert.deepEqual(out.subarray(0, src.length), src, JSON.stringify(rule));
        }
  // numbers that are none, infinities and the two zeros keep their bits
  const odd = new Uint8Array(new Uint32Array([0x7fc00001, 0xffc12345, 0x7f800000, 0xff800000, 0x80000000, 0, 1, 0xffffffff]).buffer),
    rule = { e: 4, ch: 1, w: 3, p: [3] },
    out = new Uint8Array(odd.length);
  back(forth(odd, rule), rule, out.buffer);
  assert.deepEqual(out, odd);
});

/** Second cores that are none: they unpack here, one piece at a time like the real ones. */
const here = () => {
  const w = {
    postMessage(job, over) {
      const { packed, rule, bytes, out } = structuredClone(job, { transfer: over }); // like the real ones they take the bytes away at once
      open(packed, rule, bytes, out).then(
        () => w.onmessage({ data: { good: true, out } }),
        e => w.onmessage({ data: { good: false, out, why: String(e) } }),
      );
    },
    terminate() {},
  };
  setTimeout(() => w.onmessage({ data: 'awake' }));
  return w;
};
const RULES = { 'height.f32': { e: 4, ch: 1, w: 1000, p: [3] }, 'list.bin': { e: 2, ch: 3, w: 1e9, p: [1, 1, 1] } };

/** A folder with baked and packed maps, a server that marks its files as vite does, and bring() on top. odd(path, req, res): true when it has answered itself. */
async function world(run, { odd = () => false, make = () => here(), prepared = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'open-snow-packed-')),
    from = join(dir, 'data/baked'),
    to = join(dir, 'data/packed'),
    took = {},
    raw = { 'height.f32': heights(1000, 2600), 'list.bin': noise(6 * 5000) };
  world.dir = dir; // for odd
  mkdirSync(from, { recursive: true });
  for (const n in raw) writeFileSync(join(from, n), raw[n]);
  const again = (o = {}) => pack({ from, to, rules: RULES, level: 1, cores: 2, say() {}, ...o });
  if (prepared) await again();
  const server = createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (odd(path, req, res)) return;
    let body;
    try {
      body = readFileSync(dir + path);
    } catch {
      return res.writeHead(200, { 'content-type': 'text/html' }).end('<p>the front page'); // as vite does
    }
    const etag = mark(dir + path),
      at = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
    if (req.headers['if-none-match'] === etag) return res.writeHead(304, { etag }).end();
    const a = at ? +at[1] : 0,
      b = at?.[2] ? +at[2] + 1 : body.length,
      piece = body.subarray(a, b);
    took[path] = (took[path] ?? 0) + piece.length;
    res.writeHead(at ? 206 : 200, { etag, 'content-length': piece.length, ...(at && { 'content-range': `bytes ${a}-${b - 1}/${body.length}` }) }).end(piece);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`,
    get = (u, o) => fetch(base + u, o),
    warn = console.warn,
    said = [],
    wait = async () => {};
  console.warn = t => said.push(t);
  /** A page of its own each time: it reads the index anew. */
  const visit = () => packed({ load: loader({ get, wait }), hands: crew(make, 2, wait), wait, piece: u => part(u, get) });
  try {
    await run({ from, to, raw, took, visit, again, said });
  } finally {
    console.warn = warn;
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
const same = (b, file) => assert.ok(b && Buffer.from(b).equals(Buffer.from(file)), 'not the same bytes');
const RAW = '/data/baked/height.f32',
  packedName = to => readdirSync(to).find(f => f.startsWith('height'));

test('the packed maps come back bit for bit, and not one byte of the raw ones travels', () =>
  world(async ({ raw, took, visit }) => {
    const bring = visit();
    const [a, b] = await Promise.all([bring(RAW), bring('/data/baked/list.bin')]);
    same(a, raw['height.f32']);
    same(b, raw['list.bin']);
    assert.equal(took[RAW], undefined);
    assert.ok(Object.values(took).reduce((n, v) => n + v, 0) < 0.6 * raw['height.f32'].length);
  }));

test('after a new bake the old packed map is never used, neither before nor after packing again', () =>
  world(async ({ from, to, raw, took, visit, again }) => {
    const path = join(from, 'height.f32'),
      old = packedName(to),
      baked = heights(1000, 2600, 5); // just as long: only the mark tells
    writeFileSync(path, baked);
    same(await visit()(RAW), baked);
    assert.equal(took['/data/packed/' + old], undefined, 'the old packed map was even asked for');
    assert.equal(took[RAW], baked.length);
    await again();
    assert.deepEqual([packedName(to) === old, readdirSync(to).includes(old)], [false, false]); // another name, so no cache can mix them up; the old one is gone
    delete took[RAW];
    same(await visit()(RAW), baked);
    assert.equal(took[RAW], undefined);
    // back to the first map, but the file is newer than the index: raw first, packed after packing
    writeFileSync(path, raw['height.f32']);
    utimesSync(path, new Date(), new Date(Date.now() + 5000));
    same(await visit()(RAW), raw['height.f32']);
    assert.equal(took[RAW], baked.length);
  }));

test('a bake while it is being packed: what comes of it is not used', () =>
  world(
    async ({ from, visit, again }) => {
      const path = join(from, 'height.f32'),
        baked = heights(1000, 2600, 9);
      await again({ say: (...a) => a.includes('height.f32') && writeFileSync(path, baked) });
      same(await visit()(RAW), baked);
    },
    { prepared: false },
  ));

test('a worktree that was never prepared, a packed file that is gone, an index of nonsense: the raw maps', async () => {
  await world(async ({ raw, visit }) => same(await visit()(RAW), raw['height.f32']), { prepared: false });
  await world(async ({ to, raw, visit }) => {
    rmSync(join(to, packedName(to)));
    same(await visit()(RAW), raw['height.f32']);
    writeFileSync(join(to, 'index.json'), '{"version":1,"fi');
    same(await visit()(RAW), raw['height.f32']);
    writeFileSync(join(to, 'index.json'), '{"version":0,"files":{"height.f32":{}}}');
    same(await visit()(RAW), raw['height.f32']);
  });
  await world(async ({ visit }) => assert.equal(await visit()('/data/baked/none.bin', { optional: true }), null));
});

test('a line that breaks in the middle of the packed map: it goes on from there', () => {
  let cut = 0;
  return world(
    async ({ to, raw, took, visit }) => {
      const url = '/data/packed/' + packedName(to);
      same(await visit()(RAW), raw['height.f32']);
      assert.equal(cut, 2);
      assert.equal(took[RAW], undefined);
      assert.ok(took[url] < statSync(join(to, packedName(to))).size, 'everything was sent again');
    },
    {
      odd(path, req, res) {
        if (!path.endsWith('.pk') || cut >= 2) return false;
        const at = +(/=(\d+)/.exec(req.headers.range ?? '')?.[1] ?? 0),
          body = readFileSync(world.dir + path);
        cut++;
        res.writeHead(at ? 206 : 200, { etag: mark(world.dir + path), 'content-length': body.length - at, ...(at && { 'content-range': `bytes ${at}-${body.length - 1}/${body.length}` }) });
        res.write(body.subarray(at, at + 1000000), () => setTimeout(() => res.destroy(), 30));
        return true;
      },
    },
  );
});

test('a piece that arrives wrong is fetched again alone; one that lies wrong on the disk ends with the raw map', async () => {
  let spoilt = 0;
  const wrong = always => (path, req, res) => {
    if (!path.startsWith('/data/packed/height') || (!always && spoilt)) return false;
    spoilt++;
    const body = Buffer.from(readFileSync(world.dir + path)),
      at = /bytes=(\d+)-(\d+)/.exec(req.headers.range ?? '');
    for (let i = 0; i < 40; i++) body[body.length - 5000 + i] ^= 85; // in the last piece
    const part = at ? body.subarray(+at[1], +at[2] + 1) : body;
    res.writeHead(at ? 206 : 200, { etag: mark(world.dir + path), 'content-length': part.length }).end(part);
    return true;
  };
  await world(async ({ to, raw, took, visit, said }) => {
    same(await visit()(RAW), raw['height.f32']);
    assert.equal(said.length, 1);
    assert.equal(took[RAW], undefined);
    const { parts } = JSON.parse(readFileSync(join(to, 'index.json'))).files['height.f32'];
    assert.equal(took['/data/packed/' + packedName(to)], parts.at(-1)); // nothing but that piece
  }, { odd: wrong(false) });
  await world(async ({ raw, took, visit }) => {
    same(await visit()(RAW), raw['height.f32']);
    assert.equal(took[RAW], raw['height.f32'].length);
  }, { odd: wrong(true) });
});

test('packed over a line, raw on the machine itself, and either when asked for', () => {
  for (const [hostname, search, wanted] of [
    ['localhost', '', false], ['127.0.0.1', '', false], ['[::1]', '', false], ['localhost', '?test&packed=1', true],
    ['192.168.1.20', '', true], ['snow.example', '', true], ['mylocalhost.example', '', true], ['snow.example', '?packed=0', false],
  ])
    assert.equal(worth({ hostname, search }), wanted, hostname + search);
  assert.equal(worth(), false); // no page at all
});

test('second cores that do not start: the raw maps', () =>
  world(async ({ to, raw, took, visit }) => {
    same(await visit()(RAW), raw['height.f32']);
    assert.ok(took['/data/packed/' + packedName(to)] <= statSync(join(to, packedName(to))).size, 'pieces were asked for again in vain');
  }, {
    make: () => {
      const w = { postMessage: () => setTimeout(() => w.onerror({ message: 'refused' })), terminate() {} };
      setTimeout(() => w.onmessage({ data: 'awake' }));
      return w;
    },
  }));

test('the scripts of the second cores are asked for again, and no large download begins before they are awake', async () => {
  let made = 0,
    awake = 0,
    early = false;
  const odd = path => ((early ||= path.endsWith('.pk') && awake < 2), false),
    make = good => () => {
      const n = made++;
      if (good && n >= 4) {
        const w = here();
        setTimeout(() => awake++, 0);
        return w;
      }
      return { postMessage() {}, terminate() {}, set onerror(f) { setTimeout(f, 5); } };
    };
  await world(async ({ raw, took, visit }) => {
    same(await visit()(RAW), raw['height.f32']);
    assert.deepEqual([made, early, took[RAW]], [6, false, undefined]);
  }, { odd, make: make(true) });
  await world(async ({ to, raw, took, visit }) => {
    same(await visit()(RAW), raw['height.f32']);
    assert.equal(took['/data/packed/' + packedName(to)], undefined); // not in vain
  }, { make: make(false) });
});

test('a piece that is cut, too long or changed is an error', async () => {
  const rule = { e: 1, ch: 1, w: 1e9, p: [0] },
    z = new Uint8Array(gzipSync(noise(5000))),
    out = new ArrayBuffer(6000),
    bent = z.slice();
  bent[2500] ^= 1;
  await open(z, rule, 5000, out);
  for (const [b, n] of [[z.subarray(0, 3000), 5000], [bent, 5000], [z, 4999], [z, 5001]]) await assert.rejects(open(b, rule, n, out));
});

test('another worktree lends what it has packed, but nothing that is broken', () =>
  world(async ({ from, to, again }) => {
    const said = [],
      other = mkdtempSync(join(tmpdir(), 'open-snow-packed-'));
    try {
      const o = { to: other, others: [to, join(to, 'nowhere')], say: t => said.push(t) };
      await again(o);
      assert.deepEqual(said, ['cloned packed', 'cloned packed']);
      rmSync(join(other, packedName(other)));
      const bad = readFileSync(join(to, packedName(to)));
      bad[99] ^= 1;
      writeFileSync(join(to, packedName(to)), bad);
      said.length = 0;
      await again(o);
      assert.equal(said[0], 'packed');
      assert.equal(mark(join(from, 'height.f32')), JSON.parse(readFileSync(join(other, 'index.json'))).files['height.f32'].mark);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  }));
