import { Vector3 } from 'three/webgpu';
import { mountain } from '../mountain.js';
import { SADDLE } from './towers.js';

/** sag: part of the span length, or the measured dip of every span in metres. */
function path(at, sag) {
  const p = [at[0]],
    d = [0];
  for (let i = 1; i < at.length; i++) {
    const a = at[i - 1],
      b = at[i],
      L = a.distanceTo(b),
      n = Math.max(1, Math.ceil(L / 12)),
      dip = Array.isArray(sag) ? sag[i - 1] : sag * L;
    for (let j = 1; j <= n; j++) {
      const t = j / n,
        q = a.clone().lerp(b, t);
      q.y -= 4 * dip * t * (1 - t);
      d.push(d.at(-1) + q.distanceTo(p.at(-1)));
      p.push(q);
    }
  }
  return { p, d, len: d.at(-1) };
}

/** What is known of single lifts besides the survey (`lifts` in mountain.json). left: seen from the bottom the chairs climb on the left rope; all others are taken to climb on the right.
    pylons: round ones built after the laser flew, x, z and metres from the ground to the rope. towers: lattice ones measured one by one, near: where the survey has one, foot: the middle of
    its four feet, top: where the ropes would meet if the saddle did not round them off. */
const known = l => mountain.lifts[l.name] ?? {};
export function rig(l, ground) {
  if (['funicular', 'magic_carpet'].includes(l.kind))
    return {
      ride: path(
        l.pts.map(([x, y, z]) => new Vector3(x, y + 0.5, z)),
        0,
      ),
    };
  const heavy = l.mast > 7;
  const big = l.kind === 'gondola' && parseInt(l.seats) >= 20; // three ropes a side, lattice towers
  const gauge =
    l.half ?? (big ? 5.5 : l.kind === 'cable_car' ? 4 : ['gondola', 'mixed_lift'].includes(l.kind) ? 3 : heavy ? 2.5 : 1);
  return finish(
    l,
    ground,
    l.heads ? surveyed(l, ground, heavy, gauge) : guessed(l, ground, heavy, gauge, big),
    heavy,
    gauge,
    big,
  );
}

// Feet, heads and sag as the laser saw them. Nothing is raised or added: the real lift clears the real ground.
function surveyed(l, ground, heavy, gauge) {
  const points = l.pts.map(([x, , z], i) => {
    const y = ground.height(x, z),
      hall = l.into?.[i ? (i === l.pts.length - 1 ? 1 : 2) : 0],
      center = new Vector3(...(hall?.gate ?? l.heads[i]));
    return { p: i && i < l.pts.length - 1 ? [x, y, z] : l.pts[i], h: center.y - y, heavy, gauge, center };
  });
  return { points, sag: l.sag };
}

// Built after the flight: only a line on the map, sometimes just its two ends. Masts of the usual height, more or taller ones where the ground asks.
function guessed(l, ground, heavy, gauge, big) {
  const sag = big ? 0.022 : heavy ? 0.018 : 0.01,
    mast = big ? 34 : l.mast, // the one big tower that could be measured stands 51 m; the others are not known
    end = big ? 10 : 4.6,
    room = big ? 11 : l.into ? 4.4 : 1.95; // cabins hang deep
  const points = [];
  // Keep every survey node. Some ways only contain the two terminals.
  function span(a, b, ha, hb) {
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      length = Math.hypot(dx, dz);
    let divide = !heavy && length > 125;
    if (big) return void points.push({ p: a, h: ha, heavy, gauge }); // long free spans, no masts in between
    for (let u = 4; !divide && u < length - 3; u += 4) {
      const f = u / length;
      const clearance =
        a[1] + ha + (b[1] + hb - a[1] - ha) * f - 4 * sag * length * f * (1 - f) - ground.height(a[0] + dx * f, a[2] + dz * f);
      divide = clearance < (heavy ? 4 : 2.8);
    }
    if (divide && length > 18) {
      const x = a[0] + dx / 2,
        z = a[2] + dz / 2,
        m = [x, ground.height(x, z), z];
      span(a, m, ha, mast);
      span(m, b, mast, hb);
    } else points.push({ p: a, h: ha, heavy, gauge });
  }
  for (let i = 1; i < l.pts.length; i++) span(l.pts[i - 1], l.pts[i], i === 1 ? end : mast, i === l.pts.length - 1 ? end : mast);
  points.push({ p: l.pts.at(-1), h: end, heavy, gauge });
  // Ends that hang in a hall (src/resort/halls.js) have their height from there.
  l.into?.forEach((e, i) => e && Object.assign(points.at(-i), { h: e.rope - points.at(-i).p[1], fixed: true }));
  for (const m of points) {
    const own = known(l).pylons?.find(([x, z]) => Math.hypot(m.p[0] - x, m.p[2] - z) < 1);
    if (own) ((m.h = own[2]), (m.fixed = true));
    m.center = new Vector3(...m.p);
    m.center.y += m.h;
  }
  if (big)
    for (const t of known(l).towers ?? []) {
      const m = points.find(q => Math.hypot(q.p[0] - t.near[0], q.p[2] - t.near[1]) < 3);
      if (!m) continue;
      m.p = [t.foot[0], ground.height(...t.foot), t.foot[1]];
      m.center.set(...t.top);
      m.h = m.center.y - m.p[1];
      m.fixed = true;
    }
  l.into?.forEach((e, i) => e && points.at(-i).center.set(...e.gate));
  across(points);
  // On steep transverse slopes the uphill strand can clip terrain even
  // when the centreline clears. Raise hardware, never move survey nodes.
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    let extra = 0;
    for (const k of [-1, 1]) {
      const left = a.center.clone().addScaledVector(a.s, k * gauge);
      const right = b.center.clone().addScaledVector(b.s, k * gauge);
      const strand = path([left, right], sag).p;
      for (let j = 1; j < strand.length; j++) {
        const u = strand[j - 1],
          v = strand[j];
        for (let m = 0; m <= 12; m++) {
          const f = m / 12;
          const y = ground.height(u.x + (v.x - u.x) * f, u.z + (v.z - u.z) * f);
          extra = Math.max(
            extra,
            y +
              room *
                Math.min(
                  1,
                  6 * Math.min((j - 1 + f) / (strand.length - 1), 1 - (j - 1 + f) / (strand.length - 1)) + (big ? 0.18 : 1),
                ) -
              (u.y + (v.y - u.y) * f),
          );
        }
      }
    }
    if (extra > 0)
      for (const m of [a, b]) {
        if (m.fixed) continue;
        m.h += extra;
        m.center.y += extra;
      }
  }
  return { points, sag };
}

// Which way each crossarm points, and how steeply the rope runs over it.
function across(points) {
  points.forEach((m, i) => {
    const a = points[Math.max(0, i - 1)].center,
      b = points[Math.min(i + 1, points.length - 1)].center;
    m.s = new Vector3(a.z - b.z, 0, b.x - a.x).normalize();
    m.pitch = (b.y - a.y) / Math.max(Math.hypot(b.x - a.x, b.z - a.z), 1);
  });
}

function finish(l, ground, { points, sag }, heavy, gauge, big) {
  across(points);
  const ends = [points[0], points.at(-1)];
  // In a hall the rope runs level and straight from the wheel to where the cabin has left the floor.
  l.into?.forEach((e, i) => {
    if (!e) return;
    const m = points.at(-i);
    m.s.set(e.s[0], 0, e.s[1]);
    ends[i] = Object.assign({}, m, { center: new Vector3(m.p[0], e.rope, m.p[2]), h: e.rope - m.p[1], gauge: e.gauge });
  });
  for (const [i, m] of ends.entries()) {
    if (l.into?.[i]) {
      points.at(-i).gauge = m.gauge; // the ropes come nearer to each other where the house is narrow
      continue;
    }
    let high = m.center.y;
    for (let j = 0; j < 32; j++) {
      const a = (j * Math.PI) / 16;
      const y = ground.height(m.center.x + gauge * Math.sin(a), m.center.z + gauge * Math.cos(a));
      high = Math.max(high, y + 1.1);
    }
    // The departure and arrival wheels at a shared steep summit need
    // separate vertical clearances.
    if (!i && high > m.center.y) high += 1.6;
    m.h += high - m.center.y;
    m.center.y = high;
  }
  const inner = big ? points.slice(1, -1) : [];
  for (const m of inner) m.saddles = [];
  const strands = [1, -1].map(k => {
    const at = points.map(m => m.center.clone().addScaledVector(m.s, k * m.gauge));
    if (!big) return path(at, sag);
    // Over a lattice tower the ropes lie on a long curved saddle instead of breaking at a point.
    const p = [at[0]],
      dip = [];
    at.forEach((c, i) => {
      if (!i) return;
      if (i === at.length - 1) return void (p.push(c), dip.push(sag * p.at(-2).distanceTo(c)));
      const to = (q, hang) => {
        const d = q.clone().sub(c);
        d.y -= 4 * hang * d.length();
        return c.clone().addScaledVector(d.normalize(), SADDLE);
      };
      const a = to(at[i - 1], sag),
        b = to(at[i + 1], sag),
        arc = Array.from({ length: 9 }, (_, j) => {
          const t = j / 8;
          return a
            .clone()
            .multiplyScalar((1 - t) ** 2)
            .addScaledVector(c, 2 * t * (1 - t))
            .addScaledVector(b, t * t);
        });
      dip.push(sag * p.at(-1).distanceTo(a));
      arc.forEach((q, j) => (p.push(q), j && dip.push(0)));
      points[i].saddles.push(arc);
    });
    return path(p, dip);
  });
  const paths = strands.map((q, i) => {
    if (!l.into) return q;
    const k = i ? -1 : 1,
      p = [...q.p],
      d = [0];
    if (l.into[0]) p.unshift(ends[0].center.clone().addScaledVector(ends[0].s, k * ends[0].gauge));
    if (l.into[1]) p.push(ends[1].center.clone().addScaledVector(ends[1].s, k * ends[1].gauge));
    for (let j = 1; j < p.length; j++) d.push(d[j - 1] + p[j].distanceTo(p[j - 1]));
    return { p, d, len: d.at(-1) };
  });
  const turns = ends.map(({ center, s, gauge }, i) =>
    Array.from({ length: 17 }, (_, j) => {
      const a = (j * Math.PI) / 16;
      return center
        .clone()
        .addScaledVector(s, gauge * Math.cos(a))
        .addScaledVector(new Vector3(s.z, 0, -s.x), (i ? 1 : -1) * gauge * Math.sin(a));
    }),
  );
  // A detachable grip lets the rope run fast and the chairs creep through the station: twice as fast as a fixed one, and with a hall at both ends.
  const speed = l.minutes ? paths[0].len / l.minutes / 60 : 0,
    fast = heavy && l.kind !== 'cable_car' && (speed ? speed > 3.2 : l.kind !== 'chair_lift' || parseInt(l.seats) >= 6);
  for (const m of [...points, ...ends]) m.modern = fast;
  // up[0]: the strand that climbs, up[1]: the one that comes down.
  const up = known(l).left ? [1, 0] : [0, 1];
  return { paths, turns, ends, masts: points.slice(1, -1), ride: paths[up[0]], up, gauge, heavy, big };
}
