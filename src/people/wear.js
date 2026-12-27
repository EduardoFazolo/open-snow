// What somebody without a helmet has on head and neck: found from their own number, so it stays theirs. The fine body (tools/rider/people_head.mjs) carries all of it at once, and
// each corner knows its piece; what somebody does not wear shrinks to a point inside the head.
import { mixed } from './build.js';
/** Pieces. From 16 on: not on the body of those further off, so it grows while he comes near. AWAY: the hood hanging down behind, gone while it is up. OLD: helmet, goggles and mask of the rider. */
export const PIECE = { head: 1, low: 2, top: 3, wool: 4, hood: 7, long: 24, bobble: 25, goggles: 26, inside: 27, scarf: 28, away: 45, old: 64 };
const bit = k => 2 ** ((k % 16) - 1), QUILT = 2 ** 14, P = PIECE;
export const PLAIN = bit(P.away);
export const quilted = QUILT;
/** A number whose bits say what is worn; hat: 0 wool, 1 own hair, 2 the hood of the coat. */
export function wear(look, small) {
  const h = mixed((look % 1e6) + 5077), r = h % 100, more = (h >>> 8) % 100, neck = (h >>> 16) % 100, hat = r < (small ? 86 : 66) ? 0 : r < 82 ? 1 : 2, long = more < 42;
  let code = bit(P.head) + (neck % 3 === 0 ? QUILT : 0);
  if (hat === 2) return { hat, code: code + bit(P.hood) + bit(P.inside) + bit(P.low) + bit(P.top) };
  code += PLAIN + bit(P.low) + (hat ? bit(P.top) : bit(P.wool)) + (long ? bit(P.long) : 0) + (neck > 64 ? bit(P.scarf) : 0);
  if (!hat) code += r < (small ? 50 : 20) ? bit(P.bobble) : r < 30 ? bit(P.goggles) : 0;
  return { hat, code };
}
