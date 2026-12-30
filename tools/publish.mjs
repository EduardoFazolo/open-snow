// Makes the folder that goes online: pages, programs, the fast maps and the packed maps of the game, all as plain files. Nothing runs on the server, so it costs nothing however many come.
//   node tools/publish.mjs https://open-snow.org [online]      then, for Cloudflare:  cd online && npx wrangler deploy
// The server it is made for sends only whole files, none above 25 MiB, and at most 20 000 of them. So the packed maps are cut (src/packed/packed.js, `cuts`), and the rock walls, of which the game reads
// only what lies round the rider, lie in some hundred small files (`strewn` in src/load.js). The front page lies at /, the map at /map, the game at /play (site/address.js).
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { pathToFileURL } from 'node:url';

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
/** Where the files of the walls begin: always with a square, none much larger than `most`. squares: [x, z, how many cubes, where it begins], in the order they lie. */
export function starts(squares, all, most = WALLS) {
  const at = squares.map(s => s[3]).sort((a, b) => a - b), out = [at[0]]; // prettier-ignore
  for (let i = 1; i < at.length; i++) if ((at[i + 1] ?? all) - out.at(-1) > most) out.push(at[i]);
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
    size = index.starts.map((_, i) => statSync(join(from, `walls${i}.bin`)).size),
    all = index.starts.at(-1) + size.at(-1),
    begin = starts(index.squares, all),
    hash = createHash('sha256').update(JSON.stringify(index)),
    files = index.starts.map((_, i) => openSync(join(from, `walls${i}.bin`)));
  for (const [i, f] of files.entries()) hash.update(`${size[i]} ${statSync(join(from, `walls${i}.bin`)).mtimeMs}`);
  const at = `walls-${hash.digest('hex').slice(0, 10)}`; // another name for other walls: a browser may keep them for good
  mkdirSync(join(to, at), { recursive: true });
  let next = 0, packed = 0; // prettier-ignore
  const one = async () => {
    for (let k; (k = next++) < begin.length; ) {
      const b = Buffer.alloc((begin[k + 1] ?? all) - begin[k]);
      for (let o = 0; o < b.length; ) {
        const here = begin[k] + o, i = index.starts.findLastIndex(s => s <= here), n = readSync(files[i], b, o, Math.min(b.length - o, index.starts[i] + size[i] - here), here - index.starts[i]); // prettier-ignore
        if (!n) throw Error('the walls are shorter than their list');
        o += n;
      }
      const z = await promisify(gzip)(b, { level: 9 });
      packed += z.length;
      writeFileSync(join(to, at, `${k}.gz`), z);
    }
  };
  await Promise.all([one(), one(), one(), one()]);
  files.forEach(closeSync);
  writeFileSync(join(to, 'walls.json'), JSON.stringify({ ...index, strewn: { at, starts: begin } }));
  console.log(`rock walls: ${(all / 1e6).toFixed(0)} MB in ${begin.length} files of together ${(packed / 1e6).toFixed(0)} MB`);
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
  for (const n of readdirSync('public')) if (!n.startsWith('.')) clone(join('public', n), join(site, n));
  rmSync(join(site, 'films/own'), { recursive: true, force: true }); // rides of one's own stay at home
  for (const id of read('mountains/index.json')) await maps(id, site);
  const forever = 'Cache-Control: public, max-age=31536000, immutable';
  writeFileSync(join(site, '_headers'), `/assets/*\n  ${forever}\n/data/baked/:walls/:piece.gz\n  ${forever}\n/maps/:id/t/*\n  ${forever}\n`);
  writeFileSync(join(site, '_redirects'), '/home / 301\n');
  const own = !/\.(workers|pages)\.dev$/.test(host);
  writeFileSync(
    join(folder, 'wrangler.json'),
    JSON.stringify({ name: 'open-snow', compatibility_date: '2026-12-01', workers_dev: true, preview_urls: false, assets: { directory: './site', not_found_handling: 'none' }, ...(own && { routes: [host, `www.${host}`].map(pattern => ({ pattern, custom_domain: true })) }) }, null, 2),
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
