// What lies under a place, for whoever goes over it: one question, one answer, the same for every sport, boot, fall, sound and piece of thrown snow. docs/SURFACES.md
// The snow itself is judged in src/snow/state.js, streets in ways.js, what rock, scree and grass really show in the picture says `ground.dry`. Here that becomes shares of the kinds in kinds.js,
// and the shares become numbers. So a place that is half ice and half snow is half of each, and nothing jumps where one kind goes over into the next.
import { FLIES, K, NAMES, TABLE, WIDE } from './kinds.js';
const N = NAMES.length, sat = v => (v < 0 ? 0 : v > 1 ? 1 : v), ramp = (x, a, b) => ((x = sat((x - a) / (b - a))), x * x * (3 - 2 * x));
export class Under {
  shares = new Float64Array(N);
  kind = 'powder';
  glide = 0.05; hold = 1.1; firm = 0; hard = 0; rough = 0; grain = 1;
  soft = 1; // how deep he rides: 1 is untouched snow on an ordinary day, and more
  loose = 0; // metres of loose snow, where the snow knows it
  fresh = 0; // how much of it has just fallen
  ice = 0; wet = 0; stone = 0; earth = 0; tar = 0; floor = 0; worn = 0; // 0..1
  flies = Object.fromEntries(FLIES.map(k => [k, 0]));
  /** Is this what he rides on and not through: a grind instead of a glide. */
  get dry() { return Math.min(this.stone + this.earth + this.tar + this.floor, 1); }
  copy(o) {
    this.shares.set(o.shares);
    for (const k of PLAIN) this[k] = o[k];
    Object.assign(this.flies, o.flies);
    return this;
  }
}
const PLAIN = ['kind', 'glide', 'hold', 'firm', 'hard', 'rough', 'grain', 'soft', 'loose', 'fresh', 'ice', 'wet', 'stone', 'earth', 'tar', 'floor', 'worn'];
const NONE = { stone: 0, scree: 0, turf: 0 }, shared = new Under();
/** How much of a place is which kind; together 1. */
function shares(w, ground, x, z, today, out) {
  w.fill(0);
  const way = ground.ways?.(x, z) ?? 0, run = way ? 1 : sat(ground.surface(x, z, 0)), fresh = today ? today.fresh : 0;
  out.worn = today?.worn ?? 0;
  if (ground.floors?.(x, z)) return void (w[K.floor] = 1);
  // A street: tar where it is bare, and snow trodden and ploughed on the rest of it. New snow hides both.
  const tar = today ? today.bare : way === 2 ? 1 : 0, over = 1 - tar;
  if (tar) { const ice = today ? today.ice : 0; w[K.blackice] = tar * ice; w[K.tar] = tar * (1 - ice); }
  if (way) {
    const ice = today ? today.ice : 0;
    w[K.powder] = over * fresh; w[K.ice] = over * (1 - fresh) * ice; w[K.packed] = over * (1 - fresh) * (1 - ice);
    return;
  }
  // Rock, scree and grass, as much as the picture shows of them.
  const dry = ground.dry?.(x, z) ?? NONE, snow = over * Math.max(1 - dry.stone - dry.scree - dry.turf, 0);
  w[K.stone] = over * dry.stone; w[K.scree] = over * dry.scree; w[K.turf] = over * dry.turf;
  if (!today) { // films, tests and wherever nobody works the snow out: every run is the one of an ordinary morning, every slope untouched
    w[K.groomed] = snow * run; w[K.powder] = snow * (1 - run);
    return;
  }
  const { ice, wet, hard } = today, g = snow * run * (1 - fresh), o = snow * (1 - run) * (1 - fresh), whole = 1 - ice, slush = whole * wet;
  w[K.ice] = (g + o) * ice;
  w[K.slush] = (g + o) * slush;
  const used = out.worn;
  w[K.ridden] = g * (whole - slush) * used; w[K.groomed] = g * (whole - slush) * (1 - used);
  // Beside the runs: packed by the wind or trodden, a crust the sun has left, or loose.
  const { crust = 0 } = today, pack = (1 - crust) * ramp(hard, 0.3, 0.75), rest = o * (whole - slush), deep = ramp(today.soft, 0.55, 0.95);
  w[K.crust] = rest * crust; w[K.windpack] = rest * pack;
  w[K.powder] = snow * fresh + rest * (1 - crust - pack) * deep; w[K.settled] = rest * (1 - crust - pack) * (1 - deep);
}
/** How much of a place is bare stone, 0..1: what the picture shows, and where nobody knows that, what the map of rock says. */
export const stony = (ground, x, z) => { if (!ground.dry) return ground.surface(x, z, 1); const d = ground.dry(x, z); return Math.min(d.stone + d.scree, 1); };
/** The ground at x, z. `out` is a shared object unless you bring your own (`new Under()`): read it before you ask again. */
export function under(ground, x, z, out = shared) {
  const today = ground.snow?.at(x, z), w = out.shares, T = TABLE, f = out.flies;
  shares(w, ground, x, z, today, out);
  let glide = 0, hold = 0, firm = 0, hard = 0, rough = 0, grain = 0, most = 0, best = 0, a = 0, b = 0, c = 0, d = 0, e = 0, g = 0, h = 0;
  for (let i = 0, o = 0; i < N; i++, o += WIDE) {
    const v = w[i];
    if (!v) continue;
    if (v > most) (most = v), (best = i);
    glide += v * T[o]; hold += v * T[o + 1]; firm += v * T[o + 2]; hard += v * T[o + 3]; rough += v * T[o + 4]; grain += v * T[o + 5];
    a += v * T[o + 6]; b += v * T[o + 7]; c += v * T[o + 8]; d += v * T[o + 9]; e += v * T[o + 10]; g += v * T[o + 11]; h += v * T[o + 12];
  }
  out.kind = NAMES[best];
  out.glide = glide; out.hold = hold; out.firm = firm; out.rough = rough; out.grain = grain;
  f.dust = a; f.clods = b; f.shavings = c; f.water = d; f.grit = e; f.earth = g; f.sparks = h;
  out.stone = w[K.stone] + w[K.scree]; out.earth = w[K.turf]; out.tar = w[K.tar]; out.floor = w[K.floor];
  out.ice = w[K.ice] + w[K.blackice]; out.wet = today ? today.wet * (1 - today.bare) : 0; out.fresh = today ? today.fresh : 0;
  const lies = 1 - out.dry;
  out.hard = today ? Math.max(today.hard * lies, hard) : hard;
  out.loose = today ? today.loose * lies : 0;
  out.soft = lies * (today ? today.soft : ground.ways?.(x, z) ? 0 : (1 - sat(ground.surface(x, z, 0))) * (1 - ramp(ground.surface(x, z, 1), 0.3, 0.7)));
  return out;
}
