// Makes the folder that goes online: pages, programs, the fast maps and the packed maps of the game, all as plain files. Nothing runs on the server, so it costs nothing however many come.
//   node tools/publish.mjs https://snowtripsimulator.org [online]      then, for Cloudflare:  cd online && npx wrangler deploy
// The server it is made for sends only whole files, none above 25 MiB, and at most 20 000 of them. So the packed maps are cut (src/packed/packed.js, `cuts`), and the rock walls, of which the game reads
// only what lies round the rider, lie in some hundred small files (`strewn` in src/load.js). The front page lies at /, the map at /map, the game at /play (site/address.js).
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { along, join as joined } from './map/join.mjs';

export const LARGEST = 24e6, // bytes in one file
  MOST = 20000, // files
  SMALL = 3e6, // a raw map up to here goes as it is; what is larger and not packed is no map the page reads
  WALLS = 4e6; // bytes of rock wall in one file, before packing

/** How many pieces each file holds, so that none is larger than `most`; null when all of them fit into one. */
export function cuts(parts, most = LARGEST) {
  const all = [0];
  let size = 0;
  for (const p of parts) {
    if (p > most) throw Error(`a piece of ${p} bytes is too large for one file`);
    if (size + p > most) all.push((size = 0));
    size += p;
    all[all.length - 1]++;
  }
  return all.length > 1 ? all : null;
}
/**
 * Which squares of the walls lie together in a file: neighbours, on a winding line over the mountain that never jumps (Hilbert's), so that he who stands somewhere needs few files.
 * squares: [x, z, how many cubes, where it begins]; size: bytes of each. Lists of places in `squares`, none with much more than `most` bytes.
 */
export function lots(squares, size, most = WALLS) {
  const west = Math.min(...squares.map(q => q[0])),
    north = Math.min(...squares.map(q => q[1])),
    line = squares.map(q => along((q[0] - west) / 64, (q[1] - north) / 64)),
    out = [];
  let full = Infinity;
  for (const i of squares.map((_, i) => i).sort((a, b) => line[a] - line[b] || a - b)) {
    if (full + size[i] > most) out.push([]), (full = 0);
    out.at(-1).push(i);
    full += size[i];
  }
  return out;
}

const read = f => JSON.parse(readFileSync(f)),
  clone = (from, to) => {
    mkdirSync(dirname(to), { recursive: true });
    try {
      execFileSync('cp', ['-cR', from, to], { stdio: 'ignore' }); // Mac: shares the bytes
    } catch {
      cpSync(from, to, { recursive: true });
    }
  };

async function walls(from, to) {
  const index = read(join(from, 'walls.json')),
    long = index.starts.map((_, i) => statSync(join(from, `walls${i}.bin`)).size),
    size = index.squares.map(() => index.square ** 2 + index.touch ** 2 * 2), // where rock stands and how high: all the game reads (src/walls.js). The pictures behind that are only for the bake
    lot = lots(index.squares, size),
    lie = [],
    hash = createHash('sha256').update(JSON.stringify([index, lot, size[0]])),
    files = index.starts.map((_, i) => openSync(join(from, `walls${i}.bin`)));
  for (const [i, f] of files.entries()) hash.update(`${long[i]} ${statSync(join(from, `walls${i}.bin`)).mtimeMs}`);
  const at = `walls-${hash.digest('hex').slice(0, 10)}`; // another name for other walls: a browser may keep them for good
  mkdirSync(join(to, at), { recursive: true });
  let next = 0, packed = 0; // prettier-ignore
  const square = q => {
    const b = Buffer.alloc(size[q]);
    for (let o = 0; o < b.length; ) {
      const here = index.squares[q][3] + o, i = index.starts.findLastIndex(s => s <= here), n = readSync(files[i], b, o, Math.min(b.length - o, index.starts[i] + long[i] - here), here - index.starts[i]); // prettier-ignore
      if (!n) throw Error('the walls are shorter than their list');
      o += n;
    }
    return promisify(gzip)(b, { level: 9 });
  };
  const one = async () => {
    for (let k; (k = next++) < lot.length; ) {
      const z = [];
      let o = 0;
      for (const q of lot[k]) z.push(await square(q)), (lie[q] = [k, o, z.at(-1).length]), (o += z.at(-1).length);
      packed += o;
      writeFileSync(join(to, at, `${k}.gz`), Buffer.concat(z));
    }
  };
  await Promise.all([one(), one(), one(), one()]);
  files.forEach(closeSync);
  writeFileSync(join(to, 'walls.json'), JSON.stringify({ ...index, strewn: { at, lie } }));
  console.log(`rock walls: ${((size.length * size[0]) / 1e6).toFixed(0)} MB in ${lot.length} files of together ${(packed / 1e6).toFixed(0)} MB`);
}

/** The maps of one mountain as the page asks for them. */
async function maps(id, site) {
  const m = read(`mountains/${id}/mountain.json`),
    at = m.maps?.at ?? `/mountains/${id}/maps/`,
    from = '.' + at,
    packed = join(dirname(from), 'packed'),
    list = read(m.maps?.at ? 'data/manifest.json' : `mountains/${id}/maps.json`).files,
    fits = () => {
      if (!existsSync(join(packed, 'index.json'))) return false;
      const { files } = read(join(packed, 'index.json'));
      return Object.entries(files).every(([n, f]) => (!list[n] || list[n].sha256 === f.sha256) && existsSync(join(packed, f.file)));
    };
  if (!fits()) execFileSync('node', ['tools/data.mjs', 'pack', ...(m.maps?.at ? [] : [id])], { stdio: 'inherit' });
  if (!fits()) throw Error(`${id}: the packed maps are not those of the list`);
  const { version, files } = read(join(packed, 'index.json')),
    to = join(site, dirname(at), 'packed'),
    out = {};
  mkdirSync(to, { recursive: true });
  for (const [name, { file, bytes, rule, piece, parts }] of Object.entries(files)) {
    const c = cuts(parts);
    out[name] = { file, bytes, rule, piece, parts, ...(c && { cuts: c }) };
    if (!c) clone(join(packed, file), join(to, file));
    else {
      const b = readFileSync(join(packed, file));
      let i = 0, o = 0; // prettier-ignore
      c.forEach((n, k) => {
        const size = parts.slice(i, (i += n)).reduce((a, p) => a + p, 0);
        writeFileSync(join(to, `${file}.${k}`), b.subarray(o, (o += size)));
      });
      if (o !== b.length) throw Error(`${id}: ${file} has another length than its list`);
    }
  }
  writeFileSync(join(to, 'index.json'), JSON.stringify({ version, alone: true, files: out }));
  for (const n of readdirSync(from)) if (!files[n] && !n.startsWith('.') && n !== 'walls.json' && statSync(join(from, n)).size < SMALL) clone(join(from, n), join(site, at, n));
  if (existsSync(join(from, 'walls.json'))) await walls(from, join(site, at));
  for (const n of m.own ?? []) if (existsSync(`mountains/${id}/${n}`)) clone(`mountains/${id}/${n}`, join(site, 'mountains', id, n));
}

/** The fast maps of the website: their squares put together into a few hundred files a mountain (tools/map/join.mjs). */
export async function fast(site) {
  for (const id of readdirSync('public/maps')) {
    const from = join('public/maps', id), to = join(site, 'maps', id), whole = existsSync(join(from, 't')); // prettier-ignore
    for (const n of readdirSync(from)) if (!whole || !['t', 'tiles.json', 'tall.bin', 'wide.bin'].includes(n)) clone(join(from, n), join(to, n));
    if (whole) console.log(`map of ${id}: ${await joined(from, to)} files of squares`);
  }
}

async function publish(address, folder) {
  const site = join(folder, 'site'), host = new URL(address).hostname; // prettier-ignore
  if (existsSync(folder) && !existsSync(join(folder, 'wrangler.json'))) throw Error(`${folder} is something else`);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(site, { recursive: true });
  writeFileSync(join(folder, 'wrangler.json'), '{}'); // whose folder this is, should the rest fail
  Object.assign(process.env, { VITE_HOME: '/', VITE_GAME: '/play', VITE_MAP: '/map', VITE_SITE: address.replace(/\/$/, '') });
  await (await import('vite')).build({ logLevel: 'warn', build: { outDir: resolve(site), emptyOutDir: true, copyPublicDir: false } });
  rmSync(join(site, 'lab.html')); // a workshop
  renameSync(join(site, 'index.html'), join(site, 'play.html'));
  renameSync(join(site, 'home.html'), join(site, 'index.html'));
  for (const n of readdirSync('public')) if (!n.startsWith('.') && n !== 'maps') clone(join('public', n), join(site, n));
  await fast(site);
  rmSync(join(site, 'films/own'), { recursive: true, force: true }); // rides of one's own stay at home
  for (const id of read('mountains/index.json')) await maps(id, site);
  const forever = 'Cache-Control: public, max-age=31536000, immutable';
  writeFileSync(join(site, '_headers'), `/assets/*\n  ${forever}\n/data/baked/:walls/:piece.gz\n  ${forever}\n/maps/:id/t/*\n  ${forever}\n`);
  writeFileSync(join(site, '_redirects'), '/home / 301\n');
  const own = !/\.(workers|pages)\.dev$/.test(host);
  writeFileSync(
    join(folder, 'wrangler.json'),
    JSON.stringify({ name: 'snow-trip-simulator', compatibility_date: '2026-12-01', workers_dev: !own, preview_urls: false, assets: { directory: './site', not_found_handling: 'none' }, ...(own && { routes: [host, `www.${host}`].map(pattern => ({ pattern, custom_domain: true })) }) }, null, 2),
  );
  const all = readdirSync(site, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => [join(f.parentPath, f.name), statSync(join(f.parentPath, f.name)).size]), // prettier-ignore
    large = all.filter(f => f[1] > 25 * 1024 * 1024);
  console.log(`${folder}: ${all.length} files, ${(all.reduce((a, f) => a + f[1], 0) / 1e9).toFixed(2)} GB, for ${address}`);
  if (large.length || all.length > MOST) throw Error(`too large for the server: ${large.map(f => f[0]).join(', ') || all.length + ' files'}`);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (!/^https:\/\/[\w.-]+\/?$/.test(process.argv[2] ?? '')) console.log('node tools/publish.mjs https://<address> [folder]'), process.exit(1);
  await publish(process.argv[2], process.argv[3] ?? 'online');
}
