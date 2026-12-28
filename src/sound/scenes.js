// Rides and places to test the mix with, as the game would describe them. Used by the lab page and by the offline check.
const { sin, max, min, abs, floor } = Math,
  sat = x => min(1, max(0, x)),
  rise = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  noise = t => (sin(t * 1.7) + sin(t * 2.9 + 1) + sin(t * 5.3 + 4)) / 3;
const base = () => ({
  mode: 'ride',
  grounded: true,
  speed: 0,
  wind: 0,
  edge: 0,
  skid: 0,
  groomed: 1,
  load: 1,
  hard: 0.2,
  rough: 0,
  jolt: 0,
  heave: 0,
  altitude: 2300,
  hour: 13,
  trees: 0,
  village: 0,
  lift: 0,
  open: 0.5,
  gust: 0.4,
  airTime: 0,
  crash: 0,
  effort: 0,
  across: 0,
  reach: 1,
  lifted: '',
  board: { x: 0, y: -1.55, z: -0.35 },
  side: { x: 1, z: 0 },
  fwd: { x: 0, y: 0, z: -1 },
  up: { x: 0, y: 1, z: 0 },
  sources: [],
  slopes: [
    { d: 160, x: -10, y: 2, z: -3, face: 0.8 },
    { d: 340, x: 9, y: 2, z: -5, face: 0.7 },
    { d: 620, x: 2, y: 2, z: 10, face: 0.6 },
  ],
  events: [],
  paused: false,
});
const turns = (s, t, v, period, deep) => {
  const own = (t * 2 * Math.PI) / period + 0.75 * sin(t * 0.43) + 0.5 * sin(t * 0.91 + 1),
    a = sin(own) * (0.76 + 0.24 * sin(t * 0.57 + 2)),
    e = Math.sign(a) * min(1, abs(a) * 1.35);
  /* nobody makes two identical turns */ s.speed = s.wind = v * (1 - 0.12 * abs(e));
  s.edge = e * deep;
  s.load = 1 + 0.75 * abs(e) * deep;
  s.skid = 0.1 + 0.25 * rise(0.75, 1, abs(a)) * deep;
  s.across = -e * 0.45;
  s.rough = noise(t * v * 0.55);
  s.jolt =
    s.groomed > 0.5 && floor((t * v) / 1.1) !== floor(((t - 1 / 60) * v) / 1.1) && sin(floor((t * v) / 1.1) * 78.2) > 0.72
      ? 0.7
      : 0;
};
const step = (s, t, dt, pace, more) => {
  const beat = u => u / pace + 0.1 * sin(u * 1.9) + 0.07 * sin(u * 4.1 + 2),
    k = floor(beat(t));
  if (k !== floor(beat(t - dt))) {
    const side = k % 2 ? 1 : -1;
    s.events.push({
      type: 'step',
      side,
      x: side * 0.16,
      y: -1.68,
      z: -0.15,
      force: 0.58 + 0.2 * sin(k * 2.3) + 0.1 * sin(k * 5.1),
      speed: 1.35,
      cold: 0.7,
      ...more,
    });
  }
};
export const SCENES = {
  'Powder turns': (s, t) => {
    Object.assign(s, { groomed: 0, altitude: 2900, open: 0.7, gust: 0.4 + 0.3 * sin(t * 0.3) });
    turns(s, t, 15 * rise(0, 5, t), 3.6, 0.95);
  },
  // The ride that a listener called premium, exactly as the first version was driven. A yardstick, not a place.
  Yardstick: (s, t, dt) => {
    const near = (a, b) => sat(min((t % 40) - a, b - (t % 40)) / 2),
      u = t % 40;
    Object.assign(s, { hour: 12, altitude: 3200, open: 0, gust: 0, board: { x: 0, y: -1.6, z: -0.7 }, slopes: [] });
    s.speed = s.wind = 23 * sat(t / 6) - 6 * near(22, 28);
    s.edge = sin(t * 1.8) * near(3, 36);
    s.load = 1 + 0.87 * abs(s.edge);
    s.groomed = 1 - near(12, 23);
    s.skid = near(23, 28);
    s.grounded = u < 30 || u >= 31.5;
    s.airTime = s.grounded ? 0 : u - 30;
    s.board.x = 0.32 * s.edge;
    s.trees = 0;
  },
  'Groomed run': (s, t) => {
    Object.assign(s, { groomed: 1, altitude: 2300 });
    turns(s, t, 14 * rise(0, 4, t), 4.2, 0.9);
  },
  'Learner pace': (s, t) => {
    Object.assign(s, { groomed: 1, altitude: 2350 });
    turns(s, t, 3.8 * rise(0, 2, t), 6, 0.35);
    s.skid = 0.45 + 0.3 * sin(t * 0.9);
  },
  'Fast and icy': (s, t) => {
    Object.assign(s, { groomed: 1, hard: 0.95, hour: 9, altitude: 2500 });
    turns(s, t, 24 * rise(0, 6, t), 5, 0.8);
  },
  'Jump and land': (s, t, dt) => {
    const u = t % 8;
    Object.assign(s, { groomed: t % 16 < 8 ? 1 : 0.05, altitude: 2700 });
    turns(s, t, 15, 4, 0.5);
    if (u > 3 && u < 4.5) {
      s.grounded = false;
      s.airTime = u - 3;
      s.edge *= 0.2;
      s.skid = 0;
    }
    const beat = k => floor((t - k) / 8 + 1e-6) !== floor((t - dt - k) / 8 + 1e-6);
    if (t > 1 && beat(3)) s.events.push({ type: 'pop', power: 0.9 });
    if (t > 1 && beat(4.5)) s.events.push({ type: 'land', impact: 6.5, air: 1.5 });
  },
  'Hard stop': (s, t) => {
    const u = t % 7;
    Object.assign(s, { groomed: 1 });
    s.speed = s.wind = u < 3 ? 13 : max(13 - (u - 3) * 6.5, 0);
    s.skid = rise(3, 3.35, u) * (s.speed > 0.3 ? 1 : 0);
    s.load = 1 + 0.7 * s.skid;
    s.edge = 0.25 + 0.6 * s.skid;
    s.rough = noise(t * 9);
  },
  'Quiet on the summit': (s, t) => {
    Object.assign(s, { altitude: 3250, open: 1, groomed: 0, gust: 0.35 + 0.35 * sin(t * 0.23) });
  },
  'Walk in the forest': (s, t, dt) => {
    Object.assign(s, {
      mode: 'walk',
      grounded: false,
      altitude: 1750,
      trees: 0.6,
      open: 0.2,
      groomed: 0,
      gust: 0.3 + 0.2 * sin(t * 0.3),
      effort: 0.35,
      wind: 1.3,
    });
    step(s, t, dt, 0.62, { depth: 0.13, groomed: 0 });
  },
  'Village by day': (s, t, dt) => {
    Object.assign(s, {
      mode: 'walk',
      grounded: false,
      altitude: 1650,
      village: 1,
      open: 0.2,
      effort: 0.1,
      wind: 1.3,
      hour: 13.5,
      sources: [{ kind: 'bell', x: 120, y: 20, z: -90, level: 0.9 }],
    });
    step(s, t, dt, 0.57, { depth: 0.012, groomed: 1 });
  },
  'Village at night': (s, t, dt) => {
    Object.assign(s, { mode: 'walk', grounded: false, altitude: 1650, village: 1, open: 0.2, hour: 21.5, gust: 0.2, wind: 1.3 });
    step(s, t, dt, 0.6, { depth: 0.012, groomed: 1, cold: 1 });
  },
  'On the chairlift': (s, t, dt) => {
    Object.assign(s, {
      grounded: false,
      lifted: 'chair',
      wind: 4.6,
      altitude: 2200,
      open: 0.6,
      gust: 0.45 + 0.3 * sin(t * 0.37),
    });
    if (floor(t / 11) !== floor((t - dt) / 11)) s.events.push({ type: 'pylon', x: 0, y: 2.6, z: 0.2 });
  },
  'In the gondola': (s, t, dt) => {
    Object.assign(s, { grounded: false, lifted: 'cabin', wind: 5.5, altitude: 2000 });
    if (floor(t / 13) !== floor((t - dt) / 13)) s.events.push({ type: 'pylon', x: 0, y: 2.6, z: 0.2 });
  },
};
export const fresh = base;
export const DIALS = {
  speed: [0, 32],
  edge: [-1.08, 1.08],
  skid: [0, 1],
  load: [0.2, 2.4],
  groomed: [0, 1],
  hard: [0, 1],
  altitude: [1500, 3500],
  hour: [0, 24],
  trees: [0, 1],
  village: [0, 1],
  open: [0, 1],
  gust: [0, 1],
};
// Tone to aim for, dB per band relative to the loudest: the ride a listener judged most real, give or take. Not the reference films, whose microphone muffles the snow.
export const BANDS = [
  [30, 120],
  [120, 400],
  [400, 1200],
  [1200, 3500],
  [3500, 8000],
  [8000, 16000],
];
export const REAL = [
  [-7, 0],
  [-3, 0],
  [-3, 0],
  [-9, -2],
  [-19, -9],
  [-30, -14],
];
