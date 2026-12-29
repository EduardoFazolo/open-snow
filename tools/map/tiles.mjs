// The pieces of the fast map (public/maps/<id>/: t/, tiles.json, tall.bin, wide.bin) lie in the release "data", one file for each mountain; data/tiles.json says which one each commit needs.
// tools/data.mjs calls this: "get" brings the first mountain's ("get zermatt", "get all": others too), "put" uploads what was baked anew; then commit data/tiles.json.
// One such file: how long the list is (4 bytes), the list [[path, bytes], ...], then the pieces one behind the other. They are packed already, each its own way.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize } from 'node:path';

const BOOK = 'data/tiles.json',
  MAPS = 'public/maps',
  MARK = 't/which', // which version lies here; a bake takes it away, and then nothing is written over it unasked
  OWN = ['t', 'tiles.json', 'tall.bin', 'wide.bin'],
  sha = b => createHash('sha256').update(b).digest('hex'),
  book = () => (existsSync(BOOK) ? JSON.parse(readFileSync(BOOK)) : {}),
  here = id => { try { return readFileSync(join(MAPS, id, MARK), 'utf8'); } catch { return null; } }; // prettier-ignore

/** All pieces of a mountain as one file. The same pieces always give the same bytes. */
export function wrap(dir) {
  const list = OWN.flatMap(n => (!existsSync(join(dir, n)) ? [] : statSync(join(dir, n)).isDirectory() ? readdirSync(join(dir, n), { recursive: true }).map(f => join(n, f)) : [n]))
      .filter(f => f !== MARK && statSync(join(dir, f)).isFile())
      .map(f => f.replaceAll('\\', '/'))
      .sort(),
    parts = list.map(f => readFileSync(join(dir, f))),
    head = Buffer.from(JSON.stringify(list.map((f, i) => [f, parts[i].length]))),
    long = Buffer.alloc(4);
  long.writeUInt32LE(head.length);
  return Buffer.concat([long, head, ...parts]);
}
/** And back. Gives how many pieces it wrote. */
export function unwrap(b, dir) {
  const long = b.readUInt32LE(0), list = JSON.parse(b.subarray(4, 4 + long)); // prettier-ignore
  let at = 4 + long;
  for (const [f, n] of list) {
    if (!OWN.includes(f.split('/')[0]) || normalize(f).startsWith('..')) throw Error(`${f} does not belong to a map`);
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), b.subarray(at, (at += n)));
  }
  return list.length;
}
/** ids: names, 'all', or nothing for the first mountain. from: where the release is. others: public/maps/ of other worktrees on this machine. */
export async function get(ids, { from, others = [], quiet = false } = {}) {
  const all = book(), first = JSON.parse(readFileSync('mountains/index.json'))[0], want = ids?.includes('all') ? Object.keys(all) : ids?.length ? ids : all[first] ? [first] : []; // prettier-ignore
  for (const id of want) {
    const f = all[id], dir = join(MAPS, id), mark = f?.sha256.slice(0, 12), have = here(id); // prettier-ignore
    if (!f) throw Error(`there is no map of ${id} in ${BOOK}: ${Object.keys(all).join(', ')}`);
    if (have === mark) continue;
    if (!have && existsSync(join(dir, 'tiles.json'))) {
      if (!quiet) console.log(`map of ${id}: baked here, left as it is`);
      continue;
    }
    const near = others.find(d => { try { return readFileSync(join(d, id, MARK), 'utf8') === mark; } catch { return false; } }); // prettier-ignore
    rmSync(join(dir, MARK), { force: true });
    mkdirSync(dir, { recursive: true });
    if (near) for (const n of OWN) lend(join(near, id, n), join(dir, n));
    else {
      console.log(`map of ${id}: ${(f.bytes / 1e6).toFixed(0)} MB to fetch, once`);
      const b = await fetched(`${from}/${f.asset}`);
      if (sha(b) !== f.sha256) throw Error(`the map of ${id} did not arrive whole: run this again`);
      rmSync(join(dir, 't'), { recursive: true, force: true });
      unwrap(b, dir);
    }
    writeFileSync(join(dir, MARK), mark); // last: half a map never counts as a whole one
    console.log(`map of ${id} ready`);
  }
}
async function fetched(url) {
  for (let turn = 1; ; turn++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw Error(`the server says ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (turn === 4) throw Error(`the map did not arrive (${e.cause?.code ?? e.message})`);
      await new Promise(go => setTimeout(go, 1500 * turn));
    }
  }
}
/** Shares the bytes with the other worktree where the machine can. */
function lend(from, to) {
  rmSync(to, { recursive: true, force: true });
  try {
    execFileSync('cp', ['-c', '-R', from, to], { stdio: 'ignore' });
  } catch {
    execFileSync('cp', ['-R', from, to]);
  }
}
export function put(ids, { gh, tag }) {
  const all = book(), there = new Set(JSON.parse(gh('release', 'view', tag, '--json', 'assets')).assets.map(a => a.name)), temp = mkdtempSync(join(tmpdir(), 'open-snow-')); // prettier-ignore
  for (const id of ids?.length ? ids : readdirSync(MAPS).filter(d => existsSync(join(MAPS, d, 'tiles.json')))) {
    if (here(id) && here(id) === all[id]?.sha256.slice(0, 12)) continue;
    const b = wrap(join(MAPS, id)), id256 = sha(b), asset = `map.${id}.${id256.slice(0, 12)}.bin`, out = join(temp, asset); // prettier-ignore
    if (!there.has(asset)) (writeFileSync(out, b), gh('release', 'upload', tag, out), console.log('sent', asset, (b.length / 1e6).toFixed(0), 'MB')); // prettier-ignore
    all[id] = { bytes: b.length, sha256: id256, asset };
    writeFileSync(BOOK + '.new', JSON.stringify(all, null, 2) + '\n');
    renameSync(BOOK + '.new', BOOK);
    writeFileSync(join(MAPS, id, MARK), id256.slice(0, 12));
  }
  rmSync(temp, { recursive: true, force: true });
}
