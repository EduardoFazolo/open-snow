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
  // Two lines with big drops one after another, every flight with another grab.
  air: {
    at: [2506, -792, -56.7, 17.1],
    s: 11,
    hour: 12,
    keys: [
      [0, 11, { tuck: 1 }],
      [2.31, 2.56, { jump: 1 }],
      [2.85, 3.7, { jump: 1, grab: 'mute' }],
      [4.55, 5.6, { jump: 1, grab: 'melon' }],
      [5.9, 6.15, { jump: 1 }],
      [6.3, 7, { steer: 1 }],
      [6.7, 7.9, { jump: 1, grab: 'indy' }],
      [8.6, 8.85, { jump: 1 }],
      [9.1, 9.9, { jump: 1, grab: 'nose' }],
    ],
  },
  big: {
    at: [1686, -2262, 34.4, 15],
    s: 8,
    hour: 11,
    keys: [
      [0, 8, { tuck: 1 }],
      [1.19, 1.44, { jump: 1 }],
      [1.75, 3, { jump: 1, grab: 'melon' }],
      [4.55, 4.8, { jump: 1 }],
      [4.85, 5.6, { steer: 1 }],
      [5.2, 7.2, { jump: 1, grab: 'indy' }],
    ],
  },
  /** The same lines, turning all the way through the two longest flights: corks, to the right with the hand on the board and to the left. */
  cork: {
    at: [2352, 733, -141, 16.6],
    s: 10,
    hour: 15,
    keys: [
      [0, 10, { tuck: 1 }],
      [0.6, 1.6, { jump: 1, grab: 'melon' }],
      [2.48, 2.73, { jump: 1 }],
      [2.8, 3.75, { steer: -1 }],
      [3.1, 3.9, { jump: 1, grab: 'mute' }],
      [5.1, 5.35, { jump: 1 }],
      [5.42, 6.7, { steer: 1 }],
      [5.9, 6.8, { jump: 1, grab: 'indy' }],
      [7.9, 8.7, { jump: 1, grab: 'nose' }],
    ],
  },
  /** Four grabs in the sun on the glacier (at 13.6 h), a turn in the third. */
  sun: {
    at: [2352, 733, -141, 16.6],
    s: 10,
    hour: 13.6,
    keys: [
      [0, 10, { tuck: 1 }],
      [0.6, 1.6, { jump: 1, grab: 'melon' }],
      [2.48, 2.73, { jump: 1 }],
      [3.1, 3.9, { jump: 1, grab: 'tail' }],
      [5.1, 5.35, { jump: 1 }],
      [5.5, 6.3, { steer: 1 }],
      [5.9, 6.8, { jump: 1, grab: 'indy' }],
      [7.9, 8.7, { jump: 1, grab: 'nose' }],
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
  fall: {
    at: [2440, 40, null, 17],
    s: 12,
    hour: 14.6,
    keys: [
      [0, 12, { tuck: 1 }],
      [1.2, 1.42, { jump: 1 }],
      [1.5, 3, { pitch: 1 }],
    ],
  },
  fallfirst: {
    first: true,
    at: [2440, 40, null, 17],
    s: 12,
    hour: 14.6,
    keys: [
      [0, 12, { tuck: 1 }],
      [1.2, 1.42, { jump: 1 }],
      [1.5, 3, { pitch: 1 }],
    ],
  },
  // the four ways to throw snow on a hard run
  spray: {
    at: [-4231, 331, 350, 13],
    s: 11,
    hour: 13.9,
    keys: [
      [0, 7.6, { tuck: 1 }],
      [0.4, 7.6, { steer: swing(3.4) }],
      [7.6, 10.2, { brake: 1, steer: 0.5 }],
    ],
  },
  sprayfirst: {
    at: [-4231, 331, 350, 13],
    s: 7,
    hour: 13.9,
    first: true,
    keys: [
      [0, 4, { tuck: 1 }],
      [0.4, 4, { steer: swing(3.4) }],
      [4, 7, { brake: 1, steer: 0.5 }],
    ],
  },
  // straight through a marker pole
  pole: { at: [-4233.4, 322.55, 279, 11], s: 4, hour: 13.9, keys: [[0, 4, {}]] },
  hut: { at: [-3966, 831, 298, 0], s: 7, hour: 12, keys: [[1, 7, { tuck: 1 }]] },
  first: {
    at: [2440, 40, null, 12],
    s: 12,
    hour: 12,
    first: true,
    keys: [
      [0, 12, { tuck: 1 }],
      [0, 12, { steer: swing(3.4, 0.8) }],
      [4, 4.2, { jump: 1 }],
    ],
  },
  forest: {
    at: [-7400, 2000, null, 6],
    s: 14,
    hour: 13,
    keys: [
      [0, 14, { tuck: 0.5 }],
      [0, 14, { steer: swing(2.8, 0.75) }],
    ],
  },
  // Ordinary riding: along a real run in easy linked turns, two and a half minutes each. turns: seconds per pair, push: how much of the time W is held.
  calm1: { follow: 'Petites Crêtes', skip: 0, s: 150, hour: 10.4, fps: 6, turns: 6.5, push: 0 },
  calm2: { follow: 'Muzelle', skip: 100, s: 150, hour: 15.6, fps: 6, turns: 5, push: 0.35 },
  calm3: { follow: 'Vallée Blanche', skip: 0, s: 150, hour: 12.5, fps: 6, turns: 6, push: 0.2 },
  calm4: { follow: 'Vallée Blanche', skip: 1100, s: 150, hour: 16.4, fps: 6, turns: 7, push: 0 },
  // starts with a lift station right behind his back
  wall: { follow: 'Vallée Blanche', skip: 0, s: 9, hour: 12.5, fps: 30, turns: 6, push: 0.2 },
  ease: { follow: 'Muzelle', skip: 100, s: 80, hour: 15.6, fps: 1, turns: 5, push: 0.35 },
  // forty calm seconds in full motion, to look at the rider
  easy: { follow: 'Petites Crêtes', skip: 150, s: 40, hour: 10.4, fps: 15, turns: 6.5, push: 0 },
};
