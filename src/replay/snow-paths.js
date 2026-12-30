import { read } from '../folded.js';
// A fixed starting grid makes the history independent of the camera, including
// when seeking backwards. Paths travel at most 72 m, across many grid squares.
const STEP = 2,
  COUNT = 114,
  TRAFFIC = 54;
export const CELL = 24,
  RANGE = 72;
export const STRIDE = 16;
const OLD = 200; // a seed below this belongs to the marks of days ago: they were there first

function generator(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

// Follow the groomed lane downhill. At a merge the lane coordinates
// jump, so look for an exit across the apron instead of following a
// little ripple in the fall line.
function heading(g, lanes, x, z, last, gx, gz) {
  const flat = gx * gx + gz * gz < 0.0016;
  let dx = -gx,
    dz = -gz;
  const w = g.across ?? g.w >> 2, // a cut-out of the map (snow-ahead.js) holds fewer of them
    i = Math.floor((x - g.west) / 8),
    j = Math.floor((z - g.north) / 8);
  const k = (j * w + i) * 2 - (g.skip ?? 0);
  const here = read(lanes, k),
    nx = read(lanes, k + 2) - read(lanes, k - 2),
    nz = read(lanes, k + 2 * w) - read(lanes, k - 2 * w);
  const len = Math.sqrt(nx * nx + nz * nz);
  if (len > 10 && len < 22 && Math.abs(here) < 60) {
    // Do not reverse on every shallow ripple of a station approach.
    const along = flat && last !== undefined ? nz * Math.cos(last) - nx * Math.sin(last) : nz * dx - nx * dz;
    const sign = along > 0 ? 1 : -1;
    const steer = (0.15 + Math.min(0.15, Math.abs(gx) + Math.abs(gz))) / len;
    dx += (nz * sign - nx * here * 0.002) * steer;
    dz += (-nx * sign - nz * here * 0.002) * steer;
  } else if (Math.abs(here) > 5 && Math.abs(here) < 26 && !flat) {
    const grade = Math.hypot(dx, dz);
    let best = 0,
      turnX = 0,
      turnZ = 0;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const along = dx * i + dz * j;
        if (along < grade * 0.32) continue;
        const distance = Math.abs(read(lanes, k + 2 * (i + j * w)));
        const fit = Math.abs(here) - distance + (along / grade) * 3;
        if (fit > best) {
          best = fit;
          turnX = i;
          turnZ = j;
        }
      }
    }
    dx += turnX * 0.34;
    dz += turnZ * 0.34;
  }
  // On narrow runs aim back in when a shoulder comes into view.
  dx += 0.28 * (g.surface(x + 5, z, 0) - g.surface(x - 5, z, 0));
  dz += 0.28 * (g.surface(x, z + 5, 0) - g.surface(x, z - 5, 0));
  if (last === undefined) return Math.atan2(dz, dx);
  const turn = Math.atan2(dz, dx) - last;
  return last + Math.max(-0.29, Math.min(0.29, Math.sin(turn) * 0.54));
}

// Mark cells under and alongside the cables once. In the intervening
// bowls, the surveyed distance to a run is the other way in.
function liftAccess(lifts) {
  const cells = new Map();
  for (const { pts, kind } of lifts) {
    if (kind === 'funicular') continue;
    for (let k = 1; k < pts.length; k++) {
      const [x, , z] = pts[k - 1],
        dx = pts[k][0] - x,
        dz = pts[k][2] - z;
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 12));
      const downhill = Math.atan2(dz, dx) + (pts[k][1] > pts[k - 1][1] ? Math.PI : 0);
      for (let t = 0; t <= n; t++) {
        const u = (x + (dx * t) / n) / CELL - 0.5,
          v = (z + (dz * t) / n) / CELL - 0.5;
        for (let j = Math.ceil(v - 4); j <= v + 4; j++)
          for (let i = Math.ceil(u - 4); i <= u + 4; i++) {
            const key = j * 65536 + i;
            const d2 = (i - u) ** 2 + (j - v) ** 2;
            if (d2 < (cells.get(key)?.d2 ?? 16)) cells.set(key, { d2, downhill });
          }
      }
    }
  }
  return cells;
}

// Fenced ground round a pylon (src/snow/islands.js): nobody skis there.
const fenced = (g, x, z) => g.surface(x, z, 3) > 0.4;
function openSnow(g, x, z) {
  return g.surface(x, z, 1) < 0.28 && g.surface(x, z, 2) < 0.12 && !fenced(g, x, z);
}

// Steer downhill traverses along the windbreak as they approach it.
// Start turning several metres ahead so the blade follows a smooth arc.
function alongside(fences, x, z, reach, a, gx, gz, lean) {
  let nearest = reach,
    steer = a;
  for (const { pts, type } of fences) {
    for (let k = 1; k < pts.length; k++) {
      const [u, v] = pts[k - 1],
        dx = pts[k][0] - u,
        dz = pts[k][1] - v;
      if (!dx && !dz) continue;
      const t = ((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz);
      if (t < 0 || t > 1) continue;
      const d = Math.hypot(x - u - t * dx, z - v - t * dz);
      if (d >= nearest) continue;
      nearest = d;
      if (a === undefined) return true;
      const sign = gx * dx + gz * dz < 0 ? 1 : -1;
      const target = Math.atan2(sign * dz, sign * dx);
      const angle = Math.atan2(Math.sin(target - a), Math.cos(target - a));
      // Riders approaching a safety net turn back towards the run.
      // A windbreak keeps most traverses parallel, sheltered from wind.
      const away = Math.sign((z - v) * Math.cos(target) - (x - u) * Math.sin(target));
      const bank = type === 'net' ? 0.32 : 0.08;
      steer = a + (angle + bank * (away + lean)) * Math.min(1, (reach - d) / (0.76 * reach));
    }
  }
  return a === undefined ? false : steer;
}

function riders(g, lanes, i, j, kind = 'piste', cable, fences = [], until = 1) {
  const lift = cable ? Math.min(1, (16 - cable.d2) / 10) : 0;
  const powder = kind === 'powder',
    side = kind === 'bank';
  const random = generator(Math.imul(i, 83492791) ^ Math.imul(j, 19349663) ^ (powder ? 0x841deb3 : side ? 0x961134b : 0x74de381));
  const strokes = [];
  // Most traverses leave the bank quickly. Those high on the
  // steeper face leave older marks above reach of the next blade.
  const count = powder ? 32 : side ? 14 : COUNT;
  const extraStarts = powder && lift && fences.length ? 120 : 0;
  // Draw the additional traffic after the original random sequence.
  // These are independent downhill curves only on a busy day.
  for (let r = 0; r < count + (powder ? extraStarts : side ? 0 : TRAFFIC); r++) {
    // In free riding nobody asks for the riders still to come today, so they are not worked out.
    if (!powder && until < 1) {
      if (r < count ? r / count >= until : 0.25 + (0.68 * (r - count)) / TRAFFIC >= until) {
        if (r >= count) break;
        r = count - 1;
        continue;
      }
    }
    let x = (i + random()) * CELL,
      z = (j + random()) * CELL;
    const groomed = g.surface(x, z, 0);
    let sheltered = false;
    if (powder) {
      if (!openSnow(g, x, z)) continue;
      // Under the cable, people follow the sheltered side of the
      // windbreak and cut across the softer snow at the net.
      sheltered = lift > 0 && fences.length && alongside(fences, x, z, 25);
      if (r >= count && !sheltered) continue;
      const { gx, gz } = g.sample(x, z);
      const pitch = gx * gx + gz * gz;
      if (pitch < (lift && groomed > 0.86 ? 0.0064 : 0.024) || pitch > 0.9) continue;
      const k = (Math.floor((z - g.north) / 8) * (g.across ?? g.w >> 2) + Math.floor((x - g.west) / 8)) * 2 - (g.skip ?? 0);
      const lane = Math.abs(read(lanes, k) ?? 999);
      const access = Math.max(lift, Math.min(0.57, (51 - lane) / 40));
      // A busy, steep pitch fills up downhill from the lip. On
      // gentle shelves only a few traverses reach the next run.
      const steep = Math.max(0, Math.min(1, (pitch - 0.07) / 0.095));
      const fringe = groomed < 0.64 ? 1 : lift && lane > 5 ? 0.94 : 0;
      const use = sheltered ? (groomed > 0.86 ? 0.8 : 0.082) : groomed > 0.86 ? 0.42 + 0.58 * steep : 0.075 + 0.925 * steep;
      if (random() >= access * fringe * use || (!sheltered && steep > 0.65 && r >= 25)) continue;
      // Work back uphill from the sampled pitch to the lip. Starting
      // on the lip keeps descents from appearing halfway down the face.
      for (let d = 0; d < 18; d += STEP) {
        const { gx, gz } = g.sample(x, z),
          grade = Math.hypot(gx, gz);
        if (grade < 0.25 || grade > 0.94) break;
        const u = x + (STEP * gx) / grade,
          v = z + (STEP * gz) / grade;
        if (!openSnow(g, u, v)) break;
        x = u;
        z = v;
        if (g.surface(x, z, 0) > 0.78) break;
      }
      const top = g.sample(x, z);
      const grade = Math.hypot(top.gx, top.gz);
      // A steep face is inviting only if there is a way onto it.
      // A lip reached from the run above gets most of the traffic.
      if (grade > 0.75 || (grade > 0.29 && g.surface(x, z, 0) < 0.16 && r > 3)) continue;
      if (!sheltered && grade < 0.3 && groomed < 0.65 && r > 13) continue;
    } else if (side) {
      if (groomed < 0.018 || groomed >= 0.65 || g.surface(x, z, 1) > 0.6 || fenced(g, x, z)) continue;
      const { gx, gz } = g.sample(x, z);
      if (gx * gx + gz * gz < (r < 10 ? 0.07 : 0.62)) continue;
    } else if (groomed < 0.65) continue;
    const extra = !powder && r >= count;
    const age = powder
      ? groomed > 0.86
        ? 0.6 + 0.4 * random()
        : 0.22 + 0.78 * random()
      : extra
        ? 0.25 + (0.68 * (r - count + random())) / TRAFFIC
        : (r + random()) / count;
    const ski = random() < (powder ? 0.16 : side ? 0.32 : extra ? 0.36 : 0.67),
      pair = ski ? 0.125 + 0.085 * random() : 0;
    // Most edges barely touch. A minority of riders sideslip, with the
    // amount of skid and pressure changing independently on every turn.
    const skidder = random() < (extra ? 0.14 : 0.25),
      traverse = random() < (extra ? 0.38 : 0.23),
      stop = random() < 0.12;
    const steps = 19 + Math.floor(random() * ((powder ? RANGE - 18 : RANGE) / STEP - 18));
    const freq = (6.283 * STEP) / ((ski ? 24 : 28) + 51 * random());
    const swing = traverse ? 0.3 : 0.16 + 0.73 * random() ** 1.5;
    const bias = (random() - 0.5) * (traverse ? 2.32 : 0.74);
    // The brush uses the seed range to distinguish bank traverses
    // (-65 to -1), powder below -80, normal traffic [0,64), and shallow scuffs [64,128).
    const seed = powder ? -80 - random() * 64 : side ? -1 - random() * 64 : (extra ? 64 : 0) + random() * 64,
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
      if ((!powder || (groomed > 0.86 && !sheltered)) && (s & 1) === 0) way = heading(g, lanes, x, z, way, gx, gz);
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
      if ((powder && !s) || gx * gx + gz * gz > 0.0016) fall = Math.atan2(-gz, -gx);
      const down = fall ?? way;
      // Across a steep face riders set their edges and finish the turn.
      // Their traverses fan out, even where the groomer took a straight line.
      const steep = Math.max(0, Math.min(1, (gx * gx + gz * gz - 0.038) * 14));
      // In open powder most riders aim towards the same lower
      // lift approach, with small corrections to the fall line.
      const lead = powder && cable ? lift * Math.sin(cable.downhill - down) : 0;
      const desired = powder
        ? (way ?? down + 0.68 * lead) + 0.36 * bias + (0.1 + 0.3 * swing) * Math.cos(phase)
        : side
          ? down + Math.sign(bias) * (0.9 + 0.45 * Math.cos(phase))
          : way +
            bias * ((traverse ? 0.84 : 0.4) + 0.54 * steep) +
            // In free riding they swing further than the films ask for: lines nearly straight look like cuts of a saw.
            (swing * (extra ? 0.18 : 0.36) * (until < 1 ? 1.8 : 1) + 0.32 * steep) * Math.cos(phase) * (1 - brake) +
            0.68 * brake * brakeSide;
      const relative = desired - down;
      let a = down + Math.max(-1.25, Math.min(1.25, Math.atan2(Math.sin(relative), Math.cos(relative))));
      if (powder && fences.length) a = alongside(fences, x, z, 7 + 16 * swing, a, gx, gz, lean);
      if (s) {
        const change = Math.atan2(Math.sin(a - angle), Math.cos(a - angle));
        a = angle + Math.max(-0.34, Math.min(0.34, change));
      }
      const sideways = Math.abs(Math.sin(a - down));
      const rub = steep * sideways * sideways * 0.235 * Math.abs(lean);
      let w = powder
        ? (ski ? 0.09 : 0.144 + 0.83 * tool) + 0.045 * lean ** 2
        : side
          ? tool + 0.005 + 0.03 * lean ** 2
          : rub + tool * (ski ? 1 : 1.5 - Math.abs(lean)) + skid;
      const load = weight * (0.26 + grip * Math.abs(lean)) + skid * 0.49 + brake ** 2;
      let p =
        (powder ? 0.65 + 0.32 * Math.abs(lean) : side ? 1.12 + 0.4 * lean : Math.min(1.6, load)) *
        Math.min(1, s / 2, stop ? 1 : (steps - s) / 2);
      if (s) {
        const mid = (a + angle) / 2,
          u = x + STEP * Math.cos(mid),
          v = z + STEP * Math.sin(mid);
        const nextGroomed = g.surface(u, v, 0);
        if (
          (powder
            ? !openSnow(g, u, v) || (s > 5 && nextGroomed > 0.86 && groomed < 0.64)
            : side
              ? nextGroomed < 0.01 || nextGroomed > 0.84 || g.surface(u, v, 1) > 0.6
              : nextGroomed < 0.29) ||
          fenced(g, u, v) ||
          (u - x) * gx + (v - z) * gz > 0.008
        )
          break;
        const next = g.sample(u, v);
        if (powder) {
          if (next.gx * next.gx + next.gz * next.gz > 0.88) break;
          // The same rider barely breaks through on packed snow.
          // Reduce both width and pressure over the grooming apron.
          const packed = Math.max(0, (nextGroomed - 0.56) / 0.44) * (sheltered ? 0.23 : 1);
          p *= 1 - 0.85 * packed;
          // The steep face below a fence sheds the loose top layer.
          if (sheltered) p *= Math.min(1, Math.max(0.1, 1.42 - 1.9 * (next.gx * next.gx + next.gz * next.gz)));
          w *= 1 - 0.76 * packed;
        }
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
      phase += freq * pace * (powder ? 1.02 + 0.67 * grip : side ? 1 + steep * 0.43 : 0.82 + steep * 0.37);
    }
    if (!n) continue;
    // No square end where someone left the groomed snow. Feather the
    // last four metres and preserve shared endpoint pressure.
    if (n < path.length) {
      path[n - STRIDE + 9] = 0;
      path[n - STRIDE + 8] *= 0.45;
      if (n >= 2 * STRIDE) path[n - 2 * STRIDE + 9] = path[n - STRIDE + 8];
    }
    strokes.push(path.slice(0, n)); // only what is used: a part of the long list would keep all of it in memory
  }
  return strokes;
}

export class SnowPaths {
  cells = new Map();
  home = null; // { x, z }: he may be back there at any moment (Tab), so what is worked out round it stays
  constructor(ground, lanes, lifts = []) {
    this.access = liftAccess(lifts);
    this.ground = ground;
    this.lanes = lanes;
  }
  setFences(things) {
    if (this.things === things) return false;
    this.things = things;
    this.fences = things?.filter(t => t.type === 'boards' || t.type === 'slats' || t.type === 'net');
    this.cells.clear();
    this.upcoming = [];
    return true;
  }
  // Free riding: only the riders of this hour, fewer of them on quiet runs. Films keep the whole day (until = 1, no traffic).
  crowd(traffic, until) {
    if (this.traffic === traffic && (!traffic || this.until === until)) return false;
    this.traffic = traffic;
    this.until = until;
    this.cells.clear();
    this.upcoming = [];
    return true;
  }
  // The marks of everybody who sets off in this square, the oldest first.
  strokes(i, j, until) {
    // Seed traverses separately so a shoulder never changes the
    // sequence of riders already established on the piste.
    const paths = riders(this.ground, this.lanes, i, j, 'piste', undefined, undefined, until);
    paths.push(...riders(this.ground, this.lanes, i, j, 'bank', undefined, undefined, until));
    const fences = this.fences?.filter(f =>
      f.pts.some(([x, z]) => Math.max(Math.abs((i + 0.5) * CELL - x), Math.abs((j + 0.5) * CELL - z)) < RANGE + 2 * CELL),
    );
    paths.push(...riders(this.ground, this.lanes, i, j, 'powder', this.access.get(j * 65536 + i), fences));
    return paths.filter(data => until === 1 || data[14] < until).sort((a, b) => a[14] - b[14]);
  }
  // Is this place already worked out?
  knows(x, z) {
    return this.cells.has(Math.floor(z / CELL) * 65536 + Math.floor(x / CELL));
  }
  source(i, j) {
    const key = j * 65536 + i;
    let cell = this.cells.get(key);
    if (!cell) {
      const use = this.traffic?.at(i, j) ?? 1,
        until = this.traffic ? this.until * use : 1;
      const paths = this.ground.ahead?.take(key, i, j, until, this.things) ?? this.strokes(i, j, until);
      if (this.traffic && this.traces) paths.unshift(...this.traces.at(i, j)); // free riding: older than anybody of today (src/snow/traces.js)
      cell = paths.map(data => {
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
        return { left, top, right, bottom, data, age: data[13] < -OLD ? 0 : data[14] };
      });
      this.cells.set(key, cell);
    }
    return cell;
  }
  // Prepare new sources per moving frame, ahead of the outer map.
  // Otherwise crossing a grid boundary can generate an entire row at once.
  // Those the worker has ready cost next to nothing; one that nobody works on is made here.
  advance() {
    const { ahead } = this.ground;
    if (ahead?.busy > 0) return; // still at work on the place he came to: these wait their turn
    if (this.unasked) this.#ask();
    for (let n = 0; n < 4 && this.upcoming?.length; n++) {
      const key = this.upcoming.pop();
      if (ahead?.coming(key)) {
        this.upcoming.unshift(key);
        continue;
      }
      const j = Math.round(key / 65536),
        ready = ahead?.squares.has(key);
      this.source(key - j * 65536, j);
      if (!ready) break;
    }
  }
  #ask() {
    const { ahead } = this.ground;
    this.unasked = ahead?.busy > 0;
    if (!this.unasked) ahead?.roll?.(this.upcoming, this.traffic, this.until, this.things);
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
    this.#ask();
    const { home } = this;
    for (const key of this.cells.keys()) {
      const j = Math.round(key / 65536),
        i = key - j * 65536;
      if (Math.max(Math.abs(i * CELL - x), Math.abs(j * CELL - z)) > margin + CELL && !(home && Math.max(Math.abs(i * CELL - home.x), Math.abs(j * CELL - home.z)) <= margin + CELL)) this.cells.delete(key);
    }
  }
}
