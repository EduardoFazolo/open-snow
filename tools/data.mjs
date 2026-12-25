// The heavy map files live next to the code as a private GitHub release, never inside git. data/manifest.json says which exact version each
// commit needs, so old commits keep working.   node tools/data.mjs get     fetch whatever is missing or different
//                                              node tools/data.mjs put     upload what changed and rewrite the manifest (then commit it)
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { constants, zstdCompressSync, zstdDecompressSync } from 'node:zlib';

const DIR = 'data/baked',
  MANIFEST = 'data/manifest.json',
  TAG = 'data',
  HEAVY = 3e6;
const gh = (...a) => execFileSync('gh', a, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 }).toString();
const sha = b => createHash('sha256').update(b).digest('hex');
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST)) : { files: {} };
const temp = mkdtempSync(join(tmpdir(), 'open-snow-'));
if (process.argv[2] === 'put') {
  try {
    gh('release', 'view', TAG);
  } catch {
    gh('release', 'create', TAG, '--title', 'Map data', '--notes', 'Packed map files. Fetched by: node tools/data.mjs get');
  }
  const there = new Set(JSON.parse(gh('release', 'view', TAG, '--json', 'assets')).assets.map(a => a.name));
  for (const name of readdirSync(DIR)) {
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
    manifest.files[name] = { bytes: raw.length, sha256: id, asset };
  }
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
} else if (process.argv[2] === 'get') {
  mkdirSync(DIR, { recursive: true });
  // Another worktree on this machine often has the file already: cloned from there it is instant and takes no disk.
  const others = execFileSync('git', ['worktree', 'list', '--porcelain'])
    .toString()
    .split('\n')
    .flatMap(l => (l.startsWith('worktree ') ? [join(l.slice(9), DIR)] : []));
  const nearby = (name, f, path) =>
    others.some(dir => {
      const from = join(dir, name);
      if (!existsSync(from) || statSync(from).size !== f.bytes || sha(readFileSync(from)) !== f.sha256) return false;
      rmSync(path + '.new', { force: true });
      try {
        execFileSync('cp', ['-c', from, path + '.new'], { stdio: 'ignore' }); // Mac: shares the bytes. Node's own copy does not
      } catch {
        copyFileSync(from, path + '.new');
      }
      renameSync(path + '.new', path);
      return true;
    });
  for (const [name, f] of Object.entries(manifest.files)) {
    const path = join(DIR, name);
    if (existsSync(path) && statSync(path).size === f.bytes && sha(readFileSync(path)) === f.sha256) continue;
    if (nearby(name, f, path)) {
      console.log('cloned', name, (f.bytes / 1e6).toFixed(0), 'MB');
      continue;
    }
    gh('release', 'download', TAG, '--pattern', f.asset, '--dir', temp, '--clobber');
    const raw = zstdDecompressSync(readFileSync(join(temp, f.asset)));
    if (sha(raw) !== f.sha256) throw Error(`${name}: checksum differs`);
    writeFileSync(path, raw);
    console.log('got', name, (raw.length / 1e6).toFixed(0), 'MB');
  }
  console.log('map data ready');
} else console.log('node tools/data.mjs get | put');
rmSync(temp, { recursive: true, force: true });
