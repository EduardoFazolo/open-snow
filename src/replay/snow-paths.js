// A fixed starting grid makes the history independent of the camera, including
// when seeking backwards. Paths travel at most 72 m, across many grid squares.
const CELL = 24,
  STEP = 2,
  COUNT = 114,
  TRAFFIC = 54,
  RANGE = 72;
export const STRIDE = 16;

function generator(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

// Unit tangent along the groomed lane, downhill. Ignore jumps in the baked
// coordinates at junctions, where the slope gives the more reliable heading.
function heading(g, lanes, x, z, last, gx, gz) {
  const flat = gx * gx + gz * gz < 0.0016;
  let dx = -gx,
    dz = -gz;
  const w = g.w >> 2,
    i = Math.floor((x - g.west) / 8),
    j = Math.floor((z - g.north) / 8);
  const k = (j * w + i) * 2;
  const nx = lanes[k + 2] - lanes[k - 2],
    nz = lanes[k + 2 * w] - lanes[k - 2 * w];
  const len = Math.sqrt(nx * nx + nz * nz);
  if (len > 10 && len < 22 && Math.abs(lanes[k]) < 60) {
    // Do not reverse on every shallow ripple of a station approach.
    const along = flat && last !== undefined ? nz * Math.cos(last) - nx * Math.sin(last) : nz * dx - nx * dz;
    const sign = along > 0 ? 1 : -1;
    const steer = (0.15 + Math.min(0.15, Math.abs(gx) + Math.abs(gz))) / len;
    dx += (nz * sign - nx * lanes[k] * 0.002) * steer;
    dz += (-nx * sign - nz * lanes[k] * 0.002) * steer;
  }
  // On narrow runs aim back in when a shoulder comes into view.
  dx += 0.28 * (g.surface(x + 5, z, 0) - g.surface(x - 5, z, 0));
  dz += 0.28 * (g.surface(x, z + 5, 0) - g.surface(x, z - 5, 0));
  if (last === undefined) return Math.atan2(dz, dx);
  const turn = Math.atan2(dz, dx) - last;
  return last + Math.max(-0.23, Math.min(0.23, Math.sin(turn) * 0.45));
}

function riders(g, lanes, i, j, side = false) {
  const random = generator(Math.imul(i, 83492791) ^ Math.imul(j, 19349663) ^ (side ? 0x961134b : 0x74de381));
  const strokes = [];
  // Most traverses leave the bank quickly. Those high on the
  // steeper face leave older marks above reach of the next blade.
  const count = side ? 14 : COUNT;
  // Draw the additional traffic after the original random sequence.
  // These are independent downhill curves only on a busy day.
  for (let r = 0; r < count + (side ? 0 : TRAFFIC); r++) {
    let x = (i + random()) * CELL,
      z = (j + random()) * CELL;
    const groomed = g.surface(x, z, 0);
    if (side) {
      if (groomed < 0.018 || groomed >= 0.65 || g.surface(x, z, 1) > 0.6) continue;
      const { gx, gz } = g.sample(x, z);
      if (gx * gx + gz * gz < (r < 10 ? 0.07 : 0.62)) continue;
    } else if (groomed < 0.65) continue;
    const extra = r >= count;
    const age = extra ? 0.25 + (0.68 * (r - count + random())) / TRAFFIC : (r + random()) / count;
    const ski = random() < (side ? 0.32 : extra ? 0.36 : 0.67),
      pair = ski ? 0.125 + 0.085 * random() : 0;
    // Most edges barely touch. A minority of riders sideslip, with the
    // amount of skid and pressure changing independently on every turn.
    const skidder = random() < (extra ? 0.14 : 0.25),
      traverse = random() < (extra ? 0.38 : 0.23),
      stop = random() < 0.12;
    const steps = 19 + Math.floor(random() * (RANGE / STEP - 18));
    const freq = (6.283 * STEP) / ((ski ? 24 : 28) + 51 * random());
    const swing = traverse ? 0.3 : 0.16 + 0.73 * random() ** 1.5;
    const bias = (random() - 0.5) * (traverse ? 2.32 : 0.74);
    // The brush uses the seed range to distinguish bank traverses
    // (negative), normal traffic [0,64), and shallow scuffs [64,128).
    const seed = side ? -1 - random() * 64 : (extra ? 64 : 0) + random() * 64,
      weight = extra ? 0.21 + 0.57 * random() ** 2 : 0.17 + 1.08 * random() ** 3.3,
      tool = ski ? 0.039 : 0.026 + 0.053 * random(),
      brakeSide = bias > 0 ? 1 : -1;
    let turn = -Infinity,
      slide,
      grip,
      pace;
    let phase = random() * 6.283,
      way,
      angle,
      pressure,
      width,
      outside;
    const path = new Float32Array(steps * STRIDE);
    let n = 0;
    let fall;
    let { gx, gz, y } = g.sample(x, z);
    for (let s = 0; s <= steps; s++) {
      if ((s & 1) === 0) way = heading(g, lanes, x, z, way, gx, gz);
      const cycle = Math.floor(phase / Math.PI);
      if (cycle !== turn) {
        turn = cycle;
        slide = skidder ? 0.1 + 0.76 * random() ** 1.7 : 0.036 * random() ** 5;
        grip = 0.35 + 0.98 * random();
        pace = 0.72 + 0.55 * random();
      }
      const brake = stop ? Math.max(0, 1 - (steps - s) * 0.28) : 0;
      const lean = Math.sin(phase);
      const edge = lean * (1 - brake) - brakeSide * brake;
      const skid = Math.min(0.93, slide * lean ** 2 + brake * 0.83);
      // A skid turns the board across the hill, not the centre of mass.
      // Keep both the segment and its end tangent pointing downhill. On
      // the flats carry the last fall line until the slope returns.
      if (gx * gx + gz * gz > 0.0016) fall = Math.atan2(-gz, -gx);
      const down = fall ?? way;
      // Across a steep face riders set their edges and finish the turn.
      // Their traverses fan out, even where the groomer took a straight line.
      const steep = Math.max(0, Math.min(1, (gx * gx + gz * gz - 0.038) * 14));
      const desired = side
        ? down + Math.sign(bias) * (0.9 + 0.45 * Math.cos(phase))
        : way + bias * (1 + 0.54 * steep) + (swing + 0.43 * steep) * Math.cos(phase) * (1 - brake) + 0.68 * brake * brakeSide;
      const relative = desired - down;
      let a = down + Math.max(-1.25, Math.min(1.25, Math.atan2(Math.sin(relative), Math.cos(relative))));
      if (s) {
        const change = Math.atan2(Math.sin(a - angle), Math.cos(a - angle));
        a = angle + Math.max(-0.34, Math.min(0.34, change));
      }
      const sideways = Math.abs(Math.sin(a - down));
      const rub = steep * sideways * sideways * 0.235 * Math.abs(lean);
      const w = side ? tool + 0.005 + 0.03 * lean ** 2 : rub + tool * (ski ? 1 : 1.5 - Math.abs(lean)) + skid;
      const load = weight * (0.26 + grip * Math.abs(lean)) + skid * 0.49 + brake ** 2;
      const p = (side ? 1.12 + 0.4 * lean : Math.min(1.6, load)) * Math.min(1, s / 2, stop ? 1 : (steps - s) / 2);
      if (s) {
        const mid = (a + angle) / 2,
          u = x + STEP * Math.cos(mid),
          v = z + STEP * Math.sin(mid);
        const nextGroomed = g.surface(u, v, 0);
        if (
          (side ? nextGroomed < 0.01 || nextGroomed > 0.84 || g.surface(u, v, 1) > 0.6 : nextGroomed < 0.29) ||
          (u - x) * gx + (v - z) * gz > 0.008
        )
          break;
        const next = g.sample(u, v);
        if (next.y > y) break;
        ({ gx, gz, y } = next);
        path[n++] = x;
        path[n++] = z;
        path[n++] = angle;
        path[n++] = width;
        path[n++] = u;
        path[n++] = v;
        path[n++] = a;
        path[n++] = w;
        path[n++] = pressure;
        path[n++] = p;
        path[n++] = outside;
        path[n++] = edge;
        path[n++] = pair;
        path[n++] = seed;
        path[n++] = age;
        // Negative final index tells the brush to cap a braking stroke.
        path[n++] = stop && s === steps ? -s : s;
        x = u;
        z = v;
      }
      angle = a;
      width = w;
      pressure = p;
      outside = edge;
      phase += freq * pace * (1 + steep * 0.43);
    }
    if (!n) continue;
    // No square end where someone left the groomed snow. Feather the
    // last four metres and preserve shared endpoint pressure.
    if (n < path.length) {
      path[n - STRIDE + 9] = 0;
      path[n - STRIDE + 8] *= 0.45;
      if (n >= 2 * STRIDE) path[n - 2 * STRIDE + 9] = path[n - STRIDE + 8];
    }
    strokes.push(path.subarray(0, n));
  }
  return strokes;
}

export class SnowPaths {
  cells = new Map();
  constructor(ground, lanes) {
    this.ground = ground;
    this.lanes = lanes;
  }
  source(i, j) {
    const key = j * 65536 + i;
    let cell = this.cells.get(key);
    if (!cell) {
      // Seed traverses separately so a shoulder never changes the
      // sequence of riders already established on the piste.
      const paths = riders(this.ground, this.lanes, i, j);
      paths.push(...riders(this.ground, this.lanes, i, j, true));
      cell = paths
        .sort((a, b) => a[14] - b[14])
        .map(data => {
          let left = Infinity,
            top = Infinity,
            right = -Infinity,
            bottom = -Infinity;
          for (let k = 0; k < data.length; k += STRIDE) {
            left = Math.min(left, data[k]);
            right = Math.max(right, data[k]);
            top = Math.min(top, data[k + 1]);
            bottom = Math.max(bottom, data[k + 1]);
          }
          return { left, top, right, bottom, data, age: data[14] };
        });
      this.cells.set(key, cell);
    }
    return cell;
  }
  // Prepare one new source per moving frame, ahead of the outer map.
  // Otherwise crossing a grid boundary can generate an entire row at once.
  advance() {
    const key = this.upcoming?.pop();
    if (key !== undefined) {
      const j = Math.round(key / 65536);
      this.source(key - j * 65536, j);
    }
  }
  // Keep only sources in reach of the outer window. The path bounds reject
  // most riders before we need to look at their individual turns.
  collect(x, z, w, h, tracked) {
    const list = [];
    const lastI = Math.floor((x + w + RANGE) / CELL),
      lastJ = Math.floor((z + h + RANGE) / CELL);
    for (let j = Math.floor((z - RANGE) / CELL); j <= lastJ; j++)
      for (let i = Math.floor((x - RANGE) / CELL); i <= lastI; i++) {
        const cell = this.source(i, j);
        for (const path of cell) {
          if (path.age >= tracked) break;
          if (path.right < x || path.left > x + w || path.bottom < z || path.top > z + h) continue;
          list.push(path);
        }
      }
    return list.sort((a, b) => a.age - b.age);
  }
  trim(x, z, radius) {
    const margin = radius + RANGE + 10 + CELL;
    this.upcoming = [];
    for (let j = Math.floor((z - margin) / CELL); j <= Math.floor((z + margin) / CELL); j++) {
      for (let i = Math.floor((x - margin) / CELL); i <= Math.floor((x + margin) / CELL); i++) {
        const key = j * 65536 + i;
        if (!this.cells.has(key)) this.upcoming.push(key);
      }
    }
    for (const key of this.cells.keys()) {
      const j = Math.round(key / 65536),
        i = key - j * 65536;
      if (Math.max(Math.abs(i * CELL - x), Math.abs(j * CELL - z)) > margin + CELL) this.cells.delete(key);
    }
  }
}
