// A real mountain from nothing but its mountain.json, one command:
//   node tools/mountain/make.mjs <id> [--raw=<folder>] [--until=<step>] [--again=<step>] [--list]
// It fetches open data, bakes every map into mountains/<id>/maps/ and writes into mountain.json which maps are there. Stop it whenever you like: the same command goes on where it stopped, and does a
// step again when something it was made from has changed. As soon as the step `finish` is done the mountain can be ridden; every step after it makes it better.
// --raw: where the raw files lie, 10 to 20 GB (data/raw/<id>, not in git). They may be thrown away once the maps are good. --again=near throws away what one step made and makes it anew.
// Python comes along by itself (<raw>/../py), or name your own: PYTHON=<path>.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { constants, setPriority } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { foot } from './foot.mjs';

process.chdir(fileURLToPath(new URL('../../', import.meta.url)));
const [id, ...flags] = process.argv.slice(2),
  flag = name => flags.find(f => f.startsWith(`--${name}`))?.split('=')[1],
  own = `mountains/${id}/mountain.json`,
  stop = why => (console.error(why), process.exit(1));
if (!id || id.startsWith('-')) stop('node tools/mountain/make.mjs <id> [--raw=<folder>] [--until=<step>] [--again=<step>] [--list]');
if (!existsSync(own)) stop(`Write ${own} first: a name, a place and \`survey\` (docs/MOUNTAINS.md).`);
const told = JSON.parse(readFileSync(own)),
  raw = resolve(flag('raw') ?? process.env.RAW ?? `data/raw/${id}`),
  fresh = join(raw, 'fresh'),
  maps = `mountains/${id}/maps`,
  diary = join(raw, 'made.json');
if (!told.survey?.from) stop(`${own} names no sources (\`survey.from\`): that mountain is made by hand, step by step (docs/MOUNTAINS.md).`);

// What the game reads (src/maps.js), and what of it the first step that can be ridden gives.
const READ = 'terrain.json height_2m.f32 control_4m.rgba far_25m.u16 peak_10m.u16 cover_20m.rgba tiles.bin rock_10m.r8 stone_20m.rgba crags.r8 crags.idx buildings.v.f32 buildings.i.u32 buildings.box.f32 trees.f32 trees.cells.u32 lanes_8m.f32 roads_4m.rg8 stones.bin stone_shapes.bin resort.json walls.json lamps.f32'.split(' '),
  OUTER = ['far_25m.u16', 'peak_10m.u16', 'cover_20m.rgba'];
const py = (file, ...a) => [`tools/${file}`, ...a],
  { from, crs, origin, near, heights } = told.survey;
/** One after another. run: what python does; made: folders or files that are there afterwards; read: what else decides the result; chain: begins at the step of this name if it must be done again,
    because the steps between them change the same maps. */
const STEPS = [
  { name: 'map', what: 'runs, lifts, houses, roads, ice', run: [py('mountain/fetch.py', raw, 'map')], made: [`${raw}/vector/osm_ski.json`, `${raw}/vector/batiment.json`], read: [near, crs], all: `${raw}/vector`, then: places },
  { name: 'wide', what: 'the ground and the woods of 40 km', run: [py('mountain/fetch.py', raw, 'wide')], made: [`${raw}/peaks`], read: [from, crs, origin] },
  { name: 'far', what: 'the ground of 100 km', run: [py('mountain/fetch.py', raw, 'far')], made: [`${raw}/far`], read: [from, crs, origin] },
  { name: 'near', what: 'the ground at 1 m, trees', run: [py('mountain/fetch.py', raw, 'near')], made: [`${raw}/mnt`, `${raw}/mnh`], read: [from, crs, near, heights] },
  { name: 'outer', what: 'the maps of the land outside', run: [py('bake_far.py', raw, fresh), py('bake_peaks.py', raw, fresh), py('mountain/beyond.py', fresh)], made: OUTER.map(f => `${fresh}/${f}`), read: [told.maps?.wide, told.maps?.far], then: () => (treeline(), sea(), beyond()) },
  { name: 'ground', what: 'snow laid, runs groomed', run: [py('bake_terrain.py', raw, fresh)], made: [`${fresh}/height_2m.f32`], read: [origin, () => told.treeline, 'tools/snow.py', `mountains/${id}/survey/run_fixes.json`] },
  { name: 'resort', what: 'houses, lifts, trees', run: [py('bake_resort.py', raw, fresh)], made: [`${fresh}/resort.json`], read: [`mountains/${id}/survey/pylons.json`, `mountains/${id}/survey/looks.json`, told.survey.balconies] },
  { name: 'roads', what: 'roads and lamps', run: [py('bake_roads.py', raw, fresh)], made: [`${fresh}/roads_4m.rg8`], read: [] },
  { name: 'lanes', what: 'the ways of the groomers', run: [py('bake_lanes.py', fresh)], made: [`${fresh}/lanes_8m.f32`], read: [] },
  { name: 'finish', what: 'the maps of the game', run: [py('finish.py', fresh, maps)], made: [`${maps}/height_2m.f32`], read: [`mountains/${id}/survey/finish.json`], then: () => (OUTER.forEach(f => cpSync(join(fresh, f), join(maps, f))), base(), foot(own, maps)) },
  { name: 'rock', what: 'which rock stands where', run: [py('mountain/rock.py', raw, maps)], made: [`${maps}/rock_20m.rgba`], read: [], chain: 'finish' },
  { name: 'crags', what: 'the shape of the cliffs', run: [py('bake_crags.py', raw, maps)], made: [`${maps}/crags.r8`], read: [], chain: 'finish' },
  { name: 'stone', what: 'how the rock looks', run: [py('bake_stone.py', raw, maps)], made: [`${maps}/stone_20m.rgba`], read: [], chain: 'finish' },
  { name: 'bury', what: 'small summer things under the snow', run: [py('bury.py', maps)], made: [], read: [], chain: 'finish' },
  { name: 'tiles', what: 'how finely the ground is drawn', run: [py('bake_tiles.py', maps)], made: [`${maps}/tiles.bin`], read: [] },
  { name: 'species', what: 'which tree grows where', run: [py('trees/species.py', raw)], made: [], read: [near], then: species },
];

const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 16),
  text = f => (existsSync(f) ? readFileSync(f, 'utf8') : ''),
  there = f => existsSync(f) && (!f.startsWith(raw) || f.includes('.') || readdirSync(f).length > 0),
  done = existsSync(diary) ? JSON.parse(readFileSync(diary)) : {},
  FETCHED = 4; // the first four only depend on what is asked for: a file once fetched stays good when their program changes
const keys = () => {
  let before = '';
  for (const [i, s] of STEPS.entries()) {
    s.key = hash(JSON.stringify([i < FETCHED ? '' : before, s.read.map(r => (typeof r === 'function' ? r() : typeof r === 'string' && r.includes('/') ? text(r) : r)), i < FETCHED ? '' : s.run.map(r => text(r[0]))]));
    before = i < FETCHED ? before + s.key : s.key;
  }
};
keys();
const good = s => done[s.name]?.key === s.key && s.made.every(there);
if (flags.includes('--list')) {
  for (const s of STEPS) console.log(good(s) ? 'done' : '    ', s.name.padEnd(7), s.what, done[s.name] ? `(${done[s.name].seconds} s)` : '');
  process.exit();
}
const again = flag('again');
if (again) {
  const s = STEPS.find(s => s.name === again) ?? stop(`There is no step ${again}: ${STEPS.map(s => s.name).join(', ')}`);
  for (const f of s.all ? [s.all] : s.made) rmSync(f, { recursive: true, force: true });
  delete done[again];
}
const last = flag('until') ? STEPS.findIndex(s => s.name === flag('until')) : STEPS.length - 1;
if (last < 0) stop(`There is no step ${flag('until')}: ${STEPS.map(s => s.name).join(', ')}`);

for (const d of [raw, fresh, maps]) mkdirSync(d, { recursive: true });
const windows = process.platform === 'win32',
  python = process.env.PYTHON ?? join(dirname(raw), windows ? 'py/Scripts/python.exe' : 'py/bin/python');
if (!existsSync(python)) {
  console.log('python and what the bakes need, once');
  execFileSync(windows ? 'python' : 'python3', ['-m', 'venv', join(dirname(raw), 'py')], { stdio: 'inherit' });
  execFileSync(python, ['-m', 'pip', 'install', '-q', 'numpy', 'scipy', 'pillow', 'requests', 'pyproj', 'shapely', 'mapbox_earcut', 'scikit-image', 'laspy[lazrs]', 'rasterio', 'imagecodecs'], { stdio: 'inherit' });
}

/** Tells the game which maps are there. The list stands on one line, so that git shows what has come. */
function name() {
  const files = READ.filter(f => existsSync(join(maps, f))), was = text(own),
    list = `"files": [${files.map(f => `"${f}"`).join(', ')}]`,
    now = /"files": \[[^\]]*\]/.test(was) ? was.replace(/"files": \[[^\]]*\]/, list) : was.replace(/("maps": \{[^}]*?)\s*\}/, `$1,\n    ${list}\n  }`); // prettier-ignore
  JSON.parse(now);
  if (now !== was) writeFileSync(own, now);
}
/** The map of the woods lies in the folder itself, not among the maps: it is small and git keeps it. */
function species() {
  const was = text(own);
  if (existsSync(`mountains/${id}/species.png`) && !/"own":/.test(was)) writeFileSync(own, was.replace(/\n( *)"maps":/, (_, gap) => `\n${gap}"own": ["species.png"],\n${gap}"maps":`));
}
/** The game keeps the heights of the near ground in two bytes, which end at 4095 m: a mountain that goes higher counts from somewhat below its lowest valley. */
function base() {
  const { min, max } = JSON.parse(readFileSync(join(maps, 'terrain.json'))),
    was = text(own);
  if (max > 4090 && !/"base":/.test(was)) writeFileSync(own, was.replace(/"maps": \{/, `"maps": { "base": ${Math.floor((min - 50) / 100) * 100},`));
}
/** Names on the map by rule, unless somebody wrote them down. */
function places() {
  const was = text(own),
    got = JSON.parse(text(`${raw}/vector/places.json`) || '[]');
  if (/"places":/.test(was) || !got.length) return;
  writeFileSync(own, was.replace(/\n( *)"survey":/, (_, gap) => `\n${gap}"places": [${got.map(p => JSON.stringify(p).replaceAll(',', ', ')).join(', ')}],\n${gap}"survey":`));
}
/** Does it stand by the sea? Then water lies there and no snow: half a hundredth of the 100 km at height 0. */
function sea() {
  const [low, step] = told.maps?.far ?? [0, 0.075],
    h = new Uint16Array(readFileSync(join(fresh, 'far_25m.u16')).buffer),
    was = text(own);
  if (/"sea":/.test(was) || h.reduce((n, v) => n + (Math.abs(v * step + low) < 0.3), 0) < h.length / 200) return;
  told.sea = true;
  writeFileSync(own, was.replace(/\n( *)"maps":/, (_, gap) => `\n${gap}"sea": true,\n${gap}"maps":`));
  console.log('it stands by the sea');
}
/** The woods of the land outside lie in cover_20m.rgba now (tools/mountain/beyond.py): the game may read them. */
function beyond() {
  const was = text(own);
  if (told.maps?.woods) return;
  told.maps = { ...told.maps, woods: true };
  writeFileSync(own, was.replace(/"maps": *\{ */, '"maps": { "woods": true, '));
}
/** Where the woods thin out, unless somebody wrote it down: on ground less steep than 35 degrees, the height at which their share has fallen to a twentieth of the fullest. */
function treeline() {
  const was = text(own);
  if (/"treeline":/.test(was)) return;
  const N = 2000,
    [low, step] = told.maps?.wide ?? [0, 0.075],
    h = new Uint16Array(readFileSync(join(fresh, 'peak_10m.u16')).buffer),
    cover = readFileSync(join(fresh, 'cover_20m.rgba')),
    all = new Float64Array(200),
    wood = new Float64Array(200),
    at = (i, j) => h[j * 2 * N * 2 + i * 2] * step;
  for (let j = 1; j < N - 1; j++)
    for (let i = 1; i < N - 1; i++) {
      if (Math.hypot(at(i + 1, j) - at(i - 1, j), at(i, j + 1) - at(i, j - 1)) / 40 > 0.7) continue;
      const k = Math.floor((at(i, j) + low) / 50);
      if (k >= 0 && k < 200) (all[k]++, (wood[k] += cover[(j * N + i) * 4]));
    }
  const share = [...all].map((n, k) => (n > 4000 ? wood[k] / n : 0)),
    most = share.indexOf(Math.max(...share));
  let k = 199;
  while (k > most && share[k] < share[most] / 20) k--;
  told.treeline = (k + 1) * 50;
  writeFileSync(own, was.replace(/\n( *)"maps":/, (_, gap) => `\n${gap}"treeline": ${told.treeline},\n${gap}"maps":`));
  console.log(`the woods end at ${told.treeline} m`);
  keys();
}
if (windows) setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
let i = 0;
while (i <= last && good(STEPS[i])) i++;
const chain = STEPS[i]?.chain;
if (chain && i <= last) i = Math.min(i, done[STEPS[i].name] ? STEPS.findIndex(s => s.name === chain) : i); // made before from other things: the maps it changed must be fresh again
for (; i <= last; i++) {
  const s = STEPS[i],
    begun = Date.now();
  if (i < FETCHED && good(s)) continue;
  console.log(`\n${s.name}: ${s.what}`);
  if (i < FETCHED && done[s.name]) {
    for (const f of s.all ? [s.all] : s.made) rmSync(f, { recursive: true, force: true }); // it was made for another place or from other surveys; what came over the line is kept
    delete done[s.name];
    writeFileSync(diary, JSON.stringify(done, null, 1));
  }
  for (const [file, ...a] of s.run) {
    // Behind everything else on this computer: Windows has no `nice` of its own, there this program steps back and what it starts does as it does. Files are read as UTF-8 everywhere.
    const r = spawnSync(...(windows ? [python, [file, ...a]] : ['nice', ['-n', '10', python, file, ...a]]), { stdio: 'inherit', env: { ...process.env, MOUNTAIN: id, PYTHONUTF8: '1', OMP_NUM_THREADS: '4', OPENBLAS_NUM_THREADS: '4', VECLIB_MAXIMUM_THREADS: '4', PYTHONDONTWRITEBYTECODE: '1' } });
    if (r.status !== 0) stop(`${file} did not finish. What is there stays: run the same command again.`);
  }
  s.then?.();
  if (i >= STEPS.findIndex(s => s.name === 'finish')) name();
  for (const later of STEPS.slice(i + 1)) if (i >= FETCHED) delete done[later.name];
  done[s.name] = { key: s.key, seconds: Math.round((Date.now() - begun) / 1000) };
  writeFileSync(diary, JSON.stringify(done, null, 1));
}
console.log(`\n${told.name}: ${last === STEPS.length - 1 ? 'all steps done' : `done as far as ${STEPS[last].name}`}. npx vite --port <yours> --strictPort, then http://localhost:<yours>/?mountain=${id}`);
