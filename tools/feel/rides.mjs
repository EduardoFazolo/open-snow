// Written-down rides, for comparing one version of the game with another.
// start: x, z, compass degrees, speed. keys: [from, to, {input}]. steer may be a function of time.
const swing =
  (p, k = 1) =>
  t =>
    k * Math.sin((t * 2 * Math.PI) / p);
export const RIDES = {
  turns: {
    at: [-4231, 331, 350, 10],
    s: 18,
    hour: 11.2,
    keys: [
      [0, 18, { tuck: 1 }],
      [1, 18, { steer: swing(3.4) }],
    ],
  },
  powder: {
    at: [2440, 40, null, 9],
    s: 16,
    hour: 10.6,
    keys: [
      [0, 16, { tuck: 1 }],
      [0.6, 16, { steer: swing(3.2, 0.95) }],
    ],
  },
  jumps: {
    at: [2440, 40, null, 13],
    s: 18,
    hour: 14.6,
    keys: [
      [0, 18, { tuck: 0.6 }],
      [1.2, 1.42, { jump: 1 }],
      [5, 5.22, { jump: 1 }],
      [5.25, 5.9, { steer: 1 }],
      [5.5, 6.2, { jump: 1, grab: 'indy' }],
      [9.5, 9.72, { jump: 1 }],
      [10.05, 10.8, { jump: 1, grab: 'tail' }],
      [13, 13.25, { jump: 1 }],
      [13.3, 14, { steer: -1 }],
    ],
  },
  brake: {
    at: [2440, 40, null, 26],
    s: 9,
    hour: 13,
    keys: [
      [0, 2, { tuck: 1 }],
      [2, 9, { brake: 1 }],
    ],
  },
  hard: {
    at: [2440, 40, null, 16],
    s: 22,
    hour: 12,
    keys: [
      [0, 22, { tuck: 1 }],
      [0, 22, { steer: swing(4.2, 0.45) }],
    ],
  },
  hut: { at: [-3966, 831, 298, 0], s: 7, hour: 12, keys: [[1, 7, { tuck: 1 }]] },
};
