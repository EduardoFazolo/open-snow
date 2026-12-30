// Which summit's name goes first where there is not room for all (the website's map and the game's own).
const { hypot, min } = Math;
/** For each: metres to the next higher one that has a name. A summit everybody knows stands alone, a shoulder or a pass stands beside its summit, however high it is. */
export function alone(peaks) {
  const high = p => +p.ele || p.y || 0;
  return peaks.map((p, i) => peaks.reduce((far, q, k) => (high(q) > high(p) || (high(q) === high(p) && k < i) ? min(far, hypot(q.x - p.x, q.z - p.z)) : far), 9e4));
}
