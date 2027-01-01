// Two skis. A turn here is what it is on a mountain: he lays himself over, and the snow under his edges pushes his way round exactly as hard as that lean asks for (v² over the radius, against the pull of the slope).
// Nothing is steered by hand: high up in a turn the slope helps and he stands nearly straight, at its end it pulls against him and he has to lean most, as every skier feels it.
// Then the skis: tipped up, a sidecut of 16 m bends into an arc of 16 m times the cosine of its edge. Where that arc fits the way he goes they carve and cost nothing. Tighter than they can (slow, short turns) he steers
// them across his way, wider than they want (fast) they smear a little, and both brake as much as the angle between ski and way says. More than the ground holds, and they slide out from under him.
// Words: `incline` his lean out of the upright (rad, right is +), `edge` how far the skis are tipped (his lean, and what knees and hips add), `slip` how far they point off his way, `about` how far he has turned round on it (landed backwards: half a turn).
import { Vector3 } from 'three';
import { G, clamp, ease, mix, ramp, wrap } from './sums.js';
const SIDECUT = 16, // m
  TIGHT = 3, // m: the tightest turn he steers round when slow
  EASY = 1.25, HARD = 1.7, // times his weight he lays into a turn: just turning, and driving it with W held
  KNEES = 0.44, // rad: how much further than he leans he can tip the skis
  TIPPED = 1.22, // rad: the most
  ACROSS = 1.25, // rad: skis across his way in a stop
  SHIFTY = 1.57,
  WEDGE = 0.36, // rad: each ski in a plough
  STRIDES = 7.5, // m/s: faster than this no skating helps
  STROKE = 0.72, LEG = 0.5; // s, m: one push from a ski, and how far out it runs from under him meanwhile
const f = new Vector3(), right = new Vector3(), along = new Vector3(), across = new Vector3(), idle = new Vector3();
const ski = () => ({ shape: 'ski', at: new Vector3(), along: new Vector3(0, 0, -1), across: new Vector3(1, 0, 0), edge: 0, press: 0.5, slip: 0, bend: 0, up: 0 });
const pole = () => ({ plant: 0, at: new Vector3() });
/** Slowly along the flat both poles help every second push of his legs; the faster he glides, the more he leaves it to them, and the arms only swing. */
const helped = speed => 1 - ramp(speed, 3.6, 5.6);
/** A share of the weight that an edge can push sideways, at an angle. */
const bites = edge => 0.62 + 0.85 * Math.abs(Math.sin(edge));
export const skis = {
  name: 'skis',
  /** What of them cuts the snow, left and right (src/wobble/shapes.js, `#feet` in src/wobble/game.js). */
  contacts: r => r.skis,
  catches: 0.85,
  /** What only skis need, on the rider. Called when he steps into them and wherever he is set down. */
  clear(r) {
    r.skis ??= [ski(), ski()]; // left, right
    r.poles ??= [pole(), pole()];
    for (const p of r.poles) p.plant = 0;
    r.incline = r.inclineV = 0;
    r.smear = 0; // rad: how far the skis point into the turn off his way
    r.plough = 0; // 0..1 the wedge
    r.stops = ''; // '' | 'across' | 'plough': how he brakes, chosen as he begins to
    r.light = 0; // 0..1: between two turns, when his weight is off the skis
    r.about = r.aboutV = 0; // rad: 0 he looks where he goes, half a turn: he rides backwards. The skis point to heading + slip + about
    r.stroke ??= { kind: '', phase: 0, side: 1, much: 0, beats: 0, arms: 0 }; // pushing along: 'skate' | 'pole'; every other beat (`beats`) is the left one's; arms: how much his poles help while he skates
    Object.assign(r.stroke, { kind: '', phase: 0, much: 0 });
    this.stand(r);
  },
  /** His way has just been turned round under him (`heading` by half a turn): the skis stay as they were. */
  turned(r) { r.about = Math.abs(r.about) > 1.5 ? 0 : Math.PI * (Math.sign(r.spinRate) || 1); r.aboutV = 0; },
  steer(r, dt, a) {
    const { under: lies, vel, normal, input } = r, ice = (r.icy = lies.ice), firm = lies.firm, ctl = r.crash > 0 ? 0 : 1, sure = 1 - 0.45 * r.stumble;
    r.forward(f);
    right.crossVectors(f, normal);
    const speed = vel.length(), N = Math.max(G * normal.y, 0.5) * Math.min(r.load, 3),
      pulls = a.dot(right), down = a.dot(f), // what the slope does to him: across his way, and along it
      tilt = Math.hypot(normal.x, normal.z), off = wrap(Math.atan2(normal.x, -normal.z) - r.heading), hill = ramp(tilt, 0.03, 0.14),
      want = clamp(input.steer, -1, 1) * ctl * sure, drive = input.tuck * ctl,
      slide = clamp(input.slide || 0, -1, 1) * ctl, brake0 = Math.max(input.brake, Math.min(input.slideBrake || 0, 1)) * ctl;
    // Braking: fast or steep he throws both skis across, slow and gentle he opens them to a plough.
    if (brake0 < 0.05) r.stops = '';
    else if (!r.stops) { r.stops = speed > 5.2 || tilt > 0.42 ? 'across' : 'plough'; r.driftSide = Math.sign(Math.abs(want) > 0.15 ? want : Math.abs(r.incline) > 0.08 ? r.incline : -off * hill) || -r.slipSide; }
    const stop = r.stops === 'across' ? brake0 : 0;
    r.bites = mix(r.bites, stop, ease(stop > r.bites ? 5 : 8, dt));
    r.plough = mix(r.plough, r.stops === 'plough' ? brake0 : 0, ease(6, dt));
    r.low = mix(r.low, drive * (1 - 0.85 * Math.abs(input.steer)) * (input.jump ? 0.6 : 1), ease(2.2, dt));
    r.swing(slide * 1.2 * Math.min(speed / 1.5, 1), 8.5, 0.66, dt);
    const brake = r.bites, drift = r.drift, lies2 = Math.abs(Math.sin(drift)), dragged = lies2 * lies2 * lies2;
    // Landed backwards he rides on so, until he wants speed, a brake or a slide, or has slowed down: then he turns round on his flat skis, in one go, light on his feet.
    if (r.about) {
      const w = 7.5, home = drive > 0.1 || brake0 > 0.05 || slide || speed < 2.5 || Math.abs(r.about) < 2.9 ? 0 : Math.PI * Math.sign(r.about);
      r.aboutV += ((home - r.about) * w * w - 1.8 * w * r.aboutV) * dt;
      r.about += r.aboutV * dt;
      if (!home && Math.abs(r.about) < 0.01 && Math.abs(r.aboutV) < 0.05) r.about = r.aboutV = 0;
    }
    const turnsAbout = Math.abs(Math.sin(r.about)); // 1: across his way in the middle of it
    // How fast his way should turn. A held turn ends across the hill and stays there, let go he comes round towards the valley by himself.
    const climb = want * off < 0 ? 1 - hill * ramp(Math.abs(off), 1.0, 1.6) : 1,
      hard = Math.min((speed * speed) / TIGHT, G * mix(EASY, HARD, drive)) * (1 - 0.5 * r.plough) * (1 - 0.6 * brake) * (1 - 0.8 * turnsAbout),
      falls = off * 0.62 * Math.min(tilt / 0.35, 1) * hill * (1 - Math.min(Math.abs(want) * 3, 1)) * Math.min(speed / 5, 1) * (1 - ramp(Math.max(lies2, brake), 0, 0.3)) * ctl,
      round = want * hard * climb + falls * speed; // m/s2 towards the middle of the turn
    // What of it the snow has to do, the lean that goes with it, and the time a body needs to get there.
    const most = N * lies.hold * bites(r.edge), asked = round - pulls * Math.min(speed / 2, 1);
    r.wash = mix(r.wash, clamp((1.12 - lies.hold) / 0.45, 0, 1) * ctl * ramp(Math.abs(asked) / most, 0.95, 1.7), ease(8, dt));
    {
      const goal = Math.atan(clamp(asked, -1.08 * most, 1.08 * most) / N) * ctl, x = r.incline - goal,
        back = x * r.incline > 0 ? clamp(r.g - 1, 0, 1.4) * 0.16 : 0, // out of a pressed turn the skis throw him up and across
        w = mix(11, 6.6, ramp(speed, 3, 16)) * (1 + back + 0.1 * r.flow), v = r.inclineV + w * x, k = Math.exp(-w * dt);
      r.incline = goal + (x + v * dt) * k;
      r.inclineV = (r.inclineV - w * v * dt) * k;
    }
    const held = clamp(N * Math.tan(r.incline), -most, most) * ctl, turns = held + pulls;
    a.addScaledVector(right, held);
    // Slow he shuffles round on the spot; as soon as he glides his skis follow his way.
    const pivot = want * 1.7 * Math.exp(-speed / 2.2), rate = (turns / Math.max(speed, 2)) * ramp(speed, 0.4, 2.4) + pivot * climb;
    r.heading += rate * dt;
    const side = vel.dot(right), catches = clamp(side / Math.max(dt, 0.07), -most, most) * (ctl || 0.3);
    a.addScaledVector(right, -catches);
    if (ctl) a.addScaledVector(f, (0.9 * (1 - brake) * Math.abs(catches * side)) / Math.max(speed, 1.5));
    // The skis under him. Their arc against his way: too wide, and he turns them in by hand; too tight, and they smear.
    const lean = Math.abs(r.incline), way = Math.sign(r.incline) || 1, bent = Math.abs(turns) / Math.max(speed * speed, 1), need = bent * SIDECUT;
    r.knees = mix(r.knees ?? 0, clamp((need > 1 ? Math.acos(1 / need) : 0) - lean, 0.05, KNEES) * ramp(lean, 0.02, 0.16), ease(10, dt));
    const tipped = Math.min(lean + r.knees, TIPPED), arc = 1 / (SIDECUT * Math.cos(tipped)), on = ramp(lean, 0.06, 0.3), turning = Math.sign(turns * r.incline) > 0 ? 1 : 0;
    const steered = 0.2 * clamp(bent / arc - 1, 0, 2.2), smears = 0.085 * clamp(1 - bent / arc, 0, 1);
    r.smear = mix(r.smear, way * on * (turning * steered + smears + 0.34 * r.wash), ease(9, dt));
    r.roll = (way * tipped - r.edge) / dt;
    r.edge = way * tipped;
    if (speed > 0.02) {
      const steep = tilt / normal.y,
        holds = (Math.min(steep, 1.05) + mix(0.36, 0.26, firm) + 0.6 * Math.min(r.heap, 0.2)) * (1 - 0.35 * ice), // the same hard stop as on a board: some 4 m/s2 on any slope he can stand on
        wedge = (Math.min(steep, 0.46) + 0.15) * (1 - 0.35 * ice) * ramp(speed, 0, 0.6),
        mu = ctl ? lies.glide + 0.7 * (Math.abs(held) / N) * Math.abs(Math.tan(r.smear)) + holds * brake + holds * dragged * (1 - brake) + wedge * r.plough + 0.02 * r.wash + 0.12 * turnsAbout : 0.55;
      const drag = mu * N + (mix(0.0042, 0.0023, r.low) + 0.0014 * (1 - firm)) * speed * speed + (1 - firm) * 0.012 * speed + Math.max(brake, dragged) * mix(0.0035, 0.0012, firm) * speed * speed;
      a.addScaledVector(vel, -Math.min(drag, speed / dt) / speed);
    }
    this.push(r, dt, a, drive * (1 - brake) * (1 - r.plough), speed, down - lies.glide * N);
    { // what he scrapes off runs before the skis until they point along again
      const t = ramp(Math.abs(Math.sin(r.slip)) * ctl, 0.45, 0.9), full = mix(0.17, 0.085, firm) * (1 - 0.7 * ice);
      r.heap += (t * full - r.heap) * (1 - Math.exp(-(t * full > r.heap ? (speed * dt) / mix(2.2, 3.4, firm) : 7 * dt * (1 - t))));
    }
    const lateral = Math.abs(Math.sin(r.smear)) * 1.3 * on;
    r.skid = mix(r.skid, clamp((lateral + Math.max(brake, 0.45 * r.plough, lies2 * Math.sqrt(lies2), 0.35 * turnsAbout)) * Math.min(speed / 6, 1) + 0.5 * r.wash, 0, 1), ease(12, dt));
    if (brake < 0.05 && Math.abs(r.edge) > 0.08) r.slipSide = Math.sign(r.edge);
    r.skew = mix(r.skew, brake * Math.min(speed / 3, 1) * ACROSS * (r.driftSide || r.slipSide) * (1 - ramp(lies2, 0, 0.9)), ease(9, dt));
    r.slip = clamp(r.smear + r.skew + drift, -SHIFTY, SHIFTY);
    this.between(r, dt, speed, want);
    return rate;
  },
  /** Between two turns his weight comes off the skis, and the pole of the next turn goes in. `f` and `right` stand. */
  between(r, dt, speed, want) {
    const was = r.light;
    r.light = Math.max(clamp(Math.abs(r.inclineV) / 3.2, 0, 1) * Math.exp(-((r.incline / 0.3) ** 2)) * ramp(speed, 2, 6), 0.8 * Math.abs(Math.sin(r.about)));
    if (r.light > 0.35 && was <= 0.35 && r.low < 0.5 && speed < 22 && Math.abs(want) > 0.2) {
      const s = Math.sign(r.inclineV) > 0 ? 1 : 0, p = r.poles[s];
      p.plant = 1;
      p.at.copy(r.pos).addScaledVector(f, 0.55 + 0.05 * speed).addScaledVector(right, s ? 0.5 : -0.5);
      p.at.y = r.ground.height(p.at.x, p.at.z);
    }
    for (const p of r.poles) p.plant = Math.max(p.plant - dt / 0.24, 0);
  },
  /** In the air they hang under him, flat and side by side. */
  fly(r, dt) {
    const k = ease(4, dt);
    r.incline = mix(r.incline, 0, k); r.smear = mix(r.smear, 0, k); r.knees = mix(r.knees ?? 0, 0, k); r.plough = mix(r.plough, 0, k);
    r.inclineV = r.light = r.stroke.much = 0;
    r.stops = '';
    for (const p of r.poles) p.plant = 0;
  },
  /** On the flat W pushes: with both poles from a standstill and where the slope helps, else skating from ski to ski. */
  push(r, dt, a, drive, speed, helps) {
    const s = r.stroke;
    s.arms = helped(speed);
    if (s.much < 0.05) s.ends = false;
    const go = !s.ends && drive > 0.05 && speed < STRIDES && helps < 1.2 && r.grounded && !r.crash;
    if (go && s.much < 0.05) { s.phase = 0; s.kind = speed < 1.2 || helps > 0.4 ? 'pole' : 'skate'; }
    const kind = s.kind;
    s.much = mix(s.much, go ? 1 : 0, ease(go ? 7 : s.ends ? 10 : 5, dt));
    if (s.much < 0.01) return void ((s.kind = ''), (s.much = 0));
    const was = s.phase;
    s.phase += dt / (s.kind === 'pole' ? 0.95 : STROKE);
    if (s.phase >= 1) { s.phase -= 1; s.side = -s.side; s.beats++; if (go) s.kind = speed < 1.2 || helps > 0.4 ? 'pole' : 'skate'; }
    const goesIn = s.kind === 'pole' ? 0.12 : s.side > 0 && s.arms > 0.3 ? 0.2 : 2;
    if (!s.ends && was < goesIn && s.phase >= goesIn) for (const i of [0, 1]) {
      const p = r.poles[i];
      p.plant = 1;
      p.at.copy(r.pos).addScaledVector(f, 0.45).addScaledVector(right, i ? 0.42 : -0.42);
      p.at.y = r.ground.height(p.at.x, p.at.z);
    }
    if (s.kind !== kind) (s.kind = kind), (s.ends = true); // from his poles to his skis, or back: the one ends before the other begins, or a ski would jump out beside him
    const t = s.phase, beat = s.kind === 'pole' ? (t > 0.12 && t < 0.6 ? Math.sin((Math.PI * (t - 0.12)) / 0.48) ** 2 / 0.24 : 0) : (1 - Math.cos(2 * Math.PI * t)) * (1 + 0.35 * s.arms * s.side); // each push has the mean of 1, and so have the two of which one is helped by the poles
    a.addScaledVector(f, s.much * drive * beat * (1.8 * (1 - speed / STRIDES) + clamp(-helps, 0, 2) * (1 - 0.6 * ramp(speed, 1, 4))));
  },
  /** What a film keeps of him besides what every rider has: `OWN` numbers at most (src/replay/recorder.js), and the same back again. */
  keep(r, v, i) {
    const s = r.stroke;
    v[i] = r.incline; v[i + 1] = r.smear; v[i + 2] = r.about; v[i + 3] = r.plough; v[i + 4] = r.light;
    v[i + 5] = s.kind === 'skate' ? s.much : 0; v[i + 6] = s.kind === 'pole' ? s.much : 0; v[i + 7] = s.beats + s.phase;
    v[i + 8] = r.poles[0].plant; v[i + 9] = r.poles[1].plant;
  },
  recall(r, v) {
    const s = r.stroke;
    [r.incline, r.smear, r.about, r.plough, r.light] = v;
    r.skew = r.slip - r.smear - r.drift;
    s.kind = v[5] + v[6] < 0.01 ? '' : v[5] > v[6] ? 'skate' : 'pole';
    s.much = v[5] + v[6]; s.beats = Math.floor(v[7]); s.phase = v[7] - s.beats; s.side = s.beats % 2 ? -1 : 1; s.arms = helped(r.vel.length());
    r.forward(f); right.crossVectors(f, r.normal);
    const shoves = s.kind === 'pole' || (s.kind === 'skate' && s.arms > 0.3);
    for (const i of [0, 1]) {
      const p = r.poles[i];
      if (v[8 + i] > p.plant + 0.1) { // it has just gone in
        p.at.copy(r.pos).addScaledVector(f, shoves ? 0.45 : 0.55 + 0.05 * r.vel.length()).addScaledVector(right, (i ? 1 : -1) * (shoves ? 0.42 : 0.5));
        p.at.y = r.ground.height(p.at.x, p.at.z);
      }
      p.plant = v[8 + i];
    }
    this.stand(r);
  },
  /** A skier out of the few numbers a saved run has of anybody (src/ghost/run.js): way, edge, slip, keys. turning: rad/s of his way; back: he rides backwards. */
  seems(r, dt, turning, back) {
    const { vel, normal, input, under: lies } = r, speed = vel.length(), N = Math.max(G * normal.y, 0.5), tips = Math.abs(r.edge), was = r.incline;
    if (r.grounded) {
      r.forward(f); right.crossVectors(f, normal);
      // What pushes him round, less what the slope does, is his lean; the rest of the edge comes from the knees.
      const way = Math.sign(r.edge), lean = way * Math.atan((turning * speed + G * right.y) / N);
      r.incline = mix(r.incline, way * clamp(lean, tips - KNEES, tips), ease(14, dt));
      r.inclineV = mix(r.inclineV, (r.incline - was) / dt, ease(16, dt));
      r.plough = mix(r.plough, Math.abs(r.slip) < 0.3 && speed < 9 ? input.brake : 0, ease(6, dt));
      r.smear = clamp(r.slip, -0.5, 0.5) * (1 - input.brake); r.skew = input.brake * r.slip; r.drift = r.slip - r.smear - r.skew;
      this.push(r, dt, idle, input.tuck * (1 - input.brake), speed, -G * f.y - lies.glide * N);
      this.between(r, dt, speed, input.steer);
    } else this.fly(r, dt);
    r.about = mix(r.about, back ? Math.PI : 0, ease(5, dt));
    if (!back && r.about < 0.01) r.about = 0;
    this.stand(r);
  },
  /** Where each ski is, how it lies and what presses on it: the snow, the ears and the body that is drawn all read this. After every step, when he has come to his new place. */
  stand(r) {
    const { skis: pair, normal, ground, incline } = r, lean = Math.abs(incline), inner = incline > 0 ? 1 : 0, turned = ramp(lean, 0.05, 0.45),
      soft = Math.min(r.under.soft, 1), wide = mix(mix(0.15, 0.115, soft), 0.24, ramp(lean, 0.3, 1.05) * (1 - 0.5 * soft)) + 0.29 * r.plough,
      share = 0.5 + (0.4 - 0.22 * soft) * turned * (1 - r.plough), v = r.vel.length(), h = r.heading + r.slip + r.about, s = r.stroke, skates = s.kind === 'skate' ? s.much : 0,
      fan = Math.min(0.36, Math.atan2(LEG, STROKE * v)), runs = STROKE * v * Math.sin(fan), // skating, the ski he stands on glides along itself, out from under him: the faster, the narrower they open. It leaves a thin line, never a scrape
      total = Math.max(r.load / Math.max(Math.cos(incline), 0.4), 0) * (1 - 0.55 * r.light);
    for (let i = 0; i < 2; i++) {
      const k = pair[i], out = i ? 1 : -1, glides = (s.side > 0 ? 1 : 0) === i, open = out * (fan * skates) - out * WEDGE * r.plough, yaw = h + open;
      along.set(Math.sin(yaw), 0, -Math.cos(yaw)); along.addScaledVector(normal, -along.dot(normal)).normalize();
      across.crossVectors(along, normal).normalize();
      k.along.copy(along); k.across.copy(across);
      k.at.copy(r.pos).addScaledVector(across, out * (wide + skates * runs * (glides ? s.phase - 0.2 : 0.8 - ramp(s.phase, 0, 0.8)))).addScaledVector(along, (i === inner ? 1 : -1) * (0.03 + 0.09 * turned) * turned);
      const y = ground.height(k.at.x, k.at.z);
      if (r.grounded) (k.at.y = y), (k.up = skates * (glides ? 0 : 0.1 * Math.sin(Math.PI * Math.min(s.phase * 1.4, 1))));
      else k.up = k.at.y - y;
      k.edge = r.edge * (i === inner ? 0.93 : 1) - out * 0.3 * (r.plough * (1 - turned) + skates * (glides ? ramp(s.phase, 0.2, 0.9) : 1 - ramp(s.phase, 0, 0.3))) + (Math.abs(r.skew) > 0.05 ? Math.sign(r.skew) * 0.5 * Math.min(Math.abs(r.skew), 1) * (1 - turned) : 0);
      k.press = total * mix(i === inner ? 1 - share : share, glides ? 1 : 0, skates) * (r.grounded ? 1 : 0);
      k.slip = v > 0.5 ? wrap(yaw - Math.atan2(r.vel.x, -r.vel.z)) * (1 - skates) : 0;
      k.bend = Math.cos(k.edge) > 0.2 ? (k.press > 0.05 ? 1 / (SIDECUT * Math.cos(k.edge)) : 0) * ramp(Math.abs(k.edge), 0.05, 0.3) : 0;
    }
  },
};
