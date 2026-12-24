// A fixed starting grid makes the history independent of the camera, including
// when seeking backwards. Paths travel at most 72 m, across many grid squares.
const CELL = 24,
  STEP = 2,
  COUNT = 130,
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
function heading(g, lanes, x, z, last) {
  const { gx, gz } = g.sample(x, z);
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
    const sign = nz * dx - nx * dz > 0 ? 1 : -1;
    const steer = (0.15 + Math.min(0.15, Math.abs(gx) + Math.abs(gz))) / len;
    dx += (nz * sign - nx * lanes[k] * 0.008) * steer;
    dz += (-nx * sign - nz * lanes[k] * 0.008) * steer;
  }
  // On narrow runs aim back in when a shoulder comes into view.
  dx += 0.28 * (g.surface(x + 5, z, 0) - g.surface(x - 5, z, 0));
  dz += 0.28 * (g.surface(x, z + 5, 0) - g.surface(x, z - 5, 0));
  if (last === undefined) return Math.atan2(dz, dx);
  const turn = Math.atan2(dz, dx) - last;
  return last + Math.max(-0.32, Math.min(0.32, Math.sin(turn) * 0.45));
}

function riders(g, lanes, i, j) {
  const random = generator(Math.imul(i, 83492791) ^ Math.imul(j, 19349663) ^ 0x74de381);
  const strokes = [];
  for (let r = 0; r < COUNT; r++) {
    let x = (i + random()) * CELL,
      z = (j + random()) * CELL;
    if (g.surface(x, z, 0) < 0.65) continue;
    const age = (r + random()) / COUNT;
    const ski = random() < 0.64,
      pair = ski ? 0.125 + 0.085 * random() : 0;
    const carve = random(),
      traverse = random() < 0.13,
      stop = random() < 0.14;
    const steps = 19 + Math.floor(random() * (RANGE / STEP - 18));
    const freq = (6.283 * STEP) / ((ski ? 16 : 24) + 31 * random());
    const swing = traverse ? 0.22 : 0.25 + 0.86 * random();
    const bias = (random() - 0.5) * (traverse ? 2.55 : 0.65);
    const seed = random() * 64,
      weight = 0.28 + 0.92 * random() ** 2;
    let phase = random() * 6.283,
      way,
      angle,
      pressure,
      width,
      outside;
    const path = new Float32Array(steps * STRIDE);
    let n = 0;
    for (let s = 0; s <= steps; s++) {
      if ((s & 1) === 0) way = heading(g, lanes, x, z, way);
      const brake = stop ? Math.max(0, 1 - (steps - s) * 0.31) : 0;
      const edge = Math.sin(phase),
        skid = carve ** 5 * edge ** 2 + brake;
      const a = way + bias + swing * Math.cos(phase) + brake * (bias > 0 ? 1 : -1);
      const w = (ski ? 0.039 : 0.028 + 0.085 * (1 - Math.abs(edge))) + (ski ? 0.086 : 0.18) * skid;
      const p = weight * (0.32 + 0.68 * Math.abs(edge) + brake) * Math.min(1, s / 2, stop ? 1 : (steps - s) / 2);
      if (s) {
        const mid = (a + angle) / 2,
          u = x + STEP * Math.cos(mid),
          v = z + STEP * Math.sin(mid);
        if (g.surface(u, v, 0) < 0.29) break;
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
        path[n++] = s;
        x = u;
        z = v;
      }
      angle = a;
      width = w;
      pressure = p;
      outside = edge;
      phase += freq * (1 + 0.18 * Math.sin(phase * 0.42 + seed));
    }
    if (n) strokes.push(path.subarray(0, n));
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
      cell = riders(this.ground, this.lanes, i, j).map(data => {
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
