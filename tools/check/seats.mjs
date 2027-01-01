// The seats a picture is compared from, with time, dice and crowd held still: for same.mjs (not one dot may change) and gate.mjs (old beside new before anything ships).
// x z up heading pitch hour, in degrees, metres and hours; or a word for a screen
export const SEATS = {
  title: 'title',
  map: 'map',
  glacier: [2440, 40, 1.8, 200, -8, 10.5],
  summit: [-4225, -300, 3, 200, 0, 12.5],
  summitwest: [-4150, -420, 6, 235, -8, 15],
  middle: [-3985, 770, 4, 190, -2, 12],
  toura: [-2125, 860, 5, 60, -2, 11],
  hall: [-5760, -400, 1.8, 75, 4, 12.5],
  plaza: [-5880, 190, 1.8, 40, 6, 13],
  village: [-5901, 78, 1.7, 180, 4, 12.5],
  night: [-5901, 78, 1.7, 180, 4, 21],
  forest: [-4700, 900, 7, 270, -5, 13],
  line: [-5000, -700, 5, 300, 2, 14],
  park: [-1900, 1980, 5, 200, -8, 13],
  valley: [-4231, 331, 60, 300, -9, 9.6],
  meije: [6000, 1500, 30, 75, -4, 14.5],
};
/** Runs before anything else: the text of every program, and a clock and dice that do the same every time once the game stands. */
export function listen() {
  window.programs = [];
  const make = GPUDevice.prototype.createShaderModule;
  GPUDevice.prototype.createShaderModule = function (d) {
    window.programs.push(d.code);
    return make.call(this, d);
  };
  let seed = 7;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  window.dice = () => (seed = 7);
}
/** What kind of snow lies round him at this hour (src/snow/state.js). The game asks for it in its own loop, which rests while a check draws the pictures: without this every seat had the kinds of the title screen, no ice, no fresh run, no slush. */
export const kinds = () => {
  const S = game.snowState, P = game.play, step = (dt, hour) => S.step(dt, { hour, x: P.at.x, z: P.at.z, day: 'clear' });
  let now = 12;
  window.KINDS = { set(hour) { if (!S) return; now = hour; P.ground.snow = S; for (let i = 0; i < 700; i++) step(0.001, now); game.terrain.ice.follow(S); }, on(dt) { if (!S) return; step(dt, now); game.terrain.ice.follow(S); } };
};
export async function seat([name, s]) {
  const g = game, P = g.play, raf = () => new Promise(requestAnimationFrame), air = globalThis.newSnow?.layers ? globalThis.newSnow : null, airs = air?.layers,
    settle = async n => { for (let i = 0; i < 400 && (i < n || g.terrain.walls?.waiting || g.terrain.tick.value !== 60); i++) await one(); },
    one = async () => {
      await raf();
      if (air) (air.fast = true), (air.layers = []);
      if (Array.isArray(s)) hold();
      g.frame();
    },
    crowd = () => {
      const f = g.resort.people?.flow;
      dice();
      if (!f) return;
      f.rnd = Math.random;
      for (const r of f.runs) r.line = null;
      for (const p of f.people) p.alive = false;
      f.at = null;
      const { street } = g.resort.people;
      if (street) (street.rnd = Math.random), (street.at = null);
    },
    hold = () => {
      const [x, z, up, turn, pitch] = s, a = (turn * Math.PI) / 180, e = (pitch * Math.PI) / 180, y = g.ground.height(x, z) + up;
      P.at.set(x, y, z);
      g.cam.position.set(x, y, z);
      g.cam.fov = 71;
      g.cam.updateProjectionMatrix();
      g.cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e));
      g.cam.updateMatrixWorld();
    };
  P.manual = true;
  P.time = 100;
  g.resort.time = 100;
  dice();
  if (s === 'title') g.ui.show('title'), g.ui.onIdle();
  else if (s === 'map') (g.ui.whole = true), g.ui.show('map');
  else {
    g.ui.show('ride');
    P.start(s[0], s[1], (s[3] * Math.PI) / 180, 0);
    P.figure.root.visible = false;
    hold();
    g.setHour(s[5]);
    KINDS.set(s[5]);
  }
  P.paused = true;
  g.resort.update(0, g.cam.position, g.cam);
  g.terrain.light(g.sky, g.renderer, true);
  crowd();
  await settle(30);
  if (s === 'map') for (let i = 0; i < 90; i++) g.sim(1 / 60), await one();
  g.resort.castShadows(g.renderer, g.sky.key, g.cam.position, true);
  crowd();
  await settle(80);
  await one();
  const c = g.renderer.domElement, full = new OffscreenCanvas(c.width, c.height), draw = full.getContext('2d');
  draw.drawImage(c, 0, 0);
  if (s === 'map') draw.drawImage(document.querySelector('#map canvas'), 0, 0, c.width, c.height);
  const file = new Uint8Array(await (await full.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let text = '';
  for (let i = 0; i < file.length; i += 8192) text += String.fromCharCode(...file.subarray(i, i + 8192));
  if (air) air.layers = airs;
  P.figure.root.visible = true;
  P.paused = false;
  return btoa(text);
}
/** How many dots differ, and by how much at most. */
export async function differ(a, b) {
  const [x, y] = await Promise.all([a, b].map(async f => {
    const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + f)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext('2d');
    c.drawImage(i, 0, 0);
    return c.getImageData(0, 0, i.width, i.height).data;
  }));
  let n = 0, most = 0;
  for (let i = 0; i < x.length; i += 4) {
    const d = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]));
    if (d) n++, (most = Math.max(most, d));
  }
  return { n, most, of: x.length / 4 };
}
