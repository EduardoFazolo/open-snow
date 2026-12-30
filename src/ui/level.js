// The colours of the runs, as on the signs of this resort.
import { mountain } from '../mountain.js';
import { signs } from '../signs.js';
const INK = { green: '#3f9b57', blue: '#2f74c8', red: '#c8372f', black: '#1d1d1f' };
export const LEVEL = { ...Object.fromEntries(Object.entries(signs(mountain.country)).map(([level, colour]) => [level, INK[colour]])), freeride: '#c98a1b' };
