// The weather that moves the snow: how hard the wind blows, how far it has blown, how much has fallen. From setLight and step in lab.mjs of wobble-fx (MIT, see LICENSE).
export class Wind {
  gust = 0.6; // metres a second
  blows = 0; // how hard it blows for snow lying on the ground: only while it snows or on a stormy day. On any other day nothing is in the air
  carried = 0; // metres it has blown since the start
  fell = 0; // metres a flake of 1 m/s has fallen
  snowing = 0;
  hurry = 1; // how much faster than life the snow buries things
  due = 0; // how much snow has come down for the tracks to take; one full unit fills an open trench by 3 cm, a sheltered one by up to 45. On a calm dry day nothing falls and nothing blows: sun and settling take a whole day for a third of a unit, so a trail stays as long as anybody rides
  time = 0;
  open = 1; // how much of the wind reaches this place: more on a ridge than in a hollow (`reaches`)
  squall = 0; // 0 to 1: a gust that comes through, lifts the loose snow for some seconds and is gone
  /** How bare a place lies, for any mountain: its height against the ground round it, 60 and 160 m away. A hollow 0.35, an even slope 1, a crest 1.9. */
  reaches(ground, x, z) {
    let over = 0;
    for (let i = 0; i < 12; i++) { const r = i < 6 ? 60 : 160, a = i * 1.0472; over += (ground.height(x, z) - ground.height(x + Math.cos(a) * r, z + Math.sin(a) * r)) / r; }
    over /= 12;
    if (Number.isFinite(over)) this.open = over < 0 ? Math.max(0.35, 1 + over * 9) : Math.min(1.9, 1 + over * 7);
  }
  /** wind: what the light of the day asks for (lights.js), snowing: 0 to 1. Real wind breathes, and so does this. */
  pass(dt, wind, snowing) {
    if (!(dt > 0)) return;
    this.time += dt;
    const t = this.time, roll = 0.5 + 0.32 * Math.sin(t * 0.113 + 0.9) + 0.18 * Math.sin(t * 0.291 + 2.2), s = Math.min(Math.max((roll - 0.58) / 0.27, 0), 1);
    this.squall = wind > 0 ? s * s * (3 - 2 * s) : 0;
    const goal = wind * (1 + 0.3 * Math.sin(t * 0.23) + 0.2 * Math.sin(t * 0.61 + 2) + 0.1 * Math.sin(t * 1.7 + 1)) * (1 + (this.open - 1) * 0.6) + Math.max(0, 8 - wind) * this.squall * this.open * 0.62;
    this.snowing = snowing;
    this.gust += (goal - this.gust) * (1 - Math.exp(-dt * 2.2));
    this.blows = this.gust * Math.sqrt(Math.max(snowing, Math.min(1, Math.max(0, (wind - 1) / 3))));
    this.carried += this.gust * dt;
    this.fell += dt;
    this.due += dt * this.hurry * 0.004 * (0.001 + 1.35 * snowing + 0.12 * this.blows);
  }
}
