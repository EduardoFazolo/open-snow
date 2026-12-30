// Packs the large maps of data/baked/ for the way to the page: data/packed/, 283 MB in place of 736, bit for bit the same when unpacked (src/packed/codec.js). Called by tools/data.mjs;
// nothing of it goes into git or to the release. A packed file carries the checksum of its raw file in its name, and the index the raw file's size and time: the page only takes it
// while the server still names the same (src/packed/packed.js). Another worktree that has packed the same file already lends it.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { gunzipSync, gzipSync } from 'node:zlib';
import { back, forth, ruled } from '../src/packed/codec.js';
import { VERSION } from '../src/packed/packed.js';

const PIECE = 4e6,
  LIST = 1e9; // no rows
// How each map is foretold best, tried out on all of it (28 December 2026). A wrong rule only costs bytes, never a number.
export const RULES = {
  'height_2m.f32': { e: 4, ch: 1, w: 9000, p: [3] },
  'crags.r8': { e: 1, ch: 1, w: 16320, p: [4] },
  'control_4m.rgba': { e: 1, ch: 4, w: 4500, p: [3, 0, 4, 3] },
  'lanes_8m.f32': { e: 4, ch: 4, w: 2250, p: [0, 1, 0, 1] },
  'roads_4m.rg8': { e: 1, ch: 2, w: 4500, p: [0, 3] },
  'buildings.v.f32': { e: 1, ch: 1, w: LIST, p: [0] },
  'peak_10m.u16': { e: 2, ch: 1, w: 4000, p: [3] },
  'far_25m.u16': { e: 2, ch: 1, w: 4000, p: [3] },
  'rock_10m.r8': { e: 1, ch: 1, w: 4000, p: [0] },
  'stone_20m.rgba': { e: 1, ch: 4, w: 2000, p: [3, 2, 3, 4] },
  'cover_20m.rgba': { e: 1, ch: 4, w: 2000, p: [0, 4, 0, 4] },
  'stone_shapes.bin': { e: 2, ch: 1, w: 128, p: [0] },
  'trees.f32': { e: 4, ch: 4, w: LIST, p: [1, 1, 1, 0] },
  'buildings.i.u32': { e: 4, ch: 3, w: LIST, p: [1, 1, 1] },
  'tiles.bin': { e: 2, ch: 3, w: LIST, p: [1, 1, 1] },
  'stones.bin': { e: 1, ch: 1, w: LIST, p: [0] },
};
/** The same for a near map of another width: what lies above a number is foretold from the row above it, so the rows must be as long as they are. */
export const rulesFor = width => Object.fromEntries(Object.entries(RULES).map(([n, r]) => [n, r.w % 1125 ? r : { ...r, w: (r.w * width) / 9000 }]));
const PLAIN = { e: 1, ch: 1, w: LIST, p: [0] };

if (!isMainThread)
  parentPort?.on('message', ({ raw, rule, level }) => {
    const r = ruled(rule, raw.length),
      z = gzipSync(forth(raw, r), { level }),
      again = new Uint8Array(raw.length);
    back(new Uint8Array(gunzipSync(z)), r, again.buffer);
    if (!Buffer.from(again.buffer).equals(raw)) throw Error('packing changed a map');
    parentPort.postMessage(new Uint8Array(z));
  });

const sha = b => createHash('sha256').update(b).digest('hex');
/** The mark that vite gives a file (etag). It changes with every writing. */
export const mark = path => {
  const s = statSync(path);
  return `W/"${s.size}-${s.mtime.getTime()}"`;
};
/** Copies without taking disk where the machine can (Mac), never half. */
export const clone = (from, to) => {
  rmSync(to + '.new', { force: true });
  try {
    execFileSync('cp', ['-c', from, to + '.new'], { stdio: 'ignore' }); // Mac: shares the bytes. Node's own copy does not
  } catch {
    copyFileSync(from, to + '.new');
  }
  renameSync(to + '.new', to);
};
const read = dir => {
  try {
    const i = JSON.parse(readFileSync(join(dir, 'index.json')));
    return i.version === VERSION ? i.files : {};
  } catch {
    return {};
  }
};

/** Brings data/packed up to date with whatever lies in data/baked now. others: folders data/packed of other worktrees. */
export async function pack({ from = 'data/baked', to = 'data/packed', others = [], rules = RULES, level = 9, cores = Math.max(1, availableParallelism() >> 1), say = console.log } = {}) {
  mkdirSync(to, { recursive: true });
  const had = read(to),
    lent = others.map(dir => [dir, read(dir)]),
    files = {},
    crew = [],
    begun = Date.now();
  let packed = 0;
  const whole = (dir, f) => existsSync(join(dir, f.file)) && sha(readFileSync(join(dir, f.file))) === f.check;
  const write = () => {
    writeFileSync(join(to, 'index.json.new'), JSON.stringify({ version: VERSION, files }));
    renameSync(join(to, 'index.json.new'), join(to, 'index.json'));
  };
  for (const [name, wish] of Object.entries(rules)) {
    const path = join(from, name);
    if (!existsSync(path)) continue;
    const seen = mark(path), // before reading: written to while we read, and the page will not take what comes of it
      raw = readFileSync(path),
      id = sha(raw),
      mine = f => f?.sha256 === id && f.bytes === raw.length;
    if (mine(had[name]) && whole(to, had[name])) {
      files[name] = { ...had[name], mark: seen };
      continue;
    }
    const near = lent.find(([dir, l]) => mine(l[name]) && whole(dir, l[name]));
    if (near) {
      clone(join(near[0], near[1][name].file), join(to, near[1][name].file));
      files[name] = { ...near[1][name], mark: seen };
      say('cloned packed', name);
      continue;
    }
    const rule = raw.length % (wish.e * wish.ch) ? PLAIN : wish,
      row = rule.e * rule.ch * (rule.w < LIST ? rule.w : 1),
      piece = row * Math.max(1, Math.floor(PIECE / row)),
      n = Math.ceil(raw.length / piece),
      parts = Array(n);
    while (crew.length < Math.min(cores, n)) crew.push(new Worker(new URL(import.meta.url)));
    let next = 0;
    await Promise.all(
      crew.map(async w => {
        for (let i; (i = next++) < n; )
          parts[i] = await new Promise((yes, no) => {
            w.removeAllListeners();
            w.once('message', yes).once('error', no);
            w.postMessage({ raw: new Uint8Array(raw.subarray(i * piece, (i + 1) * piece)), rule, level });
          });
      }),
    );
    const file = `${name}.${id.slice(0, 12)}.pk`,
      out = openSync(join(to, file + '.new'), 'w'),
      check = createHash('sha256');
    for (const p of parts) {
      check.update(p);
      for (let o = 0; o < p.length; ) o += writeSync(out, p, o);
    }
    closeSync(out);
    renameSync(join(to, file + '.new'), join(to, file));
    files[name] = { file, bytes: raw.length, sha256: id, check: check.digest('hex'), mark: seen, rule, piece, parts: parts.map(p => p.length) };
    packed++;
    say('packed', name, (raw.length / 1e6).toFixed(1), '->', (parts.reduce((a, p) => a + p.length, 0) / 1e6).toFixed(1), 'MB');
  }
  await Promise.all(crew.map(w => w.terminate()));
  write();
  const keep = new Set([...Object.values(files).map(f => f.file), 'index.json']);
  for (const f of readdirSync(to)) if (!keep.has(f)) rmSync(join(to, f)); // packed from older maps
  if (packed) say(`packed ${packed} maps in ${((Date.now() - begun) / 1000).toFixed(0)} s on ${crew.length} cores`);
  return files;
}
