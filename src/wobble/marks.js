// What stays of a track, by the kind of ground (src/surface/kinds.js): the same rule for whatever he stands on.
import { KINDS, NAMES } from '../surface/kinds.js';
const CUT = NAMES.map(n => +(KINDS[n].mark === 'cut')), BARE = [0.15, 0.6]; // from how much of a run on the ice there is drawn bare (where1 in src/terrain-view.js: change both together)
/** How much of the ice at a place one sees as ice, 0..1: all of it on runs and streets. Beside them the same number stands for snow the wind has scoured hard or a thin crust; that is drawn as snow, so an edge cuts it, and a track does not get shallow there without a reason one can see. */
const bare = (ground, x, z) => { if (ground.ways?.(x, z)) return 1; const k = Math.min(Math.max((ground.surface(x, z, 0) - BARE[0]) / (BARE[1] - BARE[0]), 0), 1); return k * k * (3 - 2 * k); };
/** cut: how much of the ground there (`under`, src/surface/surface.js) takes a groove as deep as he goes; scratch: how much of it a bright line and no more, as ice does. Stone, grass and tar keep nothing: no snow lies on them. */
export function marks(under, ground, x, z) {
  const w = under.shares, skin = under.ice < 0.02 ? 0 : under.ice * (1 - bare(ground, x, z)), scratch = under.ice - skin;
  let cut = skin, all = 0;
  for (let i = 0; i < CUT.length; i++) (cut += w[i] * CUT[i]), (all += w[i]);
  return { cut: cut > 0.999 || !all ? 1 : cut, scratch: scratch < 0.02 ? 0 : scratch };
}
