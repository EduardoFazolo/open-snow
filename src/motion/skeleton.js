// The one body everybody shares: the motion layer carries it, the ragdoll throws it, the cloth hangs on it.
// Rider frame: +X where the toes point, +Y up, -Z the nose of the board. Left (0) is the front foot, right (1) the rear one.
// Every segment is a point and a turn. At rest all turns are zero, so a point on a segment is always p + q * local.
import { Vector3, Quaternion } from 'three';

export const BOARD = 0,
  FOOT = 1, // + side
  SHIN = 3, // + 2 * side
  THIGH = 4, // + 2 * side
  FORE = 7, // + 2 * side
  ARM = 8, // + 2 * side
  HAND = 11, // + side
  PELVIS = 13,
  CHEST = 14,
  HEAD = 15,
  BELLY = 28;
/** The segments with weight, in the order of a chain from the hips out. The other bones are cloth and fingers. */
export const SEGMENTS = [13, 28, 14, 15, 8, 10, 7, 9, 11, 12, 4, 6, 3, 5, 1, 2, 0];
export const BONES = 29;

const v = (x, y, z) => Object.freeze(new Vector3(x, y, z));
// Origins of the segments: pelvis, belly and chest all at the middle of the hips when upright; shin at the ankle, thigh 0.42 below the
// knee, forearm at the wrist, upper arm 0.27 below the elbow, hand at the wrist, foot on the sole, head at the middle of the helmet.
export const SIZE = { thigh: 0.44, shin: 0.42, arm: 0.3, fore: 0.27, leg: 0.86 };
export const AT = {
  lumbar: v(-0.012, 0.085, 0), // pelvis - belly
  thoracic: v(-0.012, 0.25, 0), // belly - chest
  neck: v(0.0, 0.5, 0), // chest - head, in chest space
  skull: v(-0.026, -0.127, -0.029), // the same point in head space
  hip: [v(0, 0, -0.113), v(0, 0, 0.113)],
  shoulder: [v(0, 0.448, -0.212), v(0, 0.448, 0.212)],
  ankle: v(-0.052, 0.137, 0), // in foot space, strapped into the binding
  binding: [v(0, 0, -0.288), v(0, 0, 0.288)], // on the board
};
export const STANCE = [0.31, -0.17]; // how far each foot is turned out on the board
/** kg, 80 with clothes, boots and board. */
export const MASS = {
  0: 4.6, 1: 2.6, 2: 2.6, 3: 3.3, 5: 3.3, 4: 8, 6: 8, 13: 10, 28: 8, 14: 14.5, 15: 5.7, 8: 2.2, 10: 2.2, 7: 1.4, 9: 1.4, 11: 0.6, 12: 0.6,
};
/** Name of a segment in a contact event. */
export const PART = {
  0: 'board', 1: 'foot', 2: 'foot', 3: 'knee', 5: 'knee', 4: 'hip', 6: 'hip', 13: 'hip', 28: 'back', 14: 'back', 15: 'head',
  8: 'shoulder', 10: 'shoulder', 7: 'arm', 9: 'arm', 11: 'hand', 12: 'hand',
};
/** What a body can do, radians. Bend is forward (chest to knees), side to either side, twist about its own length. */
export const LIMIT = {
  spine: { bend: 1.05, back: 0.42, side: 0.52, twist: 0.72 }, // pelvis to chest, belly takes half
  neck: { bend: 0.85, back: 0.8, side: 0.62, twist: 1.35 },
  knee: [0.05, 2.45],
  elbow: [0.06, 2.5],
  hip: { bend: 2.2, back: 0.35, side: 1.0, twist: 0.8 },
};

/** A bare body: 29 segments in some space. */
export const makeBody = () => Array.from({ length: BONES }, () => ({ p: new Vector3(), q: new Quaternion() }));
export function copyBody(from, to) {
  for (let i = 0; i < BONES; i++) {
    to[i].p.copy(from[i].p);
    to[i].q.copy(from[i].q);
  }
  return to;
}
