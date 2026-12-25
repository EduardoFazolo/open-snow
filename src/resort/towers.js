// Lattice towers of the big three-rope gondola: four spread legs, a narrow neck and a long curved saddle for the ropes.
import { Vector3 } from 'three/webgpu';
import { block } from './details.js';

/** Towers measured one by one. foot: middle of the four feet; top: where the ropes would meet if the saddle did not round them off.
    Jandri I: built after the laser flew. Feet from IGN's aerial photo (they fall on the feet in the film at 755 s); head from the film at 100, 625 and 640 s:
    51 m over the ground, leaning about 10 m down the line. */
export const measured = {
  'Jandri I': [{ near: [-4218.8, 119.1], foot: [-4215.5, 117.75], top: [-4225, 2343.3, 114.6] }],
};
/** Round pylons built after the laser flew: x, z on the map, metres from the ground to the rope. Belle Étoile from film r9, 1009 and 1010 s for the one on the
    slope, seven moments from 1022 to 1033 s for the one below the station of Crêtes; both stand where the map says, to a few pixels. */
export const tall = {
  'Belle Étoile': [
    [-4656.7, -510.4, 21.8],
    [-4540.4, -462, 24],
  ],
};
export const SADDLE = 14; // metres of saddle to either side
const steel = [0.23, 0.242, 0.245],
  dark = [0.12, 0.13, 0.135];

export function lattice(m, rod, ground) {
  const out = [],
    { gauge, center, saddles } = m,
    across = m.s,
    along = new Vector3(across.z, 0, -across.x),
    foot = new Vector3(m.p[0], 0, m.p[2]);
  const bar = (a, b, r, c = steel) => out.push(rod(a.toArray(), b.toArray(), r, c));
  const mid = saddles[0][4].clone().add(saddles[1][4]).multiplyScalar(0.5),
    neck = mid.clone().addScaledVector(along, 1.5);
  neck.y -= 8.5;
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  // The legs run straight from the ground to the neck; every foot stands on its own bit of slope.
  const low = corners.map(([a, b]) => {
      const p = foot
        .clone()
        .addScaledVector(along, a * 7.4)
        .addScaledVector(across, b * 6.9);
      p.y = ground.height(p.x, p.z) - 1;
      return p;
    }),
    high = corners.map(([a, b]) =>
      neck
        .clone()
        .addScaledVector(along, a * 1.9)
        .addScaledVector(across, b * 2.2),
    );
  const tall = neck.y - Math.max(...low.map(p => p.y)),
    n = Math.max(4, Math.round(tall / 6));
  // Panels get lower towards the neck, where the legs come together.
  const levels = Array.from({ length: n + 1 }, (_, i) => 1 - (1 - i / n) ** 1.25),
    at = (k, i) => {
      const top = Math.max(...low.map(p => p.y)) + 1.5,
        y = i ? top + (neck.y - top) * levels[i] : low[k].y;
      return low[k].clone().lerp(high[k], (y - low[k].y) / (high[k].y - low[k].y));
    };
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    bar(low[k], high[k], 0.3);
    for (let i = 0; i < n; i++) {
      bar(at(k, i), at(j, i + 1), 0.13);
      bar(at(j, i), at(k, i + 1), 0.13);
      bar(at(k, i + 1), at(j, i + 1), 0.13);
    }
  }
  // From the neck the head opens like a Y to the saddles.
  saddles.forEach((p, side) => {
    const edge = side ? [0, 1] : [3, 2]; // saddles[0] lies on the side of +across
    for (let i = 1; i < p.length; i++) {
      for (const o of [-0.45, 0.45]) {
        const a = p[i - 1].clone().addScaledVector(across, o),
          b = p[i].clone().addScaledVector(across, o);
        a.y -= 0.32;
        b.y -= 0.32;
        bar(a, b, 0.16);
        a.y -= 0.75;
        b.y -= 0.75;
        bar(a, b, 0.11, dark);
      }
      const q = p[i].clone();
      q.y -= 1.07;
      bar(p[i - 1].clone().add(new Vector3(0, -0.32, 0)), q, 0.07, dark);
    }
    const under = i => p[i].clone().add(new Vector3(0, -1.1, 0));
    bar(high[edge[0]], under(1), 0.17);
    bar(high[edge[0]], under(3), 0.17);
    bar(high[edge[1]], under(5), 0.17);
    bar(high[edge[1]], under(7), 0.17);
    // walkway with a rail on the outside
    for (let i = 1; i < p.length; i++)
      for (const [h, r] of [
        [-0.9, 0.09],
        [0.2, 0.03],
      ]) {
        const o = side ? -1.25 : 1.25,
          a = p[i - 1].clone().addScaledVector(across, o),
          b = p[i].clone().addScaledVector(across, o);
        a.y += h;
        b.y += h;
        bar(a, b, r, dark);
      }
  });
  for (const i of [0, 2, 4, 6, 8]) {
    const [a, b] = saddles.map(p => p[i].clone().add(new Vector3(0, -0.9, 0)));
    bar(a, b, 0.17);
    if (i < 8) bar(a, saddles[1][i + 2].clone().add(new Vector3(0, -0.9, 0)), 0.08);
    // lifting frames above the ropes
    if (i === 2 || i === 4 || i === 6) {
      const [c, d] = saddles.map(p => p[i].clone().add(new Vector3(0, 2.7, 0)));
      bar(c, d, 0.15);
      for (const [q, e] of [
        [a, c],
        [b, d],
      ]) {
        bar(q, e, 0.13);
        bar(q.clone().addScaledVector(along, 1.8), e, 0.09);
      }
    }
  }
  return out;
}
/** Concrete feet, one block each. */
export const plinth = () => block(1.6, 2.2, 1.6, 0, -0.75, 0, [0.3, 0.29, 0.27]);
