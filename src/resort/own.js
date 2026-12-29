// What this mountain has of its own among its lifts and houses: the module of things built by hand (built.js in its folder: build(resort, basic), mark(canvas, w, h), lasting), and which ends
// of lifts it builds itself, so that the general code leaves them alone (`stations` in mountain.json: at x and z, within so many metres; rails: metres of rail past the wheel; lift, end and
// wheel: where the wheel really hangs, if the survey is wrong about it).
import { id, mountain } from '../mountain.js';
export const built = mountain.built ? await import(`../../mountains/${id}/built.js`) : {};
const { stations = [] } = mountain,
  at = p => stations.find(s => Math.hypot(p[0] - s.at[0], p[2] - s.at[1]) < s.within);
export const ownStation = p => !!at(p);
export const railsPast = p => at(p).rails;
export const wheels = stations.filter(s => s.wheel);
/** Middles of surveyed shells that stand there built by hand. */
export const replaced = mountain.replaced ?? [];
