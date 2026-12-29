// Puts the path of a film back on the snow after the ground has changed.
//   node tools/replay/settle.mjs r9 r3 [--ground <folder>]        on the ground in that folder, data/baked if none is named
//   node tools/replay/settle.mjs r9 --solved-on <folder> [...]    first time only: the ground this path was solved on. The ride keeps it from then on
// The ride remembers how high the snow lay under every step of the board and of the eye (tracks `snow` and `headSnow`). Both move by exactly what the
// snow moved, so their height over it stays as the film gave it, and a second run finds nothing left to move.
// Left alone: the time on a lift and the seconds in STILL. A jump keeps its arc: it moves with the snow where he takes off and where he lands.
// The tilt of the snow under the board (track `normal`) is read again from the ground wherever the board lies on it.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { Vector3 } from 'three';
import { decodeRide, encodeRide, stances } from '../../src/replay/format.js';
import { Ground } from '../../src/ground.js';
import { StoneField } from '../../src/stone-field.js';

// Seconds of a film spent on something built, whose height does not follow the ground.
export const STILL = { r9: [[340, 351.5]] }; // the flat top of the unloading ramp, 2410.1 m in tools/finish.py
const LIFT = stances.indexOf('lift'),
  EASE = 1.5, // seconds from a fixed stretch on to the snow
  AIR = 0.15, // metres of board over snow that make a jump
  UNIT = 2000; // heights are kept in half millimetres
const round = v => Math.round(v * UNIT) / UNIT,
  under = (ground, v, i) => round(ground.height(round(v[i]), round(v[i + 2])));
const pairs = [
  ['position', 'snow'],
  ['headPosition', 'headSnow'],
];

const bytes = f => {
  const b = fs.readFileSync(f);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
};
const print = b => createHash('sha256').update(new Uint8Array(b)).digest('hex').slice(0, 12);
/** The ground as the game rides it: with the hollows round the stones, as in src/main.js. A folder without stones takes those of data/baked. */
export function readGround(folder = 'data/baked') {
  const heights = bytes(`${folder}/height_2m.f32`),
    meta = JSON.parse(fs.readFileSync(`${folder}/terrain.json`)),
    ground = new Ground(meta, new Float32Array(heights)),
    name = print(heights),
    from = fs.existsSync(`${folder}/stones.bin`) ? folder : 'data/baked',
    stones = bytes(`${from}/stones.bin`);
  new StoneField(stones, bytes(`${from}/stone_shapes.bin`), meta, mountain.maps.stones).carve(ground);
  console.log(`ground ${name} from ${folder}, stones ${print(stones)} from ${from}`);
  return Object.assign(ground, { name });
}

/** Keep in the ride how high the snow lies under its path now. */
export function remember(ride, ground) {
  for (const [path, snow] of pairs) {
    const { hz, values: v } = ride.tracks[path];
    ride.tracks[snow] = { hz, values: Float64Array.from({ length: v.length / 3 }, (_, i) => under(ground, v, i * 3)) };
  }
  ride.source = { ...ride.source, ground: ground.name };
}

/** Read the tilt of the snow under the board again, wherever the board lies on it. */
export function tilt({ tracks: T }, ground) {
  if (!T.normal) return;
  const { hz, values: at } = T.position,
    m = (T.normal.values = Float64Array.from(T.normal.values)),
    up = new Vector3();
  for (let i = 0; i < m.length / 3; i++) {
    const t = i / T.normal.hz,
      j = Math.min(at.length / 3 - 1, Math.round(t * hz)) * 3,
      stance = T.stance?.values[Math.min(Math.round(t * T.stance.hz), T.stance.values.length - 1)];
    if (stance !== LIFT && at[j + 1] - ground.height(at[j], at[j + 2]) < AIR)
      ground.normal(at[j], at[j + 2], up).toArray(m, i * 3);
  }
}

/** Move the path with the snow. `still`: [[from, to], ...] seconds that keep their height. Returns the largest move in metres. */
export function settle(ride, ground, still = []) {
  const T = ride.tracks,
    from = ride.source?.from_ ?? 0,
    { hz, values: board } = T.position;
  if (!T.snow || !T.headSnow)
    throw Error('This ride does not say which ground it was solved on: run once with --solved-on <folder>');
  const n = board.length / 3,
    stance = i => T.stance?.values[Math.min(Math.round((i / hz) * T.stance.hz), T.stance.values.length - 1)],
    held = i => stance(i) === LIFT || still.some(([a, b]) => from + i / hz >= a && from + i / hz <= b);
  // How much of the snow's move each moment takes: 0 where the height is fixed, 1 on snow, and eased over the seconds beside a fixed stretch.
  const share = new Float64Array(n).fill(1),
    ease = EASE * hz;
  for (const way of [1, -1])
    for (let k = 0, gap = Infinity; k < n; k++) {
      const i = way > 0 ? k : n - 1 - k;
      gap = held(i) ? 0 : gap + 1;
      const u = Math.min(1, gap / ease);
      share[i] = Math.min(share[i], u * u * (3 - 2 * u));
    }
  const jumps = [];
  for (let i = 0; i < n; i++)
    if (share[i] === 1 && board[i * 3 + 1] - T.snow.values[i] > AIR) {
      if (jumps.at(-1)?.[1] === i - 1) jumps.at(-1)[1] = i;
      else jumps.push([i, i]);
    }
  let most = 0;
  for (const [path, snow] of pairs) {
    const track = T[path],
      v = Float64Array.from(track.values),
      was = T[snow].values,
      now = Float64Array.from(was, (_, i) => under(ground, v, i * 3)),
      move = Float64Array.from(was, (_, i) => now[i] - was[i]),
      last = was.length - 1,
      at = i => Math.min(last, Math.max(0, Math.round((i / hz) * track.hz)));
    for (const [a, b] of jumps) {
      const i0 = at(a - 1),
        i1 = at(b + 1),
        m0 = move[i0],
        m1 = move[i1];
      for (let i = i0; i <= i1; i++) move[i] = m0 + ((m1 - m0) * (i - i0)) / Math.max(1, i1 - i0);
    }
    for (let i = 0; i <= last; i++) {
      const d = move[i] * share[Math.min(n - 1, Math.round((i / track.hz) * hz))];
      v[i * 3 + 1] = round(v[i * 3 + 1] + d);
      most = Math.max(most, Math.abs(d));
    }
    track.values = v;
    T[snow] = { hz: track.hz, values: now };
  }
  if (most) tilt(ride, ground);
  ride.source.ground = ground.name;
  return most;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2),
    take = flag => {
      const k = args.indexOf(flag);
      return k < 0 ? undefined : args.splice(k, 2)[1];
    },
    old = take('--solved-on'),
    folder = take('--ground');
  if (!args.length) throw Error('node tools/replay/settle.mjs <ride> ... [--ground <folder>] [--solved-on <folder>]');
  const before = old && readGround(old),
    ground = readGround(folder);
  for (const name of args) {
    const file = `public/films/own/${name}.firn`,
      ride = decodeRide(new Uint8Array(fs.readFileSync(file)));
    if (before) {
      if (ride.tracks.snow) throw Error(`${name} already knows its ground, ${ride.source.ground}`);
      remember(ride, before);
    }
    const was = ride.source.ground,
      most = settle(ride, ground, STILL[name]);
    if (before || was !== ground.name || most) fs.writeFileSync(file, new Uint8Array(encodeRide(ride)));
    console.log(
      `${name}: from ground ${was} to ${ground.name},`,
      most ? `moved by ${most.toFixed(3)} m at most` : 'nothing to move',
    );
  }
}
