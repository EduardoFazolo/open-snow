// The heavy map files lie beside the code as a GitHub release, never inside git. data/manifest.json says which exact version each commit needs, so old
// commits keep working. Fetching them needs no login:
//   node tools/data.mjs get     fetch whatever is missing or different (each file is checked by its SHA-256).
//   node tools/data.mjs need    the same, but only looks whether they are there and of the right size: a moment. `npm run dev` does it first
//   node tools/data.mjs put     upload what changed and rewrite the manifest, then commit it (GitHub CLI, for those who may write to the repository)
//   node tools/data.mjs pack    make data/packed/ (283 MB of disk): only for playing over a line
// Every other mountain is fetched by itself, by the name of its folder: node tools/data.mjs get zermatt, or `get all`. Its list lies beside its mountain.json (mountains/<id>/maps.json), its maps
// in mountains/<id>/maps/, packed in mountains/<id>/packed/. put and pack take a name too. With each comes its fast map for the website (tools/map/tiles.mjs).
// get and put never pack: on the machine itself nothing is gained and the disk stays free. Without data/packed/, or with an old one, the page takes the raw maps (tools/pack.mjs).
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';
import { get as getTiles, put as putTiles } from './map/tiles.mjs';
import { clone, pack, rulesFor } from './pack.mjs';

const { constants, zstdCompressSync } = zlib;
if (!zstdCompressSync) {
  console.error(`The maps need Node 22.15 or newer; this is ${process.version}. Get it from https://nodejs.org and run this again.`);
  process.exit(1);
}
const FIRST = JSON.parse(readFileSync('mountains/index.json'))[0],
  [, , order, id = FIRST] = process.argv,
  home = id === FIRST;
if (id === 'all') {
  // One after another, each as if it had been asked for alone. A mountain without a list has never been sent.
  for (const m of JSON.parse(readFileSync('mountains/index.json')))
    if (m === FIRST || order !== 'get' || existsSync(`mountains/${m}/maps.json`)) execFileSync(process.execPath, [process.argv[1], order, m], { stdio: 'inherit' });
  process.exit();
}
if (!/^[\w-]+$/.test(id) || !existsSync(`mountains/${id}/mountain.json`)) {
  console.error(`There is no mountain "${id}": ${readdirSync('mountains').filter(m => existsSync(`mountains/${m}/mountain.json`)).join(', ')}`);
  process.exit(1);
}
const DIR = home ? 'data/baked' : `mountains/${id}/maps`,
  PACKED = home ? 'data/packed' : `mountains/${id}/packed`,
  MANIFEST = home ? 'data/manifest.json' : `mountains/${id}/maps.json`,
  TAG = 'data',
  HEAVY = home ? 3e6 : 0, // the small files of the first mountain are in git
  wanted = home ? null : JSON.parse(readFileSync(`mountains/${id}/mountain.json`)).maps?.files; // what the game reads; the bakes leave more behind
const gh = (...a) => execFileSync('gh', a, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 }).toString();
const sha = b => createHash('sha256').update(b).digest('hex');
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST)) : { files: {} };
// Another worktree on this machine often has a file already: cloned from there it is instant and takes no disk.
const others = dir => {
  try {
    return execFileSync('git', ['worktree', 'list', '--porcelain'], { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .split('\n')
      .flatMap(l => (l.startsWith('worktree ') ? [join(l.slice(9), dir)] : []));
  } catch {
    return []; // no git here: the code came as an archive
  }
};
// Where the release is. MAPS=<address> names another place that holds the same files.
const FROM = process.env.MAPS ?? `${JSON.parse(readFileSync('package.json')).repository.url.replace(/^git\+|\.git$/g, '')}/releases/download/${TAG}`;
/** One map: fetched, unpacked and written down piece by piece, so little memory is needed. A line that breaks is tried again. */
async function bring(name, f, say) {
  const path = join(DIR, name);
  for (let turn = 1; ; turn++) {
    let came = 0;
    try {
      const r = await fetch(`${FROM}/${f.asset}`);
      if (!r.ok) throw Error(`the server says ${r.status}`);
      const hash = createHash('sha256'),
        count = part => (say((came += part.length) && part.length), part);
      await pipeline(
        r.body,
        async function* (parts) { for await (const part of parts) yield count(part); }, // prettier-ignore
        zlib.createZstdDecompress(),
        async function* (parts) { for await (const part of parts) hash.update(part), yield part; }, // prettier-ignore
        createWriteStream(path + '.part'),
      );
      if (hash.digest('hex') !== f.sha256) throw Error('its checksum differs');
      return renameSync(path + '.part', path); // never half a map under its own name
    } catch (e) {
      say(-came);
      rmSync(path + '.part', { force: true });
      if (turn === 4) throw Error(`${name} did not arrive (${e.cause?.code ?? e.message}). What is here stays: run "node tools/data.mjs get${home ? '' : ` ${id}`}" again.`);
      await new Promise(go => setTimeout(go, 1500 * turn));
    }
  }
}
/** Its fast map for the website (public/maps/<id>/), if it has one in the release. Says whether it has. */
async function fast(quiet) {
  try {
    return await getTiles([id], { from: FROM, others: others('public/maps'), quiet });
  } catch (e) {
    console.error(e.message);
    if (!quiet) process.exit(1); // the game runs without it
  }
}
const temp = mkdtempSync(join(tmpdir(), 'open-snow-'));
if (order === 'put') {
  try {
    gh('release', 'view', TAG);
  } catch {
    gh('release', 'create', TAG, '--title', 'Map data', '--notes', 'Packed map files. Fetched by: node tools/data.mjs get');
  }
  const there = new Set(JSON.parse(gh('release', 'view', TAG, '--json', 'assets')).assets.map(a => a.name));
  for (const name of wanted ?? readdirSync(DIR)) {
    const path = join(DIR, name);
    if (statSync(path).size < HEAVY || name.endsWith('.png')) continue;
    const raw = readFileSync(path),
      id = sha(raw),
      asset = `${name}.${id.slice(0, 12)}.zst`;
    if (!there.has(asset)) {
      const out = join(temp, asset),
        z = zstdCompressSync(raw, {
          params: { [constants.ZSTD_c_compressionLevel]: 17, [constants.ZSTD_c_enableLongDistanceMatching]: 1 },
        });
      writeFileSync(out, z);
      gh('release', 'upload', TAG, out);
      console.log('sent', asset, (raw.length / 1e6).toFixed(0), '->', (z.length / 1e6).toFixed(0), 'MB');
    }
    const packed = existsSync(join(temp, asset)) ? statSync(join(temp, asset)).size : manifest.files[name]?.packed;
    manifest.files[name] = { bytes: raw.length, packed, sha256: id, asset };
  }
  if (wanted) for (const name of Object.keys(manifest.files)) if (!wanted.includes(name)) delete manifest.files[name];
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  if (existsSync(`public/maps/${id}/tiles.json`)) putTiles([id], { gh, tag: TAG });
} else if ((order === 'get' || order === 'need') && !home && !existsSync(MANIFEST)) {
  if (!(await fast())) {
    console.error(`The maps of ${id} are not in the release yet. Make them: node tools/mountain/make.mjs ${id}`);
    process.exitCode = 1;
  }
} else if (order === 'get' || order === 'need') {
  mkdirSync(DIR, { recursive: true });
  const quick = order === 'need',
    right = (path, f) => existsSync(path) && statSync(path).size === f.bytes && (quick || sha(readFileSync(path)) === f.sha256),
    near = others(DIR),
    nearby = (name, f, path) =>
      near.some(dir => {
        const from = join(dir, name);
        if (!existsSync(from) || statSync(from).size !== f.bytes || sha(readFileSync(from)) !== f.sha256) return false;
        clone(from, path);
        return true;
      });
  const missing = Object.entries(manifest.files).filter(([name, f]) => {
    const path = join(DIR, name);
    if (right(path, f)) return false;
    if (!nearby(name, f, path)) return true;
    console.log('cloned', name, (f.bytes / 1e6).toFixed(0), 'MB');
    return false;
  });
  if (missing.length) {
    const sum = key => missing.reduce((n, [, f]) => n + (f[key] ?? 0), 0),
      all = (sum('packed') / 1e6).toFixed(0),
      live = process.stdout.isTTY,
      list = missing.sort((a, b) => b[1].bytes - a[1].bytes); // the largest first: nobody waits for a single one at the end
    let came = 0, done = 0, told = 0; // prettier-ignore
    const say = n => {
      came += n / 1e6;
      if (Date.now() - told < (live ? 200 : 5000)) return;
      told = Date.now();
      const line = `maps: ${came.toFixed(0)} of ${all} MB`;
      if (live) process.stdout.write(`\r${line}   `);
      else console.log(line);
    };
    console.log(`${home ? 'The mountain itself' : id}: ${all} MB to fetch, once. It takes ${(sum('bytes') / 1e9).toFixed(1)} GB of disk.`);
    const one = async () => {
      while (done < list.length) await bring(...list[done++], say);
    };
    try {
      await Promise.all([one(), one(), one()]);
    } catch (e) {
      console.error('\n' + e.message);
      process.exit(1);
    }
    if (live) process.stdout.write('\n');
  }
  if (!quick || missing.length) console.log('map data ready');
  await fast(quick);
} else if (order === 'pack') await pack({ from: DIR, to: PACKED, others: others(PACKED), rules: rulesFor(JSON.parse(readFileSync(join(DIR, 'terrain.json'))).width) });
else console.log('node tools/data.mjs get | need | put | pack [mountain]   (pack: 283 MB of disk, only for playing over a line)');
rmSync(temp, { recursive: true, force: true });
